import "./polyfills";
import {
  BN,
  Program,
} from "@coral-xyz/anchor";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  Transaction,
} from "@solana/web3.js";
import { sha256 } from "@noble/hashes/sha256";
import idl from "./fun_alarm.json";
import type { FunAlarm } from "./fun_alarm_types";
import { connection } from "./rpc";

const program = new Program<FunAlarm>(
  idl as unknown as FunAlarm,
  { connection }
);

export const PROGRAM_ID = new PublicKey(
  "71VhcKWCz2jVoso9iCqFz4QA8HzurH7YhFx9dmtc45qp"
);

// ─── Seed helpers ────────────────────────────────────────────────────────────

/** Encode a u32 as 4-byte little-endian — used in epoch / distribution PDA seeds. */
function u32LE(n: number): Buffer {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(n >>> 0, 0);
  return buf;
}

// ─── PDA derivations ─────────────────────────────────────────────────────────

export function configPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);
}

export function wakeMintPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([Buffer.from("wake_mint")], PROGRAM_ID);
}

export function alarmEscrowPDA(user: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("alarm"), user.toBuffer()],
    PROGRAM_ID
  );
}

export function userStatsPDA(user: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("user"), user.toBuffer()],
    PROGRAM_ID
  );
}

export function prizePoolPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("prize_pool")],
    PROGRAM_ID
  );
}

export function epochPDA(epochId: number): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("epoch"), u32LE(epochId)],
    PROGRAM_ID
  );
}

export function distributionPoolPDA(epochId: number): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("distribution"), u32LE(epochId)],
    PROGRAM_ID
  );
}

export function userEpochClaimPDA(
  user: PublicKey,
  epochId: number
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("user_epoch"), user.toBuffer(), u32LE(epochId)],
    PROGRAM_ID
  );
}

export function wakeAta(user: PublicKey): PublicKey {
  return getAssociatedTokenAddressSync(wakeMintPDA()[0], user);
}

function challengeHash(challengeId: string): number[] {
  return Array.from(sha256(new TextEncoder().encode(challengeId)));
}

async function finalizeTransaction(
  tx: Transaction,
  feePayer: PublicKey
): Promise<Transaction> {
  const latest = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = feePayer;
  tx.recentBlockhash = latest.blockhash;
  tx.lastValidBlockHeight = latest.lastValidBlockHeight;
  return tx;
}

// ─── Config snapshot (fetched once + cached) ─────────────────────────────────

type ConfigSnapshot = {
  epochStartTs: number;        // unix seconds
  epochSeconds: number;
  claimWindowSeconds: number;
  verificationPubkey: PublicKey; // backend attestation key — co-signs claim_reward
};

let cachedConfig: ConfigSnapshot | null = null;

/**
 * Fetches Config once and caches it. Config is set at initialize-time and
 * never changes, so caching is safe for the app's lifetime.
 */
export async function getConfig(): Promise<ConfigSnapshot> {
  if (cachedConfig) return cachedConfig;
  const [configAddr] = configPDA();
  const cfg = await program.account.config.fetch(configAddr);
  cachedConfig = {
    epochStartTs: (cfg.epochStartTs as BN).toNumber(),
    epochSeconds: cfg.epochSeconds as number,
    claimWindowSeconds: cfg.claimWindowSeconds as number,
    verificationPubkey: cfg.verificationPubkey as PublicKey,
  };
  return cachedConfig;
}

/** Live epoch id from on-chain block time, falling back to wall-clock. */
export async function getCurrentEpochId(): Promise<number> {
  const cfg = await getConfig();
  // Use wall clock — Solana's validator clock tracks Unix time and the app
  // doesn't have a cheap way to fetch on-chain block time without a slot.
  // The program will reject mismatched epoch_id with WrongEpoch if we drift.
  const now = Math.floor(Date.now() / 1000);
  const elapsed = Math.max(0, now - cfg.epochStartTs);
  return Math.floor(elapsed / cfg.epochSeconds);
}

// ─── Instruction builders ────────────────────────────────────────────────────

export async function buildDepositWagerTx(
  userPubkey: PublicKey,
  alarmTime: Date,
  challengeId: string,
  wagerLamports: number
): Promise<Transaction> {
  const [alarmEscrow] = alarmEscrowPDA(userPubkey);
  const [userStats] = userStatsPDA(userPubkey);
  const [prizePool] = prizePoolPDA();

  const tx = await program.methods
    .depositWager(
      new BN(Math.floor(alarmTime.getTime() / 1000)),
      challengeHash(challengeId),
      new BN(wagerLamports),
      new BN(0) // 0 = use production default (300s) for window_seconds
    )
    .accountsStrict({
      alarmEscrow,
      userStats,
      prizePool, // receives the flat deposit fee
      user: userPubkey,
      systemProgram: SystemProgram.programId,
    })
    .transaction();

  return finalizeTransaction(tx, userPubkey);
}

/**
 * Build a `cancel_alarm` transaction. Only valid before the alarm fires.
 * Refunds 90% of the wager; 10% penalty goes to the prize pool.
 */
export async function buildCancelAlarmTx(
  userPubkey: PublicKey
): Promise<Transaction> {
  const [alarmEscrow] = alarmEscrowPDA(userPubkey);
  const [prizePool] = prizePoolPDA();

  const tx = await program.methods
    .cancelAlarm()
    .accountsStrict({
      alarmEscrow,
      prizePool,
      user: userPubkey,
      systemProgram: SystemProgram.programId,
    })
    .transaction();

  return finalizeTransaction(tx, userPubkey);
}

