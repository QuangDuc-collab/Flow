/**
 * Lặp lại ngắt quãng (biến thể SM-2 kiểu Anki) với 4 mức chấm:
 * 1 Quên · 2 Khó · 3 Tốt · 4 Dễ
 */
import type { Card, Grade, VocabItem } from '../types';
import { addDays, endOfDay, startOfDay, uid } from './date';

const MIN_EASE = 1.3;

/** Thẻ đến hạn được xếp vào buổi sáng của ngày đó */
const dueOn = (days: number, now: Date) => {
  const d = startOfDay(addDays(now, days));
  d.setHours(4);
  return d.getTime();
};

export function schedule(card: Card, grade: Grade, now = new Date()): Card {
  let { ease, interval, reps, lapses, state } = card;
  let due: number;

  if (grade === 1) {
    lapses += state === 'review' ? 1 : 0;
    ease = Math.max(MIN_EASE, ease - 0.2);
    interval = 0;
    reps = 0;
    state = 'learning';
    due = now.getTime() + 60_000; // xuất hiện lại trong buổi học
  } else if (grade === 2) {
    ease = Math.max(MIN_EASE, ease - 0.15);
    interval = reps === 0 ? 1 : Math.max(1, Math.round(interval * 1.2));
    reps += 1;
    state = 'review';
    due = dueOn(interval, now);
  } else if (grade === 3) {
    interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(interval + 1, Math.round(interval * ease));
    reps += 1;
    state = 'review';
    due = dueOn(interval, now);
  } else {
    ease = ease + 0.15;
    interval = reps === 0 ? 4 : Math.max(interval + 2, Math.round(interval * ease * 1.3));
    reps += 1;
    state = 'review';
    due = dueOn(interval, now);
  }
  return { ...card, ease, interval, reps, lapses, state, due, lastReview: now.getTime() };
}

/** Nhãn khoảng ôn kế tiếp cho từng nút */
export function previewLabel(card: Card, grade: Grade): string {
  if (grade === 1) return '<1p';
  const next = schedule(card, grade);
  const d = next.interval;
  if (d < 30) return `${d}n`;
  if (d < 365) return `${Math.round(d / 30)}th`;
  return `${(d / 365).toFixed(1)}y`;
}

export const isDue = (c: Card, now = new Date()) => c.state !== 'new' && c.due <= endOfDay(now).getTime();

export function dueCards(cards: Card[], now = new Date()): Card[] {
  return cards.filter((c) => isDue(c, now)).sort((a, b) => a.due - b.due);
}

export function newCard(v: Partial<VocabItem> & { term: string; meaningVi: string }, extra: Partial<Card> = {}): Card {
  return {
    id: uid(),
    term: v.term,
    ipa: v.ipa ?? '',
    pos: v.pos ?? '',
    meaningVi: v.meaningVi,
    note: v.note,
    example: v.example ?? '',
    start: v.start,
    end: v.end,
    state: 'new',
    ease: 2.5,
    interval: 0,
    reps: 0,
    lapses: 0,
    due: Date.now(),
    createdAt: Date.now(),
    ...extra,
  };
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Tìm vị trí khớp theo đúng ranh giới từ (tránh cắt giữa từ dài như "act" trong "actually") */
export function findTermRange(text: string, phrase: string): [number, number] | null {
  const p = phrase.trim();
  if (!p) return null;
  const left = /^\w/.test(p) ? '\\b' : '';
  const right = /\w$/.test(p) ? '\\b' : '';
  const re = new RegExp(`${left}${escRe(p)}${right}`, 'i');
  const m = re.exec(text);
  return m ? [m.index, m.index + m[0].length] : null;
}

/** Tạo câu khuyết từ: thay từ/cụm từ (hoặc dạng biến thể) bằng _____ */
export function cloze(example: string, term: string, surface?: string): string | null {
  const candidates = [surface, term].filter(Boolean) as string[];
  for (const t of candidates) {
    const r = findTermRange(example, t);
    if (r) return example.slice(0, r[0]) + '_____' + example.slice(r[1]);
  }
  // Thử khớp theo gốc từ (bỏ đuôi -s/-ed/-ing) cho từ đơn
  const words = term
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => !['something', 'someone', 'somebody', 'sb', 'sth', 'a', 'an', 'the', 'be', 'oneself'].includes(w));
  if (words.length === 1 && words[0].length > 3) {
    const stem = words[0].replace(/(e|ed|es|s|ing)$/, '');
    const re = new RegExp(`\\b${escRe(stem)}[a-z]*\\b`, 'i');
    if (re.test(example)) return example.replace(re, '_____');
  }
  return null;
}

const normSpell = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\b(something|someone|somebody|sth|sb)\b/g, '')
    .replace(/[^a-z0-9'\s-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Kiểm tra chính tả cho chế độ Active Typing (chấp nhận cả dạng gốc lẫn dạng trong câu ví dụ) */
export function checkSpelling(input: string, card: Pick<Card, 'term' | 'surface'>): { exact: boolean; close: boolean; target: string } {
  const user = normSpell(input);
  if (!user) return { exact: false, close: false, target: card.term };
  const targets = [card.term, card.surface].filter(Boolean) as string[];
  for (const t of targets) {
    const nt = normSpell(t);
    const rawT = t.toLowerCase().replace(/\s+/g, ' ').trim();
    if (user === nt || user === rawT) return { exact: true, close: true, target: t };
  }
  const primary = normSpell(card.term);
  const dist = levenshtein(user, primary);
  return { exact: false, close: primary.length >= 5 && dist <= 1, target: card.term };
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}
