import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Card, DayProgress, Grade, Lesson, Segment, Settings, StepKey, StreakState } from '../types';
import { sampleLessons, seedCards } from '../data/seed';
import { addDays, dateKey, startOfDay } from '../lib/date';
import { newCard, schedule } from '../lib/srs';
import { completeToday, emptyDay, emptyStreak, reconcileStreak, stepsFor } from '../lib/streak';

export const DEFAULT_SETTINGS: Settings = {
  geminiKey: '',
  geminiModel: 'gemini-2.5-flash',
  reminderEnabled: true,
  reminderHour: 21,
  reminderMinute: 30,
  saverHour: 23,
  saverMinute: 0,
  newWordsPerDay: 6,
};

interface State {
  hydrated: boolean;
  seeded: boolean;
  settings: Settings;
  lessons: Lesson[];
  activeLessonId: string | null;
  cards: Card[];
  streak: StreakState;
  days: Record<string, DayProgress>;

  init: () => void;
  updateSettings: (p: Partial<Settings>) => void;

  addLesson: (l: Lesson, makeActive?: boolean) => void;
  removeLesson: (id: string) => void;
  setActiveLesson: (id: string, segmentIndex?: number) => void;
  updateSegment: (lessonId: string, index: number, patch: Partial<Segment>) => void;

  addCard: (c: Card) => boolean;
  gradeCard: (id: string, grade: Grade) => Card | undefined;
  deleteCard: (id: string) => void;
  queueForReview: (c: Partial<Card> & { term: string; meaningVi: string }) => boolean;
  introduceLessonVocab: (lessonId: string, segIndex: number) => Card[];
  graduateNewCards: (ids: string[]) => void;

  ensureToday: () => DayProgress;
  startSession: (mode: DayProgress['mode']) => DayProgress;
  tickStep: (step: StepKey, seconds: number) => void;
  completeStep: (step: StepKey) => { dayCompleted: boolean; increased: boolean; earnedFreeze: boolean };
  resetAll: () => void;
}