/**
 * Build a `claim_reward` transaction.
 *
 * SECURITY (audit C-1): the program now requires `verification_authority` —
 * the backend attestation key — to co-sign this transaction. The returned tx
 * is therefore NOT broadcast-ready: it carries only the user's signature.
 * The caller must send it to the backend to co-sign before submitting;
 * without that second signature the network rejects it. The backend signs
 * only after it has independently verified the wake-challenge photo — this is
 * what stops a user claiming a reward without actually waking up.
 *
 * The WAKE reward is FLAT (audit fix M2) — it no longer depends on how fast
 * the user woke up, so there's no `elapsedMs` parameter. The app can still
 * show "solved in Xs" locally for flavour; it just isn't sent on-chain.
 */
export async function buildClaimRewardTx(
  userPubkey: PublicKey
): Promise<Transaction> {
  const [config] = configPDA();
  const [wakeMint] = wakeMintPDA();
  const [alarmEscrow] = alarmEscrowPDA(userPubkey);
  const [userStats] = userStatsPDA(userPubkey);

  // The backend attestation key is stored in Config at initialize-time.
  const { verificationPubkey } = await getConfig();

  // Compute current epoch from cached Config. The program will reject with
  // WrongEpoch if we're off (e.g. tx delayed past an epoch boundary).
  const epochId = await getCurrentEpochId();
  const [epoch] = epochPDA(epochId);
  const [userEpochClaim] = userEpochClaimPDA(userPubkey, epochId);

  const tx = await program.methods
    .claimReward(epochId)
    .accountsStrict({
      config,
      wakeMint,
      alarmEscrow,
      userStats,
      epoch,
      userEpochClaim,
      userWakeAta: wakeAta(userPubkey),
      user: userPubkey,
      verificationAuthority: verificationPubkey,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .transaction();

  return finalizeTransaction(tx, userPubkey);
}

/**
 * Build a `claim_distribution` transaction for a SPECIFIC past epoch.
 * Caller normally gets the epochId from `findClaimableEpochs(user)`.
 */
export async function buildClaimDistributionTx(
  userPubkey: PublicKey,
  epochId: number
): Promise<Transaction> {
  const [epoch] = epochPDA(epochId);
  const [distributionPool] = distributionPoolPDA(epochId);
  const [userEpochClaim] = userEpochClaimPDA(userPubkey, epochId);

  const tx = await program.methods
    .claimDistribution(epochId)
    .accountsStrict({
      epoch,
      distributionPool,
      userEpochClaim,
      user: userPubkey,
      systemProgram: SystemProgram.programId,
    })
    .transaction();

  return finalizeTransaction(tx, userPubkey);
}

// ─── Claim-discovery for the UI ─────────────────────────────────────────────

export type ClaimableEpoch = {
  epochId: number;
  wakeEarned: number;            // base units (2 decimals)
  expectedShareLamports: number; // best-effort estimate; on-chain math is canonical
  claimDeadlineTs: number;       // unix seconds
};

/**
 * For each past epoch the user earned WAKE in, returns the claim status so the
 * UI can render "X SOL to claim from week N" cards.
 *
 * Strategy: read the user's UserEpochClaim accounts and corresponding Epoch
 * accounts. Skip any that are already claimed, not closed, or past the
 * claim deadline.
 *
 * Uses `getProgramAccounts` with a memcmp filter on UserEpochClaim's `user`
 * field (offset 8 = after the 8-byte Anchor discriminator).
 */
export async function findClaimableEpochs(
  userPubkey: PublicKey
): Promise<ClaimableEpoch[]> {
  const nowTs = Math.floor(Date.now() / 1000);
  // Fetch all UserEpochClaim accounts for this user.
  const accounts = await program.account.userEpochClaim.all([
    {
      memcmp: {
        offset: 8, // skip Anchor discriminator
        bytes: userPubkey.toBase58(),
      },
    },
  ]);

  const claimable: ClaimableEpoch[] = [];

  for (const acc of accounts) {
    const ue = acc.account;
    if (ue.claimed) continue;
    if ((ue.wakeEarned as BN).isZero()) continue;

    const epochId = ue.epochId as number;
    const [epochAddr] = epochPDA(epochId);
    let epoch: Awaited<ReturnType<typeof program.account.epoch.fetch>>;
    try {
      epoch = await program.account.epoch.fetch(epochAddr);
    } catch {
      // Epoch account never materialised (no close_epoch run yet) — skip.
      continue;
    }
    if (!epoch.closed) continue;
    const deadline = (epoch.claimDeadlineTs as BN).toNumber();
    if (nowTs > deadline) continue;
    if ((epoch.poolLamports as BN).isZero()) continue;

    // Expected share = floor(wake_earned * pool_lamports / total_wake_earned)
    const wakeEarned = (ue.wakeEarned as BN).toNumber();
    const totalWake = (epoch.totalWakeEarned as BN).toNumber();
    const pool = (epoch.poolLamports as BN).toNumber();
    const expected = totalWake > 0 ? Math.floor((wakeEarned * pool) / totalWake) : 0;

    claimable.push({
      epochId,
      wakeEarned,
      expectedShareLamports: expected,
      claimDeadlineTs: deadline,
    });
  }

  // Newest-claimable first so the home screen leads with the freshest payout.
  claimable.sort((a, b) => b.epochId - a.epochId);
  return claimable;
}
