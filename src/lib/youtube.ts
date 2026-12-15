/**
 * Lấy phụ đề YouTube trực tiếp từ thiết bị (không cần server).
 * Dùng endpoint nội bộ innertube của YouTube; nhiều chiến lược dự phòng.
 * YouTube có thể thay đổi bất cứ lúc nào → luôn có phương án dán transcript thủ công.
 */
import type { Cue } from '../types';

export interface VideoInfo {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
}

export interface TranscriptResult extends VideoInfo {
  cues: Cue[];
  language: string;
  isAuto: boolean;
}

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export function parseVideoId(input: string): string | null {
  const s = input.trim();
  if (YT_ID_RE.test(s)) return s;
  try {
    const url = new URL(s.startsWith('http') ? s : `https://${s}`);
    const host = url.hostname.replace(/^www\.|^m\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1, 12);
      return YT_ID_RE.test(id) ? id : null;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const v = url.searchParams.get('v');
      if (v && YT_ID_RE.test(v)) return v;
      const m = url.pathname.match(/\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch {
    /* ignore */
  }
  const m = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

interface CaptionTrack {
  baseUrl: string;
  languageCode: string;
  kind?: string;
  name?: { simpleText?: string; runs?: { text: string }[] };
}

interface PlayerResponse {
  videoDetails?: { title?: string; author?: string; lengthSeconds?: string; videoId?: string };
  captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } };
  playabilityStatus?: { status?: string; reason?: string };
}

const CLIENTS = [
  {
    name: 'ANDROID',
    body: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 34, hl: 'en', gl: 'US' },
    ua: 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
    clientId: '3',
  },
  {
    name: 'IOS',
    body: {
      clientName: 'IOS',
      clientVersion: '20.10.4',
      deviceMake: 'Apple',
      deviceModel: 'iPhone16,2',
      osName: 'iPhone',
      osVersion: '18.3.2.22D82',
      hl: 'en',
      gl: 'US',
    },
    ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    clientId: '5',
  },
  {
    name: 'WEB',
    body: { clientName: 'WEB', clientVersion: '2.20250312.04.00', hl: 'en', gl: 'US' },
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0 Safari/537.36',
    clientId: '1',
  },
];

async function fetchPlayer(videoId: string, client: (typeof CLIENTS)[number]): Promise<PlayerResponse | null> {
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': client.ua,
        'X-Youtube-Client-Name': client.clientId,
        'X-Youtube-Client-Version': client.body.clientVersion,
      },
      body: JSON.stringify({ context: { client: client.body }, videoId }),
    });
    if (!res.ok) return null;
    return (await res.json()) as PlayerResponse;
  } catch {
    return null;
  }
}

async function fetchWatchPage(videoId: string): Promise<PlayerResponse | null> {
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
      headers: {
        'User-Agent': CLIENTS[2].ua,
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: 'CONSENT=YES+1',
      },
    });
    const html = await res.text();
    const marker = 'ytInitialPlayerResponse = ';
    const i = html.indexOf(marker);
    if (i < 0) return null;
    const start = i + marker.length;
    // Tìm điểm kết thúc JSON bằng cách đếm ngoặc
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let j = start; j < html.length; j++) {
      const c = html[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) return JSON.parse(html.slice(start, j + 1));
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function pickTrack(tracks: CaptionTrack[]): CaptionTrack | null {
  const en = tracks.filter((t) => t.languageCode?.toLowerCase().startsWith('en'));
  if (!en.length) return null;
  return (
    en.find((t) => t.kind !== 'asr' && /^en(-US|-GB)?$/i.test(t.languageCode)) ||
    en.find((t) => t.kind !== 'asr') ||
    en[0]
  );
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, '');
}

