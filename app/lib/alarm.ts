import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { pickChallenge, type Challenge } from "./objects";
import { saveAlarm, loadAlarm, ScheduledAlarm } from "./storage";
import {
  scheduleNativeAlarm,
  cancelNativeAlarm,
  stopNativeRinging,
} from "../modules/native-alarm";

const CHANNEL_ID = "wakeup-alarm";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensurePermissions(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === "granted") {
    await ensureChannel();
    return true;
  }
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== "granted") return false;
  await ensureChannel();
  return true;
}

async function ensureChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: "Wakeup alarms",
    importance: Notifications.AndroidImportance.MAX,
    bypassDnd: true,
    enableVibrate: true,
    vibrationPattern: [0, 700, 250, 700, 250, 700],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    sound: "default",
    audioAttributes: {
      usage: Notifications.AndroidAudioUsage.ALARM,
      contentType: Notifications.AndroidAudioContentType.SONIFICATION,
      flags: {
        enforceAudibility: true,
        requestHardwareAudioVideoSynchronization: false,
      },
    },
  });
}

type ScheduleAlarmOptions = {
  challenge?: Challenge;
  wagerLamports?: number;
  depositTxSig?: string | null;
};

export async function scheduleAlarm(
  triggerAt: Date,
  options: ScheduleAlarmOptions = {}
): Promise<ScheduledAlarm> {
  await cancelExistingAlarm();
  const challenge = options.challenge ?? pickChallenge();
  const id = `${triggerAt.getTime()}`;

  const notificationId = await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: {
      title: "Wakeup is ringing",
      body: `Photograph a ${challenge.label} to stop the alarm.`,
      data: { alarmId: id, challengeId: challenge.id },
      sound: "default",
      priority: Notifications.AndroidNotificationPriority.MAX,
      sticky: true,
      autoDismiss: false,
      vibrate: [0, 700, 250, 700, 250, 700],
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: triggerAt,
      channelId: CHANNEL_ID,
    },
  });

  // Native Android alarm layer — fires exactly even from a locked/killed
  // state and rings via a foreground service. The expo-notification above is
  // kept as a fallback (and covers platforms where the native module is
  // absent). No-ops in Expo Go / on web.
  scheduleNativeAlarm(
    id,
    triggerAt.getTime(),
    `Photograph a ${challenge.label} to stop the alarm.`
  );

  const alarm: ScheduledAlarm = {
    id,
    notificationId,
    triggerAt: triggerAt.getTime(),
    challenge,
    wagerLamports: options.wagerLamports ?? 0,
    depositTxSig: options.depositTxSig ?? null,
  };
  await saveAlarm(alarm);
  return alarm;
}

export async function cancelExistingAlarm() {
  const existing = await loadAlarm();
  if (existing) {
    try {
      await Notifications.cancelScheduledNotificationAsync(existing.notificationId);
    } catch {}
    cancelNativeAlarm(existing.id);
  }
  // Also stop any ringing service in case the alarm is cancelled mid-ring.
  stopNativeRinging();
  await saveAlarm(null);
}

export { loadAlarm };
