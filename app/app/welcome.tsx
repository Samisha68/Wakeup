import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { CARDS } from "../lib/Onboarding";
import { COLOR as THEME } from "../lib/theme";

const COLOR = {
  bg: THEME.bg,
  border: THEME.border,
  muted: THEME.muted,
  text: THEME.text,
  highlight: THEME.text,
} as const;

/**
 * "How it works" viewer — the same three explainer cards used in onboarding,
 * re-openable any time from the Account tab. Sign-in is NOT here; it's enforced
 * by AuthGate before the app ever mounts (see lib/AuthGate.tsx).
 */
export default function Welcome() {
  const [index, setIndex] = useState(0);
  const isLast = index === CARDS.length - 1;
  const card = CARDS[index];

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <View style={s.screen}>
      <View style={s.topBar}>
        <Pressable onPress={close} style={s.skipBtn}>
          <Text style={s.skipText}>Done</Text>
        </Pressable>
      </View>

      <View style={s.body}>
        <Text style={s.kicker}>{card.kicker}</Text>
        <Text style={s.title}>{card.title}</Text>
        <Text style={s.bodyText}>{card.body}</Text>
      </View>

      <View style={s.footer}>
        <View style={s.progressRow}>
          {CARDS.map((_, i) => (
            <View key={i} style={[s.progressBar, i === index && s.progressBarActive]} />
          ))}
        </View>
        <Pressable onPress={() => (isLast ? close() : setIndex(index + 1))} style={s.cta}>
          <Text style={s.ctaText}>{isLast ? "Done" : "Next"}</Text>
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
  topBar: { flexDirection: "row", justifyContent: "flex-end", height: 36 },
  skipBtn: { paddingHorizontal: 12, paddingVertical: 6 },
  skipText: { color: COLOR.muted, fontSize: 15, fontWeight: "600" },
  body: { flex: 1, justifyContent: "center" },
  kicker: { color: COLOR.muted, textTransform: "uppercase", fontSize: 12, letterSpacing: 1.2 },
  title: { color: COLOR.highlight, fontSize: 32, fontWeight: "800", marginTop: 14, letterSpacing: -0.5 },
  bodyText: { color: COLOR.text, fontSize: 17, lineHeight: 26, marginTop: 18 },
  footer: { gap: 16 },
  progressRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  progressBar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: COLOR.border },
  progressBarActive: { backgroundColor: COLOR.text },
  cta: { backgroundColor: COLOR.text, paddingVertical: 16, borderRadius: 12, alignItems: "center" },
  ctaText: { color: COLOR.bg, fontWeight: "700", fontSize: 16 },
  backBtn: { alignItems: "center", paddingVertical: 8 },
  backText: { color: COLOR.muted, fontSize: 14, fontWeight: "600" },
});
