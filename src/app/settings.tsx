import React, { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useStore } from '../store/useStore';
import { Button, Card, Header, Icon, Pill, Screen, SectionLabel } from '../components/ui';
import { C, R, T } from '../theme';
import { GEMINI_MODELS, testGeminiKey } from '../lib/gemini';
import { ensureNotificationPermission, sendTestNotification } from '../lib/notifications';
import { speak } from '../lib/speech';
import type { Accent } from '../types';

const MODEL_NOTE: Record<string, string> = {
  'gemini-2.5-flash': 'Nhanh · có gói miễn phí (khuyên dùng)',
  'gemini-2.5-flash-lite': 'Siêu nhẹ · tiết kiệm hạn mức',
  'gemini-2.5-pro': 'Chính xác cao · chậm hơn',
};

const QUICK_REMIND: [number, number][] = [
  [7, 0],
  [12, 30],
  [20, 30],
  [21, 30],
];

const fmtHM = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
const toMin = (h: number, m: number) => h * 60 + m;

function stepTime(h: number, m: number, deltaMin: number): [number, number] {
  const total = (toMin(h, m) + deltaMin + 1440) % 1440;
  return [Math.floor(total / 60), total % 60];
}

export default function Settings() {
  const settings = useStore((s) => s.settings);
  const lessons = useStore((s) => s.lessons);
  const cards = useStore((s) => s.cards);
  const streak = useStore((s) => s.streak);
  const update = useStore((s) => s.updateSettings);
  const exportBackup = useStore((s) => s.exportBackup);
  const importBackup = useStore((s) => s.importBackup);
  const resetAll = useStore((s) => s.resetAll);
  const init = useStore((s) => s.init);

  const [key, setKey] = useState(settings.geminiKey);
  const [testing, setTesting] = useState(false);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    setKey(settings.geminiKey);
  }, [settings.geminiKey]);

  const hasSavedKey = !!settings.geminiKey.trim();
  const saverInvalid = toMin(settings.saverHour, settings.saverMinute) <= toMin(settings.reminderHour, settings.reminderMinute);

  const saveKey = () => {
    const trimmed = key.trim();
    update({ geminiKey: trimmed });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert(trimmed ? 'Đã lưu API key' : 'Đã xoá API key');
  };

  const testKey = async () => {
    const k = key.trim();
    if (!k) {
      Alert.alert('Chưa nhập API key');
      return;
    }
    setTesting(true);
    try {
      const ok = await testGeminiKey(k, settings.geminiModel);
      update({ geminiKey: k });
      Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
      Alert.alert(
        ok ? 'Kết nối thành công' : 'Không phản hồi',
        ok ? `Model ${settings.geminiModel} hoạt động bình thường.` : 'Hãy kiểm tra lại key.',
      );
    } catch (e: any) {
      Alert.alert('Lỗi kết nối Gemini', e?.message ?? 'Không kiểm tra được key.');
    } finally {
      setTesting(false);
    }
  };

  const toggleReminder = async (val: boolean) => {
    if (val) {
      const ok = await ensureNotificationPermission(true);
      if (!ok) {
        Alert.alert('Chưa cấp quyền thông báo', 'Hãy bật quyền thông báo cho Flow20 trong Cài đặt iOS.');
        return;
      }
    }
    update({ reminderEnabled: val });
  };

  const setRemindTime = (h: number, m: number) => {
    Haptics.selectionAsync().catch(() => {});
    const patch: Partial<typeof settings> = { reminderHour: h, reminderMinute: m };
    if (toMin(settings.saverHour, settings.saverMinute) <= toMin(h, m)) {
      const next = Math.min(23 * 60 + 45, toMin(h, m) + 90);
      patch.saverHour = Math.floor(next / 60);
      patch.saverMinute = next % 60;
    }
    update(patch);
  };

  const setSaverTime = (h: number, m: number) => {
    Haptics.selectionAsync().catch(() => {});
    update({ saverHour: h, saverMinute: m });
  };

  const testNotif = async () => {
    const ok = await sendTestNotification();
    if (!ok) {
      Alert.alert('Chưa cấp quyền thông báo', 'Hãy cho phép Flow20 gửi thông báo trong Cài đặt iOS.');
    } else {
      Alert.alert('Đã đặt thông báo thử', 'Thông báo sẽ hiện sau 3 giây.');
    }
  };

  const chooseAccent = (accent: Accent) => {
    update({ accent });
    speak('Unprecedented resilience in the long run.', { accent });
  };

  const handleExport = async () => {
    const json = exportBackup();
    await Clipboard.setStringAsync(json);
    try {
      await Share.share({ message: json, title: 'flow20-backup.json' });
    } catch {
      Alert.alert('Đã sao chép bản sao lưu', 'Dữ liệu JSON đã được chép vào bộ nhớ tạm. Bạn có thể dán lưu vào Ghi chú hoặc Tệp.');
    }
  };

  const handleImportClipboard = async () => {
    const raw = await Clipboard.getStringAsync();
    if (!raw || !raw.trim().startsWith('{')) {
      Alert.alert('Chưa có dữ liệu trong Clipboard', 'Hãy sao chép nội dung JSON bản sao lưu Flow20 trước, rồi bấm nút này.');
      return;
    }
    Alert.alert('Khôi phục từ bản sao lưu?', 'Dữ liệu hiện tại trên máy sẽ được thay bằng bản sao lưu trong Clipboard.', [
      { text: 'Huỷ', style: 'cancel' },
      {
        text: 'Khôi phục',
        onPress: () => {
          try {
            const r = importBackup(raw);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            Alert.alert('Khôi phục thành công', `Đã nạp ${r.lessons} bài học và ${r.cards} thẻ từ vựng.`);
          } catch (e: any) {
            Alert.alert('Bản sao lưu không hợp lệ', e?.message ?? 'Không đọc được JSON.');
          }
        },
      },
    ]);
  };

  return (
    <Screen>
      <Header title="Cài đặt" />

      <SectionLabel
        right={
          <Text onPress={() => Linking.openURL('https://aistudio.google.com/apikey')} style={s.link}>
            Lấy key miễn phí
          </Text>
        }
      >
        Gemini AI
      </SectionLabel>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <Text style={T.h3}>Gemini API Key</Text>
          <Pill
            icon={hasSavedKey ? 'checkmark.circle.fill' : 'exclamationmark.circle'}
            text={hasSavedKey ? 'Đã cấu hình' : 'Chưa có key'}
            color={hasSavedKey ? C.green : C.amber}
            bg={hasSavedKey ? C.greenSoft : C.amberSoft}
          />
        </View>
        <Text style={T.small}>Chỉnh dấu câu transcript, trích 5–7 từ B2–C1, chọn câu shadowing và tra từ theo ngữ cảnh.</Text>
        <View style={s.inputRow}>
          <Icon name="key" size={14} color={C.textFaint} />
          <TextInput
            value={key}
            onChangeText={setKey}
            placeholder="AIza..."
            placeholderTextColor={C.textFaint}
            secureTextEntry={!showKey}
            autoCapitalize="none"
            autoCorrect={false}
            style={s.input}
          />
          <Pressable onPress={() => setShowKey((v) => !v)} hitSlop={8}>
            <Icon name={showKey ? 'eye.slash' : 'eye'} size={15} color={C.textDim} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <Button title="Lưu" small variant="secondary" style={{ flex: 1 }} onPress={saveKey} />
          <Button title="Kiểm tra" small loading={testing} style={{ flex: 1 }} onPress={testKey} />
        </View>

        <Text style={[T.label, { marginTop: 18, marginBottom: 8 }]}>Model mặc định</Text>
        <View style={{ gap: 8 }}>
          {GEMINI_MODELS.map((m) => {
            const on = settings.geminiModel === m;
            return (
              <Pressable key={m} onPress={() => update({ geminiModel: m })} style={[s.opt, on && s.optOn]}>
                <View style={{ flex: 1 }}>
                  <Text style={[T.mono, { fontSize: 13.5, color: on ? C.text : C.textDim }]}>{m}</Text>
                  {MODEL_NOTE[m] ? <Text style={[T.small, { marginTop: 2 }]}>{MODEL_NOTE[m]}</Text> : null}
                </View>
                {on ? <Icon name="checkmark.circle.fill" size={16} color={C.blue} /> : null}
              </Pressable>
            );
          })}
        </View>

        <Text style={[T.label, { marginTop: 18, marginBottom: 8 }]}>Số từ mới trích xuất mỗi đoạn</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[5, 6, 7].map((n) => {
            const on = settings.newWordsPerDay === n;
            return (
              <Pressable key={n} onPress={() => update({ newWordsPerDay: n })} style={[s.chip, { flex: 1, alignItems: 'center' }, on && s.chipOn]}>
                <Text style={[T.mono, { color: on ? C.text : C.textDim, fontWeight: '600' }]}>{n} từ</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <SectionLabel>Giọng phát âm ngoại tuyến</SectionLabel>
      <Card>
        <Text style={[T.small, { marginBottom: 10 }]}>Dùng bộ đọc tự nhiên trên iOS để nghe phát âm từ & ví dụ ngay cả khi không có mạng.</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              ['en-GB', 'Anh – Anh (IELTS)'],
              ['en-US', 'Anh – Mỹ'],
            ] as [Accent, string][]
          ).map(([acc, label]) => {
            const on = (settings.accent ?? 'en-GB') === acc;
            return (
              <Pressable key={acc} onPress={() => chooseAccent(acc)} style={[s.chip, { flex: 1, alignItems: 'center' }, on && s.chipOn]}>
                <Text style={{ color: on ? C.text : C.textDim, fontWeight: '600', fontSize: 13.5 }}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <SectionLabel>Thông báo thông minh</SectionLabel>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={T.h3}>Nhắc học hằng ngày</Text>
            <Text style={T.small}>Tự động huỷ nhắc giữ chuỗi nếu hôm nay bạn đã hoàn thành.</Text>
          </View>
          <Switch value={settings.reminderEnabled} onValueChange={toggleReminder} trackColor={{ true: C.blue, false: C.card2 }} />
        </View>

        {settings.reminderEnabled ? (
          <>
            <TimePickerRow
              label="Giờ học cố định"
              hint="Mặc định 21:30 trước khi đi ngủ"
              hour={settings.reminderHour}
              minute={settings.reminderMinute}
              onChange={setRemindTime}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {QUICK_REMIND.map(([h, m]) => {
                const on = settings.reminderHour === h && settings.reminderMinute === m;
                return (
                  <Pressable key={`${h}:${m}`} onPress={() => setRemindTime(h, m)} style={[s.quickChip, on && s.chipOn]}>
                    <Text style={[T.mono, { fontSize: 12, color: on ? C.text : C.textDim }]}>{fmtHM(h, m)}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={s.divider} />

            <TimePickerRow
              label="Nhắc giữ chuỗi cuối ngày"
              hint="Chỉ gửi khi bạn chưa hoàn thành bài trong ngày"
              hour={settings.saverHour}
              minute={settings.saverMinute}
              onChange={setSaverTime}
            />
            {saverInvalid ? (
              <Text style={[T.small, { color: C.amber, marginTop: 6 }]}>Giờ nhắc giữ chuỗi cần muộn hơn giờ học cố định để được kích hoạt.</Text>
            ) : null}

            <Button title="Gửi thông báo thử" small variant="secondary" icon="bell.badge" style={{ marginTop: 16 }} onPress={testNotif} />
          </>
        ) : null}
      </Card>

      <SectionLabel>Sao lưu & Dữ liệu ngoại tuyến</SectionLabel>
      <Card>
        <View style={s.metaGrid}>
          <View style={s.metaBox}>
            <Text style={[T.mono, { fontSize: 20, color: C.text }]}>{lessons.length}</Text>
            <Text style={T.small}>Bài học</Text>
          </View>
          <View style={s.metaBox}>
            <Text style={[T.mono, { fontSize: 20, color: C.text }]}>{cards.length}</Text>
            <Text style={T.small}>Từ vựng</Text>
          </View>
          <View style={s.metaBox}>
            <Text style={[T.mono, { fontSize: 20, color: C.blue }]}>{streak.current}</Text>
            <Text style={T.small}>Streak</Text>
          </View>
        </View>
        <Text style={[T.small, { marginBottom: 12 }]}>
          Xuất bản sao lưu JSON ra Tệp / iCloud hoặc Ghi chú để giữ an toàn toàn bộ Streak và kho từ vựng khi cài lại app.
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
          <Button title="Xuất sao lưu" small variant="secondary" icon="square.and.arrow.up" style={{ flex: 1 }} onPress={handleExport} />
          <Button title="Nhập từ Clipboard" small variant="secondary" icon="doc.on.clipboard" style={{ flex: 1 }} onPress={handleImportClipboard} />
        </View>
        <Button
          title="Khôi phục dữ liệu mẫu"
          variant="danger"
          icon="arrow.counterclockwise"
          onPress={() =>
            Alert.alert('Khôi phục dữ liệu mẫu?', 'Toàn bộ tiến độ, streak và bài học đã thêm sẽ bị xoá (API key được giữ lại).', [
              { text: 'Huỷ', style: 'cancel' },
              {
                text: 'Khôi phục',
                style: 'destructive',
                onPress: () => {
                  resetAll();
                  init();
                  Alert.alert('Đã khôi phục dữ liệu mẫu');
                },
              },
            ])
          }
        />
      </Card>
    </Screen>
  );
}

function TimePickerRow({
  label,
  hint,
  hour,
  minute,
  onChange,
}: {
  label: string;
  hint: string;
  hour: number;
  minute: number;
  onChange: (h: number, m: number) => void;
}) {
  return (
    <View style={s.timeRow}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={[T.body, { fontWeight: '600', fontSize: 15 }]}>{label}</Text>
        <Text style={T.small}>{hint}</Text>
      </View>
      <View style={s.stepper}>
        <Pressable onPress={() => onChange(...stepTime(hour, minute, -15))} hitSlop={6} style={s.stepBtn}>
          <Icon name="minus" size={13} color={C.text} />
        </Pressable>
        <Text style={[T.mono, { fontSize: 17, fontWeight: '600', minWidth: 56, textAlign: 'center' }]}>{fmtHM(hour, minute)}</Text>
        <Pressable onPress={() => onChange(...stepTime(hour, minute, 15))} hitSlop={6} style={s.stepBtn}>
          <Icon name="plus" size={13} color={C.text} />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  link: { color: C.blue, fontSize: 13, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.bgElev, borderRadius: 12, paddingHorizontal: 12, marginTop: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  input: { flex: 1, color: C.text, paddingVertical: 12, fontSize: 14 },
  opt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: R.md, backgroundColor: C.bgElev, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  optOn: { borderColor: C.blue, backgroundColor: C.blueSoft },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: C.bgElev, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  quickChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: C.bgElev, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  chipOn: { borderColor: C.blue, backgroundColor: C.blueSoft },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.bgElev, borderRadius: 12, padding: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  stepBtn: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card2 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: C.border, marginTop: 16 },
  metaGrid: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  metaBox: { flex: 1, backgroundColor: C.bgElev, borderRadius: 12, paddingVertical: 12, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
});
