import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useStore } from '../store/useStore';
import { Card, Empty, Header, Icon, Pill, Screen } from '../components/ui';
import { C, T } from '../theme';
import { isDue } from '../lib/srs';
import { startOfDay } from '../lib/date';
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

  return (
    <Screen>
      <Header title="Kho từ vựng" subtitle={`${cards.length} thẻ · lưu trên máy`} />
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
      {!list.length ? <Empty icon="rectangle.stack" title="Không có thẻ" /> : null}
      {list.map((c) => {
        const expanded = open === c.id;
        const due = isDue(c);
        return (
          <Pressable key={c.id} onPress={() => setOpen(expanded ? null : c.id)}>
            <Card style={{ marginBottom: 8, paddingVertical: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>{c.term}</Text>
                  <Text style={T.small} numberOfLines={expanded ? undefined : 1}>
                    {c.meaningVi}
                  </Text>
                </View>
                <Pill text={dueLabel(c)} color={due ? C.amber : c.state === 'new' ? C.violet : C.textDim} bg={due ? C.amberSoft : c.state === 'new' ? C.violetSoft : undefined} />
              </View>
              {expanded ? (
                <View style={{ marginTop: 10, gap: 6 }}>
                  {c.ipa ? <Text style={[T.mono, { color: C.textDim, fontSize: 12 }]}>{c.ipa} · {c.pos}</Text> : null}
                  {c.example ? <Text style={[T.dim, { fontStyle: 'italic' }]}>{c.example}</Text> : null}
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
    </Screen>
  );
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card, borderRadius: 12, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  input: { flex: 1, color: C.text, paddingVertical: 11, fontSize: 15 },
  filters: { flexDirection: 'row', gap: 6, marginVertical: 12 },
  filter: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  filterOn: { backgroundColor: C.card2, borderColor: C.borderStrong },
});
