import type { Card, Lesson } from '../types';
import { addDays, startOfDay } from '../lib/date';
import sample from './sampleLessons.json';

export const sampleLessons = sample as unknown as Lesson[];

type Seed = [term: string, ipa: string, pos: string, meaningVi: string, example: string, surface?: string];

/** 12 từ B2–C1 "đã học từ trước" để mục Ôn từ cũ có dữ liệu ngay */
const DECK: Seed[] = [
  ['mitigate', '/ˈmɪt.ɪ.ɡeɪt/', 'verb', 'giảm nhẹ, làm dịu bớt (tác hại)', 'Governments must act now to mitigate the effects of climate change.'],
  ['ubiquitous', '/juːˈbɪk.wɪ.təs/', 'adjective', 'có mặt ở khắp mọi nơi', 'Smartphones have become ubiquitous in modern life.'],
  ['a double-edged sword', '/ˌdʌb.əl edʒd ˈsɔːd/', 'idiom', 'con dao hai lưỡi', 'Social media is a double-edged sword for teenagers.'],
  ['take something for granted', '/teɪk fə ˈɡrɑːn.tɪd/', 'idiom', 'coi điều gì là hiển nhiên, không trân trọng', 'We often take clean water for granted.', 'take clean water for granted'],
  ['exacerbate', '/ɪɡˈzæs.ə.beɪt/', 'verb', 'làm trầm trọng thêm', 'A lack of sleep can exacerbate stress and anxiety.'],
  ['come to terms with', '/kʌm tə tɜːmz wɪð/', 'phrasal verb', 'chấp nhận (một sự thật khó khăn)', 'He finally came to terms with his failure.', 'came to terms with'],
  ['detrimental', '/ˌdet.rɪˈmen.təl/', 'adjective', 'có hại, gây tổn hại', 'Excessive screen time can be detrimental to children’s health.'],
  ['pose a threat', '/pəʊz ə θret/', 'collocation', 'gây ra mối đe doạ', 'Rising sea levels pose a serious threat to coastal cities.', 'pose a serious threat'],
  ['a far cry from', '/ə fɑː kraɪ frɒm/', 'idiom', 'khác xa so với', 'The final product was a far cry from the original design.'],
  ['bridge the gap', '/brɪdʒ ðə ɡæp/', 'collocation', 'thu hẹp khoảng cách', 'Online courses can help bridge the gap between rich and poor students.'],
  ['resilient', '/rɪˈzɪl.i.ənt/', 'adjective', 'kiên cường, nhanh phục hồi', 'Children are often more resilient than adults think.'],
  ['in the long run', '/ɪn ðə lɒŋ rʌn/', 'phrase', 'về lâu dài', 'Investing in education pays off in the long run.'],
];

export function seedCards(now = new Date()): Card[] {
  const base = startOfDay(now);
  return DECK.map(([term, ipa, pos, meaningVi, example, surface], i) => {
    // 8 thẻ đến hạn hôm nay, 4 thẻ đến hạn những ngày tới
    const offset = i < 8 ? 0 : i - 6;
    const interval = [1, 3, 2, 6, 1, 4, 3, 8, 5, 10, 7, 12][i];
    const due = addDays(base, offset);
    due.setHours(4);
    return {
      id: `seed-${i + 1}`,
      term,
      surface,
      ipa,
      pos,
      meaningVi,
      example,
      state: 'review',
      ease: 2.5,
      interval,
      reps: 2,
      lapses: 0,
      due: due.getTime(),
      createdAt: base.getTime() - 14 * 86400000,
    } satisfies Card;
  });
}
