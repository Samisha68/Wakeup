import { useCallback, useMemo, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { loadHistory, WakeRecord } from "../../lib/storage";
import { COLOR as THEME } from "../../lib/theme";

const COLOR = {
  bg: THEME.bg,
  surface: THEME.surface,
  border: THEME.border,
  muted: THEME.muted,
  text: THEME.text,
  textSoft: THEME.textSoft,
  highlight: THEME.text,
} as const;

/**
 * History tab — past wakes and misses, plus a small summary header showing
 * lifetime stats so the user has a why-keep-using moment when they open it.
 */
export default function HistoryTab() {
  const [history, setHistory] = useState<WakeRecord[]>([]);

  const refresh = useCallback(async () => {
    const h = await loadHistory();
    setHistory(h);
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const stats = useMemo(() => {
    let wakes = 0;
    let misses = 0;
    let wakeEarned = 0;
    let solRecovered = 0;
    let solPaidIn = 0;
    let streak = 0;
    // Walk newest-first; streak counts consecutive successes from the front.
    let breakSeen = false;
    for (const h of history) {
      const wager = (h.wagerLamports ?? 0) / LAMPORTS_PER_SOL;
      if (h.solvedAt) {
        wakes++;
        wakeEarned += h.earnedCredits ?? 0;
        solRecovered += wager;
        if (!breakSeen) streak++;
      } else {
        misses++;
        solPaidIn += wager;
        breakSeen = true;
      }
    }
    return { wakes, misses, wakeEarned, solRecovered, solPaidIn, streak };
  }, [history]);

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: 20, paddingTop: 56 }}>
      <Text style={s.kicker}>Track record</Text>
      <Text style={s.h1}>History</Text>

      {history.length === 0 ? (
        <View style={s.emptyCard}>
          <Text style={s.emptyTitle}>No wakes yet</Text>
          <Text style={s.emptySub}>
            Set an alarm on the Alarm tab and your wakes + misses will land here.
          </Text>
        </View>
      ) : (
        <>
          {/* Summary stats */}
          <View style={s.statsRow}>
            <View style={s.statCell}>
              <Text style={s.statNum}>{stats.streak}</Text>
              <Text style={s.statUnit}>Streak</Text>
            </View>
            <View style={s.statCell}>
              <Text style={s.statNum}>{stats.wakes}</Text>
              <Text style={s.statUnit}>Wakes</Text>
            </View>
            <View style={s.statCell}>
              <Text style={s.statNum}>{stats.misses}</Text>
              <Text style={s.statUnit}>Misses</Text>
            </View>
          </View>

          <View style={s.summaryCard}>
            <View style={s.summaryRow}>
              <Text style={s.summaryLabel}>WAKE earned</Text>
              <Text style={s.summaryValue}>{stats.wakeEarned.toFixed(2)}</Text>
            </View>
            <View style={s.summaryDivider} />
            <View style={s.summaryRow}>
              <Text style={s.summaryLabel}>SOL recovered</Text>
              <Text style={s.summaryValue}>{stats.solRecovered.toFixed(4)}</Text>
            </View>
            <View style={s.summaryDivider} />
            <View style={s.summaryRow}>
              <Text style={s.summaryLabel}>SOL paid into pool</Text>
              <Text style={s.summaryValueDim}>{stats.solPaidIn.toFixed(4)}</Text>
            </View>
          </View>

          {/* Per-entry list */}
          {history.map((h) => {
            const date = new Date(h.firedAt);
            const wager = (h.wagerLamports ?? 0) / LAMPORTS_PER_SOL;
            const isSolved = !!h.solvedAt;
            const isPractice = !h.depositTxSig && wager === 0;
            return (
              <View key={h.id} style={s.entry}>
                <View style={s.entryHeader}>
                  <Text style={s.entryDate}>
                    {date.toLocaleString([], {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </Text>
                  <Text style={[s.entryBadge, isSolved ? s.badgeWake : s.badgeMiss]}>
                    {isSolved ? "WAKE" : "MISS"}
                  </Text>
                </View>
                <Text style={s.entryMeta}>
                  {isPractice && isSolved
                    ? `Practice completed in ${Math.round((h.elapsedMs ?? 0) / 1000)}s`
                    : isPractice
                      ? "Practice alarm missed"
                      : isSolved
                        ? `Solved in ${Math.round((h.elapsedMs ?? 0) / 1000)}s · +${(h.earnedCredits ?? 0).toFixed(2)} WAKE · ${wager.toFixed(4)} SOL back`
                        : `${wager.toFixed(4)} SOL paid into the pool`}
                </Text>
              </View>
            );
          })}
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
  emptyCard: {
    backgroundColor: COLOR.surface,
    borderRadius: 14,
    padding: 24,
    marginTop: 24,
    alignItems: "center",
  },
  emptyTitle: { color: COLOR.text, fontSize: 18, fontWeight: "700" },
  emptySub: { color: COLOR.muted, marginTop: 8, fontSize: 14, textAlign: "center", lineHeight: 20 },

  // Top-line metrics
  statsRow: { flexDirection: "row", gap: 10, marginTop: 20 },
  statCell: {
    flex: 1,
    backgroundColor: COLOR.surface,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
  },
  statNum: { color: COLOR.highlight, fontSize: 28, fontWeight: "800" },
  statUnit: {
    color: COLOR.muted,
    fontSize: 11,
    marginTop: 2,
    textTransform: "uppercase",
    letterSpacing: 1,
  },

  // Aggregate summary card
  summaryCard: {
    backgroundColor: COLOR.surface,
    borderRadius: 14,
    paddingVertical: 4,
    paddingHorizontal: 16,
    marginTop: 12,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  summaryLabel: { color: COLOR.muted, fontSize: 14 },
  summaryValue: { color: COLOR.highlight, fontSize: 16, fontWeight: "700" },
  summaryValueDim: { color: COLOR.textSoft, fontSize: 16, fontWeight: "700" },
  summaryDivider: { height: 1, backgroundColor: COLOR.border },

  // Per-entry list
  entry: {
    backgroundColor: COLOR.surface,
    borderRadius: 12,
    padding: 14,
    marginTop: 10,
  },
  entryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  entryDate: { color: COLOR.text, fontSize: 14, fontWeight: "600" },
  entryBadge: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    overflow: "hidden",
  },
  badgeWake: { backgroundColor: COLOR.text, color: COLOR.bg },
  badgeMiss: {
    backgroundColor: "transparent",
    color: COLOR.muted,
    borderWidth: 1,
    borderColor: COLOR.border,
  },
  entryMeta: { color: COLOR.muted, fontSize: 12, marginTop: 6 },
});
