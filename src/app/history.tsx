import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useStore } from '../store/useStore';
import { Card, Header, Icon, Screen, SectionLabel } from '../components/ui';
import { C, T } from '../theme';
import { addDays, dateKey, startOfDay } from '../lib/date';
import { FREEZE_EVERY } from '../lib/streak';
import type { HistoryMark } from '../types';

const WEEKS = 18;
const CELL = 14;
const GAP = 4;

const markColor = (m?: HistoryMark) =>
  m === 'done' ? C.blue : m === 'emergency' ? 'rgba(155,123,255,0.7)' : m === 'freeze' ? 'rgba(143,211,255,0.45)' : 'rgba(255,255,255,0.05)';

export default function History() {
  const streak = useStore((s) => s.streak);
  const cards = useStore((s) => s.cards);
  const today = startOfDay();

  // Lưới heatmap: cột = tuần (T2 → CN), hàng = thứ
  const dow = (today.getDay() + 6) % 7; // 0 = T2
  const firstMonday = addDays(today, -dow - (WEEKS - 1) * 7);
  const columns = Array.from({ length: WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDays(firstMonday, w * 7 + d);
      return { key: dateKey(date), future: date > today, month: date.getDate() <= 7 && d === 0 ? date.getMonth() + 1 : null };
    }),
  );

  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = addDays(today, i - 13);
    const k = dateKey(d);
    return { k, d, min: streak.minutes[k] ?? 0, mark: streak.history[k] };
  });
  const maxMin = Math.max(25, ...last14.map((x) => x.min));

  const totalDays = Object.values(streak.history).filter((m) => m === 'done' || m === 'emergency').length;
  const totalMin = Math.round(Object.values(streak.minutes).reduce((a, b) => a + b, 0));
  const mature = cards.filter((c) => c.interval >= 21).length;
  const toNextFreeze = FREEZE_EVERY - (streak.current % FREEZE_EVERY);

  return (
    <Screen>
      <Header title="Lịch sử học" />
      <View style={s.stats}>
        <Stat label="Chuỗi hiện tại" value={streak.current} unit="ngày" accent />
        <Stat label="Kỷ lục" value={streak.best} unit="ngày" />
        <Stat label="Tổng ngày học" value={totalDays} unit="ngày" />
        <Stat label="Tổng thời gian" value={totalMin} unit="phút" />
      </View>

      <Card style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon name="snowflake" size={22} color={C.ice} />
        <View style={{ flex: 1 }}>
          <Text style={T.h3}>{streak.freezes} Streak Freeze</Text>
          <Text style={T.small}>Tự dùng khi bạn lỡ 1 ngày. Còn {toNextFreeze} ngày để nhận thêm 1 (mỗi {FREEZE_EVERY} ngày liên tiếp).</Text>
        </View>
      </Card>

      <SectionLabel>{`${WEEKS} tuần gần nhất`}</SectionLabel>
      <Card>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentOffset={{ x: 9999, y: 0 }}>
          <View style={{ flexDirection: 'row', gap: GAP }}>
            <View style={{ gap: GAP, marginRight: 4 }}>
              {['T2', '', 'T4', '', 'T6', '', 'CN'].map((d, i) => (
                <Text key={i} style={[T.mono, { fontSize: 9, color: C.textFaint, height: CELL, lineHeight: CELL }]}>
                  {d}
                </Text>
              ))}
            </View>
            {columns.map((col, w) => (
              <View key={w} style={{ gap: GAP }}>
                {col.map((c) => (
                  <View
                    key={c.key}
                    style={[
                      s.cell,
                      { backgroundColor: c.future ? 'transparent' : markColor(streak.history[c.key]) },
                      c.key === dateKey(today) && { borderWidth: 1, borderColor: C.text },
                    ]}
                  />
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
        <View style={s.legend}>
          <Legend color={C.blue} label="20 phút" />
          <Legend color="rgba(155,123,255,0.7)" label="Khẩn cấp" />
          <Legend color="rgba(143,211,255,0.45)" label="Freeze" />
        </View>
      </Card>

      <SectionLabel>Số phút mỗi ngày · 14 ngày</SectionLabel>
      <Card>
        <View style={s.chartWrap}>
          <View style={s.barsArea}>
            <View style={[s.goal, { bottom: `${(20 / maxMin) * 100}%` }]} pointerEvents="none">
              <Text style={[T.mono, s.goalLabel]}>20p</Text>
            </View>
            {last14.map((x) => (
              <View key={x.k} style={s.barCol}>
                <View
                  style={{
                    width: '100%',
                    height: `${Math.max(3, Math.min(100, (x.min / maxMin) * 100))}%`,
                    borderRadius: 4,
                    backgroundColor:
                      x.mark === 'done'
                        ? C.blue
                        : x.mark === 'emergency'
                          ? C.violet
                          : x.min > 0
                            ? 'rgba(255,255,255,0.25)'
                            : 'rgba(255,255,255,0.06)',
                  }}
                />
              </View>
            ))}
          </View>
          <View style={s.labelsRow}>
            {last14.map((x) => (
              <Text key={x.k} style={[T.mono, { flex: 1, textAlign: 'center', fontSize: 9, color: C.textFaint }]}>
                {x.d.getDate()}
              </Text>
            ))}
          </View>
        </View>
        <Text style={[T.small, { marginTop: 10 }]}>Mục tiêu 20 phút/ngày · {mature} từ đã nhớ vững (khoảng ôn ≥ 21 ngày)</Text>
      </Card>
    </Screen>
  );
}

function Stat({ label, value, unit, accent }: { label: string; value: number; unit: string; accent?: boolean }) {
  return (
    <View style={[s.stat, accent && { borderColor: 'rgba(76,141,255,0.45)' }]}>
      <Text style={T.label}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, marginTop: 6 }}>
        <Text style={[T.num, { fontSize: 32, color: accent ? C.blue : C.text }]}>{value}</Text>
        <Text style={T.small}>{unit}</Text>
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={[s.cell, { width: 10, height: 10, backgroundColor: color }]} />
      <Text style={T.small}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexBasis: '45%', flexGrow: 1, backgroundColor: C.card, borderRadius: 16, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  cell: { width: CELL, height: CELL, borderRadius: 4 },
  legend: { flexDirection: 'row', gap: 14, marginTop: 12 },
  chartWrap: { gap: 4 },
  barsArea: { flexDirection: 'row', height: 132, gap: 5, alignItems: 'flex-end', position: 'relative' },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  labelsRow: { flexDirection: 'row', gap: 5 },
  goal: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(76,141,255,0.35)',
  },
  goalLabel: { position: 'absolute', right: 0, top: -13, fontSize: 9, color: C.blue },
});
