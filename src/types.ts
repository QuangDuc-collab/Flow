export interface Cue {
  start: number; // giây
  dur: number;
  text: string;
}

export interface Sentence {
  text: string;
  start: number;
  end: number;
}

export interface VocabItem {
  term: string; // từ / cụm từ dạng gốc
  surface?: string; // dạng xuất hiện trong câu (để tô nổi)
  ipa: string;
  pos: string; // từ loại
  meaningVi: string;
  note?: string; // ghi chú sắc thái B2–C1 / IELTS paraphrase / collocation
  example: string; // câu ví dụ ngắn (lấy từ transcript)
  sentenceIndex: number; // câu chứa từ trong transcript
  start?: number; // giây bắt đầu phát lại
  end?: number;
}

export interface Segment {
  index: number;
  start: number;
  end: number;
  cues: Cue[];
  processed: boolean;
  aiProcessed?: boolean;
  sentences: Sentence[];
  vocab: VocabItem[];
  shadow: number[]; // chỉ số câu dùng để shadowing
  completedAt?: string; // YYYY-MM-DD
}

export interface Lesson {
  id: string;
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
  createdAt: number;
  source: 'youtube' | 'manual' | 'sample';
  segments: Segment[];
  currentSegment: number;
}

export type CardState = 'new' | 'learning' | 'review';

export interface Card {
  id: string;
  term: string;
  surface?: string;
  ipa: string;
  pos: string;
  meaningVi: string;
  note?: string;
  example: string;
  lessonId?: string;
  videoId?: string;
  start?: number;
  end?: number;
  state: CardState;
  ease: number;
  interval: number; // ngày
  reps: number;
  lapses: number;
  due: number; // timestamp ms
  lastReview?: number;
  createdAt: number;
}

export type Grade = 1 | 2 | 3 | 4; // Quên / Khó / Tốt / Dễ

export type StepKey = 'review' | 'learn' | 'listen' | 'shadow';

export interface StepProgress {
  done: boolean;
  seconds: number;
}

export interface DayProgress {
  date: string; // YYYY-MM-DD
  mode: 'normal' | 'emergency';
  lessonId?: string;
  segmentIndex?: number;
  steps: Record<StepKey, StepProgress>;
  completed: boolean;
  completedAt?: number;
}

export type HistoryMark = 'done' | 'emergency' | 'freeze';

export interface StreakState {
  current: number;
  best: number;
  lastCompletedDate: string | null;
  freezes: number;
  history: Record<string, HistoryMark>;
  minutes: Record<string, number>;
}

export type Accent = 'en-GB' | 'en-US';

export interface Settings {
  geminiKey: string;
  geminiModel: string;
  accent: Accent;
  reminderEnabled: boolean;
  reminderHour: number;
  reminderMinute: number;
  saverHour: number;
  saverMinute: number;
  newWordsPerDay: number;
}
