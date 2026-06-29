import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import Slider from "@react-native-community/slider";
import { useAudioPlayer } from "expo-audio";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { ensurePermissions, scheduleAlarm, cancelExistingAlarm } from "../../lib/alarm";
import {
  loadAlarm,
  saveAlarm,
  loadSettings,
  recordMissedAlarm,
  setChosenSoundId,
  setStakeUsd,
  ScheduledAlarm,
  MIN_STAKE_USD,
  MAX_STAKE_USD,
  DEFAULT_STAKE_USD,
} from "../../lib/storage";
import { Ionicons } from "@expo/vector-icons";
import { availableSounds, getSoundById } from "../../lib/sounds";
import {
  alarmEscrowPDA,
  buildCancelAlarmTx,
  buildDepositWagerTx,
} from "../../lib/anchor";
import { pickChallenge } from "../../lib/objects";
import { connection } from "../../lib/rpc";
import { useSolanaSigner } from "../../lib/privyAuth";
import { fetchStakeQuote, type StakeQuote } from "../../lib/pricing";

import { COLOR as THEME } from "../../lib/theme";

// Screen-local alias of the shared light palette. `highlight` maps to the
// primary near-black so emphasis reads on a white background.
const COLOR = {
  bg: THEME.bg,
  surface: THEME.surface,
  surfaceAlt: THEME.surfaceAlt,
  border: THEME.border,
  muted: THEME.muted,
  text: THEME.text,
  textSoft: THEME.textSoft,
  highlight: THEME.text,
  primary: THEME.primary,
  inverse: THEME.inverse,
  danger: THEME.danger,
} as const;

const CLAIM_WINDOW_MS = 5 * 60 * 1000;

function formatAlarmTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/**
 * Alarm tab — the core flow.
 *
 * Drop in: pick a sound, pick a time, choose a commitment, set the alarm.
 * Wallet connection is handled in the Wallet tab; this screen only checks
 * that an auth exists and bounces the user there if not.
 */
