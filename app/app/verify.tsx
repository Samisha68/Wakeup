import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useAudioPlayer } from "expo-audio";
import { useLocalSearchParams, useRouter } from "expo-router";
import { transact } from "@solana-mobile/mobile-wallet-adapter-protocol-web3js";
import { PublicKey } from "@solana/web3.js";
import { classifyPhoto, matchesChallenge } from "../lib/classifier";
import {
  appendHistory,
  loadAlarm,
  loadAuth,
  loadSettings,
  recordMissedAlarm,
  saveAlarm,
} from "../lib/storage";
import { CHALLENGES } from "../lib/objects";
import { buildClaimRewardTx } from "../lib/anchor";
import { fetchWakeBalance } from "../lib/solana";
import { connection } from "../lib/rpc";
import { reauthorizeSession } from "../lib/walletSession";
import { getSoundById } from "../lib/sounds";
import { stopNativeRinging } from "../modules/native-alarm";
import { coSignClaim } from "../lib/attest";

const CLAIM_WINDOW_MS = 5 * 60 * 1000;

export default function Verify() {
  const router = useRouter();
  const { alarmId } = useLocalSearchParams<{ alarmId?: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);

  const [alarmSoundModule, setAlarmSoundModule] = useState<number | null>(null);
  const player = useAudioPlayer(alarmSoundModule);

  const [alarm, setAlarm] = useState<Awaited<ReturnType<typeof loadAlarm>>>(null);
  const [alarmLoaded, setAlarmLoaded] = useState(false);
  const mountedAt = useRef(Date.now()).current;
  const firedAt = alarm?.triggerAt ?? mountedAt;
  const [phase, setPhase] = useState<"idle" | "shooting" | "thinking" | "claiming" | "wrong" | "won" | "expired">("idle");
  const [reward, setReward] = useState<{ wakeEarned: number; sig: string | null } | null>(null);
  const challenge = useMemo(() => {
    if (!alarm) return null;
    return CHALLENGES.find((c) => c.id === alarm.challenge.id) ?? alarm.challenge;
  }, [alarm]);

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
    if (!permission?.granted) requestPermission();
  }, []);

  useEffect(() => {
    if (!alarmSoundModule) return;

    try {
      player.loop = true;        // ring continuously until paused
      player.volume = 1;
      player.play();
    } catch {}

    // Hard stop after the 5-minute alarm window expires. This matches the
    // on-chain wager expiry: once the window is gone the user cannot claim,
    // so the alarm should also stop ringing instead of harassing them forever.
    // Start the clock from `alarm.triggerAt` if known, otherwise from now.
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

  if (!permission) return <View style={s.screen} />;
  if (!permission.granted) {
    return (
      <View style={s.screen}>
        <Text style={s.h1}>Camera permission needed</Text>
        <Pressable onPress={requestPermission} style={s.btn}>
          <Text style={s.btnText}>Grant</Text>
        </Pressable>
      </View>
    );
  }

  const onShoot = async () => {
    if (!cameraRef.current || !challenge) return;
    if (alarm && Date.now() > alarm.triggerAt + CLAIM_WINDOW_MS) {
      await markExpired();
      return;
    }
    setPhase("shooting");
    let claiming = false;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.6,
        skipProcessing: true,
        base64: true,
      });
      if (!photo?.uri) throw new Error("no photo");
      const photoBase64 = photo.base64 ?? null;
      setPhase("thinking");
      const results = await classifyPhoto(photo.uri);
      const hit = matchesChallenge(results, challenge.classIndices);

      if (hit) {
        try { player.pause(); } catch {}
        const elapsedMs = Date.now() - firedAt;

        // Practice run — no paid alarm, no escrow on-chain, so there's
        // nothing to claim. Just celebrate that the object was recognised.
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
              challengeId: challenge.id,
              earnedCredits: 0,
              wagerLamports: 0,
              depositTxSig: null,
              claimTxSig: null,
            });
          }
          await saveAlarm(null);
          return;
        }

        claiming = true;
        setPhase("claiming");

        const auth = await loadAuth();
        if (!auth) {
          throw new Error("Reconnect your account to claim your reward.");
        }

        const userPubkey = new PublicKey(auth.publicKey);
        const wakeBefore = await fetchWakeBalance(userPubkey);
        // elapsedMs is kept for the local history record only — the on-chain
        // WAKE reward is now flat, so claim_reward no longer takes it.
        const tx = await buildClaimRewardTx(userPubkey);

        // Sign-only via wallet; broadcast via our own devnet RPC (see the
        // matching change in app/index.tsx — same reasoning).
        const signedTxs = await transact(async (wallet) => {
          await reauthorizeSession(wallet, auth);
          return wallet.signTransactions({
            transactions: [tx],
          });
        });
        const signedTx = signedTxs[0];
        if (!signedTx) {
          throw new Error("No signed claim transaction was returned. Please try again.");
        }

        // C-1: claim_reward requires the backend attestation key as a second
        // signer. The wallet has signed; the backend now independently
        // verifies the photo and adds its signature. Without it the network
        // rejects the transaction for a missing signature.
        if (!photoBase64) {
          throw new Error("Photo capture failed — your wake-up could not be verified.");
        }
        const coSignedTx = await coSignClaim({
          userSignedTx: signedTx,
          user: auth.publicKey,
          challengeId: challenge.id,
          photoBase64,
        });

        const claimTxSig = await connection.sendRawTransaction(
          coSignedTx.serialize(),
          { skipPreflight: false, preflightCommitment: "confirmed" }
        );

        await connection.confirmTransaction(claimTxSig, "confirmed");
        const wakeAfter = await fetchWakeBalance(userPubkey);
        const wakeEarned = Math.max(
          0,
          Number((wakeAfter - wakeBefore).toFixed(2))
        );

        setReward({ wakeEarned, sig: claimTxSig });
        setPhase("won");

        try {
          await appendHistory({
            id: String(firedAt),
            firedAt,
            solvedAt: Date.now(),
            elapsedMs,
            challengeId: challenge.id,
            earnedCredits: wakeEarned,
            wagerLamports: alarm?.wagerLamports ?? 0,
            depositTxSig: alarm?.depositTxSig ?? null,
            claimTxSig,
          });
          await saveAlarm(null);
        } catch (storageError: any) {
          console.warn("failed to persist claim locally", storageError?.message ?? storageError);
        }
      } else {
        setPhase("wrong");
      }
    } catch (e: any) {
      const message = String(e?.message ?? e);
      if (message.includes("WindowExpired") || message.includes("expired")) {
        await markExpired();
        return;
      }
      if (claiming) {
        try { player.play(); } catch {}
      }
      Alert.alert(
        claiming ? "Reward failed" : "Capture failed",
        message
      );
      setPhase("idle");
    }
  };

  const onDone = () => router.replace("/");

  if (alarmLoaded && !alarm) {
    return (
      <View style={[s.screen, { padding: 24 }]}>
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
      <View style={[s.screen, { padding: 24 }]}>
        <Text style={s.resultMark}>✓</Text>
        <Text style={s.win}>Awake!</Text>
        {reward?.sig ? (
          <>
            <Text style={s.sub}>Reward earned</Text>
            <Text style={s.bigOrange}>+{reward.wakeEarned.toFixed(2)} WAKE</Text>
            <Text style={s.mono} numberOfLines={1}>Transaction {reward.sig.slice(0, 16)}...</Text>
          </>
        ) : (
          <>
            <Text style={s.sub}>Practice complete</Text>
            <Text style={s.bigOrange}>Nice work</Text>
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
      <View style={[s.screen, { padding: 24 }]}>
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

  return (
    <View style={s.screen}>
      <View style={s.banner}>
        <Text style={s.bannerLabel}>Photograph a</Text>
        <Text style={s.bannerTarget}>
          {challenge?.label?.toUpperCase()}
        </Text>
      </View>

      <CameraView ref={cameraRef} style={s.camera} facing="back" />

      {(phase === "thinking" || phase === "claiming") && (
        <View style={s.statusOverlay}>
          <ActivityIndicator size="large" color={COLOR.text} />
          <Text style={s.statusTitle}>
            {phase === "claiming" ? "Sending your reward" : "Verifying your photo"}
          </Text>
        </View>
      )}

      <View style={s.controls}>
        {phase === "wrong" && (
          <View style={{ marginBottom: 8 }}>
            <Text style={s.wrong}>Not a {challenge?.label}. Try another angle.</Text>
          </View>
        )}
        <Pressable
          onPress={onShoot}
          disabled={phase === "shooting" || phase === "thinking" || phase === "claiming"}
          style={s.shutter}
        >
          <View style={s.shutterInner} />
        </Pressable>
      </View>
    </View>
  );
}

// Mono palette — mirrors branding/src/palette.ts. Keep in sync with index.tsx.
const COLOR = {
  bg: "#0a0a0a",
  surface: "#161616",
  border: "#2a2a2a",
  muted: "#888888",
  text: "#f0f0f0",
  textSoft: "#b8b8b8",
  highlight: "#ffffff",
} as const;

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000" },
  h1: { color: COLOR.text, fontSize: 24, fontWeight: "700", margin: 24 },
  sub: { color: COLOR.muted, textAlign: "center", marginTop: 4 },
  // Win check — pure white. The "win" feeling comes from the bold size and
  // ✓ glyph, not from a green tint.
  resultMark: { color: COLOR.highlight, fontSize: 56, fontWeight: "700", textAlign: "center", marginTop: 72 },
  // Banner — solid elevated surface, no chromatic accent.
  banner: { backgroundColor: COLOR.surface, padding: 16, alignItems: "center", borderBottomWidth: 1, borderBottomColor: COLOR.border },
  bannerLabel: { color: COLOR.muted },
  bannerTarget: { color: COLOR.text, fontSize: 28, fontWeight: "800", letterSpacing: 1 },
  camera: { flex: 1 },
  statusOverlay: {
    position: "absolute",
    top: 120,
    left: 24,
    right: 24,
    zIndex: 5,
    backgroundColor: "rgba(0,0,0,0.82)",
    borderRadius: 18,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: "center",
  },
  statusTitle: { color: COLOR.text, fontSize: 18, fontWeight: "700", marginTop: 14 },
  controls: { padding: 24, alignItems: "center", backgroundColor: "#000" },
  shutter: { width: 78, height: 78, borderRadius: 39, backgroundColor: "#fff2", justifyContent: "center", alignItems: "center", marginTop: 12 },
  shutterInner: { width: 64, height: 64, borderRadius: 32, backgroundColor: COLOR.text },
  // Wrong state — muted grey, distinguished by the × glyph + text rather than red.
  wrong: { color: COLOR.muted, textAlign: "center" },
  // Debug — what the model actually predicted. Visible so we can fix the
  // ImageNet class-index map empirically based on real shots.
  debugGuess: {
    color: COLOR.muted,
    fontSize: 11,
    fontFamily: "monospace",
    textAlign: "center",
    marginTop: 6,
  },
  win: { color: COLOR.text, fontSize: 44, fontWeight: "800", textAlign: "center", marginTop: 12 },
  // Reward number — uppercase pure white, oversized. Was the orange focal point.
  bigOrange: { color: COLOR.highlight, fontSize: 56, fontWeight: "900", textAlign: "center", marginTop: 12 },
  mono: { color: COLOR.muted, textAlign: "center", fontFamily: "monospace", marginTop: 12, fontSize: 12 },
  // Done button — light fill, dark text (same primary CTA pattern as home).
  btn: { backgroundColor: COLOR.text, padding: 16, borderRadius: 12, marginTop: 32, alignItems: "center" },
  btnText: { color: COLOR.bg, fontWeight: "700", fontSize: 16 },
});
