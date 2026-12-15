import React, { useEffect } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import * as SystemUI from 'expo-system-ui';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useStore } from '../store/useStore';
import { C } from '../theme';
import { dateKey } from '../lib/date';
import { syncWidget } from '../lib/widget';
import { ensureNotificationPermission, rescheduleReminders } from '../lib/notifications';

SystemUI.setBackgroundColorAsync(C.bg).catch(() => {});

function useBackgroundSync() {
  const hydrated = useStore((s) => s.hydrated);

  useEffect(() => {
    if (!hydrated) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastNotifKey = '';
    const run = () => {
      const s = useStore.getState();
      const today = s.days[dateKey()];
      syncWidget(today, s.streak, s.cards);
      const key = JSON.stringify([s.settings.reminderEnabled, s.settings.reminderHour, s.settings.reminderMinute, s.settings.saverHour, s.settings.saverMinute, !!today?.completed, s.streak.current, dateKey()]);
      if (key !== lastNotifKey) {
        lastNotifKey = key;
        rescheduleReminders(s.settings, !!today?.completed, s.streak.current);
      }
    };
    ensureNotificationPermission(true).then(run);
    const unsub = useStore.subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(run, 800);
    });
    const appSub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        useStore.getState().init(); // xử lý streak khi qua ngày mới
        run();
      }
    });
    return () => {
      unsub();
      appSub.remove();
      clearTimeout(timer);
    };
  }, [hydrated]);

  useEffect(() => {
    const open = (url?: unknown) => {
      if (typeof url === 'string') setTimeout(() => router.push(url as any), 300);
    };
    const last = Notifications.getLastNotificationResponse();
    if (last) open(last.notification.request.content.data?.url);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data?.url));
    return () => sub.remove();
  }, []);
}

export default function RootLayout() {
  const hydrated = useStore((s) => s.hydrated);
  useBackgroundSync();

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {!hydrated ? (
        <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={C.blue} />
        </View>
      ) : (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: C.bg },
            animation: 'fade_from_bottom',
          }}
        >
          <Stack.Screen name="session" options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
        </Stack>
      )}
    </SafeAreaProvider>
  );
}
