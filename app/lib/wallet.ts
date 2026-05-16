import { transact, Web3MobileWallet } from "@solana-mobile/mobile-wallet-adapter-protocol-web3js";
import { PublicKey } from "@solana/web3.js";
import { Buffer } from "buffer";
import { loadAuth, saveAuth, CachedAuth } from "./storage";
// Single source of truth — see walletSession.ts. Defining APP_IDENTITY
// separately here is what broke reauthorize ("-1/authorization request
// failed"): the two copies drifted (wakeup.app vs funalarm.app).
import { APP_IDENTITY, CHAIN } from "./walletSession";

export async function connectWallet(): Promise<CachedAuth> {
  const cached = await loadAuth();
  return await transact(async (wallet: Web3MobileWallet) => {
    const auth = cached?.authToken
      ? await wallet.reauthorize({ auth_token: cached.authToken, identity: APP_IDENTITY })
      : await wallet.authorize({ chain: CHAIN, identity: APP_IDENTITY });

    const account = auth.accounts[0];
    const pk = new PublicKey(Buffer.from(account.address, "base64"));
    const next: CachedAuth = {
      authToken: auth.auth_token,
      base64Address: account.address,
      publicKey: pk.toBase58(),
      label: account.label,
    };
    await saveAuth(next);
    return next;
  });
}

export async function disconnectWallet() {
  const cached = await loadAuth();
  if (!cached) return;
  try {
    await transact(async (wallet) => {
      await wallet.deauthorize({ auth_token: cached.authToken });
    });
  } catch {
    // ignore — clear local cache regardless
  }
  await saveAuth(null);
}
