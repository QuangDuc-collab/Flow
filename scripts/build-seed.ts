/**
 * Sinh src/data/sampleLessons.json từ transcript thật (scripts/out/*.json)
 * + từ vựng/câu shadowing đã biên soạn sẵn cho đoạn đầu tiên.
 * Chạy: node scripts/build-seed.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { splitIntoSegments, cuesToSentences } from '../src/lib/segment.ts';
import { cleanCueText } from '../src/lib/youtube.ts';

type V = { term: string; surface: string; ipa: string; pos: string; meaningVi: string; sentenceIndex: number };
type Spec = { id: string; title: string; channel: string; fix: Record<number, string>; vocab: V[]; shadow: number[] };

const specs: Spec[] = [
  {
    id: 'arj7oStGLkU',
    title: 'Inside the Mind of a Master Procrastinator — Tim Urban',
    channel: 'TED',
    fix: { 2: 'So, you know, you get started maybe a little slowly, but you get enough done in the first week that, with some heavier days later on, everything gets done, things stay civil.' },
    vocab: [
      { term: 'spread something out', surface: 'spread the work out', ipa: '/sprɛd ˈsʌmθɪŋ aʊt/', pos: 'phrasal verb', meaningVi: 'dàn trải (công việc) ra đều theo thời gian', sentenceIndex: 1 },
      { term: 'civil', surface: 'civil', ipa: '/ˈsɪv.əl/', pos: 'adjective', meaningVi: '(mọi thứ) êm ả, ổn thoả, không căng thẳng', sentenceIndex: 2 },
      { term: 'not an option', surface: 'not an option', ipa: '/nɒt ən ˈɒp.ʃən/', pos: 'phrase', meaningVi: 'không phải là lựa chọn khả thi, không thể chấp nhận', sentenceIndex: 8 },
      { term: 'bump something up', surface: 'bump it up', ipa: '/bʌmp ʌp/', pos: 'phrasal verb', meaningVi: 'tăng (mức độ, khối lượng) lên', sentenceIndex: 12 },
      { term: 'kick into high gear', surface: 'kick it up into high gear', ipa: '/kɪk ˈɪn.tuː haɪ ɡɪə/', pos: 'idiom', meaningVi: 'tăng tốc hết cỡ, dồn toàn lực', sentenceIndex: 12 },
      { term: 'pull an all-nighter', surface: 'all-nighters', ipa: '/pʊl ən ˌɔːlˈnaɪ.tə/', pos: 'idiom', meaningVi: 'thức trắng đêm để học/làm việc', sentenceIndex: 21 },
    ],
    shadow: [1, 8, 12, 20],
  },
  {
    id: 'iG9CE55wbtY',
    title: 'Do Schools Kill Creativity? — Sir Ken Robinson',
    channel: 'TED',
    fix: {},
    vocab: [
      { term: 'be blown away', surface: 'blown away', ipa: '/bləʊn əˈweɪ/', pos: 'idiom', meaningVi: 'bị choáng ngợp, vô cùng ấn tượng', sentenceIndex: 4 },
      { term: 'play out', surface: 'play out', ipa: '/pleɪ aʊt/', pos: 'phrasal verb', meaningVi: 'diễn biến, diễn ra (theo một cách nào đó)', sentenceIndex: 9 },
      { term: 'pin someone to the wall', surface: 'pin you to the wall', ipa: '/pɪn tə ðə wɔːl/', pos: 'idiom', meaningVi: 'dồn ai vào chân tường, bám riết không buông', sentenceIndex: 23 },
      { term: 'vested interest', surface: 'vested interest', ipa: '/ˌves.tɪd ˈɪn.trəst/', pos: 'noun phrase', meaningVi: 'lợi ích sát sườn, mối quan tâm gắn với quyền lợi bản thân', sentenceIndex: 26 },
      { term: 'not have a clue', surface: 'has a clue', ipa: '/hæv ə kluː/', pos: 'idiom', meaningVi: 'hoàn toàn không biết gì', sentenceIndex: 28 },
      { term: 'contention', surface: 'contention', ipa: '/kənˈten.ʃən/', pos: 'noun', meaningVi: 'luận điểm, quan điểm mà ai đó bảo vệ', sentenceIndex: 36 },
      { term: 'squander', surface: 'squander', ipa: '/ˈskwɒn.dər/', pos: 'verb', meaningVi: 'phung phí, lãng phí (tài năng, cơ hội, tiền bạc)', sentenceIndex: 36 },
    ],
    shadow: [8, 26, 35, 36],
  },
  {
    id: 'n3Xv_g3g-mA',
    title: 'Loneliness — Kurzgesagt',
    channel: 'Kurzgesagt – In a Nutshell',
    fix: {
      0: 'Everybody feels lonely from time to time: when we have no one to sit next to at lunch, when we move to a new city, or when nobody has time for us at the weekend.',
      1: 'But over the last few decades, this occasional feeling has become chronic for millions.',
      2: 'In the UK, 60% of 18- to 34-year-olds say they often feel lonely.',
      14: 'Hunger makes you pay attention to your physical needs; loneliness makes you pay attention to your social needs.',
      18: 'Being social became part of our biology. You were born into groups of 50 to 150 people, which you usually stayed with for the rest of your life.',
      22: 'For your ancestors, the most dangerous threat to survival was not being eaten by a lion, but not getting the social vibe of your group and being excluded.',
    },
    vocab: [
      { term: 'chronic', surface: 'chronic', ipa: '/ˈkrɒn.ɪk/', pos: 'adjective', meaningVi: 'kinh niên, kéo dài dai dẳng', sentenceIndex: 1 },
      { term: 'unprecedented', surface: 'unprecedented', ipa: '/ʌnˈpres.ɪ.den.tɪd/', pos: 'adjective', meaningVi: 'chưa từng có tiền lệ', sentenceIndex: 4 },
      { term: 'subjective', surface: 'subjective', ipa: '/səbˈdʒek.tɪv/', pos: 'adjective', meaningVi: 'mang tính chủ quan', sentenceIndex: 7 },
      { term: 'when it comes to', surface: 'when it comes to', ipa: '/wen ɪt kʌmz tuː/', pos: 'phrase', meaningVi: 'khi nói đến, xét về mặt', sentenceIndex: 10 },
      { term: 'fine-tuned', surface: 'fine-tuned', ipa: '/ˌfaɪnˈtʃuːnd/', pos: 'adjective', meaningVi: 'được tinh chỉnh chính xác', sentenceIndex: 17 },
      { term: 'sustain a bond', surface: 'sustain social bonds', ipa: '/səˈsteɪn ə bɒnd/', pos: 'collocation', meaningVi: 'duy trì mối gắn kết', sentenceIndex: 17 },
      { term: 'get along with', surface: 'got along with', ipa: '/ɡet əˈlɒŋ wɪð/', pos: 'phrasal verb', meaningVi: 'hoà hợp, hoà thuận với ai', sentenceIndex: 21 },
    ],
    shadow: [4, 5, 13, 20],
  },
];

const lessons = specs.map((spec, li) => {
  const r = JSON.parse(readFileSync(`scripts/out/${spec.id}.json`, 'utf8'));
  const cues = r.cues
    .map((c: any) => ({ start: +c.start.toFixed(2), dur: +c.dur.toFixed(2), text: cleanCueText(c.text) }))
    .filter((c: any) => c.text);
  const segments = splitIntoSegments(cues, r.durationSec);
  const s0 = segments[0];
  s0.sentences = cuesToSentences(s0.cues).map((s, i) => ({
    text: spec.fix[i] ?? s.text,
    start: +s.start.toFixed(2),
    end: +s.end.toFixed(2),
  }));
  s0.vocab = spec.vocab.map((v) => {
    const sen = s0.sentences[v.sentenceIndex];
    if (!sen.text.toLowerCase().includes(v.surface.toLowerCase())) throw new Error(`${spec.id}: "${v.surface}" not in #${v.sentenceIndex}: ${sen.text}`);
    return { ...v, example: sen.text, start: sen.start, end: sen.end };
  });
  s0.shadow = spec.shadow;
  s0.processed = true;
  s0.aiProcessed = true;
  return {
    id: `sample-${li + 1}`,
    videoId: spec.id,
    title: spec.title,
    channel: spec.channel,
    durationSec: r.durationSec,
    createdAt: Date.UTC(2026, 0, 1) + li,
    source: 'sample',
    segments,
    currentSegment: 0,
  };
});

writeFileSync('src/data/sampleLessons.json', JSON.stringify(lessons));
console.log('OK', lessons.map((l) => `${l.title}: ${l.segments.length} đoạn, ${l.segments[0].vocab.length} từ`).join('\n'));
