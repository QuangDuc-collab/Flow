import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useStore } from '../store/useStore';
import { YouTubePlayer, PlayerEvent, PlayerHandle } from '../components/YouTubePlayer';
import { Button, Icon, Pill, Ring } from '../components/ui';
import { C, T } from '../theme';
import { dateKey, fmtClock } from '../lib/date';
import { nextStep, STEP_META, stepDuration, stepsFor } from '../lib/streak';
import { ensureSegmentProcessed } from '../lib/lessons';
import { stopSpeaking } from '../lib/speech';
import { ReviewStep } from '../steps/ReviewStep';
import { LearnStep } from '../steps/LearnStep';
import { ListenStep } from '../steps/ListenStep';
import { ShadowStep } from '../steps/ShadowStep';
import type { DayProgress, StepKey } from '../types';
import type { StepProps } from '../steps/types';

const STEP_COMPONENT: Record<StepKey, React.ComponentType<StepProps>> = {
  review: ReviewStep,
  learn: LearnStep,
  listen: ListenStep,
  shadow: ShadowStep,
};

export default function Session() {
  const params = useLocalSearchParams<{ mode?: string; step?: string }>();
  const insets = useSafeAreaInsets();
  const mode: DayProgress['mode'] = params.mode === 'emergency' ? 'emergency' : 'normal';

  const startSession = useStore((s) => s.startSession);
  const advanceExtra = useStore((s) => s.advanceExtraSegment);
  const tickStep = useStore((s) => s.tickStep);
  const completeStep = useStore((s) => s.completeStep);
  const day = useStore((s) => s.days[dateKey()]);
  const lessons = useStore((s) => s.lessons);

  const [step, setStep] = useState<StepKey | null>(null);
  const [preparing, setPreparing] = useState(true);
  const [warning, setWarning] = useState('');
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [lastEvent, setLastEvent] = useState<{ type: PlayerEvent; n: number } | null>(null);
  const [playerVisible, setPlayerVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const [finished, setFinished] = useState<null | { increased: boolean; earnedFreeze: boolean }>(null);
  const player = useRef<PlayerHandle>(null);
  const pending = useRef(0);
  const [, setTick] = useState(0);
  const warnedTimeUp = useRef<string>('');

  const prepareCurrentSegment = useCallback(async (lessonId?: string, segIdx?: number) => {
    setPreparing(true);
    setWarning('');
    if (lessonId !== undefined && segIdx !== undefined) {
      const r = await ensureSegmentProcessed(lessonId, segIdx);
      if (r.warning) setWarning(r.warning);
    }
    setPreparing(false);
  }, []);

  // Khởi tạo & phản hồi deep link từ Widget / Notification
  useEffect(() => {
    const d = startSession(mode);
    const enabled = stepsFor(d.mode);
    const requested = params.step as StepKey | undefined;
    setStep(requested && enabled.includes(requested) ? requested : nextStep(d));
    prepareCurrentSegment(d.lessonId, d.segmentIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.mode, params.step]);

  const lesson = lessons.find((l) => l.id === day?.lessonId) ?? null;
  const segment = lesson && day?.segmentIndex !== undefined ? lesson.segments[day.segmentIndex] ?? null : null;
  const curMode = day?.mode ?? mode;
  const steps = stepsFor(curMode);

  // Đồng hồ: cộng dồn thời gian, ghi vào store mỗi 10 giây
  const flush = useCallback(() => {
    if (step && pending.current > 0) {
      tickStep(step, pending.current);
      pending.current = 0;
    }
  }, [step, tickStep]);

  useEffect(() => {
    if (!step || preparing || paused || finished) return;
    const t = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      pending.current += 1;
      if (pending.current >= 10) flush();
      setTick((x) => x + 1);
    }, 1000);
    return () => {
      clearInterval(t);
      flush();
    };
  }, [step, preparing, paused, finished, flush]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => st !== 'active' && flush());
    return () => sub.remove();
  }, [flush]);

  // Khi bấm Tạm dừng đồng hồ → tạm dừng luôn video & giọng đọc
  useEffect(() => {
    if (paused) {
      player.current?.stopLoop();
      player.current?.pause();
      stopSpeaking();
    }
  }, [paused]);

  const spent = step && day ? day.steps[step].seconds + pending.current : 0;
  const dur = step ? stepDuration(step, curMode) : 0;
  const remaining = Math.max(0, dur - spent);
  const timeUp = !!step && remaining <= 0;

  useEffect(() => {
    if (timeUp && step && warnedTimeUp.current !== step) {
      warnedTimeUp.current = step;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    }
  }, [timeUp, step]);

  // Hiện player cho mục Nghe & Shadowing; mục Từ mới chỉ hiện khi bấm phát
  useEffect(() => {
    setPlayerVisible(step === 'listen' || step === 'shadow');
    if (step === 'review') player.current?.pause();
    stopSpeaking();
  }, [step]);

  const onDone = () => {
    if (!step) return;
    flush();
    player.current?.stopLoop();
    stopSpeaking();
    const wasAlreadyCompleted = !!day?.completed;
    const r = completeStep(step);
    const d = useStore.getState().days[dateKey()];
    const enabled = stepsFor(d.mode);

    if (r.dayCompleted && !wasAlreadyCompleted) {
      player.current?.pause();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}), 180);
      setFinished({ increased: r.increased, earnedFreeze: r.earnedFreeze });
      return;
    }

    // Nếu còn mục chưa xong thì sang mục đó; nếu đang học thêm (cả 4 mục đều done) thì đi tuần tự
    const undone = enabled.find((k) => !d.steps[k].done);
    if (undone) {
      setStep(undone);
      return;
    }
    const idx = enabled.indexOf(step);
    if (idx >= 0 && idx + 1 < enabled.length) {
      setStep(enabled[idx + 1]);
    } else {
      player.current?.pause();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setFinished({ increased: r.increased, earnedFreeze: r.earnedFreeze });
    }
  };

  const switchStep = (k: StepKey) => {
    flush();
    player.current?.stopLoop();
    stopSpeaking();
    setStep(k);
  };

  const close = () => {
    flush();
    player.current?.stopLoop();
    player.current?.pause();
    stopSpeaking();
    router.canGoBack() ? router.back() : router.replace('/');
  };

  const startNextSegmentNow = () => {
    setFinished(null);
    if (!advanceExtra()) {
      Alert.alert('Đã hoàn thành toàn bộ đoạn có sẵn', 'Hãy dán thêm video YouTube mới ở Trang chủ.', [
        { text: 'Về trang chủ', onPress: () => router.replace('/') },
      ]);
      return;
    }
    const d = useStore.getState().days[dateKey()];
    setStep('learn');
    prepareCurrentSegment(d?.lessonId, d?.segmentIndex);
  };

  if (!step) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  const StepView = STEP_COMPONENT[step];
  const needsLesson = step !== 'review';
  const selfScroll = step === 'listen' || step === 'shadow';

  const stepProps: StepProps = {
    lesson,
    segment,
    player,
    time,
    playing,
    lastEvent,
    mode: curMode,
    timeUp,
    onDone,
    showPlayer: setPlayerVisible,
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      {/* Thanh trên: đóng · các mục · đồng hồ */}
      <View style={s.top}>
        <Pressable onPress={close} hitSlop={10} style={s.close}>
          <Icon name="xmark" size={14} color={C.textDim} />
        </Pressable>
        <View style={s.segments}>
          {steps.map((k) => {
            const st = day?.steps[k];
            return (
              <Pressable key={k} onPress={() => switchStep(k)} style={{ flex: 1, paddingVertical: 8 }} hitSlop={4}>
                <View style={[s.seg, st?.done && { backgroundColor: C.green }, k === step && { backgroundColor: C.blue }]} />
              </Pressable>
            );
          })}
        </View>
        <Pressable onPress={() => setPaused((p) => !p)} style={[s.timer, timeUp && { borderColor: C.green }]}>
          <Icon name={paused ? 'play.fill' : 'pause.fill'} size={10} color={timeUp ? C.green : C.textDim} />
          <Text style={[T.mono, { fontSize: 15, color: timeUp ? C.green : remaining <= 30 ? C.amber : C.text }]}>{fmtClock(remaining)}</Text>
        </Pressable>
      </View>
      <View style={s.titleRow}>
        <Text style={T.label}>
          Mục {steps.indexOf(step) + 1}/{steps.length}
          {curMode === 'emergency' ? ' · khẩn cấp' : ''}
        </Text>
        <Text style={[T.h2, { marginTop: 2 }]}>{STEP_META[step].title}</Text>
      </View>

      {/* Trình phát YouTube dùng chung cho các mục */}
      {lesson ? (
        <View style={playerVisible && needsLesson ? s.playerOn : s.playerOff} pointerEvents={playerVisible ? 'auto' : 'none'}>
          <YouTubePlayer
            ref={player}
            videoId={lesson.videoId}
            start={segment?.start ?? 0}
            onTime={setTime}
            onEvent={(e) => {
              if (e === 'playing') setPlaying(true);
              if (e === 'paused' || e === 'ended' || e === 'clipEnd' || e === 'loopPause') setPlaying(false);
              setLastEvent((p) => ({ type: e, n: (p?.n ?? 0) + 1 }));
            }}
          />
        </View>
      ) : null}

      {warning && needsLesson ? (
        <Pressable onPress={() => setWarning('')} style={s.warn}>
          <Icon name="info.circle" size={13} color={C.amber} />
          <Text style={[T.small, { color: C.amber, flex: 1 }]}>{warning}</Text>
          <Icon name="xmark" size={10} color={C.amber} />
        </Pressable>
      ) : null}

      <View style={{ flex: 1 }}>
        {needsLesson && preparing ? (
          <View style={s.center}>
            <ActivityIndicator color={C.violet} />
            <Text style={T.dim}>Đang chuẩn bị đoạn video hôm nay…</Text>
          </View>
        ) : needsLesson && (!lesson || !segment) ? (
          <View style={s.center}>
            <Text style={T.dim}>Chưa có bài học. Hãy tạo bài từ một link YouTube.</Text>
            <Button title="Về trang chủ" onPress={close} />
          </View>
        ) : selfScroll ? (
          <StepView key={`${step}-${segment?.index ?? 0}`} {...stepProps} />
        ) : (
          <ScrollView key={`${step}-${segment?.index ?? 0}`} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <StepView {...stepProps} />
          </ScrollView>
        )}
      </View>

      {paused ? (
        <Pressable style={s.pauseOverlay} onPress={() => setPaused(false)}>
          <Icon name="pause.circle" size={44} color={C.text} />
          <Text style={[T.h3, { marginTop: 10 }]}>Đã tạm dừng</Text>
          <Text style={T.dim}>Chạm để tiếp tục</Text>
        </Pressable>
      ) : null}

      <CompleteModal
        visible={!!finished}
        result={finished}
        onNextSegment={startNextSegmentNow}
        onHome={() => {
          setFinished(null);
          router.replace('/');
        }}
        onHistory={() => {
          setFinished(null);
          router.replace('/history');
        }}
      />
    </View>
  );
}

