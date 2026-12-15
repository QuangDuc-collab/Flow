import React, { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useStore } from '../store/useStore';
import { Button, Card, Header, Icon, Pill, Screen, SectionLabel } from '../components/ui';
import { C, R, T } from '../theme';
import { GEMINI_MODELS, testGeminiKey } from '../lib/gemini';
import { ensureNotificationPermission } from '../lib/notifications';

const PRESETS_REMIND: [number, number][] = [
  [7, 30],
  [12, 30],
  [20, 30],
  [21, 30],
  [22, 0],
];

const PRESETS_SAVER: [number, number][] = [
  [22, 30],
  [23, 0],
  [23, 30],
];

const fmtHM = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

export default function Settings() {
  const settings = useStore((s) => s.settings);
  const update = useStore((s) => s.updateSettings);
  const resetAll = useStore((s) => s.resetAll);
  const init = useStore((s) => s.init);

  const [key, setKey] = useState(settings.geminiKey);
  const [testing, setTesting] = useState(false);
  const [showKey, setShowKey] = useState(false);

  const saveKey = () => {
    update({ geminiKey: key.trim() });
    Alert.alert('Đã lưu API key');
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
      Alert.alert(ok ? 'Kết nối thành công' : 'Không phản hồi', ok ? `Model ${settings.geminiModel} hoạt động bình thường.` : 'Hãy kiểm tra lại key.');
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

  return (
    <Screen>
      <Header title="Cài đặt" />

      <SectionLabel right={<Text onPress={() => Linking.openURL('https://aistudio.google.com/apikey')} style={s.link}>Lấy key miễn phí</Text>}>
        Gemini AI
      </SectionLabel>
      <Card>
        <Text style={T.small}>Dùng để chỉnh dấu câu transcript, trích xuất 5–7 từ B2–C1, chọn câu shadowing và tra từ theo ngữ cảnh.</Text>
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
                <Text style={[T.mono, { fontSize: 13.5, color: on ? C.text : C.textDim }]}>{m}</Text>
                {on ? <Icon name="checkmark.circle.fill" size={16} color={C.blue} /> : null}
              </Pressable>
            );
          })}
        </View>

        <Text style={[T.label, { marginTop: 18, marginBottom: 8 }]}>Số từ mới mỗi bài</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[5, 6, 7].map((n) => {
            const on = settings.newWordsPerDay === n;
            return (
              <Pressable key={n} onPress={() => update({ newWordsPerDay: n })} style={[s.chip, on && s.chipOn]}>
                <Text style={[T.mono, { color: on ? C.text : C.textDim, fontWeight: '600' }]}>{n} từ</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <SectionLabel>Nhắc nhở thông minh</SectionLabel>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={T.h3}>Nhắc học hằng ngày</Text>
            <Text style={T.small}>Tự huỷ nhắc nhở cuối ngày nếu bạn đã học xong.</Text>
          </View>
          <Switch value={settings.reminderEnabled} onValueChange={toggleReminder} trackColor={{ true: C.blue, false: C.card2 }} />
        </View>

        {settings.reminderEnabled ? (
          <>
            <Text style={[T.label, { marginTop: 18, marginBottom: 8 }]}>Giờ nhắc chính</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {PRESETS_REMIND.map(([h, m]) => {
                const on = settings.reminderHour === h && settings.reminderMinute === m;
                return (
                  <Pressable key={`${h}:${m}`} onPress={() => update({ reminderHour: h, reminderMinute: m })} style={[s.chip, on && s.chipOn]}>
                    <Text style={[T.mono, { color: on ? C.text : C.textDim, fontSize: 13 }]}>{fmtHM(h, m)}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[T.label, { marginTop: 16, marginBottom: 8 }]}>Nhắc giữ chuỗi (nếu chưa xong)</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {PRESETS_SAVER.map(([h, m]) => {
                const on = settings.saverHour === h && settings.saverMinute === m;
                return (
                  <Pressable key={`${h}:${m}`} onPress={() => update({ saverHour: h, saverMinute: m })} style={[s.chip, on && s.chipOn]}>
                    <Text style={[T.mono, { color: on ? C.text : C.textDim, fontSize: 13 }]}>{fmtHM(h, m)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
      </Card>

      <SectionLabel>Dữ liệu</SectionLabel>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <Pill icon="internaldrive" text="Lưu ngoại tuyến trên máy" color={C.green} bg={C.greenSoft} />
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

const s = StyleSheet.create({
  link: { color: C.blue, fontSize: 13, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.bgElev, borderRadius: 12, paddingHorizontal: 12, marginTop: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  input: { flex: 1, color: C.text, paddingVertical: 12, fontSize: 14 },
  opt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: R.md, backgroundColor: C.bgElev, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  optOn: { borderColor: C.blue, backgroundColor: C.blueSoft },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: C.bgElev, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  chipOn: { borderColor: C.blue, backgroundColor: C.blueSoft },
});
