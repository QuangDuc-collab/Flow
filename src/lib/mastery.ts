/**
 * Hệ thống Cấp độ Tinh thông (CEFR / IELTS Mastery), Cột mốc Thành tựu,
 * và Phân tích Trọng âm – Nối âm (Prosody & Connected Speech) cho Shadowing.
 */
import type { Card, Lesson, StreakState } from '../types';

export interface RankTier {
  code: string;
  band: string;
  title: string;
  minXp: number;
}

export const RANKS: RankTier[] = [
  { code: 'B2.1', band: 'IELTS 6.0', title: 'Vững nền tảng', minXp: 0 },
  { code: 'B2.2', band: 'IELTS 6.5', title: 'Phản xạ tự nhiên', minXp: 350 },
  { code: 'C1.1', band: 'IELTS 7.0', title: 'Diễn đạt học thuật', minXp: 900 },
  { code: 'C1.2', band: 'IELTS 7.5', title: 'Sắc bén & Linh hoạt', minXp: 1800 },
  { code: 'C2.1', band: 'IELTS 8.0', title: 'Làm chủ ngôn ngữ', minXp: 3200 },
  { code: 'C2.2', band: 'IELTS 8.5+', title: 'Tiệm cận bản xứ', minXp: 5200 },
];

export interface MasterySummary {
  xp: number;
  current: RankTier;
  next: RankTier | null;
  progress: number; // 0..1 tới bậc tiếp theo
  xpToNext: number;
}

export function computeMastery(cards: Card[], streak: StreakState, arcadeBest = 0): MasterySummary {
  const totalMinutes = Object.values(streak.minutes).reduce((a, b) => a + b, 0);
  const completedDays = Object.values(streak.history).filter((m) => m === 'done' || m === 'emergency').length;
  const activeCards = cards.filter((c) => c.state !== 'new');
  const solidCards = cards.filter((c) => c.interval >= 7);
  const matureCards = cards.filter((c) => c.interval >= 21);

  const xp = Math.round(
    totalMinutes * 5 +
      completedDays * 35 +
      streak.best * 15 +
      activeCards.length * 8 +
      solidCards.length * 14 +
      matureCards.length * 25 +
      Math.min(400, arcadeBest * 2),
  );

  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].minXp) idx = i;
  }
  const current = RANKS[idx];
  const next = RANKS[idx + 1] ?? null;
  if (!next) {
    return { xp, current, next: null, progress: 1, xpToNext: 0 };
  }
  const span = next.minXp - current.minXp;
  const progress = Math.max(0, Math.min(1, (xp - current.minXp) / span));
  return { xp, current, next, progress, xpToNext: Math.max(0, next.minXp - xp) };
}

export interface Milestone {
  id: string;
  icon: string;
  title: string;
  desc: string;
  unlocked: boolean;
  progressText: string;
}

