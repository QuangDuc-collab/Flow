import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { Button, Icon, Pill } from '../components/ui';
import { Highlighted } from '../components/Highlighted';
import { C, R, T } from '../theme';
import { fmtClock } from '../lib/date';
import type { StepProps } from './types';

const GAP = 2; // giây nghỉ sau mỗi lượt để đọc đuổi

export function ShadowStep({ lesson, segment, player, lastEvent, onDone, timeUp }: StepProps) {
  const sentences = segment?.sentences ?? [];
  const items = (segment?.shadow ?? []).filter((i) => sentences[i]).map((i) => ({ i, s: sentences[i] }));
  const vocabTerms = (segment?.vocab ?? []).flatMap((v) => [v.surface ?? '', v.term]);

  const [looping, setLooping] = useState<number | null>(null);
  const [yourTurn, setYourTurn] = useState(false);
  const [reps, setReps] = useState<Record<number, number>>({});
  const [recs, setRecs] = useState<Record<number, string>>({});
  const [recIdx, setRecIdx] = useState<number | null>(null);
  const compareIdx = useRef<number | null>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder, 250);
  const audio = useAudioPlayer(null);
  const audioStatus = useAudioPlayerStatus(audio);

  // Phản hồi sự kiện từ trình phát YouTube
  useEffect(() => {
    if (!lastEvent) return;
    if (lastEvent.type === 'loopPause' && looping !== null) {
      setYourTurn(true);
      setReps((r) => ({ ...r, [looping]: (r[looping] ?? 0) + 1 }));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
      const t = setTimeout(() => setYourTurn(false), GAP * 1000);
      return () => clearTimeout(t);
    }
    if (lastEvent.type === 'clipEnd' && compareIdx.current !== null) {
      const uri = recs[compareIdx.current];
      compareIdx.current = null;
      if (uri) setTimeout(() => playRec(uri), 400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastEvent]);

  useEffect(() => {
    return () => {
      player.current?.stopLoop();
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    };
  }, [player]);

  const toggleLoop = (i: number) => {
    if (recState.isRecording) return;
    if (looping === i) {
      player.current?.stopLoop();
      player.current?.pause();
      setLooping(null);
      setYourTurn(false);
      return;
    }
    const s = sentences[i];
    setLooping(i);
    setYourTurn(false);
    player.current?.loop(Math.max(0, s.start - 0.15), s.end + 0.2, GAP);
  };

  const playOriginal = (i: number) => {
    const s = sentences[i];
    setLooping(null);
    player.current?.clip(Math.max(0, s.start - 0.15), s.end + 0.2);
  };

  const playRec = async (uri: string) => {
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      audio.replace({ uri });
      await audio.seekTo(0);
      audio.play();
    } catch (e) {
      console.warn(e);
    }
  };

  const startRec = async (i: number) => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Cần quyền micro', 'Hãy cho phép Flow20 dùng micro trong Cài đặt iOS để ghi âm giọng của bạn.');
        return;
      }
      player.current?.stopLoop();
      player.current?.pause();
      setLooping(null);
      audio.pause();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecIdx(i);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } catch (e: any) {
      Alert.alert('Không ghi âm được', e?.message ?? String(e));
    }
  };

  const stopRec = async () => {
    const i = recIdx;
    try {
      await recorder.stop();
    } catch {
      /* ignore */
    }
    // Trả audio session về loa ngoài (iOS chuyển sang loa trong khi đang cho phép ghi âm)
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    setRecIdx(null);
    const uri = recorder.uri;
    if (i !== null && uri) setRecs((r) => ({ ...r, [i]: uri }));
  };

  const compare = (i: number) => {
    if (!recs[i]) return;
    compareIdx.current = i;
    playOriginal(i);
  };

  if (!items.length) {
    return (
      <View style={{ padding: 18, gap: 14 }}>
        <Text style={T.dim}>Đoạn này chưa có câu shadowing.</Text>
        <Button title="Hoàn thành mục" onPress={onDone} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 18, gap: 12, paddingBottom: 120 }}>
      <Text style={T.small}>Chạm ↻ để lặp câu A–B: video tự lặp lại, nghỉ {GAP} giây sau mỗi lượt để bạn đọc đuổi theo. Ghi âm và so sánh ngữ điệu với bản gốc.</Text>
      {items.map(({ i, s }, k) => {
        const isLoop = looping === i;
        const isRec = recIdx === i && recState.isRecording;
        return (
          <View key={i} style={[s_.card, isLoop && { borderColor: C.blue }, isRec && { borderColor: C.red }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={T.label}>Câu {k + 1}</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {reps[i] ? <Pill text={`${reps[i]} lượt`} color={C.blue} bg={C.blueSoft} /> : null}
                {recs[i] ? <Pill icon="waveform" text="đã ghi" color={C.green} bg={C.greenSoft} /> : null}
              </View>
            </View>
            <Highlighted text={s.text} terms={vocabTerms} style={{ color: C.text, fontSize: 18, lineHeight: 27, marginTop: 8 }} color={C.violet} />
            {isLoop ? (
              <View style={[s_.status, yourTurn && { backgroundColor: C.violetSoft }]}>
                <Icon name={yourTurn ? 'mic.fill' : 'speaker.wave.2.fill'} size={13} color={yourTurn ? C.violet : C.blue} />
                <Text style={{ color: yourTurn ? C.violet : C.blue, fontWeight: '600', fontSize: 13 }}>{yourTurn ? 'Lượt của bạn — đọc đuổi theo!' : 'Đang phát…'}</Text>
              </View>
            ) : null}
            {isRec ? (
              <View style={[s_.status, { backgroundColor: C.redSoft }]}>
                <View style={s_.dot} />
                <Text style={[T.mono, { color: C.red, fontSize: 13 }]}>Đang ghi {fmtClock(recState.durationMillis / 1000)}</Text>
              </View>
            ) : null}
            <View style={s_.actions}>
              <Action icon="repeat" label={isLoop ? 'Dừng lặp' : 'Lặp A–B'} active={isLoop} onPress={() => toggleLoop(i)} />
              <Action icon="play.fill" label="Bản gốc" onPress={() => playOriginal(i)} />
              <Action icon={isRec ? 'stop.fill' : 'mic.fill'} label={isRec ? 'Dừng' : 'Ghi âm'} danger={isRec} onPress={() => (isRec ? stopRec() : startRec(i))} disabled={recIdx !== null && recIdx !== i} />
              <Action icon="person.wave.2.fill" label="Giọng tôi" disabled={!recs[i] || isRec} onPress={() => playRec(recs[i])} active={audioStatus.playing && !!recs[i]} />
              <Action icon="arrow.left.arrow.right" label="So sánh" disabled={!recs[i] || isRec} onPress={() => compare(i)} />
            </View>
          </View>
        );
      })}
      <Button
        title={timeUp ? 'Hết giờ · Hoàn thành buổi học' : 'Hoàn thành buổi học'}
        icon="checkmark.seal.fill"
        onPress={() => {
          player.current?.stopLoop();
          player.current?.pause();
          onDone();
        }}
      />
      {lesson ? <Text style={[T.small, { textAlign: 'center' }]}>{lesson.title}</Text> : null}
    </ScrollView>
  );
}

function Action({ icon, label, onPress, active, danger, disabled }: { icon: any; label: string; onPress: () => void; active?: boolean; danger?: boolean; disabled?: boolean }) {
  const color = danger ? C.red : active ? C.blue : C.text;
  return (
    <Pressable disabled={disabled} onPress={onPress} style={({ pressed }) => [s_.action, disabled && { opacity: 0.3 }, pressed && { opacity: 0.6 }]}>
      <View style={[s_.actionIcon, active && { backgroundColor: C.blueSoft, borderColor: C.blue }, danger && { backgroundColor: C.redSoft, borderColor: C.red }]}>
        <Icon name={icon} size={16} color={color} />
      </View>
      <Text style={{ color: C.textDim, fontSize: 11 }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const s_ = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: C.blueSoft },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.red },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
  action: { alignItems: 'center', gap: 5, width: 60 },
  actionIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
});
