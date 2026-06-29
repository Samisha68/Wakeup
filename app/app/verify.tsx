import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from "react-native";
import { useAudioPlayer } from "expo-audio";
import { useLocalSearchParams, useRouter } from "expo-router";
import { PublicKey } from "@solana/web3.js";
import {
  appendHistory,
  loadAlarm,
  loadSettings,
  recordMissedAlarm,
  saveAlarm,
} from "../lib/storage";
import { buildClaimRewardTx } from "../lib/anchor";
import { fetchWakeBalance } from "../lib/solana";
import { connection } from "../lib/rpc";
import { useSolanaSigner } from "../lib/privyAuth";
import { getSoundById } from "../lib/sounds";
import { stopNativeRinging } from "../modules/native-alarm";
import { coSignClaim } from "../lib/attest";
import {
  generateForPosition,
  REQUIRED_STREAK,
  type MathProblem,
  type MathSolve,
} from "../lib/math";
import { COLOR, FONT, RADIUS, SHADOW, SPACE } from "../lib/theme";

const CLAIM_WINDOW_MS = 5 * 60 * 1000;
const MAX_INPUT = 4;

type Phase = "idle" | "claiming" | "won" | "expired" | "claimFailed";

export default function Verify() {
  const router = useRouter();
  const { alarmId } = useLocalSearchParams<{ alarmId?: string }>();
  const { address, signTransaction } = useSolanaSigner();

  const [alarmSoundModule, setAlarmSoundModule] = useState<number | null>(null);
  const player = useAudioPlayer(alarmSoundModule);

  const [alarm, setAlarm] = useState<Awaited<ReturnType<typeof loadAlarm>>>(null);
  const [alarmLoaded, setAlarmLoaded] = useState(false);
  const mountedAt = useRef(Date.now()).current;
  const firedAt = alarm?.triggerAt ?? mountedAt;

  const [phase, setPhase] = useState<Phase>("idle");
  const [reward, setReward] = useState<{ wakeEarned: number; sig: string | null } | null>(null);

  // Math challenge state — solve `REQUIRED_STREAK` in a row, difficulty
  // escalating with the streak position. `solvesRef` mirrors the accepted
  // solves so the async claim flow always reads the final list.
  const [position, setPosition] = useState(0);
  const [problem, setProblem] = useState<MathProblem>(() => generateForPosition(0));
  const [input, setInput] = useState("");
  const solvesRef = useRef<MathSolve[]>([]);

  // Motion (RN Animated, no extra deps): a horizontal shake on a wrong answer,
  // and a gentle scale-pop whenever a fresh problem appears.
  const shake = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;

  const challengeId = alarm?.challenge?.id ?? "math";

  useEffect(() => {
    // The user has reached the challenge screen — silence the native
    // foreground alarm so it doesn't overlap the chosen sound played below.
    stopNativeRinging();
    loadAlarm().then((next) => {
      setAlarm(next);
      setAlarmLoaded(true);
    });
    loadSettings().then((settings) => {
      const preset = getSoundById(settings.chosenSoundId);
      setAlarmSoundModule(preset?.module ?? null);
    });
  }, []);

  // Trap the Android hardware back button so the alarm can't be dismissed
  // without solving the challenge (or letting the window expire).
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      return phase !== "won" && phase !== "expired"; // true = block back
    });
    return () => sub.remove();
  }, [phase]);

  useEffect(() => {
    if (!alarmSoundModule) return;

    try {
      player.loop = true; // ring continuously until paused
      player.volume = 1;
      player.play();
    } catch {}

    // Hard stop after the 5-minute alarm window expires. This matches the
    // on-chain wager expiry: once the window is gone the user cannot claim,
    // so the alarm should also stop ringing instead of harassing them forever.
    const FIVE_MIN_MS = 5 * 60 * 1000;
    const startMs = alarm?.triggerAt ?? Date.now();
    const remainingMs = Math.max(0, FIVE_MIN_MS - (Date.now() - startMs));

    const stopTimer = setTimeout(() => {
      try { player.pause(); } catch {}
    }, remainingMs);

    return () => {
      clearTimeout(stopTimer);
      try { player.pause(); } catch {}
    };
  }, [player, alarmSoundModule, alarm]);

  const markExpired = async () => {
    try { player.pause(); } catch {}
    if (alarm) {
      await recordMissedAlarm(alarm);
      await saveAlarm(null);
    }
    setPhase("expired");
  };

  useEffect(() => {
    if (!alarm || phase === "won" || phase === "expired") return;

    const expiresAt = alarm.triggerAt + CLAIM_WINDOW_MS;
    const remainingMs = expiresAt - Date.now();
    if (remainingMs <= 0) {
      markExpired().catch(() => setPhase("expired"));
      return;
    }

    const timer = setTimeout(() => {
      markExpired().catch(() => setPhase("expired"));
    }, remainingMs);
    return () => clearTimeout(timer);
  }, [alarm, phase]);

  // Scale-pop the expression each time the problem changes.
  useEffect(() => {
    pop.setValue(0.85);
    Animated.spring(pop, { toValue: 1, friction: 5, useNativeDriver: true }).start();
  }, [problem, pop]);

  const triggerShake = () => {
    shake.setValue(0);
    Animated.sequence([
      Animated.timing(shake, { toValue: 1, duration: 50, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -1, duration: 50, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 1, duration: 50, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  };

  // The whole win/claim sequence, run once the 3rd correct answer lands. This
  // preserves the original claim flow exactly — only the verification input
  // changed from a photo to the collected math solves.
  const runClaim = async () => {
    try { player.pause(); } catch {}
    const elapsedMs = Date.now() - firedAt;

    // Practice run — no paid alarm, no escrow on-chain, so there's nothing to
    // claim. Just celebrate that the challenge was solved.
    const isPractice = !alarm?.wagerLamports || !alarm?.depositTxSig;
    if (isPractice) {
      setReward({ wakeEarned: 0, sig: null });
      setPhase("won");
      if (alarm) {
        await appendHistory({
          id: `practice:${alarm.id}`,
          firedAt,
          solvedAt: Date.now(),
          elapsedMs,
          challengeId,
          earnedCredits: 0,
          wagerLamports: 0,
          depositTxSig: null,
          claimTxSig: null,
        });
      }
      await saveAlarm(null);
      return;
    }

    setPhase("claiming");
    try {
      if (!address) {
        throw new Error("Sign in again to claim your reward.");
      }

      const userPubkey = new PublicKey(address);
      const wakeBefore = await fetchWakeBalance(userPubkey);
      const tx = await buildClaimRewardTx(userPubkey);

      // Sign with the Privy embedded wallet; broadcast via our own devnet RPC
      // (see the matching change in app/(tabs)/index.tsx — same reasoning).
      const signedTx = await signTransaction(tx);

      // C-1: claim_reward requires the backend attestation key as a second
      // signer. The wallet has signed; the backend now independently re-solves
      // the submitted math problems and adds its signature. Without it the
      // network rejects the transaction for a missing signature.
      const coSignedTx = await coSignClaim({
        userSignedTx: signedTx,
        user: address,
        challengeId,
        mathAttestation: { solves: solvesRef.current },
      });

      const claimTxSig = await connection.sendRawTransaction(
        coSignedTx.serialize(),
        { skipPreflight: false, preflightCommitment: "confirmed" }
      );

      await connection.confirmTransaction(claimTxSig, "confirmed");
      const wakeAfter = await fetchWakeBalance(userPubkey);
      const wakeEarned = Math.max(0, Number((wakeAfter - wakeBefore).toFixed(2)));

      setReward({ wakeEarned, sig: claimTxSig });
      setPhase("won");

      try {
        await appendHistory({
          id: String(firedAt),
          firedAt,
          solvedAt: Date.now(),
          elapsedMs,
          challengeId,
          earnedCredits: wakeEarned,
          wagerLamports: alarm?.wagerLamports ?? 0,
          depositTxSig: alarm?.depositTxSig ?? null,
          claimTxSig,
        });
        await saveAlarm(null);
      } catch (storageError: any) {
        console.warn("failed to persist claim locally", storageError?.message ?? storageError);
      }
    } catch (e: any) {
      const message = String(e?.message ?? e);
      if (message.includes("WindowExpired") || message.includes("expired")) {
        await markExpired();
        return;
      }
      // Claim failed (network / wallet / attestation). Resume ringing and let
      // the user retry the claim without re-solving the whole streak.
      try { player.play(); } catch {}
      Alert.alert("Reward failed", message);
      setPhase("claimFailed");
    }
  };

  const onPressDigit = (d: string) => {
    if (phase !== "idle") return;
    setInput((prev) => (prev.length >= MAX_INPUT ? prev : prev + d));
  };

  const onBackspace = () => {
    if (phase !== "idle") return;
    setInput((prev) => prev.slice(0, -1));
  };

  const onSubmit = async () => {
    if (phase !== "idle" || input.length === 0) return;
    if (alarm && Date.now() > alarm.triggerAt + CLAIM_WINDOW_MS) {
      await markExpired();
      return;
    }
    const value = parseInt(input, 10);
    if (Number.isNaN(value)) {
      setInput("");
      return;
    }

    if (value === problem.answer) {
      Vibration.vibrate(15);
      solvesRef.current = [...solvesRef.current, { problem, submittedAnswer: value }];
      setInput("");
      const nextPos = position + 1;
      if (nextPos < REQUIRED_STREAK) {
        setPosition(nextPos);
        setProblem(generateForPosition(nextPos));
      } else {
        await runClaim();
      }
    } else {
      Vibration.vibrate(60);
      setInput("");
      triggerShake();
      // Wrong answer does not advance the streak — re-roll a fresh problem at
      // the SAME tier so a lucky guess can't be repeated.
      setProblem(generateForPosition(position));
    }
  };

  const onDone = () => router.replace("/");

  // ─── Render ────────────────────────────────────────────────────────────────

  if (alarmLoaded && !alarm) {
    return (
      <View style={[s.screen, s.centerPad]}>
        <Text style={s.h1}>No active challenge</Text>
        <Text style={s.sub}>Set or try an alarm from the Alarm tab.</Text>
        <Pressable onPress={onDone} style={s.btn}>
          <Text style={s.btnText}>Back to alarm</Text>
        </Pressable>
      </View>
    );
  }

  if (phase === "won") {
    return (
      <View style={[s.screen, s.centerPad]}>
        <Text style={s.resultMark}>✓</Text>
        <Text style={s.win}>Awake!</Text>
        {reward?.sig ? (
          <>
            <Text style={s.sub}>Reward earned</Text>
            <Text style={s.bigStat}>+{reward.wakeEarned.toFixed(2)} WAKE</Text>
            <Text style={s.mono} numberOfLines={1}>Transaction {reward.sig.slice(0, 16)}...</Text>
          </>
        ) : (
          <>
            <Text style={s.sub}>Practice complete</Text>
            <Text style={s.bigStat}>Nice work</Text>
          </>
        )}
        <Pressable onPress={onDone} style={s.btn}>
          <Text style={s.btnText}>Done</Text>
        </Pressable>
      </View>
    );
  }

  if (phase === "expired") {
    return (
      <View style={[s.screen, s.centerPad]}>
        <Text style={s.resultMark}>!</Text>
        <Text style={s.win}>Missed</Text>
        <Text style={s.sub}>
          The challenge window closed. This alarm has been added to History.
        </Text>
        <Pressable onPress={onDone} style={s.btn}>
          <Text style={s.btnText}>Done</Text>
        </Pressable>
      </View>
    );
  }

  if (phase === "claimFailed") {
    return (
      <View style={[s.screen, s.centerPad]}>
        <Text style={s.h1}>Reward didn’t go through</Text>
        <Text style={s.sub}>
          You solved the challenge — the on-chain reward just failed to send.
          Your alarm is still active; try again.
        </Text>
        <Pressable onPress={runClaim} style={s.btn}>
          <Text style={s.btnText}>Try reward again</Text>
        </Pressable>
      </View>
    );
  }

  const shakeStyle = {
    // `as any`: RN's transform tuple typing rejects a mixed [translate, scale]
    // array even though it's valid at runtime.
    transform: [
      {
        translateX: shake.interpolate({
          inputRange: [-1, 1],
          outputRange: [-12, 12],
        }),
      },
      { scale: pop },
    ] as any,
  };

  return (
    <View style={s.screen}>
      <View style={s.header}>
        <Text style={s.kicker}>Solve to wake up</Text>
        <View style={s.dots}>
          {Array.from({ length: REQUIRED_STREAK }).map((_, i) => (
            <View key={i} style={[s.dot, i < position && s.dotFilled]} />
          ))}
        </View>
      </View>

      <View style={s.problemArea}>
        <Animated.View style={[s.problemCard, shakeStyle]}>
          <Text style={s.expression} accessibilityLabel={`Solve ${problem.display}`}>
            {problem.display}
          </Text>
          <View style={s.answerField}>
            <Text style={[s.answer, !input.length && s.answerEmpty]}>
              {input.length ? input : "?"}
            </Text>
          </View>
        </Animated.View>
      </View>

      {phase === "claiming" && (
        <View style={s.statusOverlay}>
          <ActivityIndicator size="large" color={COLOR.text} />
          <Text style={s.statusTitle}>Sending your reward</Text>
        </View>
      )}

      <View style={s.keypad}>
        {[["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"]].map((row) => (
          <View key={row.join("")} style={s.keyRow}>
            {row.map((d) => (
              <Pressable key={d} onPress={() => onPressDigit(d)} style={s.key}>
                <Text style={s.keyText}>{d}</Text>
              </Pressable>
            ))}
          </View>
        ))}
        <View style={s.keyRow}>
          <Pressable onPress={onBackspace} style={[s.key, s.keyMuted]}>
            <Text style={s.keyTextMuted}>⌫</Text>
          </Pressable>
          <Pressable onPress={() => onPressDigit("0")} style={s.key}>
            <Text style={s.keyText}>0</Text>
          </Pressable>
          <Pressable
            onPress={onSubmit}
            disabled={input.length === 0}
            style={[s.key, s.keySubmit, input.length === 0 && s.keyDisabled]}
          >
            <Text style={s.keySubmitText}>✓</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLOR.bg },
  centerPad: { padding: SPACE.xl, alignItems: "center" },
  h1: { color: COLOR.text, fontSize: FONT.size.x2, fontWeight: FONT.weight.heavy, marginVertical: SPACE.xl, textAlign: "center" },
  sub: { color: COLOR.muted, textAlign: "center", marginTop: SPACE.xs, fontSize: FONT.size.md, lineHeight: 22 },

  header: {
    paddingTop: 64,
    paddingHorizontal: SPACE.xl,
    alignItems: "center",
  },
  kicker: {
    color: COLOR.muted,
    textTransform: "uppercase",
    letterSpacing: 1.5,
    fontSize: FONT.size.sm,
    fontWeight: FONT.weight.bold,
  },
  dots: { flexDirection: "row", gap: SPACE.md, marginTop: SPACE.lg },
  dot: {
    width: 12,
    height: 12,
    borderRadius: RADIUS.pill,
    borderWidth: 2,
    borderColor: COLOR.border,
    backgroundColor: COLOR.bg,
  },
  dotFilled: { backgroundColor: COLOR.primary, borderColor: COLOR.primary },

  problemArea: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: SPACE.xl,
  },
  // The expression now floats on an elevated white flashcard rather than
  // sitting as bare text — gives the wake moment presence and depth.
  problemCard: {
    alignSelf: "stretch",
    backgroundColor: COLOR.bg,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLOR.border,
    paddingVertical: SPACE.x3,
    paddingHorizontal: SPACE.xl,
    alignItems: "center",
    ...SHADOW.lg,
  },
  expression: {
    color: COLOR.text,
    fontSize: FONT.size.x5,
    fontWeight: FONT.weight.heavy,
    textAlign: "center",
    letterSpacing: -1,
  },
  answerField: {
    marginTop: SPACE.xl,
    minWidth: 140,
    borderBottomWidth: 2,
    borderBottomColor: COLOR.border,
    alignItems: "center",
    paddingBottom: SPACE.sm,
  },
  answer: {
    color: COLOR.text,
    fontSize: FONT.size.x3,
    fontWeight: FONT.weight.bold,
    minHeight: 44,
  },
  answerEmpty: { color: COLOR.border },

  statusOverlay: {
    position: "absolute",
    top: 140,
    left: SPACE.xl,
    right: SPACE.xl,
    zIndex: 5,
    backgroundColor: COLOR.surface,
    borderColor: COLOR.border,
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    paddingVertical: SPACE.xl,
    paddingHorizontal: SPACE.lg,
    alignItems: "center",
  },
  statusTitle: { color: COLOR.text, fontSize: FONT.size.lg, fontWeight: FONT.weight.bold, marginTop: SPACE.md },

  keypad: { padding: SPACE.lg, gap: SPACE.md },
  keyRow: { flexDirection: "row", gap: SPACE.md },
  key: {
    flex: 1,
    height: 68,
    borderRadius: RADIUS.lg,
    backgroundColor: COLOR.bg,
    borderWidth: 1,
    borderColor: COLOR.border,
    justifyContent: "center",
    alignItems: "center",
    ...SHADOW.sm,
  },
  keyText: { color: COLOR.text, fontSize: FONT.size.x2, fontWeight: FONT.weight.bold },
  keyMuted: { backgroundColor: COLOR.surfaceAlt, ...SHADOW.sm },
  keyTextMuted: { color: COLOR.muted, fontSize: FONT.size.xl, fontWeight: FONT.weight.bold },
  keySubmit: { backgroundColor: COLOR.primary, borderColor: COLOR.primary, ...SHADOW.md },
  keySubmitText: { color: COLOR.inverse, fontSize: FONT.size.x2, fontWeight: FONT.weight.black },
  keyDisabled: { opacity: 0.4 },

  resultMark: { color: COLOR.text, fontSize: FONT.size.x4, fontWeight: FONT.weight.heavy, textAlign: "center", marginTop: 72 },
  win: { color: COLOR.text, fontSize: FONT.size.x4, fontWeight: FONT.weight.black, textAlign: "center", marginTop: SPACE.md },
  bigStat: { color: COLOR.text, fontSize: FONT.size.x4, fontWeight: FONT.weight.black, textAlign: "center", marginTop: SPACE.md },
  mono: { color: COLOR.muted, textAlign: "center", fontFamily: "monospace", marginTop: SPACE.md, fontSize: FONT.size.sm },

  btn: { backgroundColor: COLOR.primary, paddingVertical: SPACE.lg, paddingHorizontal: SPACE.x2, borderRadius: RADIUS.md, marginTop: SPACE.x2, alignItems: "center" },
  btnText: { color: COLOR.inverse, fontWeight: FONT.weight.bold, fontSize: FONT.size.md },
});
