import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '../store/useStore';
import { Card, Empty, FadeIn, Header, Icon, Pill, Screen } from '../components/ui';
import { C, T } from '../theme';
import { fmtTime } from '../lib/segment';
import { thumbUrl } from '../lib/youtube';
import { ensureSegmentProcessed } from '../lib/lessons';

export default function Library() {
  const lessons = useStore((s) => s.lessons);
  const activeId = useStore((s) => s.activeLessonId);
  const setActive = useStore((s) => s.setActiveLesson);
  const remove = useStore((s) => s.removeLesson);
  const hasKey = useStore((s) => !!s.settings.geminiKey);
  const [open, setOpen] = useState<string | null>(activeId);
  const [busy, setBusy] = useState<string | null>(null);

  const reprocess = async (lessonId: string, idx: number) => {
    setBusy(`${lessonId}-${idx}`);
    const r = await ensureSegmentProcessed(lessonId, idx, true);
    setBusy(null);
    Alert.alert(r.warning ? 'Chưa xử lý được bằng AI' : 'Đã xử lý lại bằng AI', r.warning ?? 'Đã cập nhật dấu câu, từ vựng và câu shadowing.');
  };

  return (
    <Screen>
      <Header title="Thư viện bài học" right={<Pressable onPress={() => router.push('/')} hitSlop={8}><Icon name="plus" color={C.blue} /></Pressable>} />
      {!lessons.length ? <Empty icon="books.vertical" title="Chưa có bài học" text="Dán link YouTube ở Trang chủ để tạo bài." /> : null}
      {lessons.map((l, n) => {
        const done = l.segments.filter((s) => s.completedAt).length;
        const isActive = l.id === activeId;
        const expanded = open === l.id;
        return (
          <FadeIn key={l.id} delay={n * 40} style={{ marginBottom: 12 }}>
            <Card style={[{ padding: 0, overflow: 'hidden' }, isActive && { borderColor: 'rgba(76,141,255,0.5)' }]}>
              <Pressable onPress={() => setOpen(expanded ? null : l.id)} style={{ flexDirection: 'row' }}>
                <Image source={{ uri: thumbUrl(l.videoId) }} style={s.thumb} />
                <View style={{ flex: 1, padding: 12, gap: 4 }}>
                  <Text style={{ color: C.text, fontWeight: '600', fontSize: 15 }} numberOfLines={2}>
                    {l.title}
                  </Text>
                  <Text style={T.small} numberOfLines={1}>
                    {l.channel} · {fmtTime(l.durationSec)}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                    {isActive ? <Pill text="Đang học" color={C.blue} bg={C.blueSoft} /> : null}
                    <Pill text={`${done}/${l.segments.length} đoạn`} color={done === l.segments.length ? C.green : C.textDim} />
                    {l.source === 'sample' ? <Pill text="mẫu" /> : null}
                    {l.source === 'manual' ? <Pill text="thủ công" /> : null}
                  </View>
                </View>
              </Pressable>
              {expanded ? (
                <View style={s.segList}>
                  {l.segments.map((sg) => {
                    const current = isActive && l.currentSegment === sg.index;
                    const key = `${l.id}-${sg.index}`;
                    return (
                      <View key={sg.index} style={[s.segRow, current && { backgroundColor: C.blueSoft }]}>
                        <Icon name={sg.completedAt ? 'checkmark.circle.fill' : current ? 'play.circle.fill' : 'circle'} size={16} color={sg.completedAt ? C.green : current ? C.blue : C.textFaint} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ color: C.text, fontSize: 14, fontWeight: '500' }}>Đoạn {sg.index + 1}</Text>
                          <Text style={[T.mono, { color: C.textDim, fontSize: 11 }]}>
                            {fmtTime(sg.start)}–{fmtTime(sg.end)} {sg.processed ? `· ${sg.vocab.length} từ` : ''} {sg.completedAt ? `· ${sg.completedAt}` : ''}
                          </Text>
                        </View>
                        {hasKey && sg.processed && !sg.aiProcessed ? (
                          busy === key ? (
                            <ActivityIndicator color={C.violet} />
                          ) : (
                            <Pressable onPress={() => reprocess(l.id, sg.index)} hitSlop={8}>
                              <Icon name="sparkles" size={16} color={C.violet} />
                            </Pressable>
                          )
                        ) : null}
                        {!current ? (
                          <Pressable
                            onPress={() => {
                              setActive(l.id, sg.index);
                              Alert.alert('Đã chọn', `Bài hôm nay: ${l.title} · đoạn ${sg.index + 1}`);
                            }}
                            style={s.chooseBtn}
                          >
                            <Text style={{ color: C.blue, fontSize: 12, fontWeight: '600' }}>Học đoạn này</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  })}
                  <Pressable
                    style={s.delete}
                    onPress={() =>
                      Alert.alert('Xoá bài học?', l.title, [
                        { text: 'Huỷ', style: 'cancel' },
                        { text: 'Xoá', style: 'destructive', onPress: () => remove(l.id) },
                      ])
                    }
                  >
                    <Icon name="trash" size={13} color={C.red} />
                    <Text style={{ color: C.red, fontSize: 13 }}>Xoá bài học</Text>
                  </Pressable>
                </View>
              ) : null}
            </Card>
          </FadeIn>
        );
      })}
    </Screen>
  );
}

const s = StyleSheet.create({
  thumb: { width: 120, height: 90, backgroundColor: C.card2 },
  segList: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border, padding: 8 },
  segRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10 },
  chooseBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: C.blueSoft },
  delete: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', padding: 10 },
});
