import React, { useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useStore } from '../store/useStore';
import { checkSpelling, cloze, dueCards, previewLabel } from '../lib/srs';
import { speak } from '../lib/speech';
import { Button, Empty, Icon, Pill } from '../components/ui';
import { Highlighted } from '../components/Highlighted';
import { C, R, T } from '../theme';
import type { Card, Grade } from '../types';
import type { StepProps } from './types';

const GRADES: { g: Grade; label: string; color: string; bg: string }[] = [
  { g: 1, label: 'Quên', color: C.red, bg: C.redSoft },
  { g: 2, label: 'Khó', color: C.amber, bg: C.amberSoft },
  { g: 3, label: 'Tốt', color: C.green, bg: C.greenSoft },
  { g: 4, label: 'Dễ', color: C.blue, bg: C.blueSoft },
];

interface UndoEntry {
  snapshot: Card;
  prevPos: number;
  prevQueueLen: number;
  prevCombo: number;
  wasAgain: boolean;
}

export function ReviewStep({ onDone, timeUp, mode }: StepProps) {
  const gradeCard = useStore((s) => s.gradeCard);
  const restoreCard = useStore((s) => s.restoreCard);
  const allCards = useStore((s) => s.cards);
  const [cramMode, setCramMode] = useState(false);
  const [queue, setQueue] = useState<Card[]>(() => {
    const all = dueCards(useStore.getState().cards);
    return mode === 'emergency' ? all.slice(0, 15) : all;
  });
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [typingMode, setTypingMode] = useState(false);
  const [typed, setTyped] = useState('');
  const [spellResult, setSpellResult] = useState<null | { exact: boolean; close: boolean; input: string }>(null);
  const [combo, setCombo] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [stats, setStats] = useState({ done: 0, again: 0, bestCombo: 0 });
  const flip = useRef(new Animated.Value(0)).current;

  const card = queue[pos];
  const prompt = useMemo(() => {
    if (!card) return null;
    const c = card.example ? cloze(card.example, card.term, card.surface) : null;
    const useCloze = !!c && (pos + card.term.length) % 2 === 0;
    return useCloze ? { kind: 'cloze' as const, text: c! } : { kind: 'meaning' as const, text: card.meaningVi };
  }, [card, pos]);

  const startCram = () => {
    const extra = [...allCards].sort((a, b) => a.due - b.due).slice(0, 10);
    if (!extra.length) return;
    setCramMode(true);
    setQueue(extra);
    setPos(0);
    setFlipped(false);
    setUndoStack([]);
  };

  const reveal = (fromTyped?: boolean) => {
    if (!card) return;
    if (fromTyped && typed.trim()) {
      const res = checkSpelling(typed, card);
      setSpellResult({ ...res, input: typed.trim() });
      Haptics.notificationAsync(
        res.exact ? Haptics.NotificationFeedbackType.Success : res.close ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Error,
      ).catch(() => {});
    } else {
      setSpellResult(null);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setFlipped(true);
    speak(card.term);
    flip.setValue(0);
    Animated.spring(flip, { toValue: 1, useNativeDriver: true, friction: 8, tension: 60 }).start();
  };

  const grade = (g: Grade) => {
    if (!card) return;
    const nextCombo = g >= 3 ? combo + 1 : 0;
    if (nextCombo >= 3) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    } else {
      Haptics.selectionAsync().catch(() => {});
    }

    const currentSnapshot = useStore.getState().cards.find((c) => c.id === card.id) ?? card;
    setUndoStack((u) => [
      ...u,
      {
        snapshot: currentSnapshot,
        prevPos: pos,
        prevQueueLen: queue.length,
        prevCombo: combo,
        wasAgain: g === 1,
      },
    ]);

    const updated = !cramMode || g <= 2 ? gradeCard(card.id, g) : card;
    setCombo(nextCombo);
    setStats((st) => ({
      done: st.done + 1,
      again: st.again + (g === 1 ? 1 : 0),
      bestCombo: Math.max(st.bestCombo, nextCombo),
    }));
    if (g === 1 && updated) setQueue((q) => [...q, updated]);
    setFlipped(false);
    setTyped('');
    setSpellResult(null);
    setPos((p) => p + 1);
  };

  const handleUndo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    Haptics.selectionAsync().catch(() => {});
    restoreCard(last.snapshot);
    setUndoStack((u) => u.slice(0, -1));
    setQueue((q) => q.slice(0, last.prevQueueLen));
    setPos(last.prevPos);
    setCombo(last.prevCombo);
    setStats((st) => ({
      ...st,
      done: Math.max(0, st.done - 1),
      again: Math.max(0, st.again - (last.wasAgain ? 1 : 0)),
    }));
    setFlipped(true);
  };

  if (!queue.length) {
    return (
      <View style={s.wrap}>
        <Empty icon="checkmark.seal" title="Không có thẻ đến hạn" text="Tuyệt! Hôm nay không có từ nào đến hạn. Bạn có thể sang mục tiếp theo hoặc ôn trước 10 thẻ." />
        <Button title="Hoàn thành mục" icon="arrow.right" onPress={onDone} />
        {allCards.length > 0 ? <Button title="Ôn trước 10 từ trong kho" variant="secondary" icon="sparkles" onPress={startCram} /> : null}
      </View>
    );
  }

  if (!card) {
    return (
      <View style={s.wrap}>
        <Empty
          icon="sparkles"
          title="Đã ôn xong"
          text={`${stats.done} lượt ôn · mạch nhớ dài nhất ${stats.bestCombo} thẻ · ${stats.again} lần quên.`}
        />
        <Button title="Hoàn thành mục" icon="arrow.right" onPress={onDone} />
        {undoStack.length > 0 ? <Button title="Hoàn tác thẻ vừa chấm" variant="ghost" icon="arrow.uturn.backward" onPress={handleUndo} /> : null}
      </View>
    );
  }

  const remaining = queue.length - pos;
  return (
    <View style={s.wrap}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={T.label}>{prompt?.kind === 'cloze' ? 'Điền từ còn thiếu' : 'Nhớ lại từ tiếng Anh'}</Text>
          {combo >= 2 ? <Pill icon="flame.fill" text={`×${combo}`} color={C.violet} bg={C.violetSoft} /> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {undoStack.length > 0 ? (
            <Pressable onPress={handleUndo} hitSlop={8} style={s.undoBtn}>
              <Icon name="arrow.uturn.backward" size={12} color={C.textDim} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setTypingMode((v) => !v);
            }}
            style={[s.modeChip, typingMode && s.modeChipOn]}
          >
            <Icon name="keyboard" size={12} color={typingMode ? C.blue : C.textDim} />
            <Text style={{ color: typingMode ? C.blue : C.textDim, fontSize: 11.5, fontWeight: '600' }}>Gõ</Text>
          </Pressable>
          <Text style={[T.mono, { color: C.textDim, fontSize: 12 }]}>còn {remaining}</Text>
        </View>
      </View>

      <View style={s.card}>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {card.pos ? <Pill text={card.pos} color={C.violet} bg={C.violetSoft} /> : null}
          {card.state === 'learning' ? <Pill text="học lại" color={C.amber} bg={C.amberSoft} /> : null}
          {cramMode ? <Pill text="ôn trước" color={C.blue} bg={C.blueSoft} /> : null}
        </View>
        {prompt?.kind === 'cloze' ? (
          <>
            <Text style={s.prompt}>{prompt.text}</Text>
            <Text style={[T.small, { marginTop: 8 }]}>Nghĩa: {card.meaningVi}</Text>
          </>
        ) : (
          <>
            <Text style={s.prompt}>{prompt?.text}</Text>
            <Text style={[T.small, { marginTop: 8 }]}>
              Gợi ý: bắt đầu bằng “{card.term.charAt(0).toUpperCase()}” · {card.term.split(' ').length} từ
            </Text>
          </>
        )}

        {typingMode && !flipped ? (
          <View style={s.typeBox}>
            <TextInput
              value={typed}
              onChangeText={setTyped}
              placeholder="Gõ từ / cụm từ tiếng Anh…"
              placeholderTextColor={C.textFaint}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => reveal(true)}
              style={s.typeInput}
            />
          </View>
        ) : null}

        {flipped ? (
          <Animated.View
            style={{
              opacity: flip,
              transform: [{ rotateX: flip.interpolate({ inputRange: [0, 1], outputRange: ['-70deg', '0deg'] }) }],
              marginTop: 18,
              paddingTop: 16,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderColor: C.border,
            }}
          >
            {spellResult ? (
              <View
                style={[
                  s.spellBanner,
                  {
                    backgroundColor: spellResult.exact ? C.greenSoft : spellResult.close ? C.amberSoft : C.redSoft,
                  },
                ]}
              >
                <Icon
                  name={spellResult.exact ? 'checkmark.circle.fill' : spellResult.close ? 'exclamationmark.circle.fill' : 'xmark.circle.fill'}
                  size={14}
                  color={spellResult.exact ? C.green : spellResult.close ? C.amber : C.red}
                />
                <Text
                  style={{
                    color: spellResult.exact ? C.green : spellResult.close ? C.amber : C.red,
                    fontSize: 13,
                    fontWeight: '600',
                    flex: 1,
                  }}
                >
                  {spellResult.exact
                    ? 'Chính xác tuyệt đối!'
                    : spellResult.close
                      ? `Gần đúng (bạn gõ: “${spellResult.input}”)`
                      : `Chưa khớp (bạn gõ: “${spellResult.input}”)`}
                </Text>
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={s.term}>{card.term}</Text>
                {card.ipa ? <Text style={[T.mono, { color: C.textDim, fontSize: 13, marginTop: 2 }]}>{card.ipa}</Text> : null}
              </View>
              <Pressable onPress={() => speak(card.term)} hitSlop={8} style={s.speakBtn}>
                <Icon name="speaker.wave.2.fill" size={16} color={C.blue} />
              </Pressable>
            </View>

            <Text style={[T.body, { marginTop: 8 }]}>{card.meaningVi}</Text>
            {card.note ? <Text style={[T.small, { color: C.blue, marginTop: 4 }]}>{card.note}</Text> : null}
            {card.example ? (
              <Pressable onPress={() => speak(card.example)} style={{ marginTop: 8, flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
                <Icon name="play.circle" size={14} color={C.textFaint} />
                <Highlighted text={card.example} terms={[card.surface ?? '', card.term]} style={{ ...T.dim, flex: 1, fontStyle: 'italic' }} />
              </Pressable>
            ) : null}
          </Animated.View>
        ) : null}
      </View>

      {!flipped ? (
        typingMode && typed.trim() ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Lật nhanh" variant="secondary" style={{ flex: 1 }} onPress={() => reveal(false)} />
            <Button title="Kiểm tra chính tả" icon="checkmark" style={{ flex: 2 }} onPress={() => reveal(true)} />
          </View>
        ) : (
          <Button title="Lật thẻ" icon="arrow.2.squarepath" onPress={() => reveal(false)} />
        )
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {GRADES.map((x) => (
            <Pressable
              key={x.g}
              onPress={() => grade(x.g)}
              style={({ pressed }) => [s.grade, { backgroundColor: x.bg, borderColor: x.color + '55' }, pressed && { opacity: 0.7 }]}
            >
              <Text style={{ color: x.color, fontWeight: '700', fontSize: 15 }}>{x.label}</Text>
              <Text style={[T.mono, { color: x.color, fontSize: 11, opacity: 0.8 }]}>{previewLabel(card, x.g)}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {timeUp ? (
        <Pressable onPress={onDone} style={s.timeUp}>
          <Icon name="clock.badge.checkmark" size={14} color={C.green} />
          <Text style={{ color: C.green, fontWeight: '600' }}>Hết 4 phút · Hoàn thành mục</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 18, gap: 14 },
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong, minHeight: 220 },
  prompt: { color: C.text, fontSize: 21, lineHeight: 30, fontWeight: '500', marginTop: 14, letterSpacing: -0.2 },
  term: { color: C.text, fontSize: 26, fontWeight: '700', letterSpacing: -0.5 },
  grade: { flex: 1, height: 58, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, gap: 2 },
  timeUp: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 10 },
  undoBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  modeChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 99, backgroundColor: C.card, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  modeChipOn: { backgroundColor: C.blueSoft, borderColor: C.blue },
  typeBox: { marginTop: 14, backgroundColor: C.bgElev, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong, paddingHorizontal: 12 },
  typeInput: { color: C.text, fontSize: 17, paddingVertical: 12 },
  spellBanner: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, marginBottom: 10 },
  speakBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: C.blueSoft },
});
