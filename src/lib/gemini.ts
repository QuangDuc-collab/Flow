/**
 * Gọi Gemini API (REST) để: chỉnh dấu câu, trích 5–7 từ/cụm từ B2–C1,
 * chọn 3–5 câu shadowing, tra từ theo ngữ cảnh và tự tạo thẻ từ vựng mới.
 */
import type { Cue, Segment, Sentence, VocabItem } from '../types';
import { cuesToSentences, pickShadowSentences } from './segment';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'];

async function generate(key: string, model: string, prompt: string, schema: object, timeoutMs = 90000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const generationConfig: Record<string, unknown> = {
    temperature: 0.3,
    responseMimeType: 'application/json',
    responseSchema: schema,
  };
  if (/flash/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  try {
    const res = await fetch(`${BASE}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.trim() },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig }),
      signal: controller.signal,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message ?? `Gemini lỗi ${res.status}`);
    const text = json?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
    if (!text) throw new Error('Gemini không trả về nội dung.');
    return JSON.parse(text.replace(/^```json\s*|```$/g, ''));
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('Gemini phản hồi quá lâu, hãy thử lại.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function testGeminiKey(key: string, model: string): Promise<boolean> {
  const r = await generate(
    key,
    model,
    'Reply with {"ok": true}',
    {
      type: 'OBJECT',
      properties: { ok: { type: 'BOOLEAN' } },
      required: ['ok'],
    },
    20000,
  );
  return !!r?.ok;
}

const SEGMENT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    sentences: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          text: { type: 'STRING' },
          fromCue: { type: 'INTEGER' },
          toCue: { type: 'INTEGER' },
        },
        required: ['text', 'fromCue', 'toCue'],
      },
    },
    vocab: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          term: { type: 'STRING' },
          surface: { type: 'STRING' },
          ipa: { type: 'STRING' },
          pos: { type: 'STRING' },
          meaningVi: { type: 'STRING' },
          note: { type: 'STRING' },
          sentenceIndex: { type: 'INTEGER' },
        },
        required: ['term', 'surface', 'ipa', 'pos', 'meaningVi', 'note', 'sentenceIndex'],
      },
    },
    shadow: { type: 'ARRAY', items: { type: 'INTEGER' } },
  },
  required: ['sentences', 'vocab', 'shadow'],
};

function buildPrompt(cues: Cue[], count: number) {
  const lines = cues.map((c, i) => `${i}|${c.start.toFixed(1)}|${c.text}`).join('\n');
  return `You are an expert English teacher for Vietnamese learners at B2–C1 level (IELTS 6.5+).
Below are raw YouTube caption cues, one per line as "cueIndex|startSeconds|text".

TASKS
1. "sentences": Rebuild the transcript into natural, well-punctuated sentences (fix capitalization and punctuation only; do NOT paraphrase, add or remove words except obvious caption noise like "um", repeated words, [Music]). Keep the original order and cover ALL cues. For each sentence give fromCue and toCue = the first and last cue index it spans (toCue >= fromCue, non-decreasing across sentences). Keep sentences reasonably short (split very long run-ons at natural clause boundaries).
2. "vocab": Pick exactly ${count} of the most valuable B2–C1 words, phrasal verbs, idioms or collocations that actually appear in the text (avoid basic words and proper nouns). For each: "term" = dictionary/base form (e.g. "pull an all-nighter"), "surface" = the exact substring as it appears in your rebuilt sentence (e.g. "pulling not one but two all-nighters" → use "all-nighters"), "ipa" = British IPA with slashes, "pos" = part of speech in English (noun, verb, adjective, adverb, phrasal verb, idiom, collocation, phrase), "meaningVi" = short Vietnamese meaning that fits THIS context (max ~12 words), "note" = brief IELTS/B2–C1 usage tip, register, or synonym upgrade (e.g. "C1 formal · ≈ reduce harm" or "IELTS Speaking idiom"), "sentenceIndex" = index in your "sentences" array containing it.
3. "shadow": Choose 3–5 sentence indices that are best for shadowing practice: natural, expressive, 7–20 words, clear rhythm/intonation, spread across the segment.

CUES
${lines}`;
}

export interface ProcessedSegment {
  sentences: Sentence[];
  vocab: VocabItem[];
  shadow: number[];
  ai: boolean;
}

export async function processSegmentAI(seg: Segment, key: string, model: string, count = 6): Promise<ProcessedSegment> {
  const cues = seg.cues;
  const r = await generate(key, model, buildPrompt(cues, count), SEGMENT_SCHEMA);
  const raw: { text: string; fromCue: number; toCue: number }[] = Array.isArray(r?.sentences) ? r.sentences : [];
  const clamp = (n: number) => Math.min(cues.length - 1, Math.max(0, Math.round(Number(n) || 0)));

  const sentences: Sentence[] = [];
  raw.forEach((s, i) => {
    const text = String(s.text ?? '').trim();
    if (!text) return;
    const from = clamp(s.fromCue);
    const to = Math.max(from, clamp(s.toCue));
    let start = cues[from].start;
    let end = cues[to].start + cues[to].dur;
    const prev = sentences[sentences.length - 1];
    const prevRaw = raw[i - 1];
    if (prev && prevRaw && clamp(prevRaw.toCue) === from) {
      const mid = cues[from].start + cues[from].dur * 0.5;
      prev.end = Math.max(prev.start + 0.5, mid);
      start = prev.end;
    }
    if (prev && start < prev.start) start = prev.end;
    if (end <= start) end = start + 1.5;
    sentences.push({ text, start: +start.toFixed(2), end: +end.toFixed(2) });
  });
  if (sentences.length < Math.min(3, cues.length / 4)) throw new Error('Kết quả AI không hợp lệ.');

  const vocab: VocabItem[] = [];
  const seen = new Set<string>();
  for (const v of Array.isArray(r?.vocab) ? r.vocab : []) {
    const term = String(v.term ?? '').trim();
    if (!term || seen.has(term.toLowerCase())) continue;
    const surface = String(v.surface ?? term).trim();
    let idx = clampIdx(v.sentenceIndex, sentences.length);
    if (!sentences[idx]?.text.toLowerCase().includes(surface.toLowerCase())) {
      const found = sentences.findIndex((s) => s.text.toLowerCase().includes(surface.toLowerCase()));
      if (found >= 0) idx = found;
    }
    const sen = sentences[idx];
    seen.add(term.toLowerCase());
    vocab.push({
      term,
      surface,
      ipa: String(v.ipa ?? ''),
      pos: String(v.pos ?? ''),
      meaningVi: String(v.meaningVi ?? ''),
      note: v.note ? String(v.note).trim() : undefined,
      example: sen?.text ?? '',
      sentenceIndex: idx,
      start: sen?.start,
      end: sen?.end,
    });
  }

  let shadow: number[] = (Array.isArray(r?.shadow) ? r.shadow : [])
    .map((n: number) => clampIdx(n, sentences.length))
    .filter((i: number) => {
      const d = sentences[i].end - sentences[i].start;
      return d >= 1.2 && d <= 14;
    });
  shadow = Array.from(new Set(shadow)).sort((a, b) => a - b).slice(0, 5);
  if (shadow.length < 3) shadow = pickShadowSentences(sentences, 4);

  return { sentences, vocab, shadow, ai: true };
}

const clampIdx = (n: unknown, len: number) => Math.min(len - 1, Math.max(0, Math.round(Number(n) || 0)));

/** Dự phòng khi không có API key: tự dựng câu + chọn câu shadowing, chưa có từ vựng */
export function processSegmentOffline(seg: Segment): ProcessedSegment {
  const sentences = cuesToSentences(seg.cues);
  return { sentences, vocab: [], shadow: pickShadowSentences(sentences, 4), ai: false };
}

const LOOKUP_SCHEMA = {
  type: 'OBJECT',
  properties: {
    term: { type: 'STRING' },
    ipa: { type: 'STRING' },
    pos: { type: 'STRING' },
    meaningVi: { type: 'STRING' },
    note: { type: 'STRING' },
  },
  required: ['term', 'ipa', 'pos', 'meaningVi', 'note'],
};

export interface Lookup {
  term: string;
  ipa: string;
  pos: string;
  meaningVi: string;
  note?: string;
}

/** Tra nghĩa 1 từ trong ngữ cảnh câu */
export async function lookupWord(word: string, sentence: string, key: string, model: string): Promise<Lookup> {
  const prompt = `A Vietnamese B2–C1 (IELTS 6.5+) learner tapped the word "${word}" in this sentence:
"${sentence}"
If the word is part of a common phrasal verb, idiom or collocation in this sentence, return that phrase as "term" (base form); otherwise return the word's base form. Give British IPA with slashes, part of speech in English, a concise Vietnamese meaning that fits this exact context (max 12 words), and "note" = brief register/synonym/collocation tip (e.g. "C1 formal · ≈ worsen" or "go with: pose/present").`;
  return generate(key, model, prompt, LOOKUP_SCHEMA, 25000);
}

const CARD_GEN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    term: { type: 'STRING' },
    surface: { type: 'STRING' },
    ipa: { type: 'STRING' },
    pos: { type: 'STRING' },
    meaningVi: { type: 'STRING' },
    note: { type: 'STRING' },
    example: { type: 'STRING' },
  },
  required: ['term', 'surface', 'ipa', 'pos', 'meaningVi', 'note', 'example'],
};

export interface GeneratedCardDraft {
  term: string;
  surface: string;
  ipa: string;
  pos: string;
  meaningVi: string;
  note: string;
  example: string;
}

/** Tự điền thông tin thẻ từ vựng B2–C1 từ 1 từ/cụm từ người học nhập */
export async function generateCardDraft(inputTerm: string, key: string, model: string): Promise<GeneratedCardDraft> {
  const prompt = `Create a B2–C1 (IELTS 6.5+) vocabulary flashcard for a Vietnamese learner from this input: "${inputTerm}".
Normalize "term" to dictionary base form, give British "ipa" with slashes, "pos" in English, concise Vietnamese meaning "meaningVi" (max 12 words), "note" (brief IELTS register/synonym/collocation tip), one natural 10–18 word English "example" sentence containing the word/phrase, and "surface" = the exact substring of the term as conjugated in "example".`;
  return generate(key, model, prompt, CARD_GEN_SCHEMA, 25000);
}

/** Tra từ điển tiếng Anh miễn phí (không cần key) */
export async function lookupFreeDictionary(word: string): Promise<Lookup | null> {
  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`);
    if (!res.ok) return null;
    const j = await res.json();
    const e = j?.[0];
    const meaning = e?.meanings?.[0];
    return {
      term: e?.word ?? word,
      ipa: e?.phonetic ?? e?.phonetics?.find((p: any) => p.text)?.text ?? '',
      pos: meaning?.partOfSpeech ?? '',
      meaningVi: meaning?.definitions?.[0]?.definition ?? '',
    };
  } catch {
    return null;
  }
}

const SENTENCE_EVAL_SCHEMA = {
  type: 'OBJECT',
  properties: {
    band: { type: 'STRING' },
    usedCorrectly: { type: 'BOOLEAN' },
    feedbackVi: { type: 'STRING' },
    upgraded: { type: 'STRING' },
  },
  required: ['band', 'usedCorrectly', 'feedbackVi', 'upgraded'],
};

export interface SentenceFeedback {
  band: string;
  usedCorrectly: boolean;
  feedbackVi: string;
  upgraded: string;
}

/** Giám khảo IELTS chấm câu người học tự đặt với từ mục tiêu */
export async function evaluateUserSentence(
  userSentence: string,
  targetTerms: string[],
  key: string,
  model: string,
): Promise<SentenceFeedback> {
  const prompt = `You are a concise IELTS 8.5 Speaking/Writing coach for a Vietnamese B2–C1 learner.
Target vocabulary to practice: ${targetTerms.join(', ')}.
Learner's sentence: "${userSentence}"

Evaluate strictly and encouragingly:
- "band": estimated IELTS lexical/grammatical quality of this sentence (e.g. "6.0", "6.5", "7.0", "7.5", "8.0+").
- "usedCorrectly": true if at least one target term is used with natural meaning, grammar and collocation.
- "feedbackVi": concise Vietnamese feedback (1–2 short sentences, max 30 words) pointing out collocation/preposition/grammar accuracy.
- "upgraded": a refined, natural C1 / Band 8.0+ version of the learner's sentence keeping their original idea and target vocabulary.`;
  return generate(key, model, prompt, SENTENCE_EVAL_SCHEMA, 30000);
}

const PRONUNCIATION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    score: { type: 'INTEGER' },
    heard: { type: 'STRING' },
    praiseVi: { type: 'STRING' },
    tipVi: { type: 'STRING' },
    focusWords: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['score', 'heard', 'praiseVi', 'tipVi', 'focusWords'],
};

