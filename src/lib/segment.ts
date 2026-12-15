/**
 * Chia video dài thành các đoạn 2,5–3,5 phút tại ranh giới câu,
 * và dựng câu từ các cue phụ đề (dùng khi không có AI).
 */
import type { Cue, Segment, Sentence } from '../types';

export const SEG_MIN = 150; // 2,5 phút
export const SEG_TARGET = 180;
export const SEG_MAX = 210; // 3,5 phút
export const SPLIT_THRESHOLD = 300; // video > 5 phút mới chia

const endsSentence = (t: string) => /[.!?…]["')\]]?$/.test(t.trim());

export function splitIntoSegments(cues: Cue[], durationSec: number): Segment[] {
  const make = (index: number, list: Cue[]): Segment => ({
    index,
    start: list[0]?.start ?? 0,
    end: list.length ? list[list.length - 1].start + list[list.length - 1].dur : 0,
    cues: list,
    processed: false,
    sentences: [],
    vocab: [],
    shadow: [],
  });

  const total = Math.max(durationSec, cues.length ? cues[cues.length - 1].start + cues[cues.length - 1].dur : 0);
  if (total <= SPLIT_THRESHOLD || cues.length === 0) return [make(0, cues)];

  const groups: Cue[][] = [];
  let cur: Cue[] = [];
  let segStart = cues[0].start;

  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    cur.push(c);
    const len = c.start + c.dur - segStart;
    const next = cues[i + 1];
    const gap = next ? next.start - (c.start + c.dur) : 99;
    const boundary = endsSentence(c.text) || gap > 0.7;
    if ((len >= SEG_TARGET && boundary) || (len >= SEG_MIN && endsSentence(c.text) && len >= SEG_TARGET - 20) || len >= SEG_MAX) {
      groups.push(cur);
      cur = [];
      if (next) segStart = next.start;
    }
  }
  if (cur.length) {
    const len = cur[cur.length - 1].start + cur[cur.length - 1].dur - cur[0].start;
    if (groups.length && len < 75) groups[groups.length - 1].push(...cur);
    else groups.push(cur);
  }
  return groups.map((g, i) => make(i, g));
}

/** Dựng câu từ cue: tách theo dấu câu nếu có, nếu không thì gộp ~14–22 từ */
export function cuesToSentences(cues: Cue[]): Sentence[] {
  const hasPunct = cues.filter((c) => /[.!?]/.test(c.text)).length > cues.length * 0.15;
  const out: Sentence[] = [];
  let buf: string[] = [];
  let start = 0;
  let end = 0;
  const flush = () => {
    const text = buf.join(' ').replace(/\s+/g, ' ').trim();
    if (text) out.push({ text: capitalize(text), start, end });
    buf = [];
  };

  for (const c of cues) {
    const cueEnd = c.start + c.dur;
    if (!hasPunct) {
      if (!buf.length) start = c.start;
      buf.push(c.text);
      end = cueEnd;
      const words = buf.join(' ').split(/\s+/).length;
      if (words >= 14) flush();
      continue;
    }
    // Có dấu câu: tách cue thành các mảnh, nội suy thời gian theo độ dài ký tự
    const parts = c.text.match(/[^.!?…]+[.!?…]+["')\]]?|[^.!?…]+$/g) ?? [c.text];
    const totalLen = c.text.length || 1;
    let offset = 0;
    for (const p of parts) {
      const pStart = c.start + (offset / totalLen) * c.dur;
      offset += p.length;
      const pEnd = c.start + (offset / totalLen) * c.dur;
      if (!buf.length) start = pStart;
      buf.push(p.trim());
      end = pEnd;
      if (endsSentence(p)) flush();
    }
    if (buf.join(' ').split(/\s+/).length > 40) flush();
  }
  flush();
  return out;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Chọn 3–5 câu phù hợp để shadowing (8–20 từ, trải đều bài) */
export function pickShadowSentences(sentences: Sentence[], count = 4): number[] {
  const scored = sentences
    .map((s, i) => ({ i, w: s.text.split(/\s+/).length, d: s.end - s.start }))
    .filter((x) => x.w >= 7 && x.w <= 22 && x.d >= 2 && x.d <= 9);
  if (!scored.length) return sentences.slice(0, count).map((_, i) => i);
  const step = scored.length / count;
  const picked: number[] = [];
  for (let k = 0; k < count && k * step < scored.length; k++) picked.push(scored[Math.floor(k * step + step / 2)]?.i ?? scored[0].i);
  return Array.from(new Set(picked)).sort((a, b) => a - b);
}

/** Parse transcript dán thủ công: SRT, VTT, "0:12 text", hoặc văn bản trơn */
export function parseManualTranscript(raw: string, durationSec: number): Cue[] {
  const text = raw.replace(/\r/g, '').trim();
  if (!text) return [];
  const ts = (s: string) => {
    const p = s.replace(',', '.').split(':').map(Number);
    return p.reduce((acc, v) => acc * 60 + v, 0);
  };

  // SRT / VTT
  const blockRe = /(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*((\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})[^\n]*\n([\s\S]*?)(?=\n\s*\n|$)/g;
  const cues: Cue[] = [];
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(text))) {
    const startStr = m[0].split('-->')[0].trim();
    const s = ts(startStr);
    const e = ts(m[2]);
    const body = m[4].replace(/<[^>]+>/g, '').replace(/\n/g, ' ').trim();
    if (body) cues.push({ start: s, dur: Math.max(0.3, e - s), text: body });
  }
  if (cues.length) return cues;

  // Dòng có mốc thời gian "0:12 text" hoặc "[00:12] text" hoặc timestamp dòng riêng
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const tsRe = /^\[?((?:\d{1,2}:)?\d{1,2}:\d{2})\]?\s*(.*)$/;
  const timed: { start: number; text: string }[] = [];
  let pending: number | null = null;
  for (const l of lines) {
    const mm = l.match(tsRe);
    if (mm) {
      if (mm[2]) timed.push({ start: ts(mm[1]), text: mm[2] });
      else pending = ts(mm[1]);
    } else if (pending !== null) {
      timed.push({ start: pending, text: l });
      pending = null;
    } else if (timed.length) {
      timed[timed.length - 1].text += ' ' + l;
    }
  }
  if (timed.length >= 2) {
    return timed.map((t, i) => ({
      start: t.start,
      dur: Math.max(0.5, (timed[i + 1]?.start ?? t.start + 4) - t.start),
      text: t.text,
    }));
  }

  // Văn bản trơn: ước lượng thời gian theo số từ
  const sentences = text.replace(/\n+/g, ' ').match(/[^.!?]+[.!?]+["')]?|[^.!?]+$/g) ?? [text];
  const words = sentences.map((s) => s.trim().split(/\s+/).length);
  const totalWords = words.reduce((a, b) => a + b, 0) || 1;
  const total = durationSec > 0 ? durationSec : totalWords / 2.6;
  let t = 0;
  return sentences.map((s, i) => {
    const dur = (words[i] / totalWords) * total;
    const cue = { start: t, dur, text: s.trim() };
    t += dur;
    return cue;
  });
}

export const fmtTime = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};
