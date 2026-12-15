import { readFileSync, writeFileSync } from 'node:fs';
import { splitIntoSegments, cuesToSentences } from '../src/lib/segment.ts';
import { cleanCueText } from '../src/lib/youtube.ts';

const id = process.argv[2];
const r = JSON.parse(readFileSync(`scripts/out/${id}.json`, 'utf8'));
r.cues = r.cues.map((c) => ({ ...c, text: cleanCueText(c.text) })).filter((c) => c.text);
const segs = splitIntoSegments(r.cues, r.durationSec);
console.log(r.title, segs.length, 'segments:', segs.map((s) => `${Math.round(s.start)}-${Math.round(s.end)}`).join(', '));
const out = segs.map((s) => ({ ...s, sentences: cuesToSentences(s.cues) }));
writeFileSync(`scripts/out/${id}.segments.json`, JSON.stringify({ ...r, cues: undefined, segments: out }));
const seg = out[Number(process.argv[3] ?? 0)];
seg.sentences.forEach((x, i) => console.log(i, x.start.toFixed(1), x.end.toFixed(1), x.text));