export default function AlarmTab() {
  const { address, signTransaction } = useSolanaSigner();
  const [alarm, setAlarm] = useState<ScheduledAlarm | null>(null);
  const [busy, setBusy] = useState(false);
  const [soundId, setSoundId] = useState<string | null>(null);
  const [soundOpen, setSoundOpen] = useState(false);
  const [stakeUsd, setStakeUsdState] = useState<number>(DEFAULT_STAKE_USD);
  const [quote, setQuote] = useState<StakeQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const pulse = useRef(new Animated.Value(0)).current;
  const [draftTime, setDraftTime] = useState(() => {
    const next = new Date();
    next.setHours(7, 30, 0, 0);
    if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
    return next;
  });

  // Sound preview player — a single hook-managed player whose source is
  // swapped at runtime via `.replace()`. Tapping a chip plays ~2.5 s of that
  // sound then auto-pauses, so the user hears what they're picking without
  // having to actually fire the alarm.
  const previewPlayer = useAudioPlayer(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const PREVIEW_MS = 2_500;

  const refresh = useCallback(async () => {
    const [al, settings] = await Promise.all([
      loadAlarm(),
      loadSettings(),
    ]);

    // Reconcile the LOCAL alarm record with the ON-CHAIN escrow.
    // The phone's notification record and the on-chain alarm can drift apart:
    // the commitment may have been claimed, expired, or cancelled on-chain (closing
    // the escrow) while the local "alarm set" record lingered. A stale local
    // record hides the stake button and blocks the user. If there's no escrow
    // on-chain, the local alarm is stale → clear it.
    let reconciledAlarm = al;
    if (al && address) {
      try {
        const [escrowPda] = alarmEscrowPDA(new PublicKey(address));
        const escrowInfo = await connection.getAccountInfo(escrowPda);
        if (!escrowInfo) {
          if (Date.now() >= al.triggerAt + CLAIM_WINDOW_MS) {
            await recordMissedAlarm(al);
          }
          await saveAlarm(null);
          reconciledAlarm = null;
        }
      } catch {
        // Network hiccup — keep the local record, retry next refresh.
      }
    }
    setAlarm(reconciledAlarm);

    const available = availableSounds();
    setSoundId(settings.chosenSoundId ?? available[0]?.id ?? null);
    setStakeUsdState(settings.stakeUsd);
  }, [address]);

  const refreshQuote = useCallback(async (amount: number) => {
    try {
      const q = await fetchStakeQuote(amount);
      setQuote(q);
      setQuoteError(null);
      return q;
    } catch (e: any) {
      setQuote(null);
      setQuoteError(String(e?.message ?? e));
      return null;
    }
  }, []);

  // Initial load — runs every time this tab comes into focus, so connecting
  // a wallet on the Wallet tab is reflected here immediately.
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  // Re-quote whenever the stake amount changes.
  useEffect(() => {
    refreshQuote(stakeUsd);
  }, [stakeUsd, refreshQuote]);

  useEffect(() => {
    if (!alarm) return;
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [alarm]);

  useEffect(() => {
    if (!alarm || nowMs < alarm.triggerAt || nowMs >= alarm.triggerAt + CLAIM_WINDOW_MS) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 850,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 850,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [alarm, nowMs, pulse]);

  // Cleanup: stop the preview if we unmount mid-playback.
  useEffect(() => {
    return () => {
      if (previewTimer.current) clearTimeout(previewTimer.current);
      try { previewPlayer.pause(); } catch {}
    };
  }, [previewPlayer]);

  const onPickSound = async (id: string) => {
    setSoundId(id);
    await setChosenSoundId(id);
    // Collapse the dropdown after a beat so the user sees the check tick
    // appear next to their pick before the list disappears.
    setTimeout(() => setSoundOpen(false), 120);

    // Preview: swap the source, play, stop after PREVIEW_MS.
    const preset = getSoundById(id);
    if (!preset?.module) return;

    if (previewTimer.current) clearTimeout(previewTimer.current);
    try {
      previewPlayer.replace(preset.module);
      previewPlayer.loop = false;
      previewPlayer.volume = 1;
      previewPlayer.play();
    } catch {}
    previewTimer.current = setTimeout(() => {
      try { previewPlayer.pause(); } catch {}
    }, PREVIEW_MS);
  };

  // Live commit of the slider drag — persists on every whole-dollar step
  // (the slider's `step` prop ensures only integer values are emitted).
  const onChangeStake = async (value: number) => {
    const whole = Math.round(value);
    setStakeUsdState(whole);
    await setStakeUsd(whole);
  };

  const pickTime = () => {
    if (Platform.OS !== "android") return;
    DateTimePickerAndroid.open({
      mode: "time",
      value: draftTime,
      is24Hour: false,
      onChange: (_event, selected) => {
        if (!selected) return;
        const target = new Date();
        target.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
        if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
        setDraftTime(target);
      },
    });
  };

  const scheduleAndSet = async (when: Date) => {
    if (!address) {
      Alert.alert(
        "Account setup needed",
        "Sign in from the Account tab before setting a paid alarm."
      );
      return;
    }

    const stakeQuote = quote ?? (await refreshQuote(stakeUsd));
    if (!stakeQuote) {
      Alert.alert(
        "Price unavailable",
        "Couldn't fetch the current SOL price. Try again."
      );
      return;
    }

    const ok = await ensurePermissions();
    if (!ok) {
      Alert.alert("Notifications disabled", "Enable notifications in system settings.");
      return;
    }

    const challenge = pickChallenge();
    setBusy(true);
    try {
      const wagerLamports = stakeQuote.stakeLamports;
      const tx = await buildDepositWagerTx(
        new PublicKey(address),
        when,
        challenge.id,
        wagerLamports
      );

      // Sign with the Privy embedded wallet; broadcast via our explicit devnet RPC.
      const signedTx = await signTransaction(tx);

      const depositTxSig = await connection.sendRawTransaction(
        signedTx.serialize(),
        { skipPreflight: false, preflightCommitment: "confirmed" }
      );
      await connection.confirmTransaction(depositTxSig, "confirmed");

      try {
        const nextAlarm = await scheduleAlarm(when, {
          challenge,
          wagerLamports,
          depositTxSig,
        });
        setAlarm(nextAlarm);
      } catch (scheduleError: any) {
        Alert.alert(
          "Alarm needs attention",
          `Your commitment was saved, but the phone alarm could not be scheduled.\n\nTransaction: ${depositTxSig}\n\n${String(scheduleError?.message ?? scheduleError)}`
        );
      }
    } catch (e: any) {
      Alert.alert("Could not set alarm", String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const onTryFreeAlarm = async () => {
    const ok = await ensurePermissions();
    if (!ok) {
      Alert.alert("Notifications disabled", "Enable notifications to try the alarm.");
      return;
    }
    const challenge = pickChallenge();
    const nextAlarm = await scheduleAlarm(new Date(Date.now() + 30_000), {
      challenge,
      wagerLamports: 0,
      depositTxSig: null,
    });
    setAlarm(nextAlarm);
  };

  const onCancelAlarm = async () => {
    if (!alarm) return;
    if (Date.now() >= alarm.triggerAt) {
      router.push({ pathname: "/verify", params: { alarmId: alarm.id } });
      return;
    }

    if (!alarm?.wagerLamports || !alarm.depositTxSig) {
      await cancelExistingAlarm();
      setAlarm(null);
      return;
    }

    Alert.alert(
      "End this alarm?",
      "This stops the scheduled alarm. If this was a paid alarm, 90% returns to you and 10% goes to the weekly rewards pool. This is only available before the alarm rings.",
      [
        { text: "Keep alarm", style: "cancel" },
        {
          text: "End & return 90%",
          style: "destructive",
          onPress: async () => {
            if (!address) {
              Alert.alert("Account needed", "Sign in again to end this alarm.");
              return;
            }
            setBusy(true);
            try {
              const tx = await buildCancelAlarmTx(new PublicKey(address));
              // Sign with the Privy embedded wallet; broadcast over our devnet RPC.
              const signedTx = await signTransaction(tx);
              const sig = await connection.sendRawTransaction(
                signedTx.serialize(),
                { skipPreflight: false, preflightCommitment: "confirmed" }
              );
              await connection.confirmTransaction(sig, "confirmed");

              // On-chain wager cancelled — now clear the local notification.
              await cancelExistingAlarm();
              setAlarm(null);
            } catch (e: any) {
              Alert.alert("Could not end alarm", String(e?.message ?? e));
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const onOpenChallenge = () => {
    if (!alarm) return;
    router.push({ pathname: "/verify", params: { alarmId: alarm.id } });
  };

  const onClearMissedAlarm = async () => {
    if (!alarm) return;
    await recordMissedAlarm(alarm);
    await cancelExistingAlarm();
    setAlarm(null);
  };

  const alarmState = alarm
    ? nowMs >= alarm.triggerAt + CLAIM_WINDOW_MS
      ? "expired"
      : nowMs >= alarm.triggerAt
        ? "ringing"
        : "scheduled"
    : "none";
  const activeSound = getSoundById(soundId);
  const alarmCommitment = alarm
    ? alarm.wagerLamports
      ? `${((alarm.wagerLamports ?? 0) / LAMPORTS_PER_SOL).toFixed(4)} SOL`
      : "Free practice"
    : "";
  const challengeWindowLeftMs = alarm
    ? Math.max(0, alarm.triggerAt + CLAIM_WINDOW_MS - nowMs)
    : 0;
  const challengeWindowLeftSeconds = Math.ceil(challengeWindowLeftMs / 1000);
  const challengeWindowLeft = `${Math.floor(challengeWindowLeftSeconds / 60)}:${String(
    challengeWindowLeftSeconds % 60
  ).padStart(2, "0")}`;
  const pulseScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.035],
  });
  const pulseOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 1],
  });

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: 20, paddingTop: 56 }}>
      <Text style={s.kicker}>Tonight</Text>
      <Text style={s.h1}>Set an alarm</Text>
      <Text style={s.sub}>No snooze. Solve a few math problems to stop it.</Text>

      {/* Alarm in progress — state follows the contract timing rules. */}
      {alarm ? (
        <View
          style={[
            s.activeAlarmCard,
            alarmState === "ringing" && s.activeAlarmCardRinging,
            alarmState === "expired" && s.activeAlarmCardExpired,
          ]}
        >
          <View style={s.alarmHeaderRow}>
            <View
              style={[
                s.statusPill,
                alarmState === "ringing" && s.statusPillRinging,
                alarmState === "expired" && s.statusPillExpired,
              ]}
            >
              <View
                style={[
                  s.statusDot,
                  alarmState === "ringing" && s.statusDotRinging,
                  alarmState === "expired" && s.statusDotExpired,
                ]}
              />
              <Text
                style={[
                  s.statusText,
                  alarmState === "ringing" && s.statusTextRinging,
                  alarmState === "expired" && s.statusTextExpired,
                ]}
              >
                {alarmState === "scheduled"
                  ? "Ready"
                  : alarmState === "ringing"
                    ? "Ringing now"
                    : "Missed"}
              </Text>
            </View>
            <Ionicons
              name={alarmState === "ringing" ? "radio" : "alarm-outline"}
              size={22}
              color={
                alarmState === "ringing"
                  ? COLOR.inverse
                  : alarmState === "expired"
                    ? COLOR.danger
                    : COLOR.text
              }
            />
          </View>

          <Text
            style={[
              s.activeTime,
              alarmState === "ringing" && s.activeTimeRinging,
              alarmState === "expired" && s.activeTimeExpired,
            ]}
          >
            {formatAlarmTime(new Date(alarm.triggerAt))}
          </Text>

          {alarmState === "ringing" ? (
            <Animated.View
              style={[
                s.ringingPanel,
                { opacity: pulseOpacity, transform: [{ scale: pulseScale }] },
              ]}
            >
              <Text style={s.ringingTitle}>Alarm is ringing</Text>
              <Text style={s.ringingSub}>Challenge window: {challengeWindowLeft}</Text>
            </Animated.View>
          ) : (
            <Text style={s.activeSub}>
              {alarmState === "scheduled"
                ? "Your challenge appears when the alarm rings."
                : alarm.wagerLamports
                  ? "Missed alarms are moved to the weekly pool automatically."
                  : "The practice window has closed."}
            </Text>
          )}

          <View style={s.alarmMetaGrid}>
            <View style={s.alarmMetaCell}>
              <Text style={s.alarmMetaLabel}>Commitment</Text>
              <Text style={s.alarmMetaValue}>{alarmCommitment}</Text>
            </View>
            <View style={s.alarmMetaCell}>
              <Text style={s.alarmMetaLabel}>Sound</Text>
              <Text style={s.alarmMetaValue} numberOfLines={1}>
                {activeSound ? `${activeSound.emoji} ${activeSound.label}` : "Default"}
              </Text>
            </View>
          </View>

          {alarmState === "scheduled" ? (
            <Pressable onPress={onCancelAlarm} disabled={busy} style={s.btnDanger}>
              <Text style={s.btnDangerText}>End alarm</Text>
            </Pressable>
          ) : alarmState === "ringing" ? (
            <Pressable onPress={onOpenChallenge} disabled={busy} style={s.btnUrgent}>
              <Text style={s.btnUrgentText}>Stop alarm</Text>
            </Pressable>
          ) : (
            <Pressable onPress={onClearMissedAlarm} disabled={busy} style={s.btnDanger}>
              <Text style={s.btnDangerText}>
                Clear missed alarm
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
          {/* Time */}
          <View style={s.card}>
            <Text style={s.label}>Wake time</Text>
            <Pressable onPress={pickTime} style={s.timePickerBtn} disabled={busy}>
              <Text style={s.bigTime}>{formatAlarmTime(draftTime)}</Text>
              <Text style={s.sub}>Tap to choose</Text>
            </Pressable>
          </View>

          {/* Sound — dropdown (collapsed = current pick, expanded = full list) */}
          <View style={s.card}>
            <Text style={s.label}>Alarm sound</Text>
            <Text style={s.sub}>Tap to choose.</Text>
            {availableSounds().length === 0 ? (
              <Text style={s.sub}>
                No sound files bundled. Drop .mp3s into app/assets/sounds/ and rebuild.
              </Text>
            ) : (
              <View style={s.dropdown}>
                {(() => {
                  const selectedPreset =
                    availableSounds().find((p) => p.id === soundId) ??
                    availableSounds()[0];
                  return (
                    <Pressable
                      onPress={() => setSoundOpen((v) => !v)}
                      style={s.dropdownHead}
                    >
                      <Text style={s.dropdownEmoji}>{selectedPreset.emoji}</Text>
                      <Text style={s.dropdownLabel}>{selectedPreset.label}</Text>
                      <Ionicons
                        name={soundOpen ? "chevron-up" : "chevron-down"}
                        size={18}
                        color={COLOR.muted}
                        style={{ marginLeft: "auto" }}
                      />
                    </Pressable>
                  );
                })()}
                {soundOpen && (
                  <View style={s.dropdownList}>
                    {availableSounds().map((preset, idx) => {
                      const selected = soundId === preset.id;
                      return (
                        <Pressable
                          key={preset.id}
                          onPress={() => onPickSound(preset.id)}
                          style={[
                            s.dropdownOption,
                            idx > 0 && s.dropdownOptionBordered,
                            selected && s.dropdownOptionSelected,
                          ]}
                        >
                          <Text style={s.dropdownEmoji}>{preset.emoji}</Text>
                          <Text style={s.dropdownLabel}>{preset.label}</Text>
                          {selected && (
                            <Ionicons
                              name="checkmark"
                              size={18}
                              color={COLOR.text}
                              style={{ marginLeft: "auto" }}
                            />
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>
            )}
          </View>

          {/* Stake amount */}
          <View style={s.card}>
            <Text style={s.label}>Commitment</Text>
            <Text style={s.stakeBig}>${stakeUsd}</Text>
            <Text style={s.sub}>
              {quote
                ? `≈ ${quote.stakeSol.toFixed(4)} SOL at $${quote.solUsd.toFixed(2)}/SOL`
                : quoteError
                  ? "Couldn't fetch the SOL quote — try again."
                  : "Fetching SOL quote…"}
            </Text>
            <Slider
              style={{ marginTop: 16, marginHorizontal: -6 }}
              minimumValue={MIN_STAKE_USD}
              maximumValue={MAX_STAKE_USD}
              step={1}
              value={stakeUsd}
              onValueChange={onChangeStake}
              minimumTrackTintColor={COLOR.text}
              maximumTrackTintColor={COLOR.border}
              thumbTintColor={COLOR.text}
            />
            <View style={s.sliderRange}>
              <Text style={s.rangeLabel}>${MIN_STAKE_USD}</Text>
              <Text style={s.rangeLabel}>${MAX_STAKE_USD}</Text>
            </View>
          </View>

          {/* Primary action */}
          <Pressable
            onPress={() => scheduleAndSet(draftTime)}
            disabled={busy}
            style={[s.btnPrimary, busy && s.btnPrimaryDisabled]}
          >
            <Text style={s.btnPrimaryText}>
              {busy ? "Preparing your alarm…" : `Set alarm with $${stakeUsd}`}
            </Text>
          </Pressable>

          <Pressable
            onPress={onTryFreeAlarm}
            disabled={busy}
            style={s.btnTrial}
          >
            <Text style={s.btnTrialText}>Try once for free</Text>
          </Pressable>

        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLOR.bg },
  kicker: {
    color: COLOR.muted,
    textTransform: "uppercase",
    fontSize: 12,
    letterSpacing: 1.2,
  },
  h1: {
    color: COLOR.highlight,
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginTop: 4,
  },
  sub: { color: COLOR.muted, marginTop: 4, fontSize: 14 },
  card: {
    backgroundColor: COLOR.surface,
    borderRadius: 14,
    padding: 16,
    marginTop: 16,
  },
  label: {
    color: COLOR.muted,
    textTransform: "uppercase",
    fontSize: 12,
    letterSpacing: 1,
  },
  bigTime: {
    color: COLOR.highlight,
    fontSize: 36,
    fontWeight: "800",
    marginTop: 6,
    letterSpacing: -1,
  },
  activeAlarmCard: {
    backgroundColor: COLOR.surface,
    borderRadius: 18,
    padding: 18,
    marginTop: 18,
    borderWidth: 1,
    borderColor: COLOR.border,
  },
  // Ringing — inverted dark card for a strong "wake up now" signal on a light app.
  activeAlarmCardRinging: {
    backgroundColor: COLOR.primary,
    borderColor: COLOR.primary,
  },
  activeAlarmCardExpired: {
    backgroundColor: "#fdf2f2",
    borderColor: "#f3c9c9",
  },
  alarmHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 11,
    backgroundColor: COLOR.surfaceAlt,
    borderWidth: 1,
    borderColor: COLOR.border,
  },
  statusPillRinging: {
    backgroundColor: "rgba(255,255,255,0.15)",
    borderColor: "rgba(255,255,255,0.15)",
  },
  statusPillExpired: {
    backgroundColor: "#fbeaea",
    borderColor: "#f0bcbc",
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLOR.text,
  },
  statusDotRinging: { backgroundColor: COLOR.inverse },
  statusDotExpired: { backgroundColor: COLOR.danger },
  statusText: {
    color: COLOR.text,
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  statusTextRinging: { color: COLOR.inverse },
  statusTextExpired: { color: COLOR.danger },
  activeTime: {
    color: COLOR.highlight,
    fontSize: 54,
    fontWeight: "900",
    marginTop: 18,
    letterSpacing: 0,
  },
  activeTimeRinging: { color: COLOR.inverse },
  activeTimeExpired: { color: COLOR.danger },
  activeSub: {
    color: COLOR.muted,
    marginTop: 6,
    fontSize: 15,
    lineHeight: 21,
  },
  ringingPanel: {
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 14,
    marginTop: 10,
  },
  ringingTitle: {
    color: COLOR.inverse,
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  ringingSub: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 4,
  },
  alarmMetaGrid: {
    flexDirection: "row",
    gap: 10,
    marginTop: 18,
  },
  alarmMetaCell: {
    flex: 1,
    backgroundColor: COLOR.surfaceAlt,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLOR.border,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  alarmMetaLabel: {
    color: COLOR.muted,
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  alarmMetaValue: {
    color: COLOR.text,
    fontSize: 14,
    fontWeight: "800",
    marginTop: 5,
  },
  timePickerBtn: { paddingVertical: 4 },
  stakeBig: {
    color: COLOR.highlight,
    fontSize: 32,
    fontWeight: "800",
    marginTop: 6,
  },
  sliderRange: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
    paddingHorizontal: 2,
  },
  rangeLabel: { color: COLOR.muted, fontSize: 12, fontWeight: "600" },

  // Sound dropdown
  dropdown: {
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLOR.border,
    backgroundColor: COLOR.surfaceAlt,
    overflow: "hidden",
  },
  dropdownHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  dropdownEmoji: { fontSize: 20 },
  dropdownLabel: { color: COLOR.text, fontSize: 15, fontWeight: "600" },
  dropdownList: {
    borderTopWidth: 1,
    borderTopColor: COLOR.border,
  },
  dropdownOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  dropdownOptionBordered: {
    borderTopWidth: 1,
    borderTopColor: COLOR.border,
  },
  dropdownOptionSelected: { backgroundColor: COLOR.surface },

  btnPrimary: {
    backgroundColor: COLOR.text,
    padding: 16,
    borderRadius: 12,
    marginTop: 20,
    alignItems: "center",
  },
  btnPrimaryDisabled: { opacity: 0.5 },
  btnPrimaryText: { color: COLOR.bg, fontWeight: "700", fontSize: 16 },
  btnGhost: {
    padding: 12,
    marginTop: 10,
    alignItems: "center",
    borderRadius: 10,
    borderColor: COLOR.border,
    borderWidth: 1,
  },
  btnGhostText: { color: COLOR.muted, fontWeight: "600" },
  btnTrial: {
    padding: 15,
    marginTop: 12,
    alignItems: "center",
    borderRadius: 12,
    borderColor: COLOR.border,
    borderWidth: 1,
    backgroundColor: COLOR.surface,
  },
  btnTrialText: { color: COLOR.text, fontWeight: "800", fontSize: 15 },
  btnDanger: {
    padding: 13,
    marginTop: 14,
    alignItems: "center",
    borderRadius: 10,
    borderColor: "#f0bcbc",
    borderWidth: 1,
    backgroundColor: "#fdf2f2",
  },
  btnDangerText: { color: COLOR.danger, fontWeight: "800" },
  // Urgent CTA lives inside the inverted (dark) ringing card → white fill, dark text.
  btnUrgent: {
    padding: 20,
    marginTop: 16,
    alignItems: "center",
    borderRadius: 14,
    backgroundColor: COLOR.inverse,
  },
  btnUrgentText: { color: COLOR.primary, fontWeight: "900", fontSize: 18 },
});
