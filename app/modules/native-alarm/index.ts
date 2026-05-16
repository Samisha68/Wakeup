import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

/**
 * native-alarm — a local Expo Module that gives the app real Android
 * alarm-clock behaviour (exact wake-up, ringing from a locked/killed state,
 * full-screen intent) that expo-notifications cannot guarantee.
 *
 * Solana/MWA signing, the camera, and ML verification all stay on the
 * React Native side — this module only handles the unattended wake-up and
 * hands off to the `/verify` route once the user reaches the app.
 *
 * The native module is absent in Expo Go and on web, so every export here
 * degrades to a no-op when it isn't linked.
 */

type NativeAlarmModule = {
  scheduleAlarm(id: string, triggerAtMs: number, label: string): void;
  cancelAlarm(id: string): void;
  stopRinging(): void;
  canScheduleExactAlarms(): boolean;
  openExactAlarmSettings(): void;
};

const native = requireOptionalNativeModule<NativeAlarmModule>("NativeAlarm");

export const isNativeAlarmAvailable = native != null && Platform.OS === "android";

/** Schedule an exact native alarm. `triggerAtMs` is a Unix epoch in ms. */
export function scheduleNativeAlarm(id: string, triggerAtMs: number, label: string): void {
  native?.scheduleAlarm(id, triggerAtMs, label);
}

/** Cancel a previously scheduled native alarm by id. */
export function cancelNativeAlarm(id: string): void {
  native?.cancelAlarm(id);
}

/** Stop the foreground ringing service (sound + vibration + wake lock). */
export function stopNativeRinging(): void {
  native?.stopRinging();
}

/**
 * Whether the OS currently lets us schedule exact alarms. `setAlarmClock`
 * itself is always permitted, but this is useful for surfacing a settings
 * prompt on OEMs that aggressively restrict background work.
 */
export function canScheduleExactAlarms(): boolean {
  return native?.canScheduleExactAlarms() ?? false;
}

/** Open the system "Alarms & reminders" settings screen for this app. */
export function openExactAlarmSettings(): void {
  native?.openExactAlarmSettings();
}
