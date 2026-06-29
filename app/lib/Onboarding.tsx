import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SignInPanel } from "./SignInPanel";
import { COLOR as THEME } from "./theme";

const COLOR = {
  bg: THEME.bg,
  border: THEME.border,
  muted: THEME.muted,
  text: THEME.text,
  highlight: THEME.text,
} as const;

export type Card = { kicker: string; title: string; body: string };

/** Shared explainer cards — also re-used by the "How it works" viewer. */
export const CARDS: Card[] = [
  {
    kicker: "How it works · 1 / 3",
    title: "Set a real alarm",
    body:
      "Pick a wake time and choose a $2 to $10 commitment. It stays locked " +
      "until you complete the morning challenge.",
  },
  {
    kicker: "How it works · 2 / 3",
    title: "Solve to wake up",
    body:
      "When the alarm rings, it keeps going until you solve three quick math " +
      "problems — they get a little harder each time. Solve them within 5 " +
      "minutes to dismiss the alarm.",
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

/**
 * First-run gate UI: three explainer cards, then a REQUIRED sign-in. There is
 * no way past the sign-in step — the app (tabs) is only mounted by AuthGate
 * once Privy reports an authenticated user, so nobody reaches the app without
 * an account (and an embedded Solana wallet). The "Skip" on the cards only
 * fast-forwards the explainer to the sign-in step; it never enters the app.
 */
export function Onboarding() {
  const [step, setStep] = useState(0); // 0..CARDS.length-1 cards, CARDS.length = sign-in
  const isSignIn = step === CARDS.length;
  const isLastCard = step === CARDS.length - 1;

  if (isSignIn) {
    return (
      <View style={s.screen}>
        <View style={s.topBar} />
        <View style={s.body}>
          <Text style={s.kicker}>Almost there</Text>
          <Text style={s.title}>Create your account</Text>
          <Text style={s.bodyText}>
            Sign in to continue. We create a Solana wallet for you automatically
            — no seed phrases, and you can set your first alarm right after.
          </Text>
          <View style={{ marginTop: 24 }}>
            <SignInPanel />
          </View>
        </View>
        <View style={s.footer}>
          <Pressable onPress={() => setStep(CARDS.length - 1)} style={s.backBtn}>
            <Text style={s.backText}>Back</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const card = CARDS[step];
  return (
    <View style={s.screen}>
      <View style={s.topBar}>
        <Pressable onPress={() => setStep(CARDS.length)} style={s.skipBtn}>
          <Text style={s.skipText}>Skip</Text>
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
            <View key={i} style={[s.progressBar, i === step && s.progressBarActive]} />
          ))}
        </View>
        <Pressable onPress={() => setStep(step + 1)} style={s.cta}>
          <Text style={s.ctaText}>{isLastCard ? "Continue" : "Next"}</Text>
        </Pressable>
        {step > 0 && (
          <Pressable onPress={() => setStep(step - 1)} style={s.backBtn}>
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
