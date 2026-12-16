import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useStore } from '../store/useStore';
import { cloze } from '../lib/srs';
import { speak } from '../lib/speech';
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
  const vocab = segment?.vocab ?? [];
  const [phase, setPhase] = useState<'learn' | 'quiz' | 'result'>('learn');
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const cardIds = useRef<string[]>([]);

  useEffect(() => {
    if (lesson && segment) cardIds.current = introduce(lesson.id, segment.index).map((c) => c.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson?.id, segment?.index]);

  // Reset icon đang phát khi clip video kết thúc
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
    graduate(cardIds.current);
    onDone();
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

  if (phase === 'quiz') return <Quiz vocab={vocab} onFinish={() => setPhase('result')} />;

  if (phase === 'result') {
    return (
      <View style={s.wrap}>
        <Empty icon="checkmark.seal" title="Đã nạp xong từ mới" text={`${vocab.length} từ đã vào hàng đợi SRS — ngày mai sẽ xuất hiện ở mục Ôn từ cũ.`} />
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

function Quiz({ vocab, onFinish }: { vocab: VocabItem[]; onFinish: () => void }) {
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
  const [left, setLeft] = useState(QUIZ_SECONDS);
  const finished = idx >= items.length || left <= 0;

  useEffect(() => {
    if (finished) return;
    const t = setInterval(() => setLeft((l) => l - 1), 1000);
    return () => clearInterval(t);
  }, [finished]);

  useEffect(() => {
    if (!items.length) onFinish();
  }, [items.length, onFinish]);

  if (finished) {
    return (
      <View style={s.wrap}>
        <Empty icon="target" title={`${score}/${items.length} câu đúng`} text={left <= 0 ? 'Hết giờ! Những từ sai sẽ xuất hiện sớm trong mục ôn tập.' : 'Phản xạ tốt lắm!'} />
        <Button title="Tiếp tục" icon="arrow.right" onPress={onFinish} />
      </View>
    );
  }

  const item = items[idx];
  const choose = (o: string) => {
    if (picked) return;
    setPicked(o);
    const ok = o === item.answer;
    if (ok) setScore((x) => x + 1);
    Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
    setTimeout(() => {
      setPicked(null);
      setIdx((i) => i + 1);
    }, ok ? 450 : 1100);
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
            style={[s.option, isAnswer && { borderColor: C.green, backgroundColor: C.greenSoft }, isWrong && { borderColor: C.red, backgroundColor: C.redSoft }]}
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
  term: { color: C.text, fontSize: 21, fontWeight: '700', letterSpacing: -0.4 },
  speakBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: C.blueSoft },
  example: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: C.bgElev, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  option: { padding: 15, borderRadius: R.md, backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  bar: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  barFill: { height: 3, backgroundColor: C.blue },
});
