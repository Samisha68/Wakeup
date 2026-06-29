import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { fetchSolBalance, fetchWakeBalance } from "../../lib/solana";
import {
  buildClaimDistributionTx,
  findClaimableEpochs,
  type ClaimableEpoch,
} from "../../lib/anchor";
import { connection } from "../../lib/rpc";
import { useAuth, useSolanaSigner } from "../../lib/privyAuth";
import { SignInPanel } from "../../lib/SignInPanel";

import { COLOR as THEME } from "../../lib/theme";

const COLOR = {
  bg: THEME.bg,
  surface: THEME.surface,
  surfaceAlt: THEME.surfaceAlt,
  border: THEME.border,
  muted: THEME.muted,
  text: THEME.text,
  highlight: THEME.text,
  primary: THEME.primary,
  inverse: THEME.inverse,
} as const;

export default function WalletTab() {
  const { isReady, isAuthenticated, logout } = useAuth();
  const { address, signTransaction } = useSolanaSigner();

  const [sol, setSol] = useState<number | null>(null);
  const [wake, setWake] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [claimable, setClaimable] = useState<ClaimableEpoch[]>([]);
  const [claimingEpochId, setClaimingEpochId] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    if (address) {
      const pk = new PublicKey(address);
      fetchSolBalance(pk).then(setSol).catch(() => setSol(null));
      fetchWakeBalance(pk).then(setWake).catch(() => setWake(null));
      findClaimableEpochs(pk).then(setClaimable).catch(() => setClaimable([]));
    } else {
      setSol(null);
      setWake(null);
      setClaimable([]);
    }
  }, [address]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const onLogout = async () => {
    setBusy(true);
    try {
      await logout();
      setSol(null);
      setWake(null);
      setClaimable([]);
    } finally {
      setBusy(false);
    }
  };

  const onClaim = async (epochId: number) => {
    if (!address) {
      Alert.alert("Account needed", "Sign in to claim this reward.");
      return;
    }
    setClaimingEpochId(epochId);
    try {
      const tx = await buildClaimDistributionTx(new PublicKey(address), epochId);
      const signedTx = await signTransaction(tx);
      const sig = await connection.sendRawTransaction(signedTx.serialize(), {
        skipPreflight: false,
        preflightCommitment: "confirmed",
      });
      await connection.confirmTransaction(sig, "confirmed");
      await refresh();
    } catch (e: any) {
      Alert.alert("Claim failed", String(e?.message ?? e));
    } finally {
      setClaimingEpochId(null);
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────

  if (!isReady) {
    return (
      <View style={[st.screen, st.center]}>
        <ActivityIndicator size="large" color={COLOR.text} />
      </View>
    );
  }

  return (
    <ScrollView style={st.screen} contentContainerStyle={{ padding: 20, paddingTop: 56 }}>
      <Text style={st.kicker}>Your account</Text>
      <Text style={st.h1}>Account</Text>

      {isAuthenticated ? (
        <View style={st.card}>
          {address ? (
            <>
              <Text style={st.label}>Signed in</Text>
              <Text style={st.mono} numberOfLines={1}>
                {address}
              </Text>
              <View style={st.balanceRow}>
                <View style={st.balanceCell}>
                  <Text style={st.balanceNum}>{sol == null ? "—" : sol.toFixed(3)}</Text>
                  <Text style={st.balanceUnit}>SOL</Text>
                </View>
                <View style={st.balanceCell}>
                  <Text style={st.balanceNum}>{wake == null ? "—" : wake.toFixed(2)}</Text>
                  <Text style={st.balanceUnit}>WAKE</Text>
                </View>
              </View>
              <Pressable onPress={onLogout} disabled={busy} style={st.btnGhost}>
                <Text style={st.btnGhostText}>Sign out</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={st.label}>Preparing your wallet…</Text>
              <ActivityIndicator color={COLOR.text} style={{ marginTop: 16 }} />
            </>
          )}
        </View>
      ) : (
        <View style={st.card}>
          <Text style={st.label}>Sign in</Text>
          <Text style={st.sub}>
            Sign in to set paid alarms and claim rewards. We create a Solana
            wallet for you automatically. For this preview build, use Devnet.
          </Text>
          <SignInPanel />
        </View>
      )}

      {/* Claimable distributions */}
      {isAuthenticated && address && claimable.length > 0 && (
        <View style={st.claimCard}>
          <Text style={st.claimKicker}>Weekly distribution</Text>
          <Text style={st.claimTitle}>
            You have {claimable.length === 1 ? "1 reward" : `${claimable.length} rewards`} to claim
          </Text>
          <Text style={st.claimSub}>
            Missed-alarm commitments from closed weeks, shared by WAKE earned.
          </Text>
          {claimable.map((c) => {
            const solAmt = (c.expectedShareLamports / LAMPORTS_PER_SOL).toFixed(4);
            const wakeAmt = (c.wakeEarned / 100).toFixed(2);
            const isClaiming = claimingEpochId === c.epochId;
            return (
              <View key={c.epochId} style={st.claimRow}>
                <View style={{ flex: 1 }}>
                  <Text style={st.claimAmount}>≈ {solAmt} SOL</Text>
                  <Text style={st.claimMeta}>
                    Week #{c.epochId} · you earned {wakeAmt} WAKE
                  </Text>
                </View>
                <Pressable
                  onPress={() => onClaim(c.epochId)}
                  disabled={busy || isClaiming}
                  style={[st.btnClaim, (busy || isClaiming) && st.btnClaimDisabled]}
                >
                  <Text style={st.btnClaimText}>{isClaiming ? "Claiming…" : "Claim"}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      {/* "How it works?" — always present, always reachable */}
      <Pressable onPress={() => router.push("/welcome")} style={st.howCard}>
        <Text style={st.howKicker}>About</Text>
        <Text style={st.howTitle}>How it works</Text>
        <Text style={st.howSub}>Revisit the short walkthrough any time.</Text>
      </Pressable>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLOR.bg },
  center: { justifyContent: "center", alignItems: "center" },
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
  sub: { color: COLOR.muted, marginTop: 8, fontSize: 14, lineHeight: 20 },
  card: {
    backgroundColor: COLOR.surface,
    borderRadius: 14,
    padding: 16,
    marginTop: 20,
  },
  label: {
    color: COLOR.muted,
    textTransform: "uppercase",
    fontSize: 12,
    letterSpacing: 1,
  },
  mono: {
    color: COLOR.text,
    fontFamily: Platform.select({ android: "monospace", default: "Menlo" }),
    fontSize: 12,
    marginTop: 6,
  },
  input: {
    backgroundColor: COLOR.bg,
    borderWidth: 1,
    borderColor: COLOR.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: COLOR.text,
    marginTop: 14,
  },
  balanceRow: { flexDirection: "row", gap: 12, marginTop: 16 },
  balanceCell: {
    flex: 1,
    backgroundColor: COLOR.surfaceAlt,
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLOR.border,
  },
  balanceNum: { color: COLOR.highlight, fontSize: 22, fontWeight: "800" },
  balanceUnit: {
    color: COLOR.muted,
    fontSize: 11,
    fontWeight: "600",
    marginTop: 2,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  btnPrimary: {
    backgroundColor: COLOR.primary,
    padding: 14,
    borderRadius: 10,
    marginTop: 14,
    alignItems: "center",
  },
  btnPrimaryText: { color: COLOR.inverse, fontWeight: "700", fontSize: 16 },
  btnGhost: {
    padding: 12,
    marginTop: 14,
    alignItems: "center",
    borderRadius: 10,
    borderColor: COLOR.border,
    borderWidth: 1,
  },
  btnGhostText: { color: COLOR.muted, fontWeight: "600" },
  btnLink: { padding: 10, marginTop: 6, alignItems: "center" },
  btnLinkText: { color: COLOR.muted, fontWeight: "600", fontSize: 13 },
  divider: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18 },
  dividerLine: { flex: 1, height: 1, backgroundColor: COLOR.border },
  dividerText: { color: COLOR.muted, fontSize: 12 },
  btnGoogle: {
    padding: 14,
    marginTop: 14,
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLOR.border,
    backgroundColor: COLOR.bg,
  },
  btnGoogleText: { color: COLOR.text, fontWeight: "700", fontSize: 15 },

  claimCard: {
    backgroundColor: COLOR.surface,
    borderRadius: 14,
    padding: 16,
    marginTop: 16,
    borderWidth: 1,
    borderColor: COLOR.text,
  },
  claimKicker: {
    color: COLOR.muted,
    textTransform: "uppercase",
    fontSize: 12,
    letterSpacing: 1.2,
  },
  claimTitle: { color: COLOR.highlight, fontSize: 20, fontWeight: "800", marginTop: 6 },
  claimSub: { color: COLOR.muted, marginTop: 4, fontSize: 13, lineHeight: 18 },
  claimRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLOR.border,
  },
  claimAmount: { color: COLOR.highlight, fontSize: 22, fontWeight: "800" },
  claimMeta: { color: COLOR.muted, fontSize: 12, marginTop: 2 },
  btnClaim: {
    backgroundColor: COLOR.primary,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  btnClaimDisabled: { opacity: 0.5 },
  btnClaimText: { color: COLOR.inverse, fontWeight: "700" },

  howCard: {
    backgroundColor: COLOR.surface,
    borderRadius: 14,
    padding: 16,
    marginTop: 16,
    borderWidth: 1,
    borderColor: COLOR.border,
  },
  howKicker: {
    color: COLOR.muted,
    textTransform: "uppercase",
    fontSize: 12,
    letterSpacing: 1.2,
  },
  howTitle: { color: COLOR.highlight, fontSize: 18, fontWeight: "700", marginTop: 6 },
  howSub: { color: COLOR.muted, fontSize: 13, marginTop: 4, lineHeight: 18 },
});
