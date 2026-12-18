import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useStore } from '../store/useStore';
import { Button, Card, Empty, FadeIn, Header, Icon, Pill, Ring, Screen } from '../components/ui';
import { C, R, T } from '../theme';
import { cloze } from '../lib/srs';
import { speak, stopSpeaking } from '../lib/speech';
import type { Card as CardT } from '../types';

const DURATION = 60;

interface Question {
  card: CardT;
  kind: 'vi2en' | 'en2vi' | 'cloze';
  prompt: string;
  sub?: string;
  answer: string;
  options: string[];
}

function shuffle<X>(arr: X[]): X[] {
  const b = [...arr];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

function makeQuestion(pool: CardT[], prevId?: string): Question {
  const candidates = pool.length > 1 ? pool.filter((c) => c.id !== prevId) : pool;
  const card = candidates[Math.floor(Math.random() * candidates.length)];
  const distractors = shuffle(pool.filter((c) => c.id !== card.id)).slice(0, 3);

  const clz = card.example ? cloze(card.example, card.term, card.surface) : null;
  const roll = Math.random();
  const kind: Question['kind'] = clz && roll < 0.35 ? 'cloze' : roll < 0.7 ? 'vi2en' : 'en2vi';

  if (kind === 'en2vi') {
    return {
      card,
      kind,
      prompt: card.term,
      sub: card.ipa ? `${card.ipa} · ${card.pos}` : card.pos,
      answer: card.meaningVi,
      options: shuffle([card.meaningVi, ...distractors.map((d) => d.meaningVi)]),
    };
  }
  if (kind === 'cloze' && clz) {
    return {
      card,
      kind,
      prompt: clz,
      sub: card.meaningVi,
      answer: card.term,
      options: shuffle([card.term, ...distractors.map((d) => d.term)]),
    };
  }
  return {
    card,
    kind: 'vi2en',
    prompt: card.meaningVi,
    sub: card.pos ? `Từ loại: ${card.pos}` : undefined,
    answer: card.term,
    options: shuffle([card.term, ...distractors.map((d) => d.term)]),
  };
}

export default function Arcade() {
  const cards = useStore((s) => s.cards);
  const best = useStore((s) => s.arcadeBest);
  const updateBest = useStore((s) => s.updateArcadeBest);

  const [state, setState] = useState<'intro' | 'play' | 'over'>('intro');
  const [left, setLeft] = useState(DURATION);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [bonusToast, setBonusToast] = useState(false);
  const [newRecord, setNewRecord] = useState(false);
  const [q, setQ] = useState<Question | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const nextTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scoreRef = useRef(0);

  const finishGame = useCallback(() => {
    if (nextTimer.current) clearTimeout(nextTimer.current);
    stopSpeaking();
    const isRec = updateBest(scoreRef.current);
    setNewRecord(isRec);
    setState('over');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [updateBest]);

  useEffect(() => {
    return () => {
      if (nextTimer.current) clearTimeout(nextTimer.current);
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (state !== 'play') return;
    const t = setInterval(() => {
      setLeft((prev) => {
        if (prev <= 1) {
          clearInterval(t);
          setTimeout(finishGame, 50);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [state, finishGame]);

  const start = () => {
    if (cards.length < 4) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    scoreRef.current = 0;
    setScore(0);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setNewRecord(false);
    setPicked(null);
    setLeft(DURATION);
    setQ(makeQuestion(cards));
    setState('play');
  };

  const choose = (opt: string) => {
    if (!q || picked || left <= 0) return;
    setPicked(opt);
    const ok = opt === q.answer;
    if (ok) {
      const nextCombo = combo + 1;
      const mult = Math.min(5, 1 + Math.floor(nextCombo / 3));
      const gained = 10 * mult;
      scoreRef.current += gained;
      setScore(scoreRef.current);
      setCombo(nextCombo);
      setMaxCombo((m) => Math.max(m, nextCombo));
      setCorrectCount((c) => c + 1);
      speak(q.card.term, { rate: 1.02 });

      if (nextCombo > 0 && nextCombo % 4 === 0) {
        setLeft((l) => Math.min(DURATION + 15, l + 2));
        setBonusToast(true);
        setTimeout(() => setBonusToast(false), 900);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    } else {
      setCombo(0);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }

    nextTimer.current = setTimeout(
      () => {
        setPicked(null);
        setQ(makeQuestion(cards, q.card.id));
      },
      ok ? 360 : 950,
    );
  };

  if (cards.length < 4) {
    return (
      <Screen>
        <Header title="Phản xạ 60 giây" />
        <Empty icon="bolt.slash" title="Cần ít nhất 4 thẻ từ vựng" text="Hãy tạo hoặc mở bài học để có từ vựng trước khi bắt đầu thử thách." />
      </Screen>
    );
  }

  const mult = Math.min(5, 1 + Math.floor(combo / 3));

  return (
    <Screen scroll={state !== 'play'}>
      <Header
        title="Phản xạ 60 giây"
        right={<Pill icon="trophy.fill" text={`${best}đ`} color={C.amber} bg={C.amberSoft} />}
      />

      {state === 'intro' ? (
        <FadeIn style={{ gap: 16, paddingTop: 12 }}>
          <Card glow style={{ alignItems: 'center', paddingVertical: 28, gap: 12 }}>
            <Ring size={126} stroke={9} progress={1}>
              <Text style={[T.num, { fontSize: 36 }]}>60s</Text>
              <Text style={T.small}>tốc độ</Text>
            </Ring>
            <Text style={[T.h2, { marginTop: 6 }]}>Speed Recall · B2–C1</Text>
            <Text style={[T.dim, { textAlign: 'center', paddingHorizontal: 12 }]}>
              Trả lời liên hoàn từ kho {cards.length} thẻ của bạn. Đúng liên tiếp nâng hệ số nhân tới ×5 và cộng +2 giây mỗi chuỗi 4 câu!
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              <Pill icon="flame.fill" text="Combo ×5" color={C.violet} bg={C.violetSoft} />
              <Pill icon="plus.circle.fill" text="+2s thưởng" color={C.green} bg={C.greenSoft} />
              <Pill icon="trophy" text={`Kỷ lục ${best}`} />
            </View>
          </Card>
          <Button title="Bắt đầu thử thách" icon="bolt.fill" onPress={start} />
        </FadeIn>
      ) : null}

      {state === 'play' && q ? (
        <View style={{ flex: 1, gap: 12, paddingTop: 6 }}>
          <View style={s.hud}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[T.mono, { fontSize: 24, fontWeight: '700', color: left <= 10 ? C.red : C.text }]}>
                00:{String(Math.max(0, left)).padStart(2, '0')}
              </Text>
              {bonusToast ? <Pill text="+2s!" color={C.green} bg={C.greenSoft} /> : null}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {combo >= 2 ? <Pill icon="flame.fill" text={`${combo} · ×${mult}`} color={C.violet} bg={C.violetSoft} /> : null}
              <Text style={[T.mono, { fontSize: 22, fontWeight: '700', color: C.blue }]}>{score}</Text>
            </View>
          </View>

          <View style={s.bar}>
            <View
              style={[
                s.barFill,
                {
                  width: `${Math.min(100, (left / DURATION) * 100)}%`,
                  backgroundColor: left <= 10 ? C.red : C.blue,
                },
              ]}
            />
          </View>

          <Card style={{ paddingVertical: 22, minHeight: 140, justifyContent: 'center' }}>
            <Text style={T.label}>
              {q.kind === 'en2vi' ? 'Chọn nghĩa đúng' : q.kind === 'cloze' ? 'Điền nhanh vào câu' : 'Chọn từ tiếng Anh'}
            </Text>
            <Text style={s.prompt}>{q.prompt}</Text>
            {q.sub ? <Text style={[T.small, { marginTop: 8 }]}>{q.sub}</Text> : null}
          </Card>

          <View style={{ gap: 9 }}>
            {q.options.map((opt) => {
              const isAns = picked && opt === q.answer;
              const isWrong = picked === opt && opt !== q.answer;
              return (
                <Pressable
                  key={opt}
                  onPress={() => choose(opt)}
                  style={({ pressed }) => [
                    s.option,
                    pressed && !picked && { transform: [{ scale: 0.985 }], opacity: 0.85 },
                    isAns && { borderColor: C.green, backgroundColor: C.greenSoft },
                    isWrong && { borderColor: C.red, backgroundColor: C.redSoft },
                  ]}
                >
                  <Text style={{ color: C.text, fontSize: 16, fontWeight: '500' }} numberOfLines={2}>
                    {opt}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {state === 'over' ? (
        <FadeIn style={{ gap: 16, paddingTop: 12 }}>
          <Card glow style={{ alignItems: 'center', paddingVertical: 28, gap: 10 }}>
            {newRecord ? <Pill icon="sparkles" text="Kỷ lục cá nhân mới!" color={C.amber} bg={C.amberSoft} /> : null}
            <Text style={[T.num, { fontSize: 58, color: C.blue }]}>{score}</Text>
            <Text style={T.dim}>điểm phản xạ (+{Math.min(40, Math.round(score / 5))} XP tinh thông)</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Pill icon="checkmark.circle.fill" text={`${correctCount} câu đúng`} color={C.green} bg={C.greenSoft} />
              <Pill icon="flame.fill" text={`Combo đỉnh ×${maxCombo}`} color={C.violet} bg={C.violetSoft} />
            </View>
          </Card>
          <Button title="Chơi lại 60 giây" icon="arrow.clockwise" onPress={start} />
        </FadeIn>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  hud: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bar: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  barFill: { height: 4 },
  prompt: { color: C.text, fontSize: 21, lineHeight: 29, fontWeight: '600', marginTop: 10, letterSpacing: -0.3 },
  option: { paddingVertical: 15, paddingHorizontal: 16, borderRadius: R.md, backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
});
