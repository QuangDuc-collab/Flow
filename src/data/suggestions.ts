export interface Suggestion {
  videoId: string;
  title: string;
  channel: string;
  level: string;
  minutes: number;
}

/** Video gợi ý có phụ đề tiếng Anh chuẩn (đã kiểm tra lấy được transcript) */
export const SUGGESTED_VIDEOS: Suggestion[] = [
  { videoId: 'arj7oStGLkU', title: 'Inside the Mind of a Master Procrastinator', channel: 'TED · Tim Urban', level: 'B2', minutes: 14 },
  { videoId: 'iG9CE55wbtY', title: 'Do Schools Kill Creativity?', channel: 'TED · Ken Robinson', level: 'C1', minutes: 20 },
  { videoId: 'n3Xv_g3g-mA', title: 'Loneliness', channel: 'Kurzgesagt', level: 'B2–C1', minutes: 13 },
  { videoId: 'RcGyVTAoXEU', title: 'How to Make Stress Your Friend', channel: 'TED · Kelly McGonigal', level: 'B2–C1', minutes: 14 },
  { videoId: 'UF8uR6Z6KLc', title: "Steve Jobs' 2005 Stanford Commencement", channel: 'Stanford', level: 'B2', minutes: 15 },
  { videoId: 'iCvmsMzlF7o', title: 'The Power of Vulnerability', channel: 'TED · Brené Brown', level: 'C1', minutes: 21 },
  { videoId: 'MBRqu0YOH14', title: 'Optimistic Nihilism', channel: 'Kurzgesagt', level: 'C1', minutes: 7 },
];

export const SUGGESTED_CHANNELS = [
  { name: 'TED', url: 'https://www.youtube.com/@TED/videos' },
  { name: 'TED-Ed', url: 'https://www.youtube.com/@TEDEd/videos' },
  { name: 'Kurzgesagt', url: 'https://www.youtube.com/@kurzgesagt/videos' },
  { name: 'BBC Learning English', url: 'https://www.youtube.com/@bbclearningenglish/videos' },
  { name: 'The School of Life', url: 'https://www.youtube.com/@theschooloflifetv/videos' },
  { name: 'Vox', url: 'https://www.youtube.com/@Vox/videos' },
  { name: 'Veritasium', url: 'https://www.youtube.com/@veritasium/videos' },
];
