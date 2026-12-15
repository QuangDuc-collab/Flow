import React, { useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useStore } from '../store/useStore';
import { cloze, dueCards, previewLabel } from '../lib/srs';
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

export function ReviewStep({ onDone, timeUp, mode }: StepProps) {
  const gradeCard = useStore((s) => s.gradeCard);
  // Chụp danh sách thẻ đến hạn khi vào mục (thẻ "Quên" sẽ quay lại cuối hàng)
  const [queue, setQueue] = useState<Card[]>(() => {
    const all = dueCards(useStore.getState().cards);
    return mode === 'emergency' ? all.slice(0, 15) : all;
  });
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [stats, setStats] = useState({ done: 0, again: 0 });
  const flip = useRef(new Animated.Value(0)).current;

  const card = queue[pos];
  const prompt = useMemo(() => {
    if (!card) return null;
    const c = card.example ? cloze(card.example, card.term, card.surface) : null;
    // Xen kẽ: câu khuyết từ ↔ nghĩa tiếng Việt
    const useCloze = !!c && (pos + card.term.length) % 2 === 0;
    return useCloze ? { kind: 'cloze' as const, text: c! } : { kind: 'meaning' as const, text: card.meaningVi };
  }, [card, pos]);

  const reveal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setFlipped(true);
    flip.setValue(0);
    Animated.spring(flip, { toValue: 1, useNativeDriver: true, friction: 8, tension: 60 }).start();
  };

  const grade = (g: Grade) => {
    if (!card) return;
    Haptics.selectionAsync().catch(() => {});
    const updated = gradeCard(card.id, g);
    setStats((s) => ({ done: s.done + 1, again: s.again + (g === 1 ? 1 : 0) }));
    if (g === 1 && updated) setQueue((q) => [...q, updated]);
    setFlipped(false);
    setPos((p) => p + 1);
  };

  if (!queue.length) {
    return (
      <View style={s.wrap}>
        <Empty icon="checkmark.seal" title="Không có thẻ đến hạn" text="Tuyệt! Hôm nay không có từ nào cần ôn. Hãy chuyển sang nạp từ mới." />
        <Button title="Hoàn thành mục" icon="arrow.right" onPress={onDone} />
      </View>
    );
  }

  if (!card) {
    return (
      <View style={s.wrap}>
        <Empty icon="sparkles" title="Đã ôn xong" text={`${stats.done} lượt ôn · ${stats.again} lần quên. Thẻ sẽ quay lại đúng lúc bạn sắp quên.`} />
        <Button title="Hoàn thành mục" icon="arrow.right" onPress={onDone} />
      </View>
    );
  }

  const remaining = queue.length - pos;
  return (
    <View style={s.wrap}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={T.label}>{prompt?.kind === 'cloze' ? 'Điền từ còn thiếu' : 'Nhớ lại từ tiếng Anh'}</Text>
        <Text style={[T.mono, { color: C.textDim, fontSize: 12 }]}>còn {remaining}</Text>
      </View>

      <View style={s.card}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {card.pos ? <Pill text={card.pos} color={C.violet} bg={C.violetSoft} /> : null}
          {card.state === 'learning' ? <Pill text="học lại" color={C.amber} bg={C.amberSoft} /> : null}
        </View>
        {prompt?.kind === 'cloze' ? (
          <Text style={s.prompt}>{prompt.text}</Text>
        ) : (
          <>
            <Text style={s.prompt}>{prompt?.text}</Text>
            <Text style={[T.small, { marginTop: 8 }]}>
              Gợi ý: bắt đầu bằng “{card.term.charAt(0)}” · {card.term.split(' ').length} từ
            </Text>
          </>
        )}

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
            <Text style={s.term}>{card.term}</Text>
            {card.ipa ? <Text style={[T.mono, { color: C.textDim, fontSize: 13, marginTop: 2 }]}>{card.ipa}</Text> : null}
            <Text style={[T.body, { marginTop: 8 }]}>{card.meaningVi}</Text>
            {card.example ? <Highlighted text={card.example} terms={[card.surface ?? '', card.term]} style={{ ...T.dim, marginTop: 8, fontStyle: 'italic' }} /> : null}
          </Animated.View>
        ) : null}
      </View>

      {!flipped ? (
        <Button title="Lật thẻ" icon="arrow.2.squarepath" onPress={reveal} />
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {GRADES.map((x) => (
            <Pressable key={x.g} onPress={() => grade(x.g)} style={({ pressed }) => [s.grade, { backgroundColor: x.bg, borderColor: x.color + '55' }, pressed && { opacity: 0.7 }]}>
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
});
