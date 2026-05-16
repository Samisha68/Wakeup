import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Challenge } from "./objects";

export type ScheduledAlarm = {
  id: string;
  notificationId: string;
  triggerAt: number; // epoch ms
  challenge: Challenge;
  wagerLamports: number;
  depositTxSig: string | null;
};

export type WakeRecord = {
  id: string;
  firedAt: number;
  solvedAt: number | null;
  elapsedMs: number | null;
  challengeId: string;
  earnedCredits: number;
  wagerLamports: number;
  depositTxSig: string | null;
  claimTxSig: string | null;
};

const ALARM_KEY = "fa:alarm";       // single active alarm
const HISTORY_KEY = "fa:history";
const WALLET_KEY = "fa:wallet";      // cached MWA authorization
const SETTINGS_KEY = "fa:settings";  // user preferences (sound, etc.)

export async function saveAlarm(a: ScheduledAlarm | null) {
  if (a == null) return AsyncStorage.removeItem(ALARM_KEY);
  return AsyncStorage.setItem(ALARM_KEY, JSON.stringify(a));
}
export async function loadAlarm(): Promise<ScheduledAlarm | null> {
  const raw = await AsyncStorage.getItem(ALARM_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function appendHistory(r: WakeRecord) {
  const list = await loadHistory();
  if (list.some((existing) => existing.id === r.id)) return;
  list.unshift(r);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 50)));
}
export async function loadHistory(): Promise<WakeRecord[]> {
  const raw = await AsyncStorage.getItem(HISTORY_KEY);
  return raw ? JSON.parse(raw) : [];
}

export async function recordMissedAlarm(a: ScheduledAlarm): Promise<void> {
  await appendHistory({
    id: `missed:${a.id}`,
    firedAt: a.triggerAt,
    solvedAt: null,
    elapsedMs: null,
    challengeId: a.challenge.id,
    earnedCredits: 0,
    wagerLamports: a.wagerLamports ?? 0,
    depositTxSig: a.depositTxSig ?? null,
    claimTxSig: null,
  });
}

export type CachedAuth = {
  authToken: string;
  base64Address: string;
  publicKey: string; // base58
  label?: string;
};
export async function saveAuth(a: CachedAuth | null) {
  if (a == null) return AsyncStorage.removeItem(WALLET_KEY);
  return AsyncStorage.setItem(WALLET_KEY, JSON.stringify(a));
}
export async function loadAuth(): Promise<CachedAuth | null> {
  const raw = await AsyncStorage.getItem(WALLET_KEY);
  return raw ? JSON.parse(raw) : null;
}

// ─── Settings ────────────────────────────────────────────────────────────────
export type Settings = {
  /** id of a preset in lib/sounds.ts SOUND_PRESETS. */
  chosenSoundId: string | null;
  /** Whole-dollar stake amount the user picked (2-10). */
  stakeUsd: number;
  /** True once the user has dismissed the first-launch welcome flow. */
  welcomeSeen: boolean;
};

export const MIN_STAKE_USD = 2;
export const MAX_STAKE_USD = 10;
export const DEFAULT_STAKE_USD = 2; // start at the low-friction end

const DEFAULT_SETTINGS: Settings = {
  chosenSoundId: null,
  stakeUsd: DEFAULT_STAKE_USD,
  welcomeSeen: false,
};

export async function loadSettings(): Promise<Settings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      // Clamp stake to valid range in case stored value was migrated from
      // an older schema where it didn't exist (would parse as NaN).
      stakeUsd: clampStake(parsed.stakeUsd ?? DEFAULT_STAKE_USD),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function clampStake(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_STAKE_USD;
  return Math.min(MAX_STAKE_USD, Math.max(MIN_STAKE_USD, Math.round(n)));
}

export async function saveSettings(next: Settings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
}

export async function setChosenSoundId(id: string): Promise<Settings> {
  const current = await loadSettings();
  const next: Settings = { ...current, chosenSoundId: id };
  await saveSettings(next);
  return next;
}

export async function setStakeUsd(amount: number): Promise<Settings> {
  const current = await loadSettings();
  const next: Settings = { ...current, stakeUsd: clampStake(amount) };
  await saveSettings(next);
  return next;
}

export async function markWelcomeSeen(): Promise<Settings> {
  const current = await loadSettings();
  const next: Settings = { ...current, welcomeSeen: true };
  await saveSettings(next);
  return next;
}