export function computeMilestones(cards: Card[], streak: StreakState, lessons: Lesson[], arcadeBest = 0): Milestone[] {
  const totalDays = Object.values(streak.history).filter((m) => m === 'done' || m === 'emergency').length;
  const totalMin = Math.round(Object.values(streak.minutes).reduce((a, b) => a + b, 0));
  const solid = cards.filter((c) => c.interval >= 7).length;
  const doneSegs = lessons.reduce((acc, l) => acc + l.segments.filter((s) => !!s.completedAt).length, 0);

  return [
    {
      id: 'first-flow',
      icon: 'bolt.fill',
      title: 'Khởi động Flow',
      desc: 'Hoàn thành phiên học đầu tiên',
      unlocked: totalDays >= 1,
      progressText: `${Math.min(1, totalDays)}/1 ngày`,
    },
    {
      id: 'orbit-7',
      icon: 'flame.fill',
      title: 'Quỹ đạo 7 ngày',
      desc: 'Đạt chuỗi 7 ngày liên tiếp',
      unlocked: streak.best >= 7,
      progressText: `${Math.min(7, streak.best)}/7 ngày`,
    },
    {
      id: 'lexicon-30',
      icon: 'brain.head.profile',
      title: 'Kho từ C1 vững chắc',
      desc: '30 từ có khoảng ôn ≥ 7 ngày',
      unlocked: solid >= 30,
      progressText: `${Math.min(30, solid)}/30 từ`,
    },
    {
      id: 'cinema-10',
      icon: 'play.tv.fill',
      title: '10 đoạn thực chiến',
      desc: 'Học trọn vẹn 10 đoạn video',
      unlocked: doneSegs >= 10,
      progressText: `${Math.min(10, doneSegs)}/10 đoạn`,
    },
    {
      id: 'deep-300',
      icon: 'clock.fill',
      title: '300 phút tập trung',
      desc: 'Tích luỹ 5 giờ luyện sâu',
      unlocked: totalMin >= 300,
      progressText: `${Math.min(300, totalMin)}/300p`,
    },
    {
      id: 'reflex-150',
      icon: 'gauge.with.needle.fill',
      title: 'Phản xạ tia chớp',
      desc: 'Đạt 150 điểm Phản xạ 60s',
      unlocked: arcadeBest >= 150,
      progressText: `${Math.min(150, arcadeBest)}/150đ`,
    },
  ];
}

const FUNCTION_WORDS = new Set([
  'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'by', 'from', 'as', 'into', 'about',
  'and', 'or', 'but', 'so', 'if', 'that', 'than', 'when', 'while', 'because',
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them', 'my', 'your', 'his', 'our', 'their',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did', 'have', 'has', 'had',
  'will', 'would', 'can', 'could', 'should', 'may', 'might', 'must', 'there', 'this', 'these', 'those',
]);

export interface ProsodyToken {
  word: string;
  stressed: boolean; // Từ mang nội dung (nhấn trọng âm câu)
  linksNext: boolean; // Nối phụ âm cuối sang nguyên âm đầu của từ kế tiếp (‿)
  pauseAfter: boolean; // Ngắt nhịp tự nhiên sau dấu phẩy / chấm phẩy / gạch ngang
}

/**
 * Gợi ý nhịp điệu & nối âm tiếng Anh tự nhiên (Prosody Map) cho mục Shadowing:
 * - Tô sáng Content Words (trọng âm câu), làm dịu Function Words (giảm âm / schwa)
 * - Đánh dấu nối âm phụ âm–nguyên âm `‿` giữa 2 từ liền nhau không có dấu ngắt
 */
export function analyzeProsody(sentence: string): ProsodyToken[] {
  const raw = sentence.trim().split(/\s+/).filter(Boolean);
  return raw.map((token, i) => {
    const clean = token.replace(/^[^a-zA-Z0-9']+|[^a-zA-Z0-9']+$/g, '');
    const lower = clean.toLowerCase();
    const pauseAfter = /[,;:—–-]$/.test(token) || token === '--';
    const isNeg = /n't$/i.test(lower) || lower === 'not' || lower === 'never' || lower === 'no';
    const stressed = isNeg || (clean.length > 0 && !FUNCTION_WORDS.has(lower));

    let linksNext = false;
    if (!pauseAfter && !/[.!?…"')\]—–-]$/.test(token) && i + 1 < raw.length) {
      const nextClean = raw[i + 1].replace(/^[^a-zA-Z]+/, '').toLowerCase();
      // Phụ âm cuối (trừ w, y, h) gặp nguyên âm đầu (a, e, i, o, u)
      const endsConsonant = /[bcdfgjklmnpqrstvxz]e?$/i.test(lower) && !/[aeiou]{2}e$/i.test(lower);
      const startsVowel = /^[aeiou]/i.test(nextClean);
      linksNext = endsConsonant && startsVowel;
    }
    return { word: token, stressed, linksNext, pauseAfter };
  });
}
