// Privy configuration — single source of truth for the App ID / Client ID and
// whether Privy is wired up at all.
//
// These are read from EXPO_PUBLIC_* env vars (see app/.env), which Expo inlines
// at build time. When they are absent the app keeps running on the legacy
// Mobile Wallet Adapter flow and every Privy code path stays inert, so the repo
// is always runnable even before credentials are provisioned.

export const PRIVY_APP_ID = process.env.EXPO_PUBLIC_PRIVY_APP_ID ?? "";
export const PRIVY_CLIENT_ID = process.env.EXPO_PUBLIC_PRIVY_CLIENT_ID ?? "";

/** True only when BOTH the App ID and the native Client ID are configured. */
export const isPrivyConfigured =
  PRIVY_APP_ID.length > 0 && PRIVY_CLIENT_ID.length > 0;

/** Chain the embedded wallet signs for. Matches the rest of the app (devnet). */
export const PRIVY_SOLANA_CLUSTER = "devnet" as const;
