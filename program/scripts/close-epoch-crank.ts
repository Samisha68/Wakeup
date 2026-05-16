/**
 * Weekly distribution crank.
 *
 * Reads on-chain Config to figure out the most recent CLOSEABLE epoch, then
 * calls close_epoch for it. Idempotent — if the epoch is already closed it
 * fails with EpochAlreadyClosed and the script exits with status 0.
 *
 * Also (optionally) sweeps any expired distribution pools whose claim window
 * has passed, returning their unclaimed lamports to the prize pool.
 *
 * Designed to run as a cron job — once per day is plenty. The first invocation
 * after each epoch's `end_ts` will succeed; subsequent invocations same-day
 * will no-op.
 *
 * Usage:
 *   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
 *   ANCHOR_WALLET=~/.config/solana/id.json \
 *   npx ts-node program/scripts/close-epoch-crank.ts
 *
 * Or hook it into your cron with `crontab -e`:
 *   0 0 * * * cd /path/to/program && ANCHOR_WALLET=... ts-node scripts/close-epoch-crank.ts
 */

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { SystemProgram } from "@solana/web3.js";
import { FunAlarm } from "../target/types/fun_alarm";

const idl = require("../target/idl/fun_alarm.json");

const RPC_URL = process.env.RPC_URL ?? "https://api.devnet.solana.com";

// ─── Seed helpers ────────────────────────────────────────────────────────────

function u32LE(n: number): Buffer {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(n >>> 0, 0);
  return buf;
}

function configPDA(programId: anchor.web3.PublicKey) {
  return anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    programId
  );
}
function prizePoolPDA(programId: anchor.web3.PublicKey) {
  return anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("prize_pool")],
    programId
  );
}
function epochPDA(epochId: number, programId: anchor.web3.PublicKey) {
  return anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("epoch"), u32LE(epochId)],
    programId
  );
}
function distributionPoolPDA(epochId: number, programId: anchor.web3.PublicKey) {
  return anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("distribution"), u32LE(epochId)],
    programId
  );
}

async function main() {
  const baseProvider = anchor.AnchorProvider.env();
  const connection = new anchor.web3.Connection(RPC_URL, "confirmed");
  const provider = new anchor.AnchorProvider(connection, baseProvider.wallet, baseProvider.opts);
  anchor.setProvider(provider);

  const program = new Program<FunAlarm>(idl as FunAlarm, provider);
  const [config] = configPDA(program.programId);
  const [prizePool] = prizePoolPDA(program.programId);

  // 1. Read Config to know epoch boundaries.
  const cfg = await program.account.config.fetch(config);
  const epochStartTs = cfg.epochStartTs.toNumber();
  const epochSeconds = cfg.epochSeconds;

  const nowTs = Math.floor(Date.now() / 1000);
  // The most recent epoch whose end_ts has passed is the one we should close.
  // current_epoch = floor((now - epoch_start) / epoch_seconds)
  // most_recent_closeable = current_epoch - 1   (since current_epoch is still open)
  const currentEpoch = Math.floor(Math.max(0, nowTs - epochStartTs) / epochSeconds);
  const mostRecentCloseable = currentEpoch - 1;

  if (mostRecentCloseable < 0) {
    console.log("No epoch is closeable yet — the first epoch is still in progress.");
    return;
  }

  console.log(`Current epoch: ${currentEpoch}, most recent closeable: ${mostRecentCloseable}`);

  // 2. Try to close it. Idempotent — already-closed → exit cleanly.
  const [epoch] = epochPDA(mostRecentCloseable, program.programId);
  const [distributionPool] = distributionPoolPDA(mostRecentCloseable, program.programId);

  try {
    const sig = await program.methods
      .closeEpoch(mostRecentCloseable)
      .accountsStrict({
        config,
        epoch,
        distributionPool,
        prizePool,
        cranker: provider.wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    console.log(`close_epoch(${mostRecentCloseable}) sent: ${sig}`);

    const epochAcc = await program.account.epoch.fetch(epoch);
    console.log(`  pool_lamports:     ${epochAcc.poolLamports.toString()}`);
    console.log(`  total_wake_earned: ${epochAcc.totalWakeEarned.toString()}`);
    console.log(`  claim_deadline_ts: ${epochAcc.claimDeadlineTs.toString()}`);
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (msg.includes("EpochAlreadyClosed")) {
      console.log(`epoch ${mostRecentCloseable} already closed — nothing to do.`);
    } else {
      console.error(`close_epoch(${mostRecentCloseable}) FAILED:`, msg);
      process.exit(1);
    }
  }

  // 3. Sweep any DistributionPools whose claim window has fully expired.
  //    We walk backwards from the closeable epoch and stop as soon as we find
  //    one that's already swept (account doesn't exist).
  console.log("\nScanning for sweepable distribution_pools (claim window past)...");
  let sweepCount = 0;
  for (let id = mostRecentCloseable - 1; id >= 0; id--) {
    const [pool] = distributionPoolPDA(id, program.programId);
    const info = await connection.getAccountInfo(pool);
    if (!info) {
      // No DistributionPool here → epoch was skipped (no distribution that
      // week) or already swept. Stop scanning further back — older epochs
      // would have been swept on prior runs.
      break;
    }
    const [epochAddr] = epochPDA(id, program.programId);
    const epochAcc = await program.account.epoch.fetch(epochAddr);
    if (epochAcc.claimDeadlineTs.toNumber() >= nowTs) {
      // Claim window still open, leave it alone.
      continue;
    }
    try {
      const sweepSig = await program.methods
        .sweepEpoch(id)
        .accountsStrict({
          epoch: epochAddr,
          distributionPool: pool,
          prizePool,
          cranker: provider.wallet.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      console.log(`  sweep_epoch(${id}) sent: ${sweepSig}`);
      sweepCount++;
    } catch (e: any) {
      console.error(`  sweep_epoch(${id}) FAILED:`, e?.message ?? e);
    }
  }
  if (sweepCount === 0) {
    console.log("  nothing to sweep.");
  } else {
    console.log(`  swept ${sweepCount} epoch(s) back to prize_pool.`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
