const fs = require('node:fs');
const path = require('node:path');

const target = path.join(
  __dirname,
  '..',
  'node_modules',
  'expo-modules-jsi',
  'apple',
  'Sources',
  'ExpoModulesJSI',
  'Runtime',
  'Values',
  'JavaScriptObject.swift',
);

if (!fs.existsSync(target)) {
  console.log('[patch-expo-jsi] File not found, skipping:', target);
  process.exit(0);
}

const src = fs.readFileSync(target, 'utf8');
if (src.includes('UncheckedSendable(buffer.baseAddress!)')) {
  console.log('[patch-expo-jsi] Already patched.');
  process.exit(0);
}

const before = `    nonisolated(unsafe) let slot = buffer.baseAddress!
    expo.emplaceUndefined(slot)
    defer {
      expo.destroyValues(slot, 1)
    }
    // The runtime can't be deallocated during a call on its JavaScript thread, so it's borrowed without
    // a retain.
    try runtime._withUnsafeGuaranteedRef { runtime in
      try JavaScriptActor.assumeIsolated {
        try encode(JavaScriptValue.Slot(slot), runtime)
      }
    }
    body(slot.pointee)`;

const after = `    let slot = UncheckedSendable(buffer.baseAddress!)
    expo.emplaceUndefined(slot.value)
    defer {
      expo.destroyValues(slot.value, 1)
    }
    // The runtime can't be deallocated during a call on its JavaScript thread, so it's borrowed without
    // a retain.
    try runtime._withUnsafeGuaranteedRef { runtime in
      try JavaScriptActor.assumeIsolated {
        try encode(JavaScriptValue.Slot(slot.value), runtime)
      }
    }
    body(slot.value.pointee)`;

const normalized = src.replace(/\r\n/g, '\n');
if (!normalized.includes(before)) {
  console.error('[patch-expo-jsi] Expected snippet not found in JavaScriptObject.swift');
  process.exit(1);
}

fs.writeFileSync(target, normalized.replace(before, after), 'utf8');
console.log('[patch-expo-jsi] Patched JavaScriptObject.swift successfully.');
