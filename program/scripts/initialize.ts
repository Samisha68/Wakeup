/**
 * One-time `initialize` for the fun_alarm program. Cluster-agnostic — point it
 * at any RPC via RPC_URL / ANCHOR_PROVIDER_URL.
 *
 * Run AFTER `anchor deploy`, in the same operational step, so there is no
 * window for someone to front-run it. The program (audit fix H-1) now
 * constrains `initialize` to the deployed program's upgrade authority, so the
 * wallet running this script must be that upgrade authority.
 *
 *   RPC_URL=https://api.mainnet-beta.solana.com \
 *   VERIFICATION_PUBKEY=<backend attestation pubkey> \
 *   anchor run initialize        # or: ts-node scripts/initialize.ts
 */
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { FunAlarm } from "../target/types/fun_alarm";

const idl = require("../target/idl/fun_alarm.json");

// Production distribution constants — must match documented launch values.
const PRODUCTION_EPOCH_SECONDS = 7 * 24 * 3_600; // 7 days
const PRODUCTION_CLAIM_WINDOW_SECONDS = 30 * 24 * 3_600; // 30 days

// BPF upgradeable loader — owns every upgradeable program's ProgramData account.
const BPF_LOADER_UPGRADEABLE = new PublicKey(
  "BPFLoaderUpgradeab1e11111111111111111111111"
);

const RPC_URL =
  process.env.RPC_URL ??
  process.env.ANCHOR_PROVIDER_URL ??
  "https://api.devnet.solana.com";

function pda(seed: string, programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from(seed)], programId)[0];
}

async function main() {
  const baseProvider = anchor.AnchorProvider.env();
  const connection = new anchor.web3.Connection(RPC_URL, "confirmed");
  const provider = new anchor.AnchorProvider(
    connection,
    baseProvider.wallet,
    baseProvider.opts
  );
  anchor.setProvider(provider);

  const program = new Program<FunAlarm>(idl as FunAlarm, provider);

  const config = pda("config", program.programId);
  const wakeMint = pda("wake_mint", program.programId);
  const prizePool = pda("prize_pool", program.programId);

  // ProgramData PDA — the program's upgrade-authority record. H-1: `initialize`
  // is constrained to the upgrade authority, so this account is now required.
  const [programData] = PublicKey.findProgramAddressSync(
    [program.programId.toBuffer()],
    BPF_LOADER_UPGRADEABLE
  );

  // `initialize` is one-shot (Config uses Anchor `init`). If Config already
  // exists the program is live — refuse rather than attempt a doomed re-init.
  const existing = await connection.getAccountInfo(config);
  if (existing) {
    console.error(
      `Config already exists at ${config.toBase58()} — program is already ` +
        `initialized. Aborting.`
    );
    process.exit(1);
  }

  // VERIFICATION_PUBKEY is mandatory (audit fix C-1): it is the backend
  // attestation key the program checks in `claim_reward`. It must NOT default
  // to the deployer wallet — that would let the deployer self-attest wake-ups.
  if (!process.env.VERIFICATION_PUBKEY) {
    console.error(
      "VERIFICATION_PUBKEY env var is required — set it to the public key of " +
        "your backend attestation signer (NOT the deployer wallet)."
    );
    process.exit(1);
  }
  const verificationPubkey = new PublicKey(process.env.VERIFICATION_PUBKEY);

  const epochSeconds = process.env.EPOCH_SECONDS
    ? parseInt(process.env.EPOCH_SECONDS, 10)
    : PRODUCTION_EPOCH_SECONDS;
  const claimWindowSeconds = process.env.CLAIM_WINDOW_SECONDS
    ? parseInt(process.env.CLAIM_WINDOW_SECONDS, 10)
    : PRODUCTION_CLAIM_WINDOW_SECONDS;

  console.log("Initializing fun_alarm");
  console.log(`  rpc:                  ${RPC_URL}`);
  console.log(`  programId:            ${program.programId.toBase58()}`);
  console.log(`  payer / authority:    ${provider.wallet.publicKey.toBase58()}`);
  console.log(`  programData:          ${programData.toBase58()}`);
  console.log(`  verification_pubkey:  ${verificationPubkey.toBase58()}`);
  console.log(
    `  epoch_seconds:        ${epochSeconds} (${epochSeconds / 86400} days)`
  );
  console.log(
    `  claim_window_seconds: ${claimWindowSeconds} (${claimWindowSeconds / 86400} days)`
  );
  console.log("");

  const sig = await program.methods
    .initialize(verificationPubkey, epochSeconds, claimWindowSeconds)
    .accountsStrict({
      config,
      wakeMint,
      prizePool,
      payer: provider.wallet.publicKey,
      program: program.programId,
      programData,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .rpc();

  console.log(`initialize sent: ${sig}`);
  console.log(`  config:     ${config.toBase58()}`);
  console.log(`  wakeMint:   ${wakeMint.toBase58()}`);
  console.log(`  prizePool:  ${prizePool.toBase58()}`);

  // Sanity-fetch back to confirm.
  const cfg = await program.account.config.fetch(config);
  console.log("");
  console.log("Fetched Config:");
  console.log(`  authority:            ${cfg.authority.toBase58()}`);
  console.log(`  verification_pubkey:  ${cfg.verificationPubkey.toBase58()}`);
  console.log(`  epoch_start_ts:       ${cfg.epochStartTs.toString()}`);
  console.log(`  epoch_seconds:        ${cfg.epochSeconds}`);
  console.log(`  claim_window_seconds: ${cfg.claimWindowSeconds}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
