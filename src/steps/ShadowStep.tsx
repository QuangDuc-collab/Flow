import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { Button, FadeIn, Icon, Pill } from '../components/ui';
import { Highlighted } from '../components/Highlighted';
import { C, R, T } from '../theme';
import { fmtClock } from '../lib/date';
import { analyzeProsody } from '../lib/mastery';
import { evaluatePronunciation, PronunciationFeedback } from '../lib/gemini';
import { speak } from '../lib/speech';
import { useStore } from '../store/useStore';
import type { StepProps } from './types';

const GAP = 2; // giây nghỉ sau mỗi lượt để đọc đuổi
const SHADOW_RATES = [
  { r: 0.85, label: '0.85x · Tập chậm' },
  { r: 1.0, label: '1.0x · Chuẩn gốc' },
];

export function ShadowStep({ lesson, segment, player, lastEvent, onDone, timeUp }: StepProps) {
  const settings = useStore((s) => s.settings);
  const sentences = segment?.sentences ?? [];
  const items = (segment?.shadow ?? []).filter((i) => sentences[i]).map((i) => ({ i, s: sentences[i] }));
  const vocabTerms = (segment?.vocab ?? []).flatMap((v) => [v.surface ?? '', v.term]);

  const [rate, setRate] = useState(1.0);
  const [showProsody, setShowProsody] = useState(true);
  const [looping, setLooping] = useState<number | null>(null);
  const [yourTurn, setYourTurn] = useState(false);
  const [reps, setReps] = useState<Record<number, number>>({});
  const [recs, setRecs] = useState<Record<number, string>>({});
  const [recIdx, setRecIdx] = useState<number | null>(null);
  const [aiBusy, setAiBusy] = useState<number | null>(null);
  const [aiScores, setAiScores] = useState<Record<number, PronunciationFeedback>>({});
  const compareIdx = useRef<number | null>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder, 250);
  const audio = useAudioPlayer(null);
  const audioStatus = useAudioPlayerStatus(audio);

  // Reset tốc độ về 1.0x khi mới bước vào mục Shadowing (tránh bị kẹt 1.15x từ Mục 3)
  useEffect(() => {
    player.current?.setRate(1.0);
    return () => {
      player.current?.stopLoop();
      player.current?.setRate(1.0);
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    };
  }, [player]);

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

  const changeRate = (r: number) => {
    Haptics.selectionAsync().catch(() => {});
    setRate(r);
    player.current?.setRate(r);
  };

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
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    setRecIdx(null);
    const uri = recorder.uri;
    if (i !== null && uri) {
      setRecs((r) => ({ ...r, [i]: uri }));
      setAiScores((prev) => {
        const next = { ...prev };
        delete next[i];
        return next;
      });
    }
  };

  const compare = (i: number) => {
    if (!recs[i]) return;
    compareIdx.current = i;
    playOriginal(i);
  };

  const gradeRecordingAI = async (i: number) => {
    const uri = recs[i];
    if (!uri) return;
    if (!settings.geminiKey) {
      Alert.alert('Cần Gemini API key', 'Thêm Gemini API key trong Cài đặt để AI nghe và nhận xét trực tiếp phát âm & ngữ điệu của bạn.');
      return;
    }
    setAiBusy(i);
    try {
      const fb = await evaluatePronunciation(uri, sentences[i].text, settings.geminiKey, settings.geminiModel);
      setAiScores((prev) => ({ ...prev, [i]: fb }));
      Haptics.notificationAsync(
        fb.score >= 75 ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
      ).catch(() => {});
    } catch (e: any) {
      Alert.alert('Chưa chấm được giọng đọc', e?.message ?? 'Hãy thử ghi âm lại rõ hơn.');
    } finally {
      setAiBusy(null);
    }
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
      <View style={s_.toolbar}>
        <View style={s_.rateBar}>
          {SHADOW_RATES.map((x) => (
            <Pressable key={x.r} onPress={() => changeRate(x.r)} style={[s_.rateChip, rate === x.r && s_.rateChipOn]}>
              <Text style={{ color: rate === x.r ? C.text : C.textDim, fontSize: 12, fontWeight: '600' }}>{x.label}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setShowProsody((v) => !v);
          }}
          style={[s_.prosodyToggle, showProsody && { borderColor: C.cyan, backgroundColor: 'rgba(92,225,230,0.12)' }]}
        >
          <Text style={[T.mono, { fontSize: 12, color: showProsody ? C.cyan : C.textDim }]}>‿ Nối âm</Text>
        </Pressable>
      </View>

      <Text style={T.small}>
        {showProsody
          ? 'Chữ sáng đậm = nhấn trọng âm câu · Ký hiệu ‿ = nối phụ âm sang nguyên âm kế tiếp · Nghỉ 2s sau mỗi vòng lặp A–B.'
          : `Chạm Lặp A–B để nghe và nhại đuổi (nghỉ ${GAP}s mỗi lượt), sau đó Ghi âm để so sánh hoặc nhờ AI chấm giọng.`}
      </Text>

      {items.map(({ i, s }, k) => {
        const isLoop = looping === i;
        const isRec = recIdx === i && recState.isRecording;
        const prosody = showProsody ? analyzeProsody(s.text) : null;
        const fb = aiScores[i];
        return (
          <View key={i} style={[s_.card, isLoop && { borderColor: C.blue }, isRec && { borderColor: C.red }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={T.label}>Câu {k + 1}</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {reps[i] ? <Pill text={`${reps[i]} lượt`} color={C.blue} bg={C.blueSoft} /> : null}
                {recs[i] ? <Pill icon="waveform" text="đã ghi" color={C.green} bg={C.greenSoft} /> : null}
                {fb ? (
                  <Pill
                    text={`${fb.score}/100`}
                    color={fb.score >= 80 ? C.green : fb.score >= 60 ? C.amber : C.red}
                    bg={fb.score >= 80 ? C.greenSoft : fb.score >= 60 ? C.amberSoft : C.redSoft}
                  />
                ) : null}
              </View>
            </View>

            {prosody ? (
              <Text style={{ fontSize: 18, lineHeight: 28, marginTop: 8 }}>
                {prosody.map((p, idx) => (
                  <Text key={idx}>
                    <Text
                      style={{
                        color: p.stressed ? C.text : C.textDim,
                        fontWeight: p.stressed ? '700' : '400',
                      }}
                    >
                      {p.word}
                    </Text>
                    {p.linksNext ? (
                      <Text style={{ color: C.cyan, fontWeight: '700' }}>‿</Text>
                    ) : p.pauseAfter ? (
                      <Text style={{ color: C.violet }}> │ </Text>
                    ) : idx < prosody.length - 1 ? (
                      ' '
                    ) : (
                      ''
                    )}
                  </Text>
                ))}
              </Text>
            ) : (
              <Highlighted text={s.text} terms={vocabTerms} style={{ color: C.text, fontSize: 18, lineHeight: 27, marginTop: 8 }} color={C.violet} />
            )}

            {isLoop ? (
              <View style={[s_.status, yourTurn && { backgroundColor: C.violetSoft }]}>
                <Icon name={yourTurn ? 'mic.fill' : 'speaker.wave.2.fill'} size={13} color={yourTurn ? C.violet : C.blue} />
                <Text style={{ color: yourTurn ? C.violet : C.blue, fontWeight: '600', fontSize: 13 }}>
                  {yourTurn ? 'Lượt của bạn — đọc đuổi theo!' : 'Đang phát…'}
                </Text>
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
              <Action
                icon={isRec ? 'stop.fill' : 'mic.fill'}
                label={isRec ? 'Dừng' : 'Ghi âm'}
                danger={isRec}
                onPress={() => (isRec ? stopRec() : startRec(i))}
                disabled={recIdx !== null && recIdx !== i}
              />
              <Action
                icon="person.wave.2.fill"
                label="Giọng tôi"
                disabled={!recs[i] || isRec}
                onPress={() => playRec(recs[i])}
                active={audioStatus.playing && !!recs[i]}
              />
              <Action icon="arrow.left.arrow.right" label="So sánh" disabled={!recs[i] || isRec} onPress={() => compare(i)} />
            </View>

            {recs[i] && !isRec ? (
              <Pressable
                disabled={aiBusy !== null}
                onPress={() => gradeRecordingAI(i)}
                style={({ pressed }) => [s_.aiBtn, pressed && { opacity: 0.75 }]}
              >
                {aiBusy === i ? (
                  <ActivityIndicator size="small" color={C.violet} />
                ) : (
                  <Icon name="sparkles" size={14} color={C.violet} />
                )}
                <Text style={{ color: C.violet, fontSize: 13, fontWeight: '600' }}>
                  {aiBusy === i ? 'Gemini đang nghe bản ghi của bạn…' : fb ? 'Chấm lại bằng AI' : 'AI nhận xét phát âm & ngữ điệu'}
                </Text>
              </Pressable>
            ) : null}

            {fb ? (
              <FadeIn style={s_.fbBox}>
                <Text style={{ color: C.green, fontSize: 12.5, fontWeight: '600' }}>✓ {fb.praiseVi}</Text>
                <Text style={[T.dim, { marginTop: 4, color: C.text, fontSize: 13.5 }]}>{fb.tipVi}</Text>
                {fb.focusWords?.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {fb.focusWords.map((w) => (
                      <Pressable key={w} onPress={() => speak(w, { rate: 0.8 })} style={s_.focusWord}>
                        <Icon name="speaker.wave.2.fill" size={11} color={C.amber} />
                        <Text style={{ color: C.amber, fontSize: 12, fontWeight: '600' }}>{w}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </FadeIn>
            ) : null}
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

function Action({
  icon,
  label,
  onPress,
  active,
  danger,
  disabled,
}: {
  icon: any;
  label: string;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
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
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rateBar: { flex: 1, flexDirection: 'row', backgroundColor: C.card, borderRadius: 12, padding: 3, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  rateChip: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 9 },
  rateChipOn: { backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  prosodyToggle: { paddingHorizontal: 11, paddingVertical: 10, borderRadius: 12, backgroundColor: C.card, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 10, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 99, backgroundColor: C.blueSoft },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.red },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
  action: { alignItems: 'center', gap: 5, width: 60 },
  actionIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  aiBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: C.violetSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(155,123,255,0.35)' },
  fbBox: { marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: C.bgElev, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  focusWord: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 99, backgroundColor: C.amberSoft },
});
