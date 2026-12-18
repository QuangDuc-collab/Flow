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
  accent: 'en-GB',
  reminderEnabled: true,
  reminderHour: 21,
  reminderMinute: 30,
  saverHour: 23,
  saverMinute: 0,
  newWordsPerDay: 6,
};

export interface BackupPayload {
  version: 1;
  exportedAt: number;
  lessons: Lesson[];
  activeLessonId: string | null;
  cards: Card[];
  streak: StreakState;
  days: Record<string, DayProgress>;
  arcadeBest?: number;
}

interface State {
  hydrated: boolean;
  seeded: boolean;
  settings: Settings;
  lessons: Lesson[];
  activeLessonId: string | null;
  cards: Card[];
  streak: StreakState;
  days: Record<string, DayProgress>;
  arcadeBest: number;

  init: () => void;
  updateSettings: (p: Partial<Settings>) => void;
  updateArcadeBest: (score: number) => boolean;

  addLesson: (l: Lesson, makeActive?: boolean) => void;
  removeLesson: (id: string) => void;
  setActiveLesson: (id: string, segmentIndex?: number) => void;
  updateSegment: (lessonId: string, index: number, patch: Partial<Segment>) => void;

  addCard: (c: Card) => boolean;
  gradeCard: (id: string, grade: Grade) => Card | undefined;
  restoreCard: (snapshot: Card) => void;
  deleteCard: (id: string) => void;
  queueForReview: (c: Partial<Card> & { term: string; meaningVi: string }) => boolean;
  introduceLessonVocab: (lessonId: string, segIndex: number) => Card[];
  graduateNewCards: (ids: string[], weakTerms?: string[]) => void;

