/**
 * Nhắc học hằng ngày + nhắc giữ chuỗi.
 * Lên lịch dạng "ngày cụ thể" cho 7 ngày tới: nếu hôm nay đã học xong
 * thì bỏ qua (huỷ) nhắc của hôm nay. Mỗi lần mở app / học xong → lên lịch lại.
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Settings } from '../types';
import { addDays } from './date';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensureNotificationPermission(ask = true): Promise<boolean> {
  try {
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) return true;
    if (!ask || !cur.canAskAgain) return false;
    const r = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowSound: true, allowBadge: false },
    });
    return r.granted;
  } catch {
    return false;
  }
}

const REMINDERS = [
  'Đến giờ Flow20 rồi — 20 phút để giữ phong độ tiếng Anh.',
  'Một đoạn video mới đang chờ bạn. Bắt đầu nhẹ nhàng với 4 phút ôn từ nhé.',
  '20 phút mỗi ngày tạo nên khác biệt. Sẵn sàng chưa?',
  'Ôn từ, nghe, đọc, shadowing — chỉ 20 phút trước khi ngủ.',
];

export async function rescheduleReminders(settings: Settings, todayCompleted: boolean, streak: number) {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!settings.reminderEnabled) return;
    const granted = await ensureNotificationPermission(false);
    if (!granted) return;
    const now = new Date();
    for (let i = 0; i < 7; i++) {
      const day = addDays(now, i);
      if (i === 0 && todayCompleted) continue;

      const remind = new Date(day);
      remind.setHours(settings.reminderHour, settings.reminderMinute, 0, 0);
      if (remind > now) {
        await Notifications.scheduleNotificationAsync({
          identifier: `remind-${i}`,
          content: { title: 'Flow20 · 20 phút hôm nay', body: REMINDERS[(day.getDate() + i) % REMINDERS.length], data: { url: '/session' } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: remind },
        });
      }

      const saver = new Date(day);
      saver.setHours(settings.saverHour, settings.saverMinute, 0, 0);
      if (saver > now && saver > remind) {
        const s = i === 0 ? streak : streak + i; // ước lượng chuỗi nếu học đều
        await Notifications.scheduleNotificationAsync({
          identifier: `saver-${i}`,
          content: {
            title: s > 0 ? `Giữ chuỗi ${s} ngày của bạn` : 'Đừng bỏ lỡ hôm nay',
            body: 'Quá bận? Bật Chế độ khẩn cấp 5 phút: ôn nhanh SRS + nghe lướt.',
            data: { url: '/session?mode=emergency' },
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: saver },
        });
      }
    }
  } catch (e) {
    console.warn('schedule notifications failed', e);
  }
}

export async function sendTestNotification(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const granted = await ensureNotificationPermission(true);
  if (!granted) return false;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Flow20 · Thông báo đang hoạt động',
      body: 'Bạn sẽ nhận nhắc học đúng khung giờ đã chọn mỗi ngày.',
      data: { url: '/session' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 3,
      repeats: false,
    },
  });
  return true;
}
