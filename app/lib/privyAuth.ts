// Privy auth + signing adapter.
//
// This is the bridge between the app's existing "build an unsigned web3.js
// Transaction → get it signed → broadcast / co-sign" flow and Privy's embedded
// Solana wallet. It deliberately mirrors the old Mobile Wallet Adapter surface
// (`signTransaction(tx) -> signed tx`) so the deposit / cancel / claim call
// sites change as little as possible.
//
// Why an embedded wallet: users log in with email or Google, Privy provisions a
// Solana wallet for them automatically, and we get a stable per-user identity —
// which is what enables counting/َtracking real users. The wallet signs raw
// transactions, so the server co-sign step on `claim_reward` is preserved.
//
// All hooks here must be called from within <PrivyProvider> (see app/_layout).

import { useCallback } from "react";
import { Transaction } from "@solana/web3.js";
import {
  usePrivy,
  useEmbeddedSolanaWallet,
  useLoginWithEmail,
  useLoginWithOAuth,
} from "@privy-io/expo";

/**
 * Signer that mirrors the old MWA `signTransactions` behaviour: hand it an
 * unsigned web3.js `Transaction`, get back the user-signed `Transaction`. The
 * caller then broadcasts it (deposit/cancel) or passes it to the attestation
 * backend for co-signing (claim) — exactly as before.
 */
export function useSolanaSigner() {
  const wallet = useEmbeddedSolanaWallet();

  // `wallets[0].address` is the canonical base58 public key. `status` is
  // "connected" once the embedded wallet is ready to sign.
  const address =
    (wallet?.status === "connected" && wallet.wallets?.[0]?.address) || null;
  const ready = wallet?.status === "connected" && !!address;

  const signTransaction = useCallback(
    async (tx: Transaction): Promise<Transaction> => {
      if (!wallet?.getProvider) {
        throw new Error("Wallet is not ready. Sign in again and retry.");
      }
      const provider = await wallet.getProvider();
      const { signedTransaction } = await provider.request({
        method: "signTransaction",
        params: { transaction: tx },
      });
      return signedTransaction;
    },
    [wallet]
  );

  /**
   * Ensure the user has an embedded Solana wallet, creating one on first use.
   * Privy normally auto-creates on login (see PrivyProvider config), but this is
   * a safety net for older sessions.
   */
  const ensureWallet = useCallback(async () => {
    if (wallet?.status === "not-created" && wallet.create) {
      await wallet.create();
    }
  }, [wallet]);

  return { address, ready, signTransaction, ensureWallet, status: wallet?.status };
}

/**
 * Auth state + sign-out. `isReady` gates UI until Privy has hydrated its
 * persisted session from secure storage.
 */
export function useAuth() {
  const { user, isReady, logout } = usePrivy();
  return { user, isReady, isAuthenticated: !!user, logout };
}

/** Email one-time-passcode login: send a code, then submit it. */
export function useEmailLogin() {
  const { sendCode, loginWithCode, state } = useLoginWithEmail();
  return { sendCode, loginWithCode, state };
}

/** Google (and other OAuth) login via the system browser. */
export function useGoogleLogin() {
  const { login, state } = useLoginWithOAuth();
  const loginWithGoogle = useCallback(
    () => login({ provider: "google" }),
    [login]
  );
  return { loginWithGoogle, state };
}
