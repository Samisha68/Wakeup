import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { markWelcomeSeen } from "../lib/storage";

const COLOR = {
  bg: "#0a0a0a",
  surface: "#161616",
  border: "#2a2a2a",
  muted: "#888888",
  text: "#f0f0f0",
  highlight: "#ffffff",
} as const;

type Card = {
  kicker: string;
  title: string;
  body: string;
};

/**
 * Three-card explainer shown on first launch and re-openable from the Wallet
 * tab. Designed to be readable at a glance — short body copy, one idea per
 * card, no images (cuts asset surface area and stays brand-consistent with
 * the mono palette).
 *
 * Progress is rendered as three thin bars (active / inactive) instead of dots
 * because dots in a mono palette tend to read as decoration; bars read as a
 * progress indicator immediately.
 */
const CARDS: Card[] = [
  {
    kicker: "How it works · 1 / 3",
    title: "Set a real alarm",
    body:
      "Pick a wake time and choose a $2 to $10 commitment. It stays locked " +
      "until you complete the morning challenge.",
  },
  {
    kicker: "How it works · 2 / 3",
    title: "Photograph a hidden object",
    body:
      "When the alarm rings, we reveal one household object — like a slipper " +
      "or a mug. Photograph it within 5 minutes to dismiss the alarm.",
  },
  {
    kicker: "How it works · 3 / 3",
    title: "Wake up or pay in",
    body:
      "If you wake up in time, your commitment comes back plus WAKE tokens. " +
      "If you miss, it joins a weekly pool, paid out to the people " +
      "who did wake up.",
  },
];

export default function Welcome() {
  const [index, setIndex] = useState(0);
  const isLast = index === CARDS.length - 1;
  const card = CARDS[index];

  const onNext = async () => {
    if (isLast) {
      await markWelcomeSeen();
      router.replace("/");
    } else {
      setIndex(index + 1);
    }
  };

  const onSkip = async () => {
    await markWelcomeSeen();
    router.replace("/");
  };

  return (
    <View style={s.screen}>
      {/* Top-right Skip — escape hatch for users who already read the README */}
      <View style={s.topBar}>
        {!isLast ? (
          <Pressable onPress={onSkip} style={s.skipBtn}>
            <Text style={s.skipText}>Skip</Text>
          </Pressable>
        ) : (
          <View style={s.skipBtn} />
        )}
      </View>

      <View style={s.body}>
        <Text style={s.kicker}>{card.kicker}</Text>
        <Text style={s.title}>{card.title}</Text>
        <Text style={s.bodyText}>{card.body}</Text>
      </View>

      <View style={s.footer}>
        <View style={s.progressRow}>
          {CARDS.map((_, i) => (
            <View
              key={i}
              style={[s.progressBar, i === index && s.progressBarActive]}
            />
          ))}
        </View>

        <Pressable onPress={onNext} style={s.cta}>
          <Text style={s.ctaText}>{isLast ? "Got it" : "Next"}</Text>
        </Pressable>

        {index > 0 && (
          <Pressable onPress={() => setIndex(index - 1)} style={s.backBtn}>
            <Text style={s.backText}>Back</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLOR.bg,
    paddingHorizontal: 28,
    paddingTop: 64,
    paddingBottom: 32,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    height: 36,
  },
  skipBtn: { paddingHorizontal: 12, paddingVertical: 6 },
  skipText: { color: COLOR.muted, fontSize: 15, fontWeight: "600" },

  body: { flex: 1, justifyContent: "center" },
  kicker: {
    color: COLOR.muted,
    textTransform: "uppercase",
    fontSize: 12,
    letterSpacing: 1.2,
  },
  title: {
    color: COLOR.highlight,
    fontSize: 32,
    fontWeight: "800",
    marginTop: 14,
    letterSpacing: -0.5,
  },
  bodyText: {
    color: COLOR.text,
    fontSize: 17,
    lineHeight: 26,
    marginTop: 18,
  },

  footer: { gap: 16 },
  progressRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  progressBar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: COLOR.border,
  },
  progressBarActive: { backgroundColor: COLOR.text },

  cta: {
    backgroundColor: COLOR.text,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  ctaText: { color: COLOR.bg, fontWeight: "700", fontSize: 16 },

  backBtn: { alignItems: "center", paddingVertical: 8 },
  backText: { color: COLOR.muted, fontSize: 14, fontWeight: "600" },
});
