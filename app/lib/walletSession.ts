import {
  Web3MobileWallet,
} from "@solana-mobile/mobile-wallet-adapter-protocol-web3js";
import { PublicKey } from "@solana/web3.js";
import { Buffer } from "buffer";
import { CachedAuth, saveAuth } from "./storage";

/**
 * THE single Mobile Wallet Adapter identity for the whole app.
 *
 * CRITICAL: MWA binds every auth token to the EXACT identity (name + uri +
 * icon) used when the token was issued. If `authorize` and `reauthorize` ever
 * use different identities, the wallet rejects reauthorize with
 * "-1/authorization request failed". This file is the one and only place
 * APP_IDENTITY is defined — every caller imports it from here so the two can
 * never drift apart again.
 */
export const APP_IDENTITY = {
  name: "Wakeup",
  uri: "https://wakeup.app",
  icon: "favicon.ico",
};

export const CHAIN = "solana:devnet" as const;

/**
 * Re-establish an MWA session inside a `transact()` block.
 *
 * Tries `reauthorize` with the cached token (fast path, usually no UI). If
 * that fails — stale token, app reinstall, wallet revoked it — falls back to
 * a fresh `authorize` and persists the new token so the next call succeeds.
 *
 * Returns the authorization result. The caller can rely on a usable session
 * afterward regardless of which path was taken.
 */
export async function reauthorizeSession(
  wallet: Web3MobileWallet,
  cachedAuth: CachedAuth
) {
  try {
    return await wallet.reauthorize({
      auth_token: cachedAuth.authToken,
      identity: APP_IDENTITY,
    });
  } catch (e) {
    // Stale / invalid token — fall back to a fresh authorize.
    const fresh = await wallet.authorize({
      chain: CHAIN,
      identity: APP_IDENTITY,
    });
    const account = fresh.accounts[0];
    const pk = new PublicKey(Buffer.from(account.address, "base64"));
    await saveAuth({
      authToken: fresh.auth_token,
      base64Address: account.address,
      publicKey: pk.toBase58(),
      label: account.label,
    });
    return fresh;
  }
}
