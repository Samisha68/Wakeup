import { useCallback, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { transact } from "@solana-mobile/mobile-wallet-adapter-protocol-web3js";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { connectWallet, disconnectWallet } from "../../lib/wallet";
import { loadAuth, CachedAuth } from "../../lib/storage";
import { fetchSolBalance, fetchWakeBalance } from "../../lib/solana";
import {
  buildClaimDistributionTx,
  findClaimableEpochs,
  type ClaimableEpoch,
} from "../../lib/anchor";
import { connection } from "../../lib/rpc";
import { reauthorizeSession } from "../../lib/walletSession";

const COLOR = {
  bg: "#0a0a0a",
  surface: "#161616",
  border: "#2a2a2a",
  muted: "#888888",
  text: "#f0f0f0",
  highlight: "#ffffff",
} as const;

export default function WalletTab() {
  const [auth, setAuth] = useState<CachedAuth | null>(null);
  const [sol, setSol] = useState<number | null>(null);
  const [wake, setWake] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [claimable, setClaimable] = useState<ClaimableEpoch[]>([]);
  const [claimingEpochId, setClaimingEpochId] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    const a = await loadAuth();
    setAuth(a);
    if (a) {
      const pk = new PublicKey(a.publicKey);
      fetchSolBalance(pk).then(setSol).catch(() => setSol(null));
      fetchWakeBalance(pk).then(setWake).catch(() => setWake(null));
      findClaimableEpochs(pk).then(setClaimable).catch(() => setClaimable([]));
    } else {
      setSol(null);
      setWake(null);
      setClaimable([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const onConnect = async () => {
    try {
      setBusy(true);
      const next = await connectWallet();
      setAuth(next);
      await refresh();
    } catch (e: any) {
      Alert.alert("Account connection failed", String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const onDisconnect = async () => {
    setBusy(true);
    await disconnectWallet();
    setAuth(null);
    setSol(null);
    setWake(null);
    setClaimable([]);
    setBusy(false);
  };

  const onClaim = async (epochId: number) => {
    if (!auth) {
      Alert.alert("Account needed", "Reconnect your account to claim this reward.");
      return;
    }
    setClaimingEpochId(epochId);
    try {
      const cachedAuth = await loadAuth();
      if (!cachedAuth) throw new Error("Wallet session expired — reconnect.");

      const tx = await buildClaimDistributionTx(
        new PublicKey(cachedAuth.publicKey),
        epochId
      );
      const signedTxs = await transact(async (wallet) => {
        await reauthorizeSession(wallet, cachedAuth);
        return wallet.signTransactions({ transactions: [tx] });
      });
      const signedTx = signedTxs[0];
      if (!signedTx) throw new Error("No signed transaction was returned. Please try again.");
      const sig = await connection.sendRawTransaction(
        signedTx.serialize(),
        { skipPreflight: false, preflightCommitment: "confirmed" }
      );
      await connection.confirmTransaction(sig, "confirmed");
      await refresh();
    } catch (e: any) {
      Alert.alert("Claim failed", String(e?.message ?? e));
    } finally {
      setClaimingEpochId(null);
    }
  };

  return (
    <ScrollView style={st.screen} contentContainerStyle={{ padding: 20, paddingTop: 56 }}>
      <Text style={st.kicker}>Your account</Text>
      <Text style={st.h1}>Account</Text>

      {/* Wallet card */}
      <View style={st.card}>
        {auth ? (
          <>
            <Text style={st.label}>Connected</Text>
            <Text style={st.mono} numberOfLines={1}>
              {auth.publicKey}
            </Text>
            <View style={st.balanceRow}>
              <View style={st.balanceCell}>
                <Text style={st.balanceNum}>
                  {sol == null ? "—" : sol.toFixed(3)}
                </Text>
                <Text style={st.balanceUnit}>SOL</Text>
              </View>
              <View style={st.balanceCell}>
                <Text style={st.balanceNum}>
                  {wake == null ? "—" : wake.toFixed(2)}
                </Text>
                <Text style={st.balanceUnit}>WAKE</Text>
              </View>
            </View>
            <Pressable onPress={onDisconnect} disabled={busy} style={st.btnGhost}>
              <Text style={st.btnGhostText}>Unlink account</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={st.label}>Not connected</Text>
            <Text style={st.sub}>
              Link a Solana account to set paid alarms and claim rewards.
              For this preview build, use Devnet.
            </Text>
            <Pressable onPress={onConnect} disabled={busy} style={st.btnPrimary}>
              <Text style={st.btnPrimaryText}>
                {busy ? "Linking…" : "Link account"}
              </Text>
            </Pressable>
          </>
        )}
      </View>

      {/* Claimable distributions */}
      {auth && claimable.length > 0 && (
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
                  <Text style={st.btnClaimText}>
                    {isClaiming ? "Claiming…" : "Claim"}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      {/* "How it works?" — always present, always reachable */}
      <Pressable
        onPress={() => router.push("/welcome")}
        style={st.howCard}
      >
        <Text style={st.howKicker}>About</Text>
        <Text style={st.howTitle}>How it works</Text>
        <Text style={st.howSub}>
          Revisit the short walkthrough any time.
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const st = StyleSheet.create({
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
  balanceRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
  },
  balanceCell: {
    flex: 1,
    backgroundColor: "#0f0f0f",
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
    backgroundColor: COLOR.text,
    padding: 14,
    borderRadius: 10,
    marginTop: 16,
    alignItems: "center",
  },
  btnPrimaryText: { color: COLOR.bg, fontWeight: "700", fontSize: 16 },
  btnGhost: {
    padding: 12,
    marginTop: 14,
    alignItems: "center",
    borderRadius: 10,
    borderColor: COLOR.border,
    borderWidth: 1,
  },
  btnGhostText: { color: COLOR.muted, fontWeight: "600" },

  // Claim card — visually distinct (white border).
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
    backgroundColor: COLOR.text,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
  },
  btnClaimDisabled: { opacity: 0.5 },
  btnClaimText: { color: COLOR.bg, fontWeight: "700" },

  // "How it works" card — secondary surface, presses navigate.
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
