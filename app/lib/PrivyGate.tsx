import React from "react";
import {
  isPrivyConfigured,
  PRIVY_APP_ID,
  PRIVY_CLIENT_ID,
} from "./privyConfig";

/**
 * Conditionally wraps the app in <PrivyProvider>.
 *
 * Privy is only loaded when an App ID + Client ID are configured (see
 * app/.env). The `require` is intentionally inside the configured branch: until
 * credentials exist — and a native rebuild has bundled Privy's native modules —
 * the module is never imported, so the legacy Mobile Wallet Adapter build keeps
 * running unchanged. Flip the env vars + rebuild to activate Privy.
 */
export function PrivyGate({ children }: { children: React.ReactNode }) {
  if (!isPrivyConfigured) return <>{children}</>;

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PrivyProvider } = require("@privy-io/expo");
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      clientId={PRIVY_CLIENT_ID}
      config={{
        embedded: {
          // Auto-provision a Solana wallet for users who don't have one, so the
          // staking/claim flow has a signer immediately after email/Google login.
          solana: { createOnLogin: "users-without-wallets" },
        },
      }}
    >
      {children}
    </PrivyProvider>
  );
}
