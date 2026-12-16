import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store/useStore';
import { lookupFreeDictionary, lookupWord, Lookup } from '../lib/gemini';
import { speak } from '../lib/speech';
import { Button, Icon, Pill } from './ui';
import { C, R, T } from '../theme';
import type { Sentence, VocabItem } from '../types';

export interface WordTarget {
  word: string;
  sentence: Sentence;
  vocab?: VocabItem;
}

const cache = new Map<string, Lookup>();

export function WordSheet({ target, onClose, videoId, lessonId }: { target: WordTarget | null; onClose: () => void; videoId?: string; lessonId?: string }) {
  const insets = useSafeAreaInsets();
  const settings = useStore((s) => s.settings);
  const queue = useStore((s) => s.queueForReview);
  const cards = useStore((s) => s.cards);
  const [data, setData] = useState<Lookup | null>(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!target) return;
    setSaved(false);
    setNote('');
    if (target.vocab) {
      const v = target.vocab;
      setData({ term: v.term, ipa: v.ipa, pos: v.pos, meaningVi: v.meaningVi, note: v.note });
      return;
    }
    const key = `${target.word}|${target.sentence.text}`;
    if (cache.has(key)) {
      setData(cache.get(key)!);
      return;
    }
    let alive = true;
    setData(null);
    setLoading(true);
    (async () => {
      let r: Lookup | null = null;
      if (settings.geminiKey) {
        try {
          r = await lookupWord(target.word, target.sentence.text, settings.geminiKey, settings.geminiModel);
        } catch {
          r = null;
        }
      }
      if (!r) {
        r = await lookupFreeDictionary(target.word);
        if (r && alive) {
          setNote(
            settings.geminiKey
              ? 'Không gọi được Gemini — đang hiển thị định nghĩa tiếng Anh.'
              : 'Định nghĩa tiếng Anh (thêm Gemini key để có nghĩa tiếng Việt theo ngữ cảnh).',
          );
        }
      }
      if (!alive) return;
      if (r) cache.set(key, r);
      setData(r ?? { term: target.word, ipa: '', pos: '', meaningVi: '' });
      if (!r) setNote('Không tra được từ này khi ngoại tuyến.');
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [target, settings.geminiKey, settings.geminiModel]);

  const exists = !!data && cards.some((c) => c.term.toLowerCase() === data.term.toLowerCase());

  const save = () => {
    if (!data || !target) return;
    const ok = queue({
      term: data.term,
      ipa: data.ipa,
      pos: data.pos,
      meaningVi: data.meaningVi || '(chưa có nghĩa)',
      note: data.note,
      example: target.sentence.text,
      surface: target.vocab?.surface ?? target.word,
      start: target.sentence.start,
      end: target.sentence.end,
      videoId,
      lessonId,
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSaved(ok || true);
  };

  return (
    <Modal visible={!!target} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 18 }]}>
        <View style={s.grabber} />
        {loading || !data ? (
          <View style={{ paddingVertical: 30, alignItems: 'center' }}>
            <ActivityIndicator color={C.blue} />
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: 1 }}>
                <Text style={s.term}>{data.term}</Text>
                {data.pos ? <Pill text={data.pos} color={C.violet} bg={C.violetSoft} /> : null}
                {target?.vocab ? <Pill text="từ mục tiêu" color={C.blue} bg={C.blueSoft} /> : null}
              </View>
              <Pressable onPress={() => speak(data.term)} hitSlop={8} style={s.speakBtn}>
                <Icon name="speaker.wave.2.fill" size={16} color={C.blue} />
              </Pressable>
            </View>
            {data.ipa ? <Text style={[T.mono, { color: C.textDim, marginTop: 4 }]}>{data.ipa}</Text> : null}
            <Text style={[T.body, { marginTop: 12, fontSize: 17 }]}>{data.meaningVi || '—'}</Text>
            {data.note ? <Text style={[T.small, { marginTop: 6, color: C.blue }]}>{data.note}</Text> : null}
            {note ? <Text style={[T.small, { marginTop: 8, color: C.amber }]}>{note}</Text> : null}
            <Pressable onPress={() => target?.sentence.text && speak(target.sentence.text)}>
              <Text style={[T.dim, { marginTop: 12, fontStyle: 'italic' }]} numberOfLines={3}>
                “{target?.sentence.text}”
              </Text>
            </Pressable>
            <Button
              style={{ marginTop: 18 }}
              icon={saved || exists ? 'checkmark' : 'plus'}
              title={saved ? 'Đã lưu vào hàng đợi ôn tập' : exists ? 'Đã có trong kho từ' : 'Lưu vào ôn tập'}
              variant={saved || exists ? 'secondary' : 'primary'}
              disabled={saved || exists}
              onPress={save}
            />
          </>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: C.card, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  grabber: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: C.borderStrong, marginBottom: 14 },
  term: { color: C.text, fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  speakBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: C.blueSoft },
});
