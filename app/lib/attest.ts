import { Transaction } from "@solana/web3.js";
import { Buffer } from "buffer";
import type { MathAttestation } from "./math";

/**
 * Base URL of the attestation backend (see `server/`). On a physical device
 * this must be a URL the phone can actually reach — a LAN IP during local
 * development, or your deployed HTTPS endpoint in production. Set it via
 * `EXPO_PUBLIC_ATTEST_URL` in an `.env` file or your EAS build profile.
 */
const ATTEST_BASE_URL =
  process.env.EXPO_PUBLIC_ATTEST_URL ?? "http://localhost:8787";

/**
 * Sends the wallet-signed `claim_reward` transaction to the attestation
 * backend, which independently re-solves the submitted math challenge and —
 * only if every answer checks out — adds the `verification_authority`
 * signature the program (audit fix C-1) requires. Returns the fully-signed
 * transaction, ready to broadcast.
 *
 * Throws if the backend declines (math not verified, malformed tx, offline).
 */
export async function coSignClaim(params: {
  userSignedTx: Transaction;
  user: string;
  challengeId: string;
  mathAttestation: MathAttestation;
}): Promise<Transaction> {
  // Serialize WITHOUT requiring all signatures — the verification authority's
  // slot is still empty at this point; the backend fills it.
  const partial = params.userSignedTx.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  const res = await fetch(`${ATTEST_BASE_URL}/attest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      transaction: Buffer.from(partial).toString("base64"),
      user: params.user,
      challengeId: params.challengeId,
      mathAttestation: params.mathAttestation,
    }),
  });

  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = ((await res.json()) as { error?: string })?.error ?? detail;
    } catch {}
    throw new Error(`Wake-up could not be verified: ${detail}`);
  }

  const json = (await res.json()) as { transaction: string };
  return Transaction.from(Buffer.from(json.transaction, "base64"));
}
