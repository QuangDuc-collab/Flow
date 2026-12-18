import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, Header, Icon, Pill, Screen, SectionLabel } from '../../components/ui';
import { C, T } from '../../theme';
import { fetchTranscript, parseVideoId, thumbUrl, TranscriptResult } from '../../lib/youtube';
import { fmtTime, parseManualTranscript, splitIntoSegments } from '../../lib/segment';
import { buildLesson, ensureSegmentProcessed, titleFor } from '../../lib/lessons';
import { useStore } from '../../store/useStore';
import type { Cue } from '../../types';

type Phase = 'fetching' | 'ready' | 'manual' | 'processing';

export default function NewLesson() {
  const { url } = useLocalSearchParams<{ url: string }>();
  const videoId = parseVideoId(String(url ?? '')) ?? '';
  const addLesson = useStore((s) => s.addLesson);
  const hasKey = useStore((s) => !!s.settings.geminiKey);

  const [phase, setPhase] = useState<Phase>('fetching');
  const [result, setResult] = useState<TranscriptResult | null>(null);
  const [meta, setMeta] = useState({ title: 'Video YouTube', channel: '', durationSec: 0 });
  const [error, setError] = useState('');
  const [manual, setManual] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!videoId) {
      setPhase('manual');
      setError('Không nhận ra ID video.');
      return;
    }
    let alive = true;
    (async () => {
      try {
        const r = await fetchTranscript(videoId);
        if (!alive) return;
        setResult(r);
        setMeta({ title: r.title, channel: r.channel, durationSec: r.durationSec });
        setPhase('ready');
      } catch (e: any) {
        if (!alive) return;
        const info = e?.info;
        const t = info?.title && info.title !== 'YouTube video' ? info : { ...(await titleFor(videoId)), durationSec: info?.durationSec ?? 0 };
        if (!alive) return;
        setMeta({ title: t.title, channel: t.channel ?? info?.channel ?? '', durationSec: t.durationSec ?? 0 });
        setError(e?.message ?? 'Không lấy được phụ đề.');
        setPhase('manual');
      }
    })();
    return () => {
      alive = false;
    };
  }, [videoId]);

  const create = async (cues: Cue[], source: 'youtube' | 'manual') => {
    if (!cues.length) {
      Alert.alert('Transcript trống', 'Không đọc được nội dung transcript.');
      return;
    }
    setPhase('processing');
    const lesson = buildLesson({ videoId, title: meta.title, channel: meta.channel, durationSec: meta.durationSec, cues, source });
    addLesson(lesson, true);
    setStatus(hasKey ? 'Gemini đang chỉnh dấu câu & trích xuất từ vựng cho đoạn 1…' : 'Đang dựng câu từ transcript…');
    const { warning } = await ensureSegmentProcessed(lesson.id, 0);
    if (warning) {
      Alert.alert('Đã tạo bài học', warning, [
        { text: 'Về trang chủ', onPress: () => router.replace('/') },
        { text: 'Vào học ngay', onPress: () => router.replace('/session') },
      ]);
    } else {
      Alert.alert('Bài học đã sẵn sàng', `${lesson.segments.length} đoạn × ~3 phút. Bạn muốn bắt đầu ngay không?`, [
        { text: 'Để sau', style: 'cancel', onPress: () => router.replace('/') },
        { text: 'Học ngay', onPress: () => router.replace('/session') },
      ]);
    }
  };

  const manualCues = phase === 'manual' && manual.trim() ? parseManualTranscript(manual, meta.durationSec) : [];
  const segCount = result ? splitIntoSegments(result.cues, result.durationSec).length : manualCues.length ? splitIntoSegments(manualCues, meta.durationSec).length : 0;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen>
      <Header title="Tạo bài học" />
      {videoId ? (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <Image source={{ uri: thumbUrl(videoId) }} style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: C.card2 }} />
          <View style={{ padding: 14, gap: 6 }}>
            <Text style={T.h3}>{meta.title}</Text>
            {meta.channel ? <Text style={T.small}>{meta.channel}</Text> : null}
            {result ? (
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                <Pill text={fmtTime(result.durationSec)} />
                <Pill text={`${segCount} đoạn × ~3 phút`} color={C.blue} bg={C.blueSoft} />
                <Pill text={result.isAuto ? 'Phụ đề tự động' : 'Phụ đề chuẩn'} color={result.isAuto ? C.amber : C.green} bg={result.isAuto ? C.amberSoft : C.greenSoft} />
              </View>
            ) : null}
          </View>
        </Card>
      ) : null}

      {phase === 'fetching' ? (
        <View style={s.center}>
          <ActivityIndicator color={C.blue} />
          <Text style={T.dim}>Đang lấy phụ đề từ YouTube…</Text>
        </View>
      ) : null}

      {phase === 'processing' ? (
        <View style={s.center}>
          <ActivityIndicator color={C.violet} />
          <Text style={[T.dim, { textAlign: 'center' }]}>{status}</Text>
        </View>
      ) : null}

      {phase === 'ready' && result ? (
        <>
          <SectionLabel>Xem trước transcript</SectionLabel>
          <Card>
            <Text style={[T.dim, { lineHeight: 21 }]} numberOfLines={8}>
              {result.cues.slice(0, 30).map((c) => c.text).join(' ')}
            </Text>
          </Card>
          {!hasKey ? (
            <View style={s.note}>
              <Icon name="info.circle" size={14} color={C.amber} />
              <Text style={[T.small, { flex: 1, color: C.amber }]}>Chưa có Gemini API key: app vẫn tạo bài nhưng sẽ không tự trích xuất từ vựng. Thêm key trong Cài đặt để có trải nghiệm đầy đủ.</Text>
            </View>
          ) : null}
          <Button title="Tạo bài học" icon="sparkles" style={{ marginTop: 16 }} onPress={() => create(result.cues, 'youtube')} />
          <Button title="Dán transcript thủ công" variant="ghost" onPress={() => setPhase('manual')} />
        </>
      ) : null}

      {phase === 'manual' ? (
        <>
          {error ? (
            <View style={s.note}>
              <Icon name="exclamationmark.triangle" size={14} color={C.amber} />
              <Text style={[T.small, { flex: 1, color: C.amber }]}>{error} Bạn có thể dán transcript thủ công bên dưới.</Text>
            </View>
          ) : null}
          <SectionLabel>Dán transcript</SectionLabel>
          <Card>
            <TextInput
              value={manual}
              onChangeText={setManual}
              multiline
              placeholder={'Hỗ trợ: SRT / VTT, dòng có mốc thời gian (0:12 Hello…), hoặc văn bản trơn.\n\nMẹo: trên YouTube (trình duyệt) bấm “…” → “Hiện bản chép lời” rồi sao chép.'}
              placeholderTextColor={C.textFaint}
              style={s.textarea}
              textAlignVertical="top"
            />
            <Text style={[T.small, { marginTop: 8 }]}>
              {manualCues.length ? `Đọc được ${manualCues.length} dòng · ${segCount} đoạn` : 'Văn bản không có mốc thời gian sẽ được ước lượng theo tốc độ nói.'}
            </Text>
          </Card>
          <Button title="Tạo bài từ transcript" icon="doc.text" style={{ marginTop: 16 }} disabled={!manualCues.length || !videoId} onPress={() => create(manualCues, 'manual')} />
        </>
      ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  center: { alignItems: 'center', gap: 12, paddingVertical: 40 },
  note: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 14, padding: 12, borderRadius: 12, backgroundColor: C.amberSoft },
  textarea: { minHeight: 200, color: C.text, fontSize: 14, lineHeight: 20 },
});