export function cleanCueText(s: string): string {
  return decodeEntities(s)
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\((?:laughter|applause|music|cheers|cheering|laughs|sighs|video|audio|singing)[^)]*\)/gi, '')
    .replace(/♪[^♪]*♪|♪/g, '')
    .replace(/^\s*>>\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseJson3(data: any): Cue[] {
  const cues: Cue[] = [];
  for (const ev of data?.events ?? []) {
    if (!ev.segs) continue;
    const text = cleanCueText(ev.segs.map((s: any) => s.utf8 ?? '').join(''));
    if (!text) continue;
    cues.push({ start: (ev.tStartMs ?? 0) / 1000, dur: (ev.dDurationMs ?? 0) / 1000, text });
  }
  return cues;
}

function parseXml(xml: string): Cue[] {
  const cues: Cue[] = [];
  // format 1: <text start="1.2" dur="3.4">...</text>
  const re1 = /<text start="([\d.]+)"(?: dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/g;
  let m: RegExpExecArray | null;
  while ((m = re1.exec(xml))) {
    const text = cleanCueText(m[3]);
    if (text) cues.push({ start: parseFloat(m[1]), dur: parseFloat(m[2] ?? '0'), text });
  }
  if (cues.length) return cues;
  // format 3 (srv3): <p t="1200" d="3400">...</p>
  const re3 = /<p t="(\d+)"(?: d="(\d+)")?[^>]*>([\s\S]*?)<\/p>/g;
  while ((m = re3.exec(xml))) {
    const text = cleanCueText(m[3]);
    if (text) cues.push({ start: parseInt(m[1], 10) / 1000, dur: parseInt(m[2] ?? '0', 10) / 1000, text });
  }
  return cues;
}

async function downloadTrack(baseUrl: string): Promise<Cue[]> {
  const url = baseUrl.replace(/&fmt=[^&]*/g, '');
  for (const fmt of ['json3', '']) {
    try {
      const res = await fetch(fmt ? `${url}&fmt=${fmt}` : url, { headers: { 'User-Agent': CLIENTS[0].ua } });
      const body = await res.text();
      if (!body) continue;
      const cues = fmt === 'json3' && body.trim().startsWith('{') ? parseJson3(JSON.parse(body)) : parseXml(body);
      if (cues.length) return cues;
    } catch {
      /* try next */
    }
  }
  return [];
}

/** Gộp các cue chồng lấn (phụ đề tự động hay lặp dòng) */
function normalizeCues(cues: Cue[]): Cue[] {
  const out: Cue[] = [];
  for (const c of cues.sort((a, b) => a.start - b.start)) {
    const prev = out[out.length - 1];
    if (prev && prev.text === c.text) continue;
    out.push({ ...c });
  }
  for (let i = 0; i < out.length; i++) {
    const next = out[i + 1];
    if (!out[i].dur || (next && out[i].start + out[i].dur > next.start)) {
      out[i].dur = next ? Math.max(0.3, next.start - out[i].start) : out[i].dur || 3;
    }
  }
  return out;
}

export async function fetchTranscript(videoId: string): Promise<TranscriptResult> {
  let info: VideoInfo = { videoId, title: 'YouTube video', channel: '', durationSec: 0 };
  let lastReason = 'Không tìm thấy phụ đề tiếng Anh cho video này.';

  const candidates: (() => Promise<PlayerResponse | null>)[] = [
    ...CLIENTS.map((c) => () => fetchPlayer(videoId, c)),
    () => fetchWatchPage(videoId),
  ];

  for (const get of candidates) {
    const pr = await get();
    if (!pr) continue;
    const vd = pr.videoDetails;
    if (vd?.title) {
      info = {
        videoId,
        title: vd.title,
        channel: vd.author ?? '',
        durationSec: Number(vd.lengthSeconds ?? 0) || info.durationSec,
      };
    }
    if (pr.playabilityStatus?.status && pr.playabilityStatus.status !== 'OK') {
      lastReason = pr.playabilityStatus.reason ?? lastReason;
    }
    const tracks = pr.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
    const track = pickTrack(tracks);
    if (!track) continue;
    const cues = normalizeCues(await downloadTrack(track.baseUrl));
    if (cues.length) {
      if (!info.durationSec) {
        const last = cues[cues.length - 1];
        info.durationSec = Math.ceil(last.start + last.dur);
      }
      return { ...info, cues, language: track.languageCode, isAuto: track.kind === 'asr' };
    }
  }
  const err = new Error(lastReason) as Error & { info?: VideoInfo };
  err.info = info;
  throw err;
}

/** Lấy tiêu đề qua oEmbed (dùng khi dán transcript thủ công) */
export async function fetchVideoTitle(videoId: string): Promise<{ title: string; channel: string } | null> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
    );
    if (!res.ok) return null;
    const j = await res.json();
    return { title: j.title ?? 'YouTube video', channel: j.author_name ?? '' };
  } catch {
    return null;
  }
}

export const thumbUrl = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
