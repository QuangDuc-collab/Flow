import React, { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useStore } from '../store/useStore';
import { Button, Card, Empty, Header, Icon, Pill, Screen } from '../components/ui';
import { C, R, T } from '../theme';
import { isDue } from '../lib/srs';
import { startOfDay } from '../lib/date';
import { speak } from '../lib/speech';
import { generateCardDraft, lookupFreeDictionary } from '../lib/gemini';
import type { Card as CardT } from '../types';

type Filter = 'all' | 'due' | 'new' | 'learned';

const dueLabel = (c: CardT) => {
  if (c.state === 'new') return 'mới';
  if (isDue(c)) return 'đến hạn';
  const d = Math.round((startOfDay(new Date(c.due)).getTime() - startOfDay().getTime()) / 86400000);
  return d <= 1 ? 'ngày mai' : `${d} ngày nữa`;
};

export default function Vocab() {
  const cards = useStore((s) => s.cards);
  const del = useStore((s) => s.deleteCard);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return cards
      .filter((c) => (!k ? true : c.term.toLowerCase().includes(k) || c.meaningVi.toLowerCase().includes(k)))
      .filter((c) => (filter === 'due' ? isDue(c) : filter === 'new' ? c.state === 'new' : filter === 'learned' ? c.state !== 'new' && c.interval >= 7 : true))
      .sort((a, b) => a.due - b.due);
  }, [cards, q, filter]);

  const counts = {
    all: cards.length,
    due: cards.filter((c) => isDue(c)).length,
    new: cards.filter((c) => c.state === 'new').length,
    learned: cards.filter((c) => c.state !== 'new' && c.interval >= 7).length,
  };

  const exportAnkiTsv = async () => {
    if (!cards.length) return;
    const tsv = cards
      .map((c) => {
        const clean = (x = '') => x.replace(/[\t\r\n]+/g, ' ').trim();
        return [clean(c.term), clean(c.ipa), clean(c.pos), clean(c.meaningVi), clean(c.example), clean(c.note)].join('\t');
      })
      .join('\n');
    try {
      await Share.share({ message: tsv, title: 'Flow20-Vocab.tsv' });
    } catch {
      /* ignore */
    }
  };

  return (
    <Screen>
      <Header
        title="Kho từ vựng"
        subtitle={`${cards.length} thẻ · lưu ngoại tuyến`}
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable onPress={exportAnkiTsv} hitSlop={8}>
              <Icon name="square.and.arrow.up" size={17} color={C.textDim} />
            </Pressable>
            <Pressable onPress={() => setAdding(true)} hitSlop={8} style={s.addBtn}>
              <Icon name="plus" size={15} color="#fff" weight="bold" />
            </Pressable>
          </View>
        }
      />

      {counts.due > 0 ? (
        <Pressable
          onPress={() => router.push({ pathname: '/session', params: { step: 'review' } })}
          style={s.dueBanner}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="bolt.fill" size={14} color={C.blue} />
            <Text style={{ color: C.text, fontWeight: '600', fontSize: 14 }}>{counts.due} thẻ đến hạn ôn hôm nay</Text>
          </View>
          <Text style={{ color: C.blue, fontWeight: '600', fontSize: 13 }}>Ôn ngay →</Text>
        </Pressable>
      ) : null}

      <View style={s.search}>
        <Icon name="magnifyingglass" size={14} color={C.textFaint} />
        <TextInput value={q} onChangeText={setQ} placeholder="Tìm từ hoặc nghĩa…" placeholderTextColor={C.textFaint} style={s.input} autoCapitalize="none" />
      </View>
      <View style={s.filters}>
        {(
          [
            ['all', 'Tất cả'],
            ['due', 'Đến hạn'],
            ['new', 'Mới'],
            ['learned', 'Đã vững'],
          ] as [Filter, string][]
        ).map(([k, label]) => (
          <Pressable key={k} onPress={() => setFilter(k)} style={[s.filter, filter === k && s.filterOn]}>
            <Text style={{ color: filter === k ? C.text : C.textDim, fontSize: 13, fontWeight: '600' }}>
              {label} <Text style={T.mono}>{counts[k]}</Text>
            </Text>
          </Pressable>
        ))}
      </View>
      {!list.length ? <Empty icon="rectangle.stack" title="Không có thẻ" text="Bấm dấu + ở góc trên phải để thêm từ vựng mới." /> : null}
      {list.map((c) => {
        const expanded = open === c.id;
        const due = isDue(c);
        return (
          <Pressable key={c.id} onPress={() => setOpen(expanded ? null : c.id)}>
            <Card style={{ marginBottom: 8, paddingVertical: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    speak(c.term);
                  }}
                  hitSlop={8}
                  style={s.speakMini}
                >
                  <Icon name="speaker.wave.2.fill" size={13} color={C.blue} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>{c.term}</Text>
                  <Text style={T.small} numberOfLines={expanded ? undefined : 1}>
                    {c.meaningVi}
                  </Text>
                </View>
                <Pill
                  text={dueLabel(c)}
                  color={due ? C.amber : c.state === 'new' ? C.violet : C.textDim}
                  bg={due ? C.amberSoft : c.state === 'new' ? C.violetSoft : undefined}
                />
              </View>
              {expanded ? (
                <View style={{ marginTop: 10, gap: 6 }}>
                  {c.ipa || c.pos ? (
                    <Text style={[T.mono, { color: C.textDim, fontSize: 12 }]}>
                      {[c.ipa, c.pos].filter(Boolean).join(' · ')}
                    </Text>
                  ) : null}
                  {c.note ? <Text style={[T.small, { color: C.blue }]}>{c.note}</Text> : null}
                  {c.example ? (
                    <Pressable onPress={() => speak(c.example)}>
                      <Text style={[T.dim, { fontStyle: 'italic' }]}>“{c.example}”</Text>
                    </Pressable>
                  ) : null}
                  <Text style={[T.mono, { color: C.textFaint, fontSize: 11 }]}>
                    khoảng {c.interval}n · ease {c.ease.toFixed(2)} · {c.reps} lần ôn · quên {c.lapses}
                  </Text>
                  <Pressable
                    onPress={() =>
                      Alert.alert('Xoá thẻ?', c.term, [
                        { text: 'Huỷ', style: 'cancel' },
                        { text: 'Xoá', style: 'destructive', onPress: () => del(c.id) },
                      ])
                    }
                    style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 4 }}
                  >
                    <Icon name="trash" size={12} color={C.red} />
                    <Text style={{ color: C.red, fontSize: 12 }}>Xoá thẻ</Text>
                  </Pressable>
                </View>
              ) : null}
            </Card>
          </Pressable>
        );
      })}

      <AddCardModal visible={adding} onClose={() => setAdding(false)} />
    </Screen>
  );
}

function AddCardModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const settings = useStore((s) => s.settings);
  const queue = useStore((s) => s.queueForReview);
  const [term, setTerm] = useState('');
  const [ipa, setIpa] = useState('');
  const [pos, setPos] = useState('');
  const [meaningVi, setMeaningVi] = useState('');
  const [note, setNote] = useState('');
  const [example, setExample] = useState('');
  const [surface, setSurface] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setTerm('');
    setIpa('');
    setPos('');
    setMeaningVi('');
    setNote('');
    setExample('');
    setSurface('');
  };

  const autoFill = async () => {
    const t = term.trim();
    if (!t) {
      Alert.alert('Nhập từ hoặc cụm từ tiếng Anh trước');
      return;
    }
    setBusy(true);
    try {
      if (settings.geminiKey) {
        const r = await generateCardDraft(t, settings.geminiKey, settings.geminiModel);
        setTerm(r.term);
        setSurface(r.surface);
        setIpa(r.ipa);
        setPos(r.pos);
        setMeaningVi(r.meaningVi);
        setNote(r.note);
        setExample(r.example);
      } else {
        const r = await lookupFreeDictionary(t);
        if (!r) throw new Error('Chưa có Gemini API key và không tìm thấy trong từ điển miễn phí.');
        setTerm(r.term);
        setIpa(r.ipa);
        setPos(r.pos);
        setMeaningVi(r.meaningVi);
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e: any) {
      Alert.alert('Chưa tự điền được', e?.message ?? 'Hãy kiểm tra kết nối hoặc nhập thủ công.');
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!term.trim() || !meaningVi.trim()) {
      Alert.alert('Thiếu thông tin', 'Cần có ít nhất Từ/cụm từ tiếng Anh và Nghĩa tiếng Việt.');
      return;
    }
    const ok = queue({
      term: term.trim(),
      surface: surface.trim() || undefined,
      ipa: ipa.trim(),
      pos: pos.trim(),
      meaningVi: meaningVi.trim(),
      note: note.trim() || undefined,
      example: example.trim(),
    });
    if (!ok) {
      Alert.alert('Từ này đã có trong kho từ vựng');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    reset();
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={s.backdrop} onPress={onClose} />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 18 }]}>
          <View style={s.grabber} />
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={T.h2}>Thêm từ / cụm từ B2–C1</Text>
            <Text style={[T.small, { marginTop: 4 }]}>Nhập từ hoặc collocation rồi bấm Tự điền bằng AI để lấy IPA, nghĩa và ví dụ chuẩn.</Text>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
              <TextInput
                value={term}
                onChangeText={setTerm}
                placeholder="VD: walk on eggshells"
                placeholderTextColor={C.textFaint}
                autoCapitalize="none"
                style={[s.field, { flex: 1 }]}
              />
              <Button title="AI điền" small icon="sparkles" loading={busy} onPress={autoFill} />
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TextInput value={ipa} onChangeText={setIpa} placeholder="IPA (/.../)" placeholderTextColor={C.textFaint} autoCapitalize="none" style={[s.field, { flex: 1 }]} />
              <TextInput value={pos} onChangeText={setPos} placeholder="Từ loại (idiom, verb…)" placeholderTextColor={C.textFaint} autoCapitalize="none" style={[s.field, { flex: 1 }]} />
            </View>

            <TextInput
              value={meaningVi}
              onChangeText={setMeaningVi}
              placeholder="Nghĩa tiếng Việt sát ngữ cảnh"
              placeholderTextColor={C.textFaint}
              style={[s.field, { marginTop: 10 }]}
            />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Ghi chú IELTS / sắc thái / đồng nghĩa (tuỳ chọn)"
              placeholderTextColor={C.textFaint}
              style={[s.field, { marginTop: 10 }]}
            />
            <TextInput
              value={example}
              onChangeText={setExample}
              placeholder="Câu ví dụ tiếng Anh (tuỳ chọn)"
              placeholderTextColor={C.textFaint}
              multiline
              style={[s.field, { marginTop: 10, minHeight: 68, textAlignVertical: 'top' }]}
            />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
              <Button title="Huỷ" variant="secondary" style={{ flex: 1 }} onPress={onClose} />
              <Button title="Lưu vào SRS" icon="plus" style={{ flex: 2 }} onPress={save} />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  addBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  dueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    backgroundColor: C.blueSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(76,141,255,0.35)',
    marginBottom: 10,
  },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  input: { flex: 1, color: C.text, paddingVertical: 11, fontSize: 15 },
  filters: { flexDirection: 'row', gap: 6, marginVertical: 12 },
  filter: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  filterOn: { backgroundColor: C.card2, borderColor: C.borderStrong },
  speakMini: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: C.blueSoft },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { maxHeight: '85%', backgroundColor: C.card, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  grabber: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: C.borderStrong, marginBottom: 14 },
  field: { backgroundColor: C.bgElev, color: C.text, fontSize: 15, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
});
