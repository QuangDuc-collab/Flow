import type { DayProgress, StepKey, StreakState } from '../types';
import { addDays, dateKey, diffDays, parseKey } from './date';

export const FREEZE_EVERY = 7;
export const MAX_FREEZES = 5;

export const STEP_ORDER: StepKey[] = ['review', 'learn', 'listen', 'shadow'];

export const STEP_META: Record<StepKey, { title: string; short: string; normal: number; emergency: number }> = {
  review: { title: 'Ôn từ cũ', short: 'SRS', normal: 240, emergency: 180 },
  learn: { title: 'Nạp từ mới', short: 'Từ mới', normal: 240, emergency: 0 },
  listen: { title: 'Nghe & Đọc đồng bộ', short: 'Nghe', normal: 420, emergency: 120 },
  shadow: { title: 'Shadowing nhại âm', short: 'Shadow', normal: 300, emergency: 0 },
};

export const stepsFor = (mode: DayProgress['mode']): StepKey[] =>
  mode === 'emergency' ? ['review', 'listen'] : STEP_ORDER;

export const stepDuration = (step: StepKey, mode: DayProgress['mode']) =>
  mode === 'emergency' ? STEP_META[step].emergency : STEP_META[step].normal;

export const totalDuration = (mode: DayProgress['mode']) =>
  stepsFor(mode).reduce((a, s) => a + stepDuration(s, mode), 0);

export function emptyDay(date: string, mode: DayProgress['mode'] = 'normal'): DayProgress {
  return {
    date,
    mode,
    steps: {
      review: { done: false, seconds: 0 },
      learn: { done: false, seconds: 0 },
      listen: { done: false, seconds: 0 },
      shadow: { done: false, seconds: 0 },
    },
    completed: false,
  };
}

/** Tiến độ 0..1 của ngày (theo thời gian học, mục xong tính đủ) */
export function dayProgress(day: DayProgress | undefined): number {
  if (!day) return 0;
  if (day.completed) return 1;
  const steps = stepsFor(day.mode);
  const total = totalDuration(day.mode);
  const done = steps.reduce((a, s) => {
    const dur = stepDuration(s, day.mode);
    return a + (day.steps[s].done ? dur : Math.min(dur, day.steps[s].seconds));
  }, 0);
  return Math.min(1, done / total);
}

export function nextStep(day: DayProgress | undefined): StepKey {
  if (!day) return 'review';
  return stepsFor(day.mode).find((s) => !day.steps[s].done) ?? 'review';
}

export const emptyStreak = (): StreakState => ({
  current: 0,
  best: 0,
  lastCompletedDate: null,
  freezes: 0,
  history: {},
  minutes: {},
});

/** Xử lý những ngày bị lỡ: dùng Streak Freeze nếu còn, nếu không thì đứt chuỗi */
export function reconcileStreak(s: StreakState, today = dateKey()): StreakState {
  if (!s.lastCompletedDate) return s;
  const gap = diffDays(s.lastCompletedDate, today);
  if (gap <= 1) return s;
  const next: StreakState = { ...s, history: { ...s.history } };
  let cursor = parseKey(s.lastCompletedDate);
  for (let i = 1; i < gap; i++) {
    cursor = addDays(cursor, 1);
    const k = dateKey(cursor);
    if (next.freezes > 0 && next.current > 0) {
      next.freezes -= 1;
      next.history[k] = 'freeze';
      next.lastCompletedDate = k;
    } else {
      next.current = 0;
      next.lastCompletedDate = null;
      break;
    }
  }
  return next;
}

export interface CompleteResult {
  streak: StreakState;
  increased: boolean;
  earnedFreeze: boolean;
}

export function completeToday(s0: StreakState, mode: DayProgress['mode'], today = dateKey()): CompleteResult {
  const s = reconcileStreak(s0, today);
  const already = s.history[today] === 'done' || s.history[today] === 'emergency';
  const history = { ...s.history };
  if (already) {
    if (mode === 'normal') history[today] = 'done';
    return { streak: { ...s, history }, increased: false, earnedFreeze: false };
  }
  const yesterday = dateKey(addDays(parseKey(today), -1));
  const current = s.lastCompletedDate === yesterday ? s.current + 1 : 1;
  history[today] = mode === 'emergency' ? 'emergency' : 'done';
  const earnedFreeze = current > 0 && current % FREEZE_EVERY === 0 && s.freezes < MAX_FREEZES;
  return {
    streak: {
      ...s,
      current,
      best: Math.max(s.best, current),
      lastCompletedDate: today,
      freezes: s.freezes + (earnedFreeze ? 1 : 0),
      history,
    },
    increased: true,
    earnedFreeze,
  };
}