function CompleteModal({
  visible,
  result,
  onNextSegment,
  onHome,
  onHistory,
}: {
  visible: boolean;
  result: { increased: boolean; earnedFreeze: boolean } | null;
  onNextSegment: () => void;
  onHome: () => void;
  onHistory: () => void;
}) {
  const streak = useStore((s) => s.streak);
  const day = useStore((s) => s.days[dateKey()]);
  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={s.modalBg}>
        <View style={s.modal}>
          <Ring size={150} stroke={10} progress={visible ? 1 : 0}>
            <Text style={[T.num, { fontSize: 46 }]}>{streak.current}</Text>
            <Text style={T.small}>ngày liên tiếp</Text>
          </Ring>
          <Text style={[T.h2, { marginTop: 20, textAlign: 'center' }]}>{day?.mode === 'emergency' ? 'Giữ chuỗi thành công' : 'Hoàn thành 20 phút'}</Text>
          <Text style={[T.dim, { textAlign: 'center', marginTop: 6 }]}>
            {result?.increased ? `Chuỗi đã tăng lên ${streak.current} ngày.` : 'Bạn đã hoàn thành thêm một phiên học hôm nay.'} Ngày mai sẽ mở sẵn đoạn video kế tiếp.
          </Text>
          {result?.earnedFreeze ? (
            <View style={{ marginTop: 12 }}>
              <Pill icon="snowflake" text="+1 Streak Freeze cho 7 ngày liên tiếp" color={C.ice} bg="rgba(143,211,255,0.12)" />
            </View>
          ) : null}
          <Button title="Về trang chủ" style={{ marginTop: 22, alignSelf: 'stretch' }} onPress={onHome} />
          <Button title="Học tiếp đoạn kế ngay" variant="secondary" icon="forward.end.fill" style={{ marginTop: 10, alignSelf: 'stretch' }} onPress={onNextSegment} />
          <Button title="Xem lịch sử" variant="ghost" style={{ alignSelf: 'stretch' }} onPress={onHistory} />
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 8 },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  segments: { flex: 1, flexDirection: 'row', gap: 5 },
  seg: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.1)' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: C.card, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  titleRow: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12 },
  playerOn: { width: '100%' },
  playerOff: { width: '100%', height: 0, overflow: 'hidden', opacity: 0 },
  warn: { flexDirection: 'row', gap: 8, alignItems: 'center', marginHorizontal: 18, marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: C.amberSoft },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  pauseOverlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(5,6,10,0.92)', alignItems: 'center', justifyContent: 'center' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modal: { width: '100%', backgroundColor: C.card, borderRadius: 28, padding: 24, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(124,140,255,0.35)' },
});
