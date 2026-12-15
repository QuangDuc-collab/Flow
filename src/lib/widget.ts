/**
 * Đẩy dữ liệu sang Widget iOS qua App Group (UserDefaults dùng chung).
 * Widget SwiftUI đọc khoá "flow20" (chuỗi JSON).
 */
import { Platform } from 'react-native';
import type { Card, DayProgress, StreakState } from '../types';
import { dateKey } from './date';
import { dueCards } from './srs';
import { dayProgress, nextStep, stepsFor, STEP_META, STEP_ORDER } from './streak';

export const APP_GROUP = 'group.com.flow20.app';

let storage: { set: (k: string, v: string) => void } | null = null;
let reload: (() => void) | null = null;
try {
  if (Platform.OS === 'ios') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ExtensionStorage } = require('@bacons/apple-targets');
    storage = new ExtensionStorage(APP_GROUP);
    reload = () => ExtensionStorage.reloadWidget();
  }
} catch {
  storage = null;
}

export interface WidgetPayload {
  date: string;
  streak: number;
  freezes: number;
  progress: number;
  minutes: number;
  mode: 'normal' | 'emergency';
  steps: { key: string; title: string; done: boolean; active: boolean }[];
  nextStep: string;
  words: { term: string; meaning: string; ipa: string }[];
  updatedAt: number;
}

let lastJson = '';

const WIDGET_STEP_TITLE: Record<string, string> = {
  review: 'Ôn từ cũ',
  learn: 'Nạp từ mới',
  listen: 'Nghe & Đọc',
  shadow: 'Shadowing',
};

export function syncWidget(day: DayProgress | undefined, streak: StreakState, cards: Card[]) {
  if (!storage) return;
  const mode = day?.mode ?? 'normal';
  const enabled = stepsFor(mode);
  const next = nextStep(day);
  let pool = dueCards(cards);
  if (pool.length < 3) {
    pool = [...pool, ...cards.filter((c) => c.state !== 'new').sort((a, b) => a.due - b.due).slice(0, 8)];
  }
  if (pool.length === 0) {
    pool = cards.slice(0, 8);
  }
  const words = Array.from(new Map(pool.map((c) => [c.id, c])).values())
    .slice(0, 12)
    .map((c) => ({ term: c.term, meaning: c.meaningVi, ipa: c.ipa }));

  const payload: WidgetPayload = {
    date: dateKey(),
    streak: streak.current,
    freezes: streak.freezes,
    progress: dayProgress(day),
    minutes: Math.round(streak.minutes[dateKey()] ?? 0),
    mode,
    steps: STEP_ORDER.filter((s) => enabled.includes(s)).map((s) => ({
      key: s,
      title: WIDGET_STEP_TITLE[s] ?? STEP_META[s].title,
      done: !!day?.steps[s].done,
      active: !day?.completed && s === next,
    })),
    nextStep: next,
    words,
    updatedAt: Date.now(),
  };
  const json = JSON.stringify({ ...payload, updatedAt: 0 });
  if (json === lastJson) return;
  lastJson = json;
  try {
    storage.set('flow20', JSON.stringify(payload));
    reload?.();
  } catch {
    /* widget không khả dụng (ví dụ sideload không có App Group) */
  }
}