const termKey = (t: string) => t.trim().toLowerCase();

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      hydrated: false,
      seeded: false,
      settings: DEFAULT_SETTINGS,
      lessons: [],
      activeLessonId: null,
      cards: [],
      streak: emptyStreak(),
      days: {},

      init: () => {
        const s = get();
        if (!s.seeded) {
          set({
            seeded: true,
            lessons: sampleLessons,
            activeLessonId: sampleLessons[0]?.id ?? null,
            cards: seedCards(),
          });
        }
        // Dọn dữ liệu ngày cũ (giữ ~1 năm)
        const cutoff = dateKey(addDays(new Date(), -400));
        const days = Object.fromEntries(Object.entries(get().days).filter(([k]) => k >= cutoff));
        set({ streak: reconcileStreak(get().streak), days });
      },

      updateSettings: (p) => set({ settings: { ...get().settings, ...p } }),

      addLesson: (l, makeActive = true) =>
        set({ lessons: [l, ...get().lessons.filter((x) => x.id !== l.id)], activeLessonId: makeActive ? l.id : get().activeLessonId }),

      removeLesson: (id) => {
        const lessons = get().lessons.filter((l) => l.id !== id);
        set({ lessons, activeLessonId: get().activeLessonId === id ? lessons[0]?.id ?? null : get().activeLessonId });
      },

      setActiveLesson: (id, segmentIndex) => {
        set({
          activeLessonId: id,
          lessons: get().lessons.map((l) => (l.id === id && segmentIndex !== undefined ? { ...l, currentSegment: segmentIndex } : l)),
        });
        // Nếu hôm nay chưa bắt đầu bước có dùng bài học thì cập nhật bài cho hôm nay
        const today = get().days[dateKey()];
        if (today && !today.completed && !today.steps.learn.done && !today.steps.listen.done) {
          set({ days: { ...get().days, [today.date]: { ...today, lessonId: undefined, segmentIndex: undefined } } });
        }
      },

      updateSegment: (lessonId, index, patch) =>
        set({
          lessons: get().lessons.map((l) =>
            l.id !== lessonId ? l : { ...l, segments: l.segments.map((s) => (s.index === index ? { ...s, ...patch } : s)) },
          ),
        }),

      addCard: (c) => {
        if (get().cards.some((x) => termKey(x.term) === termKey(c.term))) return false;
        set({ cards: [c, ...get().cards] });
        return true;
      },

      gradeCard: (id, grade) => {
        let updated: Card | undefined;
        set({
          cards: get().cards.map((c) => {
            if (c.id !== id) return c;
            updated = schedule(c, grade);
            return updated;
          }),
        });
        return updated;
      },

      deleteCard: (id) => set({ cards: get().cards.filter((c) => c.id !== id) }),

      queueForReview: (v) => {
        const tomorrow = startOfDay(addDays(new Date(), 1));
        tomorrow.setHours(4);
        const card = newCard(v, { ...v, state: 'review', reps: 0, interval: 0, due: tomorrow.getTime() } as Partial<Card>);
        return get().addCard(card);
      },

      introduceLessonVocab: (lessonId, segIndex) => {
        const lesson = get().lessons.find((l) => l.id === lessonId);
        const seg = lesson?.segments[segIndex];
        if (!lesson || !seg) return [];
        const existing = new Map(get().cards.map((c) => [termKey(c.term), c]));
        const result: Card[] = [];
        const toAdd: Card[] = [];
        for (const v of seg.vocab) {
          const ex = existing.get(termKey(v.term));
          if (ex) {
            result.push(ex);
            continue;
          }
          const c = newCard(v, { surface: v.surface, lessonId, videoId: lesson.videoId });
          toAdd.push(c);
          result.push(c);
        }
        if (toAdd.length) set({ cards: [...toAdd, ...get().cards] });
        return result;
      },

      graduateNewCards: (ids) =>
        set({ cards: get().cards.map((c) => (ids.includes(c.id) && c.state === 'new' ? schedule(c, 3) : c)) }),

      ensureToday: () => {
        const k = dateKey();
        const existing = get().days[k];
        if (existing) return existing;
        const day = emptyDay(k);
        set({ days: { ...get().days, [k]: day } });
        return day;
      },

      startSession: (mode) => {
        let day = get().ensureToday();
        if (day.completed && mode === 'normal' && day.mode === 'emergency') {
          day = { ...day, mode: 'normal', completed: false };
        } else if (!day.completed && day.mode !== mode) {
          day = { ...day, mode };
        }
        if (!day.lessonId) {
          const lesson = get().lessons.find((l) => l.id === get().activeLessonId) ?? get().lessons[0];
          if (lesson) day = { ...day, lessonId: lesson.id, segmentIndex: Math.min(lesson.currentSegment, lesson.segments.length - 1) };
        }
        set({ days: { ...get().days, [day.date]: day } });
        return day;
      },

      tickStep: (step, seconds) => {
        const k = dateKey();
        const day = get().days[k] ?? emptyDay(k);
        const st = day.steps[step];
        set({
          days: { ...get().days, [k]: { ...day, steps: { ...day.steps, [step]: { ...st, seconds: st.seconds + seconds } } } },
          streak: { ...get().streak, minutes: { ...get().streak.minutes, [k]: (get().streak.minutes[k] ?? 0) + seconds / 60 } },
        });
      },

      completeStep: (step) => {
        const k = dateKey();
        let day = get().days[k] ?? emptyDay(k);
        day = { ...day, steps: { ...day.steps, [step]: { ...day.steps[step], done: true } } };
        const allDone = stepsFor(day.mode).every((s) => day.steps[s].done);
        let increased = false;
        let earnedFreeze = false;
        const patch: Partial<State> = {};
        if (allDone && !day.completed) {
          day = { ...day, completed: true, completedAt: Date.now() };
          const r = completeToday(get().streak, day.mode, k);
          patch.streak = r.streak;
          increased = r.increased;
          earnedFreeze = r.earnedFreeze;
          // Đánh dấu đoạn video đã học & chuyển sang đoạn kế tiếp cho ngày mai
          if (day.mode === 'normal' && day.lessonId !== undefined && day.segmentIndex !== undefined) {
            const segIdx = day.segmentIndex;
            patch.lessons = get().lessons.map((l) =>
              l.id !== day.lessonId
                ? l
                : {
                    ...l,
                    currentSegment: Math.min(Math.max(l.currentSegment, segIdx + 1), l.segments.length - 1),
                    segments: l.segments.map((s) => (s.index === segIdx ? { ...s, completedAt: k } : s)),
                  },
            );
          }
        }
        set({ ...patch, days: { ...get().days, [k]: day } });
        return { dayCompleted: allDone, increased, earnedFreeze };
      },

      resetAll: () =>
        set({
          seeded: false,
          lessons: [],
          activeLessonId: null,
          cards: [],
          streak: emptyStreak(),
          days: {},
        }),
    }),
    {
      name: 'flow20-store-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ hydrated, ...rest }) =>
        Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function')) as any,
      onRehydrateStorage: () => () => {
        useStore.getState().init();
        useStore.setState({ hydrated: true });
      },
    },
  ),
);

/** Helpers đọc dữ liệu */
export const selectToday = (s: State) => s.days[dateKey()];
export const selectActiveLesson = (s: State) => s.lessons.find((l) => l.id === s.activeLessonId) ?? null;
