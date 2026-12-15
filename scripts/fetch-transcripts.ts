import { fetchTranscript } from '../src/lib/youtube.ts';
import { writeFileSync, mkdirSync } from 'node:fs';

const ids = process.argv.slice(2);
mkdirSync('scripts/out', { recursive: true });
for (const id of ids) {
  try {
    const r = await fetchTranscript(id);
    console.log(id, r.title, '|', r.channel, r.durationSec, 's', r.cues.length, 'cues', r.language, r.isAuto ? 'AUTO' : 'MANUAL');
    writeFileSync(`scripts/out/${id}.json`, JSON.stringify(r, null, 1));
  } catch (e: any) {
    console.log(id, 'FAIL', e.message);
  }
}
