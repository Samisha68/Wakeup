import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { FunAlarm } from "../target/types/fun_alarm";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddress,
} from "@solana/spl-token";
import { assert } from "chai";
import * as crypto from "crypto";

// ─── Tunables ────────────────────────────────────────────────────────────────
const TEST_EPOCH_SECONDS = 30;
const TEST_CLAIM_WINDOW_SECONDS = 15;
const TEST_ALARM_WINDOW = new BN(8); // alarm dismiss window, seconds
const WAGER = new BN(0.1 * LAMPORTS_PER_SOL);
const DEPOSIT_FEE = 40_000;          // must match DEPOSIT_FEE_LAMPORTS in lib.rs
const WAKE_PER_WAKE = 100;           // must match WAKE_PER_WAKE in lib.rs

// ─── Helpers ──────────────────────────────────────────────────────────────────

function challengeHash(id: string): number[] {
  return Array.from(crypto.createHash("sha256").update(id).digest());
}

async function airdrop(conn: anchor.web3.Connection, pk: PublicKey, sol = 2) {
  const bal = await conn.getBalance(pk);
  if (bal < sol * LAMPORTS_PER_SOL * 0.5) {
    const sig = await conn.requestAirdrop(pk, sol * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig);
  }
}

function alarmInFuture(secs = 2): BN {
  return new BN(Math.floor(Date.now() / 1000) + secs);
}

async function sleep(seconds: number) {
  await new Promise((r) => setTimeout(r, seconds * 1000 + 500));
}

// ─── PDAs ─────────────────────────────────────────────────────────────────────

const u32LE = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n, 0);
  return b;
};
const pda = (seeds: (Buffer | Uint8Array)[], programId: PublicKey) =>
  PublicKey.findProgramAddressSync(seeds, programId)[0];

// ─── Shared fixtures ──────────────────────────────────────────────────────────

const provider = anchor.AnchorProvider.env();
anchor.setProvider(provider);
const program = anchor.workspace.FunAlarm as Program<FunAlarm>;
const conn = provider.connection;
const PROGRAM_ID = program.programId;
const deployer = provider.wallet as anchor.Wallet;

const configAddr = pda([Buffer.from("config")], PROGRAM_ID);
const wakeMint = pda([Buffer.from("wake_mint")], PROGRAM_ID);
const prizePool = pda([Buffer.from("prize_pool")], PROGRAM_ID);

const verificationKp = Keypair.generate();

