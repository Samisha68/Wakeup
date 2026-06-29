import "../lib/polyfills";
import { Stack, router } from "expo-router";
import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { COLOR } from "../lib/theme";
import { PrivyGate } from "../lib/PrivyGate";
import { AuthGate } from "../lib/AuthGate";

/**
 * Root navigator.
 *
 * Three concerns:
 *   1. (tabs) — the bottom-tab group: Alarm / Wallet / History
 *   2. verify — full-screen camera, pushed when the alarm fires
 *   3. welcome — first-launch onboarding, shown once
 *
 * The welcome screen is routed to imperatively from this layout's mount
 * effect if Settings.welcomeSeen is still false. It's also reachable from
 * the Wallet tab via the "How it works?" link, so re-running the flow
 * later doesn't require any tab gymnastics.
 */
export default function RootLayout() {
  useEffect(() => {
    // Notification → verify routing.
    const openAlarm = (data?: { alarmId?: string }) => {
      if (data?.alarmId) {
        router.push({ pathname: "/verify", params: { alarmId: data.alarmId } });
      }
    };

    // If the app is already open when the alarm fires, go straight to the
    // verification screen so the in-app alarm loop starts immediately.
    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      openAlarm(notification.request.content.data as { alarmId?: string } | undefined);
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const data = resp.notification.request.content.data as
        | { alarmId?: string; challengeId?: string }
        | undefined;
      openAlarm(data);
    });

    // Cold-launch from a notification tap — route immediately.
    Notifications.getLastNotificationResponseAsync().then((resp) => {
      const data = resp?.notification.request.content.data as
        | { alarmId?: string }
        | undefined;
      openAlarm(data);
    });

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, []);

  return (
    <PrivyGate>
      <AuthGate>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: COLOR.bg },
            headerTintColor: COLOR.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: COLOR.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="verify"
            options={{ title: "Wake Challenge", gestureEnabled: false }}
          />
          <Stack.Screen
            name="welcome"
            options={{ presentation: "modal", headerShown: false, gestureEnabled: false }}
          />
        </Stack>
      </AuthGate>
    </PrivyGate>
  );
}
