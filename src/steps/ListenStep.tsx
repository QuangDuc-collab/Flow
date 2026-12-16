import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Button, Icon } from '../components/ui';
import { WordSheet, WordTarget } from '../components/WordSheet';
import { C, R, T } from '../theme';
import { fmtTime } from '../lib/segment';
import { findTermRange } from '../lib/srs';
import type { Sentence, VocabItem } from '../types';
import type { StepProps } from './types';

export const RATES = [0.85, 1, 1.15];

interface Token {
  text: string;
  word: string;
  vocab?: VocabItem;
  clozeCandidate?: boolean;
}

function tokenize(s: Sentence, vocab: VocabItem[], senIdx: number): Token[] {
  const ranges: { a: number; b: number; v: VocabItem }[] = [];
  for (const v of vocab) {
    for (const t of [v.surface, v.term].filter(Boolean) as string[]) {
      const r = findTermRange(s.text, t);
      if (r) {
        ranges.push({ a: r[0], b: r[1], v });
        break;
      }
    }
  }
  const out: Token[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  let pickedFallback = false;
  while ((m = re.exec(s.text))) {
    const a = m.index;
    const b = a + m[0].length;
    const r = ranges.find((x) => a < x.b && b > x.a);
    const word = m[0].replace(/^[^\w']+|[^\w']+$/g, '');
    // Ở Lượt 3 (Nghe điền từ), ẩn từ mục tiêu B2–C1 hoặc 1 từ dài >= 7 ký tự mỗi 2 câu
    const isLongKey = !ranges.length && !pickedFallback && senIdx % 2 === 0 && word.length >= 7 && /^[a-z]+$/i.test(word);
    if (isLongKey) pickedFallback = true;
    out.push({ text: m[0], word, vocab: r?.v, clozeCandidate: !!r || isLongKey });
  }
  return out;
}

export function ListenStep({ lesson, segment, player, time, playing, onDone, timeUp, mode }: StepProps) {
  const [pass, setPass] = useState<1 | 2 | 3>(1);
  const [rate, setRate] = useState(1);
  const [target, setTarget] = useState<WordTarget | null>(null);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const ys = useRef<number[]>([]);
  const lastDrag = useRef(0);
  const sentences = segment?.sentences ?? [];
  const vocab = segment?.vocab ?? [];
  const tokens = useMemo(() => sentences.map((s, i) => tokenize(s, vocab, i)), [sentences, vocab]);

  useEffect(() => {
    if (segment) player.current?.seek(segment.start, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segment?.index]);

  let active = -1;
  for (let i = 0; i < sentences.length; i++) {
    if (sentences[i].start <= time + 0.15) active = i;
    else break;
  }
  if (segment && (time < segment.start - 1 || time > segment.end + 1)) active = -1;

  useEffect(() => {
    if (active < 0 || Date.now() - lastDrag.current < 3000) return;
    const y = ys.current[active];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 90), animated: true });
  }, [active]);

  if (!segment || !lesson) return null;

  const playFrom = (t: number) => player.current?.clip(t, segment.end + 0.3);
  const toggle = () => {
    if (playing) player.current?.pause();
    else playFrom(time < segment.start - 0.5 || time >= segment.end - 0.3 ? segment.start : time);
  };
  const changeRate = (r: number) => {
    setRate(r);
    player.current?.setRate(r);
  };

  const openWord = (t: Token, sen: Sentence) => {
    if (!t.word) return;
    player.current?.pause();
    Haptics.selectionAsync().catch(() => {});
    setTarget({ word: t.word, sentence: sen, vocab: t.vocab });
  };

  const revealCloze = (key: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setRevealed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={s.controls}>
        <Pressable onPress={() => playFrom(Math.max(segment.start, time - 5))} style={s.ctrl} hitSlop={6}>
          <Icon name="gobackward.5" size={19} />
        </Pressable>
        <Pressable onPress={toggle} style={[s.ctrl, s.playBtn]} hitSlop={6}>
          <Icon name={playing ? 'pause.fill' : 'play.fill'} size={20} color="#fff" />
        </Pressable>
        <Pressable onPress={() => playFrom(Math.min(segment.end - 0.5, Math.max(segment.start, time + 5)))} style={s.ctrl} hitSlop={6}>
          <Icon name="goforward.5" size={19} />
        </Pressable>
        <View style={s.rates}>
          {RATES.map((r) => (
            <Pressable key={r} onPress={() => changeRate(r)} style={[s.rate, rate === r && s.rateOn]}>
              <Text style={[T.mono, { fontSize: 12.5, color: rate === r ? C.text : C.textDim }]}>{r.toFixed(r === 1 ? 1 : 2)}x</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={s.passRow}>
        {(
          [
            [1, 'ear', '1 · Nghe chay'],
            [2, 'text.viewfinder', '2 · Đọc hiểu'],
            [3, 'eye.slash', '3 · Nghe điền từ'],
          ] as [1 | 2 | 3, any, string][]
        ).map(([p, ic, label]) => (
          <Pressable key={p} onPress={() => setPass(p)} style={[s.pass, pass === p && s.passOn]}>
            <Icon name={ic} size={13} color={pass === p ? C.text : C.textDim} />
            <Text style={{ color: pass === p ? C.text : C.textDim, fontWeight: '600', fontSize: 12 }} numberOfLines={1}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 18, paddingBottom: 140 }}
        onScrollBeginDrag={() => (lastDrag.current = Date.now())}
      >
        <Text style={[T.small, { marginBottom: 12 }]}>
          {pass === 1
            ? 'Chỉ nghe và nắm ý chính. Chạm vào dòng bất kỳ để nghe lại câu đó.'
            : pass === 2
              ? 'Chạm mốc giờ bên trái để phát câu · Chạm từ bất kỳ để tạm dừng và tra nghĩa.'
              : 'Nghe bắt từ khoá B2–C1 bị ẩn. Chạm vào ô [ ••• ] để tự kiểm tra từ bạn vừa nghe.'}
        </Text>
        {sentences.map((sen, i) => {
          const isActive = i === active;
          return (
            <View
              key={i}
              onLayout={(e) => (ys.current[i] = e.nativeEvent.layout.y)}
              style={[s.row, isActive && s.rowActive]}
            >
              <Pressable onPress={() => playFrom(sen.start)} hitSlop={8} style={s.tsBtn}>
                <Text style={[T.mono, s.ts, isActive && { color: C.blue }]}>{fmtTime(sen.start)}</Text>
              </Pressable>

              {pass === 1 ? (
                <Pressable onPress={() => playFrom(sen.start)} style={s.bars}>
                  {tokens[i].map((t, j) => (
                    <View
                      key={j}
                      style={[
                        s.barWord,
                        { width: Math.min(90, 6 + t.text.length * 6.2) },
                        isActive && { backgroundColor: 'rgba(76,141,255,0.45)' },
                      ]}
                    />
                  ))}
                </Pressable>
              ) : pass === 2 ? (
                <Text style={[s.text, isActive ? { color: C.text } : { color: C.textDim }]}>
                  {tokens[i].map((t, j) => (
                    <Text key={j} onPress={() => openWord(t, sen)} style={t.vocab ? s.target : undefined}>
                      {t.text}
                      {j < tokens[i].length - 1 ? ' ' : ''}
                    </Text>
                  ))}
                </Text>
              ) : (
                <Text style={[s.text, isActive ? { color: C.text } : { color: C.textDim }]}>
                  {tokens[i].map((t, j) => {
                    const cKey = `${i}-${j}`;
                    const isHidden = t.clozeCandidate && !revealed[cKey];
                    if (t.clozeCandidate) {
                      return (
                        <Text
                          key={j}
                          onPress={() => revealCloze(cKey)}
                          style={isHidden ? s.clozeBlank : s.clozeRevealed}
                        >
                          {isHidden ? ` [${'•'.repeat(Math.min(8, Math.max(3, t.word.length)))}] ` : t.text}
                          {!isHidden && j < tokens[i].length - 1 ? ' ' : ''}
                        </Text>
                      );
                    }
                    return (
                      <Text key={j} onPress={() => playFrom(sen.start)}>
                        {t.text}
                        {j < tokens[i].length - 1 ? ' ' : ''}
                      </Text>
                    );
                  })}
                </Text>
              )}
            </View>
          );
        })}
        <Button
          style={{ marginTop: 18 }}
          title={timeUp ? 'Hết giờ · Hoàn thành mục' : 'Hoàn thành mục'}
          icon="checkmark"
          variant={timeUp || pass >= 2 ? 'primary' : 'secondary'}
          onPress={onDone}
        />
        {mode === 'emergency' ? <Text style={[T.small, { textAlign: 'center', marginTop: 8 }]}>Chế độ khẩn cấp: nghe lướt 2 phút là đủ.</Text> : null}
      </ScrollView>
      <WordSheet target={target} onClose={() => setTarget(null)} videoId={lesson.videoId} lessonId={lesson.id} />
    </View>
  );
}

const s = StyleSheet.create({
  controls: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingTop: 12 },
  ctrl: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  playBtn: { backgroundColor: C.blue, borderColor: C.blue },
  rates: { flex: 1, flexDirection: 'row', backgroundColor: C.card, borderRadius: 12, padding: 3, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  rate: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9 },
  rateOn: { backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  passRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 18, paddingTop: 10 },
  pass: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 9, paddingHorizontal: 6, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  passOn: { backgroundColor: C.violetSoft, borderColor: 'rgba(155,123,255,0.5)' },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 10, paddingHorizontal: 10, borderRadius: R.md, marginHorizontal: -10 },
  rowActive: { backgroundColor: 'rgba(76,141,255,0.08)' },
  tsBtn: { paddingTop: 4, paddingRight: 2 },
  ts: { color: C.textFaint, fontSize: 11, width: 34 },
  text: { flex: 1, fontSize: 17, lineHeight: 26 },
  target: { color: C.blue, fontWeight: '700', textDecorationLine: 'underline', textDecorationColor: 'rgba(76,141,255,0.5)' },
  clozeBlank: { color: C.violet, fontWeight: '700', backgroundColor: C.violetSoft },
  clozeRevealed: { color: C.green, fontWeight: '700' },
  bars: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 6 },
  barWord: { height: 12, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.08)' },
});
