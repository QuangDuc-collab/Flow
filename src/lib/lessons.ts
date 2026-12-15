import type { Cue, Lesson, Segment } from '../types';
import { useStore } from '../store/useStore';
import { uid } from './date';
import { processSegmentAI, processSegmentOffline } from './gemini';
import { splitIntoSegments } from './segment';
import { fetchVideoTitle } from './youtube';

export function buildLesson(opts: {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
  cues: Cue[];
  source: Lesson['source'];
}): Lesson {
  const segments = splitIntoSegments(opts.cues, opts.durationSec);
  return {
    id: uid(),
    videoId: opts.videoId,
    title: opts.title,
    channel: opts.channel,
    durationSec: opts.durationSec || Math.ceil(segments[segments.length - 1]?.end ?? 0),
    createdAt: Date.now(),
    source: opts.source,
    segments,
    currentSegment: 0,
  };
}

export async function titleFor(videoId: string) {
  return (await fetchVideoTitle(videoId)) ?? { title: 'Video YouTube', channel: '' };
}

/**
 * Bảo đảm đoạn video đã được xử lý (dấu câu, từ vựng, câu shadowing).
 * Có API key → Gemini; lỗi/không key → dựng câu offline.
 * Trả về { segment, warning } để UI hiển thị cảnh báo nếu cần.
 */
export async function ensureSegmentProcessed(lessonId: string, index: number, force = false): Promise<{ segment: Segment | null; warning?: string }> {
  const st = useStore.getState();
  const lesson = st.lessons.find((l) => l.id === lessonId);
  const seg = lesson?.segments[index];
  if (!lesson || !seg) return { segment: null };
  if (seg.processed && !force && (seg.aiProcessed || !st.settings.geminiKey)) return { segment: seg };

  let warning: string | undefined;
  let result = processSegmentOffline(seg);
  if (st.settings.geminiKey) {
    try {
      result = await processSegmentAI(seg, st.settings.geminiKey, st.settings.geminiModel, st.settings.newWordsPerDay);
    } catch (e: any) {
      warning = `AI chưa xử lý được (${e?.message ?? 'lỗi'}). Đang dùng transcript gốc, chưa có từ vựng.`;
    }
  } else {
    warning = 'Chưa có Gemini API key: transcript được giữ nguyên, chưa trích xuất từ vựng. Thêm key trong Cài đặt.';
  }
  const patch: Partial<Segment> = {
    processed: true,
    aiProcessed: result.ai,
    sentences: result.sentences,
    vocab: result.vocab,
    shadow: result.shadow,
  };
  useStore.getState().updateSegment(lessonId, index, patch);
  return { segment: { ...seg, ...patch }, warning };
}
