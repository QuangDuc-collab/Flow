import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Icon } from '../components/ui';
import { WordSheet, WordTarget } from '../components/WordSheet';
import { C, R, T } from '../theme';
import { fmtTime } from '../lib/segment';
import type { Sentence, VocabItem } from '../types';
import type { StepProps } from './types';

export const RATES = [0.85, 1, 1.15];

interface Token {
  text: string;
  word: string;
  vocab?: VocabItem;
}

function tokenize(s: Sentence, vocab: VocabItem[]): Token[] {
  const lower = s.text.toLowerCase();
  const ranges: { a: number; b: number; v: VocabItem }[] = [];
  for (const v of vocab) {
    for (const t of [v.surface, v.term].filter(Boolean) as string[]) {
      const i = lower.indexOf(t.toLowerCase());
      if (i >= 0) {
        ranges.push({ a: i, b: i + t.length, v });
        break;
      }
    }
  }
  const out: Token[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s.text))) {
    const a = m.index;
    const b = a + m[0].length;
    const r = ranges.find((x) => a < x.b && b > x.a);
    out.push({ text: m[0], word: m[0].replace(/^[^\w']+|[^\w']+$/g, ''), vocab: r?.v });
  }
  return out;
}

export function ListenStep({ lesson, segment, player, time, playing, onDone, timeUp, mode }: StepProps) {
  const [pass, setPass] = useState<1 | 2>(1);
  const [rate, setRate] = useState(1);
  const [target, setTarget] = useState<WordTarget | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const ys = useRef<number[]>([]);
  const lastDrag = useRef(0);
  const sentences = segment?.sentences ?? [];
  const vocab = segment?.vocab ?? [];
  const tokens = useMemo(() => sentences.map((s) => tokenize(s, vocab)), [sentences, vocab]);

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

  return (
    <View style={{ flex: 1 }}>
      <View style={s.controls}>
        <Pressable onPress={() => playFrom(Math.max(segment.start, time - 5))} style={s.ctrl} hitSlop={6}>
          <Icon name="gobackward.5" size={20} />
        </Pressable>
        <Pressable onPress={toggle} style={[s.ctrl, s.playBtn]} hitSlop={6}>
          <Icon name={playing ? 'pause.fill' : 'play.fill'} size={20} color="#fff" />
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
        {[1, 2].map((p) => (
          <Pressable key={p} onPress={() => setPass(p as 1 | 2)} style={[s.pass, pass === p && s.passOn]}>
            <Icon name={p === 1 ? 'ear' : 'text.viewfinder'} size={14} color={pass === p ? C.text : C.textDim} />
            <Text style={{ color: pass === p ? C.text : C.textDim, fontWeight: '600', fontSize: 13 }}>{p === 1 ? 'Lượt 1 · Nghe chay' : 'Lượt 2 · Đọc hiểu'}</Text>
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
          {pass === 1 ? 'Chỉ nghe và nắm ý chính. Chạm vào một dòng để nghe lại câu đó.' : 'Chạm vào từ bất kỳ để xem nghĩa và lưu. Chạm mốc thời gian để nghe lại câu.'}
        </Text>
        {sentences.map((sen, i) => {
          const isActive = i === active;
          return (
            <Pressable
              key={i}
              onLayout={(e) => (ys.current[i] = e.nativeEvent.layout.y)}
              onPress={() => playFrom(sen.start)}
              style={[s.row, isActive && s.rowActive]}
            >
              <Pressable onPress={() => playFrom(sen.start)} hitSlop={6}>
                <Text style={[T.mono, s.ts, isActive && { color: C.blue }]}>{fmtTime(sen.start)}</Text>
              </Pressable>
              {pass === 1 ? (
                <View style={s.bars}>
                  {tokens[i].map((t, j) => (
                    <View key={j} style={[s.barWord, { width: Math.min(90, 6 + t.text.length * 6.2) }, isActive && { backgroundColor: 'rgba(76,141,255,0.45)' }]} />
                  ))}
                </View>
              ) : (
                <Text style={[s.text, isActive ? { color: C.text } : { color: C.textDim }]}>
                  {tokens[i].map((t, j) => (
                    <Text
                      key={j}
                      onPress={() => t.word && setTarget({ word: t.word, sentence: sen, vocab: t.vocab })}
                      style={t.vocab ? s.target : undefined}
                    >
                      {t.text}
                      {j < tokens[i].length - 1 ? ' ' : ''}
                    </Text>
                  ))}
                </Text>
              )}
            </Pressable>
          );
        })}
        <Button
          style={{ marginTop: 18 }}
          title={timeUp ? 'Hết giờ · Hoàn thành mục' : 'Hoàn thành mục'}
          icon="checkmark"
          variant={timeUp || pass === 2 ? 'primary' : 'secondary'}
          onPress={onDone}
        />
        {mode === 'emergency' ? <Text style={[T.small, { textAlign: 'center', marginTop: 8 }]}>Chế độ khẩn cấp: nghe lướt 2 phút là đủ.</Text> : null}
      </ScrollView>
      <WordSheet target={target} onClose={() => setTarget(null)} videoId={lesson.videoId} lessonId={lesson.id} />
    </View>
  );
}

const s = StyleSheet.create({
  controls: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 12 },
  ctrl: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  playBtn: { backgroundColor: C.blue, borderColor: C.blue },
  rates: { flex: 1, flexDirection: 'row', backgroundColor: C.card, borderRadius: 12, padding: 3, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  rate: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 9 },
  rateOn: { backgroundColor: C.card2, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  passRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 18, paddingTop: 10 },
  pass: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  passOn: { backgroundColor: C.violetSoft, borderColor: 'rgba(155,123,255,0.5)' },
  row: { flexDirection: 'row', gap: 12, paddingVertical: 10, paddingHorizontal: 10, borderRadius: R.md, marginHorizontal: -10 },
  rowActive: { backgroundColor: 'rgba(76,141,255,0.08)' },
  ts: { color: C.textFaint, fontSize: 11, marginTop: 4, width: 34 },
  text: { flex: 1, fontSize: 17, lineHeight: 26 },
  target: { color: C.blue, fontWeight: '700', textDecorationLine: 'underline', textDecorationColor: 'rgba(76,141,255,0.5)' },
  bars: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 6 },
  barWord: { height: 12, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.08)' },
});
