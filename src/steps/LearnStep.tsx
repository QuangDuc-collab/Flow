import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useStore } from '../store/useStore';
import { cloze } from '../lib/srs';
import { speak } from '../lib/speech';
import { evaluateUserSentence, SentenceFeedback } from '../lib/gemini';
import { Button, Empty, FadeIn, Icon, Pill } from '../components/ui';
import { Highlighted } from '../components/Highlighted';
import { C, R, T } from '../theme';
import type { VocabItem } from '../types';
import type { StepProps } from './types';

const QUIZ_SECONDS = 30;

const shuffle = <X,>(a: X[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

export function LearnStep({ lesson, segment, player, lastEvent, onDone, showPlayer, timeUp }: StepProps) {
  const introduce = useStore((s) => s.introduceLessonVocab);
  const graduate = useStore((s) => s.graduateNewCards);
  const cards = useStore((s) => s.cards);
  const settings = useStore((s) => s.settings);
  const vocab = segment?.vocab ?? [];
  const [phase, setPhase] = useState<'learn' | 'quiz' | 'result'>('learn');
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const [weakTerms, setWeakTerms] = useState<string[]>([]);
  const cardIds = useRef<string[]>([]);

  // Trạng thái cho Thử thách đặt 1 câu (Active Output)
  const [userSentence, setUserSentence] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [evalRes, setEvalRes] = useState<SentenceFeedback | null>(null);

  useEffect(() => {
    if (lesson && segment) cardIds.current = introduce(lesson.id, segment.index).map((c) => c.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson?.id, segment?.index]);

  useEffect(() => {
    if (lastEvent?.type === 'clipEnd' || lastEvent?.type === 'paused') {
      setPlayingIdx(null);
    }
  }, [lastEvent]);

  const play = (v: VocabItem, i: number) => {
    if (v.start === undefined || v.end === undefined) {
      speak(v.example || v.term);
      return;
    }
    showPlayer(true);
    setPlayingIdx(i);
    player.current?.clip(Math.max(0, v.start - 0.2), v.end + 0.35);
  };

  const finish = () => {
    graduate(cardIds.current, weakTerms);
    onDone();
  };

  const checkMySentence = async () => {
    const text = userSentence.trim();
    if (text.split(/\s+/).length < 4) {
      Alert.alert('Câu hơi ngắn', 'Hãy viết một câu hoàn chỉnh (ít nhất 4 từ) có chứa từ vừa học.');
      return;
    }
    if (!settings.geminiKey) {
      Alert.alert('Cần Gemini API key', 'Thêm Gemini API key trong Cài đặt để AI chấm Band IELTS và nâng cấp câu của bạn.');
      return;
    }
    setEvaluating(true);
    try {
      const res = await evaluateUserSentence(
        text,
        vocab.map((v) => v.term),
        settings.geminiKey,
        settings.geminiModel,
      );
      setEvalRes(res);
      Haptics.notificationAsync(
        res.usedCorrectly ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
      ).catch(() => {});
    } catch (e: any) {
      Alert.alert('Chưa chấm được câu', e?.message ?? 'Hãy thử lại.');
    } finally {
      setEvaluating(false);
    }
  };

  if (!vocab.length) {
    return (
      <View style={s.wrap}>
        <Empty
          icon="text.badge.plus"
          title="Đoạn này chưa có từ vựng"
          text="Thêm Gemini API key trong Cài đặt để tự trích xuất 5–7 từ/cụm từ B2–C1. Ở mục Nghe & Đọc, bạn vẫn có thể chạm vào từ bất kỳ để lưu."
        />
        <Button title="Hoàn thành mục" icon="arrow.right" onPress={onDone} />
      </View>
    );
  }

  if (phase === 'quiz') {
    return (
      <Quiz
        vocab={vocab}
        onFinish={(weak) => {
          setWeakTerms(weak);
          setPhase('result');
        }}
      />
    );
  }

  if (phase === 'result') {
    return (
      <View style={s.wrap}>
        <Empty
          icon="checkmark.seal"
          title="Đã nạp vào kho SRS"
          text={
            weakTerms.length
              ? `${vocab.length} từ đã lưu (${weakTerms.length} từ chưa chắc sẽ được ưu tiên nhắc sớm hơn).`
              : `${vocab.length} từ đã vào hàng đợi SRS — ngày mai sẽ xuất hiện ở mục Ôn từ cũ.`
          }
        />

        {/* Thử thách Active Output: Tự đặt 1 câu để nhớ sâu gấp 3 lần */}
        <View style={s.challengeCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={T.label}>Thử thách 1 câu · IELTS Coach</Text>
            <Pill icon="sparkles" text="Tuỳ chọn" color={C.violet} bg={C.violetSoft} />
          </View>
          <Text style={[T.small, { marginTop: 6 }]}>
            Chọn 1 từ bên dưới và tự đặt câu theo ý của bạn để AI chấm Band & nâng cấp lên chuẩn C1:
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {vocab.map((v) => (
              <Pressable
                key={v.term}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setUserSentence((prev) => (prev ? `${prev.trim()} ${v.term}` : v.term));
                }}
                style={s.termChip}
              >
                <Text style={{ color: C.blue, fontSize: 12.5, fontWeight: '600' }}>+ {v.term}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={userSentence}
            onChangeText={(t) => {
              setUserSentence(t);
              if (evalRes) setEvalRes(null);
            }}
            placeholder="VD: Governments cannot afford to squander clean water resources…"
            placeholderTextColor={C.textFaint}
            multiline
            style={s.sentenceInput}
          />
          <Button
            title="AI chấm Band & nâng cấp câu"
            small
            variant="secondary"
            icon="wand.and.stars"
            loading={evaluating}
            disabled={!userSentence.trim()}
            style={{ marginTop: 10 }}
            onPress={checkMySentence}
          />

          {evalRes ? (
            <FadeIn style={s.evalBox}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pill
                  icon="medal.fill"
                  text={`IELTS ${evalRes.band}`}
                  color={evalRes.usedCorrectly ? C.green : C.amber}
                  bg={evalRes.usedCorrectly ? C.greenSoft : C.amberSoft}
                />
                <Text style={{ color: evalRes.usedCorrectly ? C.green : C.amber, fontSize: 12.5, fontWeight: '600' }}>
                  {evalRes.usedCorrectly ? 'Dùng từ chuẩn xác' : 'Cần chỉnh cách dùng từ'}
                </Text>
              </View>
              <Text style={[T.dim, { marginTop: 8, color: C.text }]}>{evalRes.feedbackVi}</Text>
              <Pressable onPress={() => speak(evalRes.upgraded)} style={s.upgradeBox}>
                <Icon name="speaker.wave.2.fill" size={14} color={C.violet} />
                <View style={{ flex: 1 }}>
                  <Text style={[T.label, { color: C.violet, fontSize: 9.5 }]}>Bản nâng cấp C1 / Band 8.0+ (chạm để nghe)</Text>
                  <Text style={{ color: C.text, fontSize: 14.5, lineHeight: 21, marginTop: 3 }}>{evalRes.upgraded}</Text>
                </View>
              </Pressable>
            </FadeIn>
          ) : null}
        </View>

        <Button title="Hoàn thành mục" icon="arrow.right" onPress={finish} />
      </View>
    );
  }

  return (
    <View style={s.wrap}>
      <Text style={T.label}>{vocab.length} từ / cụm từ từ đoạn video hôm nay</Text>
      {vocab.map((v, i) => {
        const inDeck = cards.find((c) => c.term.toLowerCase() === v.term.toLowerCase());
        return (
          <FadeIn key={v.term} delay={i * 60}>
            <View style={s.card}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.term}>{v.term}</Text>
                  {v.ipa ? <Text style={[T.mono, { color: C.textDim, fontSize: 12.5, marginTop: 2 }]}>{v.ipa}</Text> : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Pill text={v.pos} color={C.violet} bg={C.violetSoft} />
                  <Pressable
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      speak(v.term);
                    }}
                    hitSlop={8}
                    style={s.speakBtn}
                  >
                    <Icon name="speaker.wave.2.fill" size={14} color={C.blue} />
                  </Pressable>
                </View>
              </View>
              <Text style={[T.body, { marginTop: 10 }]}>{v.meaningVi}</Text>
              {v.note ? <Text style={[T.small, { color: C.blue, marginTop: 4 }]}>{v.note}</Text> : null}
              <Pressable onPress={() => play(v, i)} style={({ pressed }) => [s.example, playingIdx === i && { borderColor: C.blue }, pressed && { opacity: 0.7 }]}>
                <Icon name={playingIdx === i ? 'speaker.wave.2.fill' : 'play.circle'} size={16} color={C.blue} />
                <Highlighted text={v.example} terms={[v.surface ?? '', v.term]} style={{ ...T.dim, flex: 1, color: C.text }} />
              </Pressable>
              {inDeck && inDeck.state !== 'new' && inDeck.reps > 0 ? <Text style={[T.small, { marginTop: 6 }]}>Đã có trong kho từ</Text> : null}
            </View>
          </FadeIn>
        );
      })}
      <Button title="Điền từ nhanh · 30 giây" icon="bolt.fill" onPress={() => setPhase('quiz')} />
      {timeUp ? <Button title="Bỏ qua bài điền từ" variant="ghost" onPress={finish} /> : null}
    </View>
  );
}

function Quiz({ vocab, onFinish }: { vocab: VocabItem[]; onFinish: (weakTerms: string[]) => void }) {
  const items = useMemo(
    () =>
      shuffle(vocab)
        .map((v) => {
          const q = cloze(v.example, v.term, v.surface);
          if (!q) return null;
          const answer = v.surface && v.example.toLowerCase().includes(v.surface.toLowerCase()) ? v.surface : v.term;
          const others = shuffle(vocab.filter((x) => x.term !== v.term)).slice(0, 3);
          const options = shuffle([answer, ...others.map((o) => o.surface || o.term)]);
          return { v, q, answer, options };
        })
        .filter(Boolean) as { v: VocabItem; q: string; answer: string; options: string[] }[],
    [vocab],
  );
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [weak, setWeak] = useState<string[]>([]);
  const [left, setLeft] = useState(QUIZ_SECONDS);
  const stepTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finished = idx >= items.length || left <= 0;

  useEffect(() => {
    if (finished) return;
    const t = setInterval(() => setLeft((l) => l - 1), 1000);
    return () => clearInterval(t);
  }, [finished]);

  useEffect(() => {
    return () => {
      if (stepTimer.current) clearTimeout(stepTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!items.length) onFinish([]);
  }, [items.length, onFinish]);

  if (finished) {
    return (
      <View style={s.wrap}>
        <Empty
          icon="target"
          title={`${score}/${items.length} câu đúng`}
          text={left <= 0 ? 'Hết giờ! Những từ chưa kịp làm hoặc sai sẽ xuất hiện sớm trong mục ôn tập.' : 'Phản xạ xuất sắc!'}
        />
        <Button title="Tiếp tục" icon="arrow.right" onPress={() => onFinish(weak)} />
      </View>
    );
  }

  const item = items[idx];
  const choose = (o: string) => {
    if (picked) return;
    setPicked(o);
    const ok = o === item.answer;
    if (ok) {
      setScore((x) => x + 1);
      speak(item.v.term);
    } else {
      setWeak((w) => [...w, item.v.term]);
    }
    Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
    stepTimer.current = setTimeout(() => {
      setPicked(null);
      setIdx((i) => i + 1);
    }, ok ? 550 : 1150);
  };

  return (
    <View style={s.wrap}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={T.label}>
          Câu {idx + 1}/{items.length}
        </Text>
        <Text style={[T.mono, { color: left <= 10 ? C.red : C.text, fontSize: 18 }]}>00:{String(Math.max(0, left)).padStart(2, '0')}</Text>
      </View>
      <View style={s.bar}>
        <View style={[s.barFill, { width: `${(left / QUIZ_SECONDS) * 100}%` }]} />
      </View>
      <View style={s.card}>
        <Text style={{ color: C.text, fontSize: 19, lineHeight: 28 }}>{item.q}</Text>
        <Text style={[T.small, { marginTop: 10 }]}>{item.v.meaningVi}</Text>
      </View>
      {item.options.map((o) => {
        const isAnswer = picked && o === item.answer;
        const isWrong = picked === o && o !== item.answer;
        return (
          <Pressable
            key={o}
            onPress={() => choose(o)}
            style={[
              s.option,
              isAnswer && { borderColor: C.green, backgroundColor: C.greenSoft },
              isWrong && { borderColor: C.red, backgroundColor: C.redSoft },
            ]}
          >
            <Text style={{ color: C.text, fontSize: 16, fontWeight: '500' }}>{o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 18, gap: 12 },
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  challengeCard: { backgroundColor: C.card, borderRadius: R.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(155,123,255,0.35)' },
  termChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99, backgroundColor: C.blueSoft },
  sentenceInput: { marginTop: 10, minHeight: 66, textAlignVertical: 'top', color: C.text, fontSize: 15, lineHeight: 21, padding: 12, borderRadius: 12, backgroundColor: C.bgElev, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  evalBox: { marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  upgradeBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 10, padding: 11, borderRadius: 12, backgroundColor: C.violetSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(155,123,255,0.3)' },
  term: { color: C.text, fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
  speakBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: C.blueSoft },
  example: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: C.bgElev, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  option: { padding: 15, borderRadius: R.md, backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  bar: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  barFill: { height: 3, backgroundColor: C.blue },
});