/** Purge any prior state, then initialize fresh — gives a clean epoch 0. */
async function freshInitialize() {
  const existing = await conn.getAccountInfo(configAddr);
  if (existing) {
    try {
      await program.methods
        .devPurgeState()
        .accountsStrict({ config: configAddr, prizePool, authority: deployer.publicKey })
        .rpc();
      await sleep(1);
    } catch (e) {
      console.log("  (purge skipped:", (e as any).message, ")");
    }
  }
  await program.methods
    .initialize(verificationKp.publicKey, TEST_EPOCH_SECONDS, TEST_CLAIM_WINDOW_SECONDS)
    .accountsStrict({
      config: configAddr,
      wakeMint,
      prizePool,
      payer: deployer.publicKey,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .rpc();
}

/** Current epoch id from wall clock (validator clock tracks real time). */
async function currentEpoch(): Promise<number> {
  const cfg = await program.account.config.fetch(configAddr);
  const now = Math.floor(Date.now() / 1000);
  return Math.floor(Math.max(0, now - cfg.epochStartTs.toNumber()) / cfg.epochSeconds);
}

/** Deposit a wager for `user`. */
async function deposit(
  user: Keypair,
  challenge: string,
  alarmSecsOut = 2,
  wager: BN = WAGER
) {
  const escrow = pda([Buffer.from("alarm"), user.publicKey.toBuffer()], PROGRAM_ID);
  const stats = pda([Buffer.from("user"), user.publicKey.toBuffer()], PROGRAM_ID);
  await program.methods
    .depositWager(alarmInFuture(alarmSecsOut), challengeHash(challenge), wager, TEST_ALARM_WINDOW)
    .accountsStrict({
      alarmEscrow: escrow,
      userStats: stats,
      prizePool,
      user: user.publicKey,
      systemProgram: SystemProgram.programId,
    })
    .signers([user])
    .rpc();
}

/** claim_reward for `user` in `epochId`. */
async function claimReward(user: Keypair, epochId: number) {
  const escrow = pda([Buffer.from("alarm"), user.publicKey.toBuffer()], PROGRAM_ID);
  const stats = pda([Buffer.from("user"), user.publicKey.toBuffer()], PROGRAM_ID);
  const epoch = pda([Buffer.from("epoch"), u32LE(epochId)], PROGRAM_ID);
  const userEpoch = pda(
    [Buffer.from("user_epoch"), user.publicKey.toBuffer(), u32LE(epochId)],
    PROGRAM_ID
  );
  const ata = await getAssociatedTokenAddress(wakeMint, user.publicKey);
  await program.methods
    .claimReward(epochId)
    .accountsStrict({
      config: configAddr,
      wakeMint,
      alarmEscrow: escrow,
      userStats: stats,
      epoch,
      userEpochClaim: userEpoch,
      userWakeAta: ata,
      user: user.publicKey,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .signers([user])
    .rpc();
}

// ════════════════════════════════════════════════════════════════════════════
//  CORE FLOW
// ════════════════════════════════════════════════════════════════════════════

describe("fun_alarm — core", () => {
  before(async () => {
    await airdrop(conn, deployer.publicKey, 5);
    await freshInitialize();
  });

  it("initialize sets epoch config + next_epoch_to_close = 0", async () => {
    const cfg = await program.account.config.fetch(configAddr);
    assert.equal(cfg.epochSeconds, TEST_EPOCH_SECONDS);
    assert.equal(cfg.claimWindowSeconds, TEST_CLAIM_WINDOW_SECONDS);
    const pool = await program.account.prizePool.fetch(prizePool);
    assert.equal(pool.nextEpochToClose, 0, "sequencing counter starts at 0");
  });

  it("deposit_wager locks the wager + sends the flat fee to the prize pool", async () => {
    const user = Keypair.generate();
    await airdrop(conn, user.publicKey, 2);

    const poolBefore = await conn.getBalance(prizePool);
    await deposit(user, "slipper", 30);

    const escrow = pda([Buffer.from("alarm"), user.publicKey.toBuffer()], PROGRAM_ID);
    const escrowAcc = await program.account.alarmEscrow.fetch(escrow);
    assert.ok(escrowAcc.wagerLamports.eq(WAGER), "wager recorded");

    const escrowBal = await conn.getBalance(escrow);
    assert.isAtLeast(escrowBal, WAGER.toNumber(), "escrow holds the wager");

    const poolAfter = await conn.getBalance(prizePool);
    assert.equal(poolAfter - poolBefore, DEPOSIT_FEE, "exactly the flat fee hit the pool");
  });

  it("cancel_alarm before fire → 90% refunded, 10% penalty to pool", async () => {
    const user = Keypair.generate();
    await airdrop(conn, user.publicKey, 2);

    await deposit(user, "fridge", 3600); // alarm an hour out → cancellable
    const escrow = pda([Buffer.from("alarm"), user.publicKey.toBuffer()], PROGRAM_ID);

    const userBefore = await conn.getBalance(user.publicKey);
    const poolBefore = await conn.getBalance(prizePool);

    await program.methods
      .cancelAlarm()
      .accountsStrict({
        alarmEscrow: escrow,
        prizePool,
        user: user.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc();

    const penalty = WAGER.toNumber() / 10;
    const poolAfter = await conn.getBalance(prizePool);
    assert.equal(poolAfter - poolBefore, penalty, "pool received exactly the 10% penalty");

    // User gets back 90% of the wager + the escrow rent, minus tx fee.
    const userAfter = await conn.getBalance(user.publicKey);
    const gained = userAfter - userBefore;
    assert.isAbove(gained, WAGER.toNumber() * 0.9 * 0.99, "≈90% wager refunded");
    assert.isBelow(gained, WAGER.toNumber(), "less than the full wager (penalty applied)");

    const closed = await conn.getAccountInfo(escrow);
    assert.isNull(closed, "escrow closed");
  });

  it("cancel_alarm after the alarm fired → AlarmAlreadyFired", async () => {
    const user = Keypair.generate();
    await airdrop(conn, user.publicKey, 2);
    await deposit(user, "fan", 2);
    await sleep(3); // let the alarm time pass

    const escrow = pda([Buffer.from("alarm"), user.publicKey.toBuffer()], PROGRAM_ID);
    try {
      await program.methods
        .cancelAlarm()
        .accountsStrict({
          alarmEscrow: escrow,
          prizePool,
          user: user.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([user])
        .rpc();
      assert.fail("expected AlarmAlreadyFired");
    } catch (e: any) {
      assert.include(e.message, "AlarmAlreadyFired");
    }
  });

  it("claim_reward within window → flat WAKE minted + streak++ + SOL back", async () => {
    const user = Keypair.generate();
    await airdrop(conn, user.publicKey, 2);
    await deposit(user, "mug", 2);
    await sleep(3); // alarm fires

    const epochId = await currentEpoch();
    const balBefore = await conn.getBalance(user.publicKey);
    await claimReward(user, epochId);

    const balAfter = await conn.getBalance(user.publicKey);
    assert.isAbove(balAfter, balBefore, "wager + rent returned");

    const ata = await getAssociatedTokenAddress(wakeMint, user.publicKey);
    const wake = await conn.getTokenAccountBalance(ata);
    assert.equal(Number(wake.value.amount), WAKE_PER_WAKE, "flat WAKE reward (not elapsed-scaled)");

    const stats = await program.account.userStats.fetch(
      pda([Buffer.from("user"), user.publicKey.toBuffer()], PROGRAM_ID)
    );
    assert.equal(stats.streak, 1);
  });

  it("expire_alarm → wager forfeited to pool, crank gets a bounty, streak resets", async () => {
    const user = Keypair.generate();
    await airdrop(conn, user.publicKey, 2);
    await deposit(user, "toaster", 2);
    await sleep(12); // alarm_time(2) + window(8) + buffer

    const escrow = pda([Buffer.from("alarm"), user.publicKey.toBuffer()], PROGRAM_ID);
    const stats = pda([Buffer.from("user"), user.publicKey.toBuffer()], PROGRAM_ID);
    const crank = Keypair.generate();
    await airdrop(conn, crank.publicKey, 1);

    const crankBefore = await conn.getBalance(crank.publicKey);
    await program.methods
      .expireAlarm()
      .accountsStrict({
        alarmEscrow: escrow,
        userStats: stats,
        prizePool,
        crank: crank.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([crank])
      .rpc();

    // Cranker paid a ~5000-lamport tx fee but received a 20000-lamport bounty
    // → net positive.
    const crankAfter = await conn.getBalance(crank.publicKey);
    assert.isAbove(crankAfter, crankBefore, "cranker came out ahead (bounty > tx fee)");

    const statsAcc = await program.account.userStats.fetch(stats);
    assert.equal(statsAcc.streak, 0, "streak reset on miss");
  });

  it("guard: deposit below 0.01 SOL → WagerTooSmall", async () => {
    const user = Keypair.generate();
    await airdrop(conn, user.publicKey, 2);
    try {
      await deposit(user, "bottle", 30, new BN(1000));
      assert.fail("expected WagerTooSmall");
    } catch (e: any) {
      assert.include(e.message, "WagerTooSmall");
    }
  });

  it("guard: claim after the window → WindowExpired", async () => {
    const user = Keypair.generate();
    await airdrop(conn, user.publicKey, 2);
    await deposit(user, "fan", 2);
    await sleep(12); // past alarm_time + window

    const epochId = await currentEpoch();
    try {
      await claimReward(user, epochId);
      assert.fail("expected WindowExpired");
    } catch (e: any) {
      assert.include(e.message, "WindowExpired");
    }
  });
});

// ════════════════════════════════════════════════════════════════════════════
//  DISTRIBUTION — fresh epoch 0
// ════════════════════════════════════════════════════════════════════════════

describe("fun_alarm — distribution", () => {
  before(async () => {
    await airdrop(conn, deployer.publicKey, 5);
    await freshInitialize(); // resets epoch_start_ts → clean epoch 0
  });

  it("3 users: 2 winners split the pool equally (flat WAKE), loser excluded", async () => {
    const winnerA = Keypair.generate();
    const winnerB = Keypair.generate();
    const loser = Keypair.generate();
    for (const kp of [winnerA, winnerB, loser]) await airdrop(conn, kp.publicKey, 2);

    // All three deposit in epoch 0.
    await Promise.all([
      deposit(winnerA, "slipper", 2),
      deposit(winnerB, "fridge", 2),
      deposit(loser, "fan", 2),
    ]);
    await sleep(3); // alarms fire

    const epochId = await currentEpoch();
    assert.equal(epochId, 0, "test runs in a fresh epoch 0");

    // Two winners claim. Flat reward → both earn exactly WAKE_PER_WAKE.
    await claimReward(winnerA, 0);
    await claimReward(winnerB, 0);

    // Loser's window expires → forfeit.
    await sleep(9);
    const crank = Keypair.generate();
    await airdrop(conn, crank.publicKey, 1);
    await program.methods
      .expireAlarm()
      .accountsStrict({
        alarmEscrow: pda([Buffer.from("alarm"), loser.publicKey.toBuffer()], PROGRAM_ID),
        userStats: pda([Buffer.from("user"), loser.publicKey.toBuffer()], PROGRAM_ID),
        prizePool,
        crank: crank.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([crank])
      .rpc();

    // Wait for epoch 0 to end, then close it.
    await sleep(TEST_EPOCH_SECONDS);
    const epoch0 = pda([Buffer.from("epoch"), u32LE(0)], PROGRAM_ID);
    const dist0 = pda([Buffer.from("distribution"), u32LE(0)], PROGRAM_ID);
    await program.methods
      .closeEpoch(0)
      .accountsStrict({
        config: configAddr,
        epoch: epoch0,
        distributionPool: dist0,
        prizePool,
        cranker: crank.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([crank])
      .rpc();

    const epochAcc = await program.account.epoch.fetch(epoch0);
    assert.ok(epochAcc.poolLamports.gt(new BN(0)), "pool snapshotted");

    // Each winner earned exactly the flat reward — the M2 fix in action: the
    // reward no longer scales with a fakeable elapsed_ms.
    const fetchUE = (kp: Keypair) =>
      program.account.userEpochClaim.fetch(
        pda([Buffer.from("user_epoch"), kp.publicKey.toBuffer(), u32LE(0)], PROGRAM_ID)
      );
    const ueA = await fetchUE(winnerA);
    const ueB = await fetchUE(winnerB);
    assert.equal(ueA.wakeEarned.toNumber(), WAKE_PER_WAKE, "winner A flat reward");
    assert.equal(ueB.wakeEarned.toNumber(), WAKE_PER_WAKE, "winner B flat reward");

    // Expected share = floor(wake_earned * pool / total_wake_earned).
    // `total_wake_earned` is read from chain rather than hard-coded: the suite's
    // two `initialize` calls share the epoch-0 PDA (a devnet re-init artifact
    // that cannot occur on mainnet), so it may carry stale WAKE. Deriving the
    // expectation keeps the test correct regardless.
    const poolLamports = epochAcc.poolLamports.toNumber();
    const totalWake = epochAcc.totalWakeEarned.toNumber();
    const expectedShare = Math.floor((WAKE_PER_WAKE * poolLamports) / totalWake);

    const claimDist = async (kp: Keypair) => {
      const before = await conn.getBalance(kp.publicKey);
      await program.methods
        .claimDistribution(0)
        .accountsStrict({
          epoch: epoch0,
          distributionPool: dist0,
          userEpochClaim: pda(
            [Buffer.from("user_epoch"), kp.publicKey.toBuffer(), u32LE(0)],
            PROGRAM_ID
          ),
          user: kp.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([kp])
        .rpc();
      return (await conn.getBalance(kp.publicKey)) - before;
    };
    const gainA = await claimDist(winnerA);
    const gainB = await claimDist(winnerB);

    // Flat WAKE → both winners earned the same → both get the exact same share.
    assert.equal(gainA, expectedShare, "winner A got the exact WAKE-weighted share");
    assert.equal(gainB, expectedShare, "winner B got the exact WAKE-weighted share");
    assert.equal(gainA, gainB, "flat WAKE → equal shares");

    // Loser never created a UserEpochClaim → cannot claim.
    const loserUE = pda(
      [Buffer.from("user_epoch"), loser.publicKey.toBuffer(), u32LE(0)],
      PROGRAM_ID
    );
    assert.isNull(await conn.getAccountInfo(loserUE), "loser excluded from distribution");
  });

  it("close_epoch out of order → EpochOutOfOrder", async () => {
    // Epoch 0 was closed in the previous test → next_epoch_to_close is 1.
    // Closing epoch 7 must be rejected.
    const crank = Keypair.generate();
    await airdrop(conn, crank.publicKey, 1);
    try {
      await program.methods
        .closeEpoch(7)
        .accountsStrict({
          config: configAddr,
          epoch: pda([Buffer.from("epoch"), u32LE(7)], PROGRAM_ID),
          distributionPool: pda([Buffer.from("distribution"), u32LE(7)], PROGRAM_ID),
          prizePool,
          cranker: crank.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([crank])
        .rpc();
      assert.fail("expected EpochOutOfOrder");
    } catch (e: any) {
      assert.include(e.message, "EpochOutOfOrder");
    }
  });
});