  ensureToday: () => DayProgress;
  startSession: (mode: DayProgress['mode']) => DayProgress;
  advanceExtraSegment: () => boolean;
  tickStep: (step: StepKey, seconds: number) => void;
  completeStep: (step: StepKey) => { dayCompleted: boolean; increased: boolean; earnedFreeze: boolean };
  exportBackup: () => string;
  importBackup: (raw: string) => { cards: number; lessons: number };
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
      arcadeBest: 0,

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
        // Bảo đảm settings cũ được bổ sung field mới (như accent)
        const mergedSettings = { ...DEFAULT_SETTINGS, ...get().settings };
        const cutoff = dateKey(addDays(new Date(), -400));
        const days = Object.fromEntries(Object.entries(get().days).filter(([k]) => k >= cutoff));
        set({ settings: mergedSettings, streak: reconcileStreak(get().streak), days });
      },

      updateSettings: (p) => set({ settings: { ...get().settings, ...p } }),

      updateArcadeBest: (score) => {
        if (score > (get().arcadeBest ?? 0)) {
          set({ arcadeBest: score });
          return true;
        }
        return false;
      },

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

      restoreCard: (snapshot) =>
        set({
          cards: get().cards.map((c) => (c.id === snapshot.id ? snapshot : c)),
        }),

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
          const c = newCard(v, { surface: v.surface, note: v.note, lessonId, videoId: lesson.videoId });
          toAdd.push(c);
          result.push(c);
        }
        if (toAdd.length) set({ cards: [...toAdd, ...get().cards] });
        return result;
      },

      graduateNewCards: (ids, weakTerms = []) => {
        const weakSet = new Set(weakTerms.map(termKey));
        set({
          cards: get().cards.map((c) => {
            if (!ids.includes(c.id)) return c;
            const isWeak = weakSet.has(termKey(c.term));
            if (c.state === 'new') return schedule(c, isWeak ? 2 : 3);
            if (isWeak) return schedule(c, 2);
            return c;
          }),
        });
      },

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
        if (!day.lessonId || !get().lessons.some((l) => l.id === day.lessonId)) {
          const lesson = get().lessons.find((l) => l.id === get().activeLessonId) ?? get().lessons[0];
          if (lesson) {
            const nextUnfinished = lesson.segments.findIndex((s) => !s.completedAt);
            const segIdx = nextUnfinished >= 0 ? Math.max(lesson.currentSegment, 0) : Math.min(lesson.currentSegment, lesson.segments.length - 1);
            day = { ...day, lessonId: lesson.id, segmentIndex: Math.min(segIdx, lesson.segments.length - 1) };
          }
        }
        set({ days: { ...get().days, [day.date]: day } });
        return day;
      },

      /** Cho phép học thêm đoạn video kế tiếp ngay trong cùng 1 ngày */
      advanceExtraSegment: () => {
        const k = dateKey();
        const day = get().days[k];
        const lessons = get().lessons;
        const curLesson = lessons.find((l) => l.id === (day?.lessonId ?? get().activeLessonId)) ?? lessons[0];
        if (!curLesson) return false;
        const curIdx = day?.segmentIndex ?? curLesson.currentSegment;
        if (curIdx + 1 < curLesson.segments.length) {
          const nextIdx = curIdx + 1;
          set({
            activeLessonId: curLesson.id,
            lessons: lessons.map((l) => (l.id === curLesson.id ? { ...l, currentSegment: nextIdx } : l)),
            days: day
              ? {
                  ...get().days,
                  [k]: {
                    ...day,
                    lessonId: curLesson.id,
                    segmentIndex: nextIdx,
                    steps: {
                      ...day.steps,
                      learn: { ...day.steps.learn, done: false },
                      listen: { ...day.steps.listen, done: false },
                      shadow: { ...day.steps.shadow, done: false },
                    },
                  },
                }
              : get().days,
          });
          return true;
        }
        // Chuyển sang bài học chưa xong tiếp theo trong thư viện
        const nextLesson = lessons.find((l) => l.id !== curLesson.id && l.segments.some((s) => !s.completedAt));
        if (!nextLesson) return false;
        const nextIdx = Math.max(0, nextLesson.segments.findIndex((s) => !s.completedAt));
        set({
          activeLessonId: nextLesson.id,
          lessons: lessons.map((l) => (l.id === nextLesson.id ? { ...l, currentSegment: nextIdx } : l)),
          days: day
            ? {
                ...get().days,
                [k]: {
                  ...day,
                  lessonId: nextLesson.id,
                  segmentIndex: nextIdx,
                  steps: {
                    ...day.steps,
                    learn: { ...day.steps.learn, done: false },
                    listen: { ...day.steps.listen, done: false },
                    shadow: { ...day.steps.shadow, done: false },
                  },
                },
              }
            : get().days,
        });
        return true;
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

        // Đánh dấu đoạn video đã học khi hoàn thành toàn bộ các mục
        if (allDone && day.mode === 'normal' && day.lessonId !== undefined && day.segmentIndex !== undefined) {
          const segIdx = day.segmentIndex;
          const updatedLessons = get().lessons.map((l) => {
            if (l.id !== day.lessonId) return l;
            const segments = l.segments.map((s) => (s.index === segIdx ? { ...s, completedAt: s.completedAt ?? k } : s));
            const nextUnfinished = segments.findIndex((s, idx) => idx > segIdx && !s.completedAt);
            const fallbackUnfinished = segments.findIndex((s) => !s.completedAt);
            const nextCur = nextUnfinished >= 0 ? nextUnfinished : fallbackUnfinished >= 0 ? fallbackUnfinished : segments.length - 1;
            return { ...l, currentSegment: nextCur, segments };
          });
          patch.lessons = updatedLessons;

          // Nếu bài hiện tại đã học hết toàn bộ các đoạn, tự chọn bài kế tiếp chưa học xong cho ngày mai
          const finishedLesson = updatedLessons.find((l) => l.id === day.lessonId);
          if (finishedLesson && finishedLesson.segments.every((s) => !!s.completedAt)) {
            const another = updatedLessons.find((l) => l.id !== day.lessonId && l.segments.some((s) => !s.completedAt));
            if (another) patch.activeLessonId = another.id;
          }
        }

        if (allDone && !day.completed) {
          day = { ...day, completed: true, completedAt: Date.now() };
          const r = completeToday(get().streak, day.mode, k);
          patch.streak = r.streak;
          increased = r.increased;
          earnedFreeze = r.earnedFreeze;
        }
        set({ ...patch, days: { ...get().days, [k]: day } });
        return { dayCompleted: allDone, increased, earnedFreeze };
      },

      exportBackup: () => {
        const s = get();
        const payload: BackupPayload = {
          version: 1,
          exportedAt: Date.now(),
          lessons: s.lessons,
          activeLessonId: s.activeLessonId,
          cards: s.cards,
          streak: s.streak,
          days: s.days,
          arcadeBest: s.arcadeBest,
        };
        return JSON.stringify(payload);
      },

      importBackup: (raw) => {
        const parsed = JSON.parse(raw.trim()) as Partial<BackupPayload>;
        if (!Array.isArray(parsed.cards) || !Array.isArray(parsed.lessons)) {
          throw new Error('Dữ liệu sao lưu không đúng định dạng Flow20.');
        }
        set({
          seeded: true,
          lessons: parsed.lessons,
          activeLessonId: parsed.activeLessonId ?? parsed.lessons[0]?.id ?? null,
          cards: parsed.cards,
          streak: parsed.streak ? reconcileStreak(parsed.streak) : get().streak,
          days: parsed.days ?? get().days,
          arcadeBest: typeof parsed.arcadeBest === 'number' ? parsed.arcadeBest : get().arcadeBest,
        });
        return { cards: parsed.cards.length, lessons: parsed.lessons.length };
      },

      resetAll: () =>
        set({
          seeded: false,
          lessons: [],
          activeLessonId: null,
          cards: [],
          streak: emptyStreak(),
          days: {},
          arcadeBest: 0,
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
