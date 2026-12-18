import React, { useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { selectActiveLesson, selectToday, useStore } from '../store/useStore';
import { Button, Card, FadeIn, Icon, Pill, Ring, Screen, SectionLabel } from '../components/ui';
import { C, R, T } from '../theme';
import { fmtDateVi } from '../lib/date';
import { dayProgress, nextStep, STEP_META, stepsFor, totalDuration } from '../lib/streak';
import { dueCards } from '../lib/srs';
import { fmtTime } from '../lib/segment';
import { computeMastery } from '../lib/mastery';
import { parseVideoId, thumbUrl } from '../lib/youtube';
import { SUGGESTED_CHANNELS, SUGGESTED_VIDEOS } from '../data/suggestions';

export default function Home() {
  const today = useStore(selectToday);
  const streak = useStore((s) => s.streak);
  const lesson = useStore(selectActiveLesson);
  const lessons = useStore((s) => s.lessons);
  const cards = useStore((s) => s.cards);
  const arcadeBest = useStore((s) => s.arcadeBest);
  const setActiveLesson = useStore((s) => s.setActiveLesson);
  const advanceExtra = useStore((s) => s.advanceExtraSegment);
  const [url, setUrl] = useState('');
  const mastery = computeMastery(cards, streak, arcadeBest);

  const mode = today?.mode ?? 'normal';
  const progress = dayProgress(today);
  const total = totalDuration(mode);
  const totalMin = Math.round(total / 60);
  const done = !!today?.completed;
  const next = nextStep(today);
  const started = !!today && Object.values(today.steps).some((s) => s.seconds > 0 || s.done);
  const dueCount = dueCards(cards).length;
  const seg = lesson?.segments[Math.min(lesson.currentSegment, lesson.segments.length - 1)];
  const allSegsDone = !!lesson && lesson.segments.every((x) => !!x.completedAt);
  const minutesLeft = Math.max(0, Math.ceil(((1 - progress) * total) / 60));

  const submitUrl = (value = url) => {
    const id = parseVideoId(value);
    if (!id) {
      Alert.alert('Link chưa hợp lệ', 'Hãy dán link YouTube dạng youtube.com/watch?v=… hoặc youtu.be/…');
      return;
    }
    const existing = lessons.find((l) => l.videoId === id);
    if (existing) {
      Alert.alert('Đã có trong thư viện', existing.title, [
        { text: 'Huỷ', style: 'cancel' },
        { text: 'Học bài này', onPress: () => setActiveLesson(existing.id) },
        { text: 'Tạo lại', onPress: () => router.push({ pathname: '/lesson/new', params: { url: id } }) },
      ]);
      return;
    }
    setUrl('');
    router.push({ pathname: '/lesson/new', params: { url: id } });
  };

  const paste = async () => {
    const text = await Clipboard.getStringAsync();
    if (text) {
      setUrl(text);
      if (parseVideoId(text)) submitUrl(text);
    }
  };

  return (
    <Screen>
      <View style={s.top}>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={s.logo}>
              <Icon name="waveform" size={14} color="#fff" weight="bold" />
            </View>
            <Text style={[T.h3, { letterSpacing: 0.2 }]}>Flow20</Text>
          </View>
          <Text style={[T.small, { marginTop: 4 }]}>{fmtDateVi()}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable onPress={() => router.push('/history')} style={s.rankPill}>
            <Text style={[T.mono, { color: C.blue, fontSize: 12, fontWeight: '700' }]}>{mastery.current.code}</Text>
            <Text style={{ color: C.textDim, fontSize: 11.5 }}>{mastery.current.band}</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/settings')} hitSlop={10} style={s.roundBtn}>
            <Icon name="gearshape" size={17} color={C.textDim} />
          </Pressable>
        </View>
      </View>

      {/* Tiến độ hôm nay + streak */}
      <FadeIn>
        <Card glow style={{ padding: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
            <Ring size={128} stroke={9} progress={progress}>
              <Text style={[T.num, { fontSize: 34 }]}>{done ? String(totalMin) : String(Math.round((progress * total) / 60))}</Text>
              <Text style={T.small}>/ {totalMin} phút</Text>
            </Ring>
            <View style={{ flex: 1 }}>
              <Text style={T.label}>Chuỗi ngày học</Text>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
                <Text style={[T.num, { fontSize: 52, lineHeight: 58 }]}>{streak.current}</Text>
                <Text style={T.dim}>ngày</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                <Pill icon="snowflake" text={`${streak.freezes} freeze`} color={C.ice} bg="rgba(143,211,255,0.10)" />
                <Pill icon="trophy" text={`Kỷ lục ${streak.best}`} />
              </View>
            </View>
          </View>

          <View style={s.stepRow}>
            {stepsFor(mode).map((k) => {
              const st = today?.steps[k];
              const active = !done && k === next;
              return (
                <Pressable
                  key={k}
                  onPress={() => router.push({ pathname: '/session', params: { mode, step: k } })}
                  style={[s.stepChip, st?.done && s.stepDone, active && s.stepActive]}
                >
                  <Icon name={st?.done ? 'checkmark.circle.fill' : active ? 'circle.dotted' : 'circle'} size={13} color={st?.done ? C.green : active ? C.blue : C.textFaint} />
                  <Text style={[s.stepText, st?.done && { color: C.text }]} numberOfLines={1}>
                    {STEP_META[k].short}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Button
            style={{ marginTop: 14 }}
            icon={done ? 'checkmark.seal.fill' : started ? 'play.fill' : 'bolt.fill'}
            title={
              done
                ? mode === 'emergency'
                  ? 'Đã giữ chuỗi · Học đủ 20 phút'
                  : 'Đã xong hôm nay · Ôn lại bài'
                : started
                  ? `Tiếp tục: ${STEP_META[next].title}`
                  : 'Bắt đầu 20 phút'
            }
            variant={done ? 'secondary' : 'primary'}
            onPress={() => router.push({ pathname: '/session', params: { mode: done && mode === 'emergency' ? 'normal' : mode } })}
          />
          {done && mode === 'normal' ? (
            <Pressable
              onPress={() => {
                if (advanceExtra()) {
                  router.push({ pathname: '/session', params: { mode: 'normal', step: 'learn' } });
                } else {
                  Alert.alert('Đã hết các đoạn có sẵn', 'Hãy dán thêm một link YouTube mới bên dưới để học tiếp.');
                }
              }}
              style={s.emergency}
            >
              <Icon name="forward.end.fill" size={13} color={C.blue} />
              <Text style={{ color: C.blue, fontWeight: '600', fontSize: 14 }}>Học thêm đoạn video kế tiếp</Text>
            </Pressable>
          ) : null}
          {!done ? (
            <Pressable onPress={() => router.push({ pathname: '/session', params: { mode: 'emergency' } })} style={s.emergency}>
              <Icon name="timer" size={14} color={C.amber} />
              <Text style={{ color: C.amber, fontWeight: '600', fontSize: 14 }}>Chế độ khẩn cấp 5 phút</Text>
              <Text style={T.small}>· SRS + nghe lướt</Text>
            </Pressable>
          ) : null}
          {!done && started ? <Text style={[T.small, { textAlign: 'center', marginTop: 6 }]}>Còn khoảng {minutesLeft} phút</Text> : null}
        </Card>
      </FadeIn>

      {/* Bài học hôm nay */}
      <SectionLabel right={<Text onPress={() => router.push('/library')} style={s.link}>Thư viện</Text>}>Bài hôm nay</SectionLabel>
      {lesson && seg ? (
        <FadeIn delay={80}>
          <Pressable onPress={() => router.push('/library')}>
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              <View style={{ flexDirection: 'row' }}>
                <Image source={{ uri: thumbUrl(lesson.videoId) }} style={s.thumb} />
                <View style={{ flex: 1, padding: 12, gap: 4 }}>
                  <Text style={[T.body, { fontWeight: '600', fontSize: 15 }]} numberOfLines={2}>
                    {lesson.title}
                  </Text>
                  <Text style={T.small} numberOfLines={1}>
                    {lesson.channel}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
                    <Pill text={`Đoạn ${seg.index + 1}/${lesson.segments.length}`} color={C.blue} bg={C.blueSoft} />
                    <Pill text={`${fmtTime(seg.start)}–${fmtTime(seg.end)}`} />
                    {allSegsDone ? <Pill icon="checkmark" text="Hoàn tất" color={C.green} bg={C.greenSoft} /> : null}
                  </View>
                </View>
              </View>
              <View style={s.segBar}>
                {lesson.segments.map((x) => (
                  <View key={x.index} style={[s.segDot, x.completedAt && { backgroundColor: C.green }, x.index === seg.index && { backgroundColor: C.blue }]} />
                ))}
              </View>
            </Card>
          </Pressable>
        </FadeIn>
      ) : (
        <Card>
          <Text style={T.dim}>Chưa có bài học. Dán link YouTube bên dưới để tạo bài đầu tiên.</Text>
        </Card>
      )}

      {/* Dán link YouTube */}
      <SectionLabel>Học từ YouTube</SectionLabel>
      <Card>
        <View style={s.inputRow}>
          <Icon name="link" size={15} color={C.textFaint} />
          <TextInput
            value={url}
            onChangeText={setUrl}
            placeholder="Dán link video YouTube tiếng Anh…"
            placeholderTextColor={C.textFaint}
            style={s.input}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={() => submitUrl()}
          />
          <Pressable onPress={paste} hitSlop={8} style={s.pasteBtn}>
            <Text style={{ color: C.blue, fontWeight: '600', fontSize: 13 }}>Dán</Text>
          </Pressable>
        </View>
        <Button title="Tạo bài học" icon="sparkles" style={{ marginTop: 12 }} disabled={!url.trim()} onPress={() => submitUrl()} />
        <Text style={[T.small, { marginTop: 10 }]}>Video &gt; 5 phút được tự chia thành các đoạn 2,5–3,5 phút, mỗi ngày học 1 đoạn.</Text>
      </Card>

      <SectionLabel>Gợi ý có phụ đề chuẩn</SectionLabel>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 12 }}>
        {SUGGESTED_VIDEOS.map((v) => {
          const existing = lessons.find((l) => l.videoId === v.videoId);
          return (
            <Pressable
              key={v.videoId}
              style={s.sugg}
              onPress={() => (existing ? (setActiveLesson(existing.id), Alert.alert('Đã chọn bài hôm nay', existing.title)) : submitUrl(v.videoId))}
            >
              <Image source={{ uri: thumbUrl(v.videoId) }} style={s.suggImg} />
              <View style={{ padding: 10, gap: 4 }}>
                <Text style={{ color: C.text, fontWeight: '600', fontSize: 14 }} numberOfLines={2}>
                  {v.title}
                </Text>
                <Text style={T.small} numberOfLines={1}>
                  {v.channel}
                </Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pill text={v.level} color={C.violet} bg={C.violetSoft} />
                  <Pill text={`${v.minutes}′`} />
                  {existing ? <Pill icon="checkmark" text="Có sẵn" color={C.green} bg={C.greenSoft} /> : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {SUGGESTED_CHANNELS.map((c) => (
          <Pressable key={c.name} onPress={() => Linking.openURL(c.url)} style={s.channel}>
            <Icon name="play.rectangle" size={12} color={C.textDim} />
            <Text style={{ color: C.textDim, fontSize: 13 }}>{c.name}</Text>
          </Pressable>
        ))}
      </View>

      <SectionLabel>Khám phá & Thử thách</SectionLabel>
      <Pressable onPress={() => router.push('/arcade')} style={({ pressed }) => [s.arcadeBanner, pressed && { opacity: 0.8 }]}>
        <View style={s.arcadeIcon}>
          <Icon name="bolt.fill" size={18} color={C.violet} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[T.h3, { fontSize: 15.5 }]}>Phản xạ 60 giây · Speed Recall</Text>
          <Text style={T.small}>Đua Combo ×5 với kho từ B2–C1 · Kỷ lục {arcadeBest}đ</Text>
        </View>
        <Icon name="chevron.right" size={14} color={C.textDim} />
      </Pressable>
      <View style={s.grid}>
        <NavTile icon="books.vertical" title="Thư viện" sub={`${lessons.length} bài`} onPress={() => router.push('/library')} />
        <NavTile icon="rectangle.stack" title="Từ vựng" sub={`${dueCount} đến hạn · ${cards.length} thẻ`} onPress={() => router.push('/vocab')} />
        <NavTile icon="chart.bar.xaxis" title="Lịch sử" sub="Biểu đồ & streak" onPress={() => router.push('/history')} />
        <NavTile icon="gearshape" title="Cài đặt" sub="API key · giọng đọc" onPress={() => router.push('/settings')} />
      </View>
    </Screen>
  );
}

function NavTile({ icon, title, sub, onPress }: { icon: any; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.tile, pressed && { opacity: 0.75 }]}>
      <Icon name={icon} size={18} color={C.blue} />
      <Text style={[T.h3, { fontSize: 15, marginTop: 10 }]}>{title}</Text>
      <Text style={T.small} numberOfLines={1}>
        {sub}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14 },
  logo: { width: 24, height: 24, borderRadius: 7, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  rankPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 99, backgroundColor: C.card, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(76,141,255,0.35)' },
  arcadeBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: R.md, padding: 14, marginBottom: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(155,123,255,0.38)' },
  arcadeIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: C.violetSoft, alignItems: 'center', justifyContent: 'center' },
  roundBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.card, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  stepRow: { flexDirection: 'row', gap: 6, marginTop: 16 },
  stepChip: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.03)', borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  stepDone: { backgroundColor: C.greenSoft, borderColor: 'rgba(61,220,151,0.3)' },
  stepActive: { borderColor: C.blue, backgroundColor: C.blueSoft },
  stepText: { color: C.textDim, fontSize: 12, fontWeight: '600', flexShrink: 1 },
  emergency: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, marginTop: 6 },
  link: { color: C.blue, fontSize: 13, fontWeight: '600' },
  thumb: { width: 128, height: 96, backgroundColor: C.card2 },
  segBar: { flexDirection: 'row', gap: 4, padding: 10, paddingTop: 8 },
  segDot: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.1)' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.bgElev, borderRadius: 12, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  input: { flex: 1, color: C.text, fontSize: 15, paddingVertical: 13 },
  pasteBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: C.blueSoft },
  sugg: { width: 220, backgroundColor: C.card, borderRadius: R.md, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, overflow: 'hidden' },
  suggImg: { width: '100%', height: 124, backgroundColor: C.card2 },
  channel: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 99, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48.5%', flexGrow: 1, flexBasis: '45%', backgroundColor: C.card, borderRadius: R.md, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
});
