import React from "react";
import { ActivityIndicator, View } from "react-native";
import { isPrivyConfigured } from "./privyConfig";
import { useAuth } from "./privyAuth";
import { Onboarding } from "./Onboarding";
import { COLOR } from "./theme";

/**
 * Hard authentication gate. The app (its tab navigator + routes, passed as
 * `children`) is only mounted once Privy reports an authenticated user — so
 * nobody can reach the app, set alarms, or "just test" without registering.
 *
 * Unauthenticated users see the onboarding + required sign-in instead.
 *
 * Note: the Privy hook (`useAuth`) is only valid inside <PrivyProvider>, which
 * PrivyGate mounts only when configured. So we branch on the build-time
 * `isPrivyConfigured` constant BEFORE any hook runs, and put the hook in a
 * child component that only renders when Privy is actually available.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  // If Privy isn't set up there's no way to sign in — fall open rather than
  // brick the app (e.g. local builds without credentials).
  if (!isPrivyConfigured) return <>{children}</>;
  return <PrivyAuthGate>{children}</PrivyAuthGate>;
}

function PrivyAuthGate({ children }: { children: React.ReactNode }) {
  const { isReady, isAuthenticated } = useAuth();

  if (!isReady) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: COLOR.bg }}>
        <ActivityIndicator size="large" color={COLOR.text} />
      </View>
    );
  }

  if (!isAuthenticated) return <Onboarding />;

  return <>{children}</>;
}
