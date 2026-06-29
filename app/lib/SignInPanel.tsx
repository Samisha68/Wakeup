import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useEmailLogin, useGoogleLogin } from "./privyAuth";
import { COLOR, FONT, RADIUS, SPACE } from "./theme";

/**
 * Reusable Privy sign-in panel (email one-time code + Google).
 *
 * Shared by the first-run onboarding (app/welcome.tsx) and the Account tab
 * (app/(tabs)/wallet.tsx) so the sign-in experience is identical everywhere.
 * On success, Privy's session updates and the parent screen reacts to
 * `useAuth().isAuthenticated` — this panel doesn't navigate itself.
 */
export function SignInPanel() {
  const { sendCode, loginWithCode } = useEmailLogin();
  const { loginWithGoogle } = useGoogleLogin();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const onSendCode = async () => {
    if (!email.trim()) return;
    setBusy(true);
    try {
      await sendCode({ email: email.trim() });
      setCodeSent(true);
    } catch (e: any) {
      Alert.alert("Couldn't send code", String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const onSubmitCode = async () => {
    if (!code.trim()) return;
    setBusy(true);
    try {
      await loginWithCode({ code: code.trim() });
    } catch (e: any) {
      Alert.alert("Sign-in failed", String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = async () => {
    setBusy(true);
    try {
      await loginWithGoogle();
    } catch (e: any) {
      Alert.alert("Google sign-in failed", String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      {!codeSent ? (
        <>
          <TextInput
            style={s.input}
            placeholder="you@email.com"
            placeholderTextColor={COLOR.muted}
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            editable={!busy}
          />
          <Pressable onPress={onSendCode} disabled={busy || !email.trim()} style={[s.btnPrimary, (busy || !email.trim()) && s.dim]}>
            <Text style={s.btnPrimaryText}>{busy ? "Sending…" : "Email me a code"}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <TextInput
            style={s.input}
            placeholder="6-digit code"
            placeholderTextColor={COLOR.muted}
            keyboardType="number-pad"
            value={code}
            onChangeText={setCode}
            editable={!busy}
          />
          <Pressable onPress={onSubmitCode} disabled={busy || !code.trim()} style={[s.btnPrimary, (busy || !code.trim()) && s.dim]}>
            <Text style={s.btnPrimaryText}>{busy ? "Verifying…" : "Verify & continue"}</Text>
          </Pressable>
          <Pressable onPress={() => setCodeSent(false)} disabled={busy} style={s.btnLink}>
            <Text style={s.btnLinkText}>Use a different email</Text>
          </Pressable>
        </>
      )}

      <View style={s.divider}>
        <View style={s.dividerLine} />
        <Text style={s.dividerText}>or</Text>
        <View style={s.dividerLine} />
      </View>

      <Pressable onPress={onGoogle} disabled={busy} style={[s.btnGoogle, busy && s.dim]}>
        {busy ? (
          <ActivityIndicator color={COLOR.text} />
        ) : (
          <Text style={s.btnGoogleText}>Continue with Google</Text>
        )}
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  input: {
    backgroundColor: COLOR.bg,
    borderWidth: 1,
    borderColor: COLOR.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACE.lg,
    paddingVertical: SPACE.md,
    fontSize: FONT.size.lg,
    color: COLOR.text,
    marginTop: SPACE.md,
  },
  btnPrimary: {
    backgroundColor: COLOR.primary,
    padding: SPACE.lg,
    borderRadius: RADIUS.md,
    marginTop: SPACE.md,
    alignItems: "center",
  },
  btnPrimaryText: { color: COLOR.inverse, fontWeight: FONT.weight.bold, fontSize: FONT.size.lg },
  dim: { opacity: 0.5 },
  btnLink: { padding: SPACE.sm, marginTop: SPACE.xs, alignItems: "center" },
  btnLinkText: { color: COLOR.muted, fontWeight: FONT.weight.medium, fontSize: FONT.size.sm },
  divider: { flexDirection: "row", alignItems: "center", gap: SPACE.md, marginTop: SPACE.lg },
  dividerLine: { flex: 1, height: 1, backgroundColor: COLOR.border },
  dividerText: { color: COLOR.muted, fontSize: FONT.size.sm },
  btnGoogle: {
    padding: SPACE.lg,
    marginTop: SPACE.lg,
    alignItems: "center",
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLOR.border,
    backgroundColor: COLOR.bg,
  },
  btnGoogleText: { color: COLOR.text, fontWeight: FONT.weight.bold, fontSize: FONT.size.md },
});
