import "dotenv/config";
import fs from "node:fs";
import express from "express";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { verifyChallenge } from "./verifyChallenge";

// ─── Config ──────────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT ?? 8787);

const PROGRAM_ID = new PublicKey(
  process.env.FUN_ALARM_PROGRAM_ID ??
    "71VhcKWCz2jVoso9iCqFz4QA8HzurH7YhFx9dmtc45qp"
);

function loadVerificationKeypair(): Keypair {
  const path = process.env.VERIFICATION_KEYPAIR;
  if (!path) {
    throw new Error(
      "VERIFICATION_KEYPAIR env var is required — path to a Solana keypair " +
        "JSON file (create one with: solana-keygen new -o verification-key.json)"
    );
  }
  const secret = JSON.parse(fs.readFileSync(path, "utf8"));
  return Keypair.fromSecretKey(Uint8Array.from(secret));
}

const verificationKeypair = loadVerificationKeypair();

// ─── Transaction safety check ────────────────────────────────────────────────

/**
 * The verification key co-signs ONLY genuine `claim_reward` transactions. Our
 * key has no authority anywhere except as a required signer on `claim_reward`,
 * so co-signing is safe iff:
 *   - every instruction targets the fun_alarm program (no foreign instruction
 *     can ride along under our signature),
 *   - our key is actually a required signer (otherwise there is nothing to do
 *     and the tx is not a claim_reward), and
 *   - the fee payer is the user we are about to verify the challenge for.
 */
function assertSafeToCoSign(tx: Transaction, expectedUser: PublicKey): void {
  if (tx.instructions.length === 0) {
    throw new Error("transaction has no instructions");
  }
  for (const ix of tx.instructions) {
    if (!ix.programId.equals(PROGRAM_ID)) {
      throw new Error(
        `transaction contains a non-fun_alarm instruction (${ix.programId.toBase58()})`
      );
    }
  }
  const ourKey = verificationKeypair.publicKey;
  const requiresUs = tx.instructions.some((ix) =>
    ix.keys.some((k) => k.isSigner && k.pubkey.equals(ourKey))
  );
  if (!requiresUs) {
    throw new Error(
      "transaction does not list the verification authority as a signer"
    );
  }
  if (!tx.feePayer || !tx.feePayer.equals(expectedUser)) {
    throw new Error("transaction fee payer does not match the claimed user");
  }
}

// ─── Server ──────────────────────────────────────────────────────────────────

const app = express();
app.use(express.json({ limit: "12mb" }));

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    verificationPubkey: verificationKeypair.publicKey.toBase58(),
  });
});

/**
 * POST /attest
 * Body: { transaction: base64, user: base58, challengeId: string, mathAttestation }
 * Returns: { transaction: base64 }  — the same tx with our signature added.
 */
app.post("/attest", async (req, res) => {
  try {
    const { transaction, user, challengeId, mathAttestation } = req.body ?? {};
    if (
      typeof transaction !== "string" ||
      typeof user !== "string" ||
      typeof challengeId !== "string" ||
      typeof mathAttestation !== "object" ||
      mathAttestation === null
    ) {
      return res.status(400).json({ error: "missing or malformed fields" });
    }

    const expectedUser = new PublicKey(user);
    const tx = Transaction.from(Buffer.from(transaction, "base64"));

    // 1. Refuse to sign anything that isn't a clean claim_reward for this user.
    assertSafeToCoSign(tx, expectedUser);

    // 2. Independently re-solve the submitted math challenge. This is the gate
    //    the on-chain program is trusting — if it cannot be confirmed we do NOT
    //    sign, and the user cannot claim.
    const ok = verifyChallenge(mathAttestation, challengeId);
    if (!ok) {
      return res.status(403).json({ error: "wake challenge not verified" });
    }

    // 3. Co-sign and return the fully-signed transaction.
    tx.partialSign(verificationKeypair);
    return res.json({ transaction: tx.serialize().toString("base64") });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[attest] error:", message);
    return res.status(400).json({ error: message });
  }
});

app.listen(PORT, () => {
  console.log(`fun_alarm attestation service listening on :${PORT}`);
  console.log(`  program:             ${PROGRAM_ID.toBase58()}`);
  console.log(
    `  verification pubkey: ${verificationKeypair.publicKey.toBase58()}`
  );
  console.log(
    `  -> pass that pubkey as VERIFICATION_PUBKEY when running initialize.ts`
  );
});