export interface PronunciationFeedback {
  score: number;
  heard: string;
  praiseVi: string;
  tipVi: string;
  focusWords: string[];
}

async function fileUriToBase64(uri: string): Promise<{ base64: string; mimeType: string }> {
  const res = await fetch(uri);
  const blob = await res.blob();
  const mimeType = blob.type && blob.type.startsWith('audio/') ? blob.type : 'audio/mp4';
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Không đọc được file ghi âm.')));
    reader.onerror = () => reject(new Error('Lỗi đọc dữ liệu âm thanh.'));
    reader.readAsDataURL(blob);
  });
  const comma = dataUrl.indexOf(',');
  return { base64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl, mimeType };
}

/** Nghe trực tiếp file ghi âm Shadowing của người học và nhận xét phát âm + ngữ điệu */
export async function evaluatePronunciation(
  audioUri: string,
  targetSentence: string,
  key: string,
  model: string,
): Promise<PronunciationFeedback> {
  const { base64, mimeType } = await fileUriToBase64(audioUri);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  const generationConfig: Record<string, unknown> = {
    temperature: 0.25,
    responseMimeType: 'application/json',
    responseSchema: PRONUNCIATION_SCHEMA,
  };
  if (/flash/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };

  try {
    const prompt = `Listen carefully to the learner's English shadowing audio attempting this target sentence:
"${targetSentence}"
Evaluate pronunciation, word stress, ending sounds, linking, and intonation for an IELTS 6.5–8.0 learner:
- "score": integer 0–100 (be fair and realistic; if silent/unintelligible give <= 20).
- "heard": what words you actually heard in the recording.
- "praiseVi": 1 short Vietnamese phrase on what sounded good (rhythm, clarity, stress, etc.).
- "tipVi": 1–2 concise Vietnamese sentences explaining the most impactful pronunciation/stress/linking fix.
- "focusWords": up to 3 specific words from the target sentence that need clearer pronunciation or stress.`;

    const res = await fetch(`${BASE}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.trim() },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ inlineData: { mimeType, data: base64 } }, { text: prompt }],
          },
        ],
        generationConfig,
      }),
      signal: controller.signal,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message ?? `Gemini lỗi ${res.status}`);
    const text = json?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
    if (!text) throw new Error('Gemini không phản hồi kết quả chấm âm.');
    return JSON.parse(text.replace(/^```json\s*|```$/g, ''));
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('Chấm phát âm quá thời gian, hãy thử câu ngắn hơn.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
