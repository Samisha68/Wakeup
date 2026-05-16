use anchor_lang::prelude::*;
use anchor_lang::system_program;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount};

declare_id!("71VhcKWCz2jVoso9iCqFz4QA8HzurH7YhFx9dmtc45qp");

// ─── Constants ──────────────────────────────────────────────────────────────
/// Default dismiss window when the client passes 0 for window_seconds.
const FIVE_MINS: i64 = 300;
const WAKE_DECIMALS: u8 = 2;
/// Flat WAKE reward per successful wake — 1.00 WAKE (2 decimals → 100 units).
///
/// AUDIT FIX (M2): the reward used to scale with a client-supplied `elapsed_ms`,
/// which is unverifiable — a user could always pass 0 and claim the max. Since
/// WAKE is the numerator/denominator of the real-SOL weekly distribution, that
/// let sophisticated users out-earn honest ones. A FLAT reward makes the
/// distribution purely "how many times you woke up", which cannot be faked.
const WAKE_PER_WAKE: u64 = 100;
/// Minimum wager: 0.01 SOL.
const MIN_WAGER_LAMPORTS: u64 = 10_000_000;
/// Alarm can be at most 24 hours in the future — stops SOL being locked by a
/// far-future alarm timestamp.
const MAX_ALARM_DISTANCE: i64 = 86_400;
/// Flat service fee charged at deposit, on top of the wager. Flows straight
/// into the prize pool. Funds crank bounties; surplus enlarges rewards.
/// 40_000 lamports ≈ $0.005 at ~$140/SOL.
const DEPOSIT_FEE_LAMPORTS: u64 = 40_000;
/// Tip paid to whoever cranks `expire_alarm` / `sweep_epoch`. Comfortably
/// above the ~5_000-lamport network fee so cranking is mildly profitable →
/// keeper bots run it automatically and the deployer never pays.
const CRANK_BOUNTY_LAMPORTS: u64 = 20_000;
/// Cancel penalty: 10% of the wager is forfeited to the prize pool if a user
/// cancels before the alarm fires. The other 90% (+ rent) is refunded.
const CANCEL_PENALTY_NUMERATOR: u64 = 10;
const CANCEL_PENALTY_DENOMINATOR: u64 = 100;

// ─── Distribution constants ─────────────────────────────────────────────────
pub const PRODUCTION_EPOCH_SECONDS: u32 = 7 * 24 * 3_600;
pub const PRODUCTION_CLAIM_WINDOW_SECONDS: u32 = 30 * 24 * 3_600;
/// Skip distribution if the snapshotted pool is below this — claim fees would
/// otherwise exceed the rewards. Rolls into the next epoch instead.
pub const MIN_DISTRIBUTION_LAMPORTS: u64 = 10_000_000; // 0.01 SOL
const MIN_EPOCH_SECONDS: u32 = 5;
const MAX_EPOCH_SECONDS: u32 = 30 * 24 * 3_600;
const MIN_CLAIM_WINDOW_SECONDS: u32 = 5;
const MAX_CLAIM_WINDOW_SECONDS: u32 = 365 * 24 * 3_600;

// ─── Helpers ────────────────────────────────────────────────────────────────
fn epoch_id_for(now: i64, epoch_start: i64, epoch_seconds: u32) -> u32 {
    let elapsed = (now - epoch_start).max(0);
    (elapsed / (epoch_seconds as i64)) as u32
}

fn epoch_window(epoch_id: u32, epoch_start: i64, epoch_seconds: u32) -> (i64, i64) {
    let start = epoch_start + (epoch_id as i64) * (epoch_seconds as i64);
    (start, start + (epoch_seconds as i64))
}

/// Pays a crank tip from a program-owned pool to the cranker. Pays at most
/// `amount`, and never drops the pool below its rent-exempt minimum. If the
/// pool can't afford it, pays nothing — the crank instruction still succeeds,
/// it just doesn't tip this round. This is what makes "crank works even when
/// unfunded" true: the bounty is an incentive, never a requirement.
fn pay_crank_bounty(pool: &AccountInfo, cranker: &AccountInfo, amount: u64) -> Result<()> {
    let rent = Rent::get()?.minimum_balance(pool.data_len());
    let available = pool.lamports().saturating_sub(rent);
    let pay = amount.min(available);
    if pay > 0 {
        **pool.try_borrow_mut_lamports()? -= pay;
        **cranker.try_borrow_mut_lamports()? += pay;
    }
    Ok(())
}

// ─── Program ────────────────────────────────────────────────────────────────
#[program]
pub mod fun_alarm {
    use super::*;

    /// One-time setup. `init` on Config means it can never run twice.
    pub fn initialize(
        ctx: Context<Initialize>,
        verification_pubkey: Pubkey,
        epoch_seconds: u32,
        claim_window_seconds: u32,
    ) -> Result<()> {
        require!(
            epoch_seconds >= MIN_EPOCH_SECONDS && epoch_seconds <= MAX_EPOCH_SECONDS,
            AlarmError::InvalidEpochLength
        );
        require!(
            claim_window_seconds >= MIN_CLAIM_WINDOW_SECONDS
                && claim_window_seconds <= MAX_CLAIM_WINDOW_SECONDS,
            AlarmError::InvalidClaimWindow
        );

        let now = Clock::get()?.unix_timestamp;

        let config = &mut ctx.accounts.config;
        config.authority = ctx.accounts.payer.key();
        config.verification_pubkey = verification_pubkey;
        config.wake_mint = ctx.accounts.wake_mint.key();
        config.bump = ctx.bumps.config;
        config.mint_bump = ctx.bumps.wake_mint;
        config.epoch_start_ts = now;
        config.epoch_seconds = epoch_seconds;
        config.claim_window_seconds = claim_window_seconds;

        let pool = &mut ctx.accounts.prize_pool;
        pool.bump = ctx.bumps.prize_pool;
        pool.total_collected = 0;
        // AUDIT FIX (M1): epochs must be closed strictly in order. This counter
        // tracks the next epoch_id `close_epoch` will accept.
        pool.next_epoch_to_close = 0;

        msg!(
            "Wakeup initialised. epoch_start_ts={}, epoch_seconds={}, claim_window_seconds={}",
            now,
            epoch_seconds,
            claim_window_seconds
        );
        Ok(())
    }

    /// User locks SOL in a personal escrow PDA, plus a flat service fee that
    /// goes to the prize pool.
    pub fn deposit_wager(
        ctx: Context<DepositWager>,
        alarm_time: i64,
        challenge_hash: [u8; 32],
        wager_lamports: u64,
        window_seconds: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        require!(wager_lamports >= MIN_WAGER_LAMPORTS, AlarmError::WagerTooSmall);
        require!(alarm_time > now, AlarmError::AlarmInPast);
        require!(
            alarm_time <= now + MAX_ALARM_DISTANCE,
            AlarmError::AlarmTooFar
        );

        let window = if window_seconds <= 0 {
            FIVE_MINS
        } else {
            window_seconds.clamp(5, FIVE_MINS)
        };

        let escrow = &mut ctx.accounts.alarm_escrow;
        escrow.user = ctx.accounts.user.key();
        escrow.wager_lamports = wager_lamports;
        escrow.alarm_time = alarm_time;
        escrow.challenge_hash = challenge_hash;
        escrow.expiry = alarm_time + window;
        escrow.claimed = false;
        escrow.bump = ctx.bumps.alarm_escrow;

        // Transfer the wager: user → escrow PDA.
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.user.to_account_info(),
                    to: ctx.accounts.alarm_escrow.to_account_info(),
                },
            ),
            wager_lamports,
        )?;

        // Transfer the flat service fee: user → prize pool.
        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.user.to_account_info(),
                    to: ctx.accounts.prize_pool.to_account_info(),
                },
            ),
            DEPOSIT_FEE_LAMPORTS,
        )?;

        let stats = &mut ctx.accounts.user_stats;
        if stats.user == Pubkey::default() {
            stats.user = ctx.accounts.user.key();
            stats.bump = ctx.bumps.user_stats;
        } else {
            require!(stats.user == ctx.accounts.user.key(), AlarmError::WrongUser);
        }
        stats.total_wagered = stats.total_wagered.saturating_add(wager_lamports);

        emit!(AlarmSet {
            user: ctx.accounts.user.key(),
            alarm_time,
            wager_lamports,
            challenge_hash,
        });
        Ok(())
    }

    /// Cancel an alarm BEFORE it fires. 90% of the wager (+ rent) is refunded
    /// to the user; 10% is forfeited to the prize pool as a soft penalty.
    /// Cannot be called once `alarm_time` has passed.
    pub fn cancel_alarm(ctx: Context<CancelAlarm>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        require!(!ctx.accounts.alarm_escrow.claimed, AlarmError::AlreadyClaimed);
        require!(
            now < ctx.accounts.alarm_escrow.alarm_time,
            AlarmError::AlarmAlreadyFired
        );

        let wager = ctx.accounts.alarm_escrow.wager_lamports;
        let penalty = wager
            .checked_mul(CANCEL_PENALTY_NUMERATOR)
            .ok_or(AlarmError::Overflow)?
            / CANCEL_PENALTY_DENOMINATOR;

        // Move the 10% penalty escrow → prize_pool. The remaining 90% + rent
        // is sent to the user by Anchor's `close = user` after the handler.
        let escrow_info = ctx.accounts.alarm_escrow.to_account_info();
        let pool_info = ctx.accounts.prize_pool.to_account_info();
        **escrow_info.try_borrow_mut_lamports()? -= penalty;
        **pool_info.try_borrow_mut_lamports()? += penalty;

        ctx.accounts.prize_pool.total_collected = ctx
            .accounts
            .prize_pool
            .total_collected
            .saturating_add(penalty);

        emit!(AlarmCancelled {
            user: ctx.accounts.user.key(),
            refunded: wager.saturating_sub(penalty),
            penalty,
        });
        Ok(())
    }

    /// Called after the user completes the wake challenge. Mints a FLAT WAKE
    /// reward and records per-epoch accounting.
    ///
    /// C-1: the `ClaimReward` context requires `verification_authority` (the
    /// backend attestation key) to co-sign. The on-chain program cannot see
    /// the photo, so it trusts the backend's signature that the challenge was
    /// genuinely completed — the user's signature alone is not sufficient.
    ///
    /// `epoch_id` is passed by the client for the PDA seeds and then verified
    /// against the live Clock-computed epoch — a user can't backdate WAKE.
    pub fn claim_reward(ctx: Context<ClaimReward>, epoch_id: u32) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        require!(!ctx.accounts.alarm_escrow.claimed, AlarmError::AlreadyClaimed);
        // C-1: the alarm must have actually fired — no claiming a future alarm.
        require!(
            now >= ctx.accounts.alarm_escrow.alarm_time,
            AlarmError::AlarmNotFired
        );
        require!(
            now <= ctx.accounts.alarm_escrow.expiry,
            AlarmError::WindowExpired
        );

        // M-1: mark the escrow consumed. `close = user` also deletes it, but
        // the explicit flag preserves the one-shot guarantee independently.
        ctx.accounts.alarm_escrow.claimed = true;

        let live_epoch = epoch_id_for(
            now,
            ctx.accounts.config.epoch_start_ts,
            ctx.accounts.config.epoch_seconds,
        );
        require!(epoch_id == live_epoch, AlarmError::WrongEpoch);

        // Mint the flat WAKE reward.
        let config_bump = ctx.accounts.config.bump;
        let config_seeds: &[&[&[u8]]] = &[&[b"config", &[config_bump]]];
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.wake_mint.to_account_info(),
                    to: ctx.accounts.user_wake_ata.to_account_info(),
                    authority: ctx.accounts.config.to_account_info(),
                },
                config_seeds,
            ),
            WAKE_PER_WAKE,
        )?;

        // Per-epoch accounting.
        let epoch = &mut ctx.accounts.epoch;
        if epoch.epoch_id == 0 && epoch.start_ts == 0 {
            let (start, end) = epoch_window(
                epoch_id,
                ctx.accounts.config.epoch_start_ts,
                ctx.accounts.config.epoch_seconds,
            );
            epoch.epoch_id = epoch_id;
            epoch.start_ts = start;
            epoch.end_ts = end;
            epoch.bump = ctx.bumps.epoch;
        }
        epoch.total_wake_earned = epoch.total_wake_earned.saturating_add(WAKE_PER_WAKE);

        let user_epoch = &mut ctx.accounts.user_epoch_claim;
        if user_epoch.user == Pubkey::default() {
            user_epoch.user = ctx.accounts.user.key();
            user_epoch.epoch_id = epoch_id;
            user_epoch.bump = ctx.bumps.user_epoch_claim;
        }
        user_epoch.wake_earned = user_epoch.wake_earned.saturating_add(WAKE_PER_WAKE);

        let stats = &mut ctx.accounts.user_stats;
        stats.streak = stats.streak.saturating_add(1);
        stats.total_wakes = stats.total_wakes.saturating_add(1);

        emit!(AlarmClaimed {
            user: ctx.accounts.user.key(),
            wake_earned: WAKE_PER_WAKE,
            streak: stats.streak,
            epoch_id,
        });
        Ok(())
    }

    /// Crankable by anyone once a window has expired. Wager + escrow rent goes
    /// to the prize pool; the cranker receives a small bounty from the pool.
    pub fn expire_alarm(ctx: Context<ExpireAlarm>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;

        require!(!ctx.accounts.alarm_escrow.claimed, AlarmError::AlreadyClaimed);
        require!(
            now > ctx.accounts.alarm_escrow.expiry,
            AlarmError::WindowNotExpired
        );
        require!(
            ctx.accounts.user_stats.user == ctx.accounts.alarm_escrow.user,
            AlarmError::WrongUser
        );

        let wager_lost = ctx.accounts.alarm_escrow.wager_lamports;
        let user = ctx.accounts.alarm_escrow.user;

        ctx.accounts.user_stats.streak = 0;
        ctx.accounts.prize_pool.total_collected = ctx
            .accounts
            .prize_pool
            .total_collected
            .saturating_add(wager_lost);

        // Pay the cranker. The expiring alarm's own deposit fee already seeded
        // the pool with > the bounty, so this is always affordable.
        pay_crank_bounty(
            &ctx.accounts.prize_pool.to_account_info(),
            &ctx.accounts.crank.to_account_info(),
            CRANK_BOUNTY_LAMPORTS,
        )?;

        emit!(AlarmExpired { user, wager_lost });
        Ok(())
    }

    // ─── Distribution ───────────────────────────────────────────────────────

    /// Closes an epoch and snapshots the prize pool into a distribution pool.
    ///
    /// AUDIT FIX (M1): epochs must be closed strictly in order. `epoch_id` must
    /// equal `prize_pool.next_epoch_to_close`, which is incremented on success.
    /// Without this, closing epochs out of order would let one epoch grab the
    /// whole pool and starve another.
    pub fn close_epoch(ctx: Context<CloseEpoch>, epoch_id: u32) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let epoch_start_ts = ctx.accounts.config.epoch_start_ts;
        let epoch_seconds = ctx.accounts.config.epoch_seconds;
        let claim_window_seconds = ctx.accounts.config.claim_window_seconds;
        let (epoch_start, epoch_end) = epoch_window(epoch_id, epoch_start_ts, epoch_seconds);

        // M1: enforce strictly-sequential closing.
        require!(
            epoch_id == ctx.accounts.prize_pool.next_epoch_to_close,
            AlarmError::EpochOutOfOrder
        );

        let epoch = &mut ctx.accounts.epoch;
        if epoch.epoch_id == 0 && epoch.start_ts == 0 {
            epoch.epoch_id = epoch_id;
            epoch.start_ts = epoch_start;
            epoch.end_ts = epoch_end;
            epoch.bump = ctx.bumps.epoch;
        }

        require!(!epoch.closed, AlarmError::EpochAlreadyClosed);
        require!(now > epoch_end, AlarmError::EpochStillOpen);

        // Reimburse the cranker the distribution_pool rent they just paid via
        // `init`, plus a small tip. (sweep_epoch later returns that rent to the
        // prize pool, so the pool only fronts it for the claim window.)
        let dist_rent = Rent::get()?.minimum_balance(8 + DistributionPool::INIT_SPACE);
        pay_crank_bounty(
            &ctx.accounts.prize_pool.to_account_info(),
            &ctx.accounts.cranker.to_account_info(),
            dist_rent + CRANK_BOUNTY_LAMPORTS,
        )?;

        let prize_pool_info = ctx.accounts.prize_pool.to_account_info();
        let rent = Rent::get()?;
        let prize_pool_min_rent = rent.minimum_balance(prize_pool_info.data_len());
        let available = prize_pool_info.lamports().saturating_sub(prize_pool_min_rent);

        let should_distribute =
            available >= MIN_DISTRIBUTION_LAMPORTS && epoch.total_wake_earned > 0;

        if should_distribute {
            **prize_pool_info.try_borrow_mut_lamports()? -= available;
            **ctx
                .accounts
                .distribution_pool
                .to_account_info()
                .try_borrow_mut_lamports()? += available;
            epoch.pool_lamports = available;
        } else {
            epoch.pool_lamports = 0;
            msg!(
                "Epoch {} skipped — available {} lamports, total_wake_earned {}.",
                epoch_id,
                available,
                epoch.total_wake_earned
            );
        }

        epoch.closed = true;
        epoch.claim_deadline_ts = now + (claim_window_seconds as i64);

        let dist = &mut ctx.accounts.distribution_pool;
        dist.epoch_id = epoch_id;
        dist.bump = ctx.bumps.distribution_pool;

        // Advance the sequencing counter so the next epoch can be closed.
        ctx.accounts.prize_pool.next_epoch_to_close =
            epoch_id.checked_add(1).ok_or(AlarmError::Overflow)?;

        emit!(EpochClosed {
            epoch_id,
            pool_lamports: epoch.pool_lamports,
            total_wake_earned: epoch.total_wake_earned,
            claim_deadline_ts: epoch.claim_deadline_ts,
        });
        Ok(())
    }

    /// User claims their proportional share for a closed epoch.
    /// share = floor(user.wake_earned * pool_lamports / total_wake_earned)
    pub fn claim_distribution(ctx: Context<ClaimDistribution>, epoch_id: u32) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let epoch = &mut ctx.accounts.epoch;
        let user_epoch = &mut ctx.accounts.user_epoch_claim;

        require!(epoch.closed, AlarmError::EpochNotClosed);
        require!(now <= epoch.claim_deadline_ts, AlarmError::ClaimWindowExpired);
        require!(!user_epoch.claimed, AlarmError::AlreadyClaimed);
        require!(user_epoch.wake_earned > 0, AlarmError::NothingToClaim);
        require!(epoch.total_wake_earned > 0, AlarmError::NothingToClaim);
        require!(epoch.pool_lamports > 0, AlarmError::NothingToClaim);
        require!(epoch.epoch_id == epoch_id, AlarmError::WrongEpoch);
        require!(user_epoch.epoch_id == epoch_id, AlarmError::WrongEpoch);
        require!(
            user_epoch.user == ctx.accounts.user.key(),
            AlarmError::WrongUser
        );

        let share_u128 = (user_epoch.wake_earned as u128)
            .checked_mul(epoch.pool_lamports as u128)
            .ok_or(AlarmError::Overflow)?
            / (epoch.total_wake_earned as u128);
        let share = share_u128 as u64;
        require!(share > 0, AlarmError::NothingToClaim);

        let dist_info = ctx.accounts.distribution_pool.to_account_info();
        let dist_rent = Rent::get()?.minimum_balance(dist_info.data_len());
        let dist_available = dist_info.lamports().saturating_sub(dist_rent);
        let payable = share.min(dist_available);
        require!(payable > 0, AlarmError::InsufficientFunds);

        **dist_info.try_borrow_mut_lamports()? -= payable;
        **ctx
            .accounts
            .user
            .to_account_info()
            .try_borrow_mut_lamports()? += payable;

        user_epoch.claimed = true;
        epoch.amount_distributed = epoch.amount_distributed.saturating_add(payable);

        emit!(DistributionClaimed {
            user: ctx.accounts.user.key(),
            epoch_id,
            wake_earned: user_epoch.wake_earned,
            share_lamports: payable,
        });
        Ok(())
    }

    /// After the claim window, leftover distribution_pool funds roll back into
    /// the prize pool. Anyone can crank it; the cranker gets a small bounty.
    pub fn sweep_epoch(ctx: Context<SweepEpoch>, _epoch_id: u32) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(ctx.accounts.epoch.closed, AlarmError::EpochNotClosed);
        require!(
            now > ctx.accounts.epoch.claim_deadline_ts,
            AlarmError::ClaimWindowStillOpen
        );

        let swept = ctx.accounts.distribution_pool.to_account_info().lamports();

        // `close = prize_pool` on distribution_pool transfers its lamports to
        // the pool after the handler. Pay the cranker bounty here from the pool.
        pay_crank_bounty(
            &ctx.accounts.prize_pool.to_account_info(),
            &ctx.accounts.cranker.to_account_info(),
            CRANK_BOUNTY_LAMPORTS,
        )?;

        emit!(EpochSwept {
            epoch_id: _epoch_id,
            swept_lamports: swept,
        });
        Ok(())
    }

}

// ─── State ──────────────────────────────────────────────────────────────────

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub authority: Pubkey,
    pub verification_pubkey: Pubkey,
    pub wake_mint: Pubkey,
    pub bump: u8,
    pub mint_bump: u8,
    pub epoch_start_ts: i64,
    pub epoch_seconds: u32,
    pub claim_window_seconds: u32,
}

#[account]
#[derive(InitSpace)]
pub struct PrizePool {
    pub total_collected: u64,
    pub bump: u8,
    /// AUDIT FIX (M1): the next epoch_id `close_epoch` will accept. Forces
    /// epochs to be closed strictly in sequence.
    pub next_epoch_to_close: u32,
}

#[account]
#[derive(InitSpace)]
pub struct AlarmEscrow {
    pub user: Pubkey,
    pub wager_lamports: u64,
    pub alarm_time: i64,
    pub challenge_hash: [u8; 32],
    pub expiry: i64,
    pub claimed: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct UserStats {
    pub user: Pubkey,
    pub streak: u32,
    pub total_wakes: u32,
    pub total_wagered: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Epoch {
    pub epoch_id: u32,
    pub start_ts: i64,
    pub end_ts: i64,
    pub total_wake_earned: u64,
    pub pool_lamports: u64,
    pub amount_distributed: u64,
    pub closed: bool,
    pub claim_deadline_ts: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct DistributionPool {
    pub epoch_id: u32,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct UserEpochClaim {
    pub user: Pubkey,
    pub epoch_id: u32,
    pub wake_earned: u64,
    pub claimed: bool,
    pub bump: u8,
}

// ─── Instruction contexts ───────────────────────────────────────────────────

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = payer,
        space = 8 + Config::INIT_SPACE,
        seeds = [b"config"],
        bump,
    )]
    pub config: Account<'info, Config>,

    #[account(
        init_if_needed,
        payer = payer,
        seeds = [b"wake_mint"],
        bump,
        mint::decimals         = WAKE_DECIMALS,
        mint::authority        = config,
        mint::freeze_authority = config,
    )]
    pub wake_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = payer,
        space = 8 + PrizePool::INIT_SPACE,
        seeds = [b"prize_pool"],
        bump,
    )]
    pub prize_pool: Account<'info, PrizePool>,

    #[account(mut)]
    pub payer: Signer<'info>,

    /// H-1: restricts `initialize` to the program's upgrade authority, so a
    /// stranger cannot front-run deployment and seize `config.authority`.
    #[account(constraint = program.programdata_address()? == Some(program_data.key()))]
    pub program: Program<'info, crate::program::FunAlarm>,

    #[account(
        constraint = program_data.upgrade_authority_address == Some(payer.key())
            @ AlarmError::Unauthorized
    )]
    pub program_data: Account<'info, ProgramData>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct DepositWager<'info> {
    #[account(
        init,
        payer = user,
        space = 8 + AlarmEscrow::INIT_SPACE,
        seeds = [b"alarm", user.key().as_ref()],
        bump,
    )]
    pub alarm_escrow: Account<'info, AlarmEscrow>,

    #[account(
        init_if_needed,
        payer = user,
        space = 8 + UserStats::INIT_SPACE,
        seeds = [b"user", user.key().as_ref()],
        bump,
    )]
    pub user_stats: Account<'info, UserStats>,

    /// Receives the flat deposit fee.
    #[account(mut, seeds = [b"prize_pool"], bump = prize_pool.bump)]
    pub prize_pool: Account<'info, PrizePool>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CancelAlarm<'info> {
    #[account(
        mut,
        seeds   = [b"alarm", user.key().as_ref()],
        bump    = alarm_escrow.bump,
        has_one = user @ AlarmError::WrongUser,
        close   = user,
    )]
    pub alarm_escrow: Account<'info, AlarmEscrow>,

    #[account(mut, seeds = [b"prize_pool"], bump = prize_pool.bump)]
    pub prize_pool: Account<'info, PrizePool>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(epoch_id: u32)]
pub struct ClaimReward<'info> {
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,

    #[account(mut, seeds = [b"wake_mint"], bump = config.mint_bump)]
    pub wake_mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds   = [b"alarm", user.key().as_ref()],
        bump    = alarm_escrow.bump,
        has_one = user @ AlarmError::WrongUser,
        close   = user,
    )]
    pub alarm_escrow: Account<'info, AlarmEscrow>,

    #[account(
        mut,
        seeds   = [b"user", user.key().as_ref()],
        bump    = user_stats.bump,
        has_one = user @ AlarmError::WrongUser,
    )]
    pub user_stats: Account<'info, UserStats>,

    #[account(
        init_if_needed,
        payer = user,
        space = 8 + Epoch::INIT_SPACE,
        seeds = [b"epoch", epoch_id.to_le_bytes().as_ref()],
        bump,
    )]
    pub epoch: Account<'info, Epoch>,

    #[account(
        init_if_needed,
        payer = user,
        space = 8 + UserEpochClaim::INIT_SPACE,
        seeds = [b"user_epoch", user.key().as_ref(), epoch_id.to_le_bytes().as_ref()],
        bump,
    )]
    pub user_epoch_claim: Account<'info, UserEpochClaim>,

    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint      = wake_mint,
        associated_token::authority = user,
    )]
    pub user_wake_ata: Account<'info, TokenAccount>,

    #[account(mut)]
    pub user: Signer<'info>,

    /// C-1: backend attestation authority. The off-chain photo challenge is
    /// verified by the backend, which co-signs this instruction to vouch the
    /// wake-up was genuine. Pinned to `config.verification_pubkey` so the user
    /// alone cannot claim a reward.
    #[account(
        constraint = verification_authority.key() == config.verification_pubkey
            @ AlarmError::Unauthorized
    )]
    pub verification_authority: Signer<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct ExpireAlarm<'info> {
    #[account(
        mut,
        seeds = [b"alarm", alarm_escrow.user.as_ref()],
        bump  = alarm_escrow.bump,
        close = prize_pool,
    )]
    pub alarm_escrow: Account<'info, AlarmEscrow>,

    #[account(
        mut,
        seeds = [b"user", alarm_escrow.user.as_ref()],
        bump  = user_stats.bump,
        constraint = user_stats.user == alarm_escrow.user @ AlarmError::WrongUser,
    )]
    pub user_stats: Account<'info, UserStats>,

    #[account(mut, seeds = [b"prize_pool"], bump = prize_pool.bump)]
    pub prize_pool: Account<'info, PrizePool>,

    /// Anyone can crank — they're `mut` so they can receive the bounty.
    #[account(mut)]
    pub crank: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(epoch_id: u32)]
pub struct CloseEpoch<'info> {
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,

    #[account(
        init_if_needed,
        payer = cranker,
        space = 8 + Epoch::INIT_SPACE,
        seeds = [b"epoch", epoch_id.to_le_bytes().as_ref()],
        bump,
    )]
    pub epoch: Account<'info, Epoch>,

    #[account(
        init,
        payer = cranker,
        space = 8 + DistributionPool::INIT_SPACE,
        seeds = [b"distribution", epoch_id.to_le_bytes().as_ref()],
        bump,
    )]
    pub distribution_pool: Account<'info, DistributionPool>,

    #[account(mut, seeds = [b"prize_pool"], bump = prize_pool.bump)]
    pub prize_pool: Account<'info, PrizePool>,

    #[account(mut)]
    pub cranker: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(epoch_id: u32)]
pub struct ClaimDistribution<'info> {
    #[account(mut, seeds = [b"epoch", epoch_id.to_le_bytes().as_ref()], bump = epoch.bump)]
    pub epoch: Account<'info, Epoch>,

    #[account(
        mut,
        seeds = [b"distribution", epoch_id.to_le_bytes().as_ref()],
        bump  = distribution_pool.bump,
    )]
    pub distribution_pool: Account<'info, DistributionPool>,

    #[account(
        mut,
        seeds = [b"user_epoch", user.key().as_ref(), epoch_id.to_le_bytes().as_ref()],
        bump  = user_epoch_claim.bump,
        constraint = user_epoch_claim.user == user.key() @ AlarmError::WrongUser,
    )]
    pub user_epoch_claim: Account<'info, UserEpochClaim>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(epoch_id: u32)]
pub struct SweepEpoch<'info> {
    #[account(seeds = [b"epoch", epoch_id.to_le_bytes().as_ref()], bump = epoch.bump)]
    pub epoch: Account<'info, Epoch>,

    #[account(
        mut,
        seeds = [b"distribution", epoch_id.to_le_bytes().as_ref()],
        bump  = distribution_pool.bump,
        close = prize_pool,
    )]
    pub distribution_pool: Account<'info, DistributionPool>,

    #[account(mut, seeds = [b"prize_pool"], bump = prize_pool.bump)]
    pub prize_pool: Account<'info, PrizePool>,

    /// `mut` so the cranker can receive the bounty.
    #[account(mut)]
    pub cranker: Signer<'info>,

    pub system_program: Program<'info, System>,
}

// ─── Events ─────────────────────────────────────────────────────────────────

#[event]
pub struct AlarmSet {
    pub user: Pubkey,
    pub alarm_time: i64,
    pub wager_lamports: u64,
    pub challenge_hash: [u8; 32],
}

#[event]
pub struct AlarmCancelled {
    pub user: Pubkey,
    pub refunded: u64,
    pub penalty: u64,
}

#[event]
pub struct AlarmClaimed {
    pub user: Pubkey,
    pub wake_earned: u64,
    pub streak: u32,
    pub epoch_id: u32,
}

#[event]
pub struct AlarmExpired {
    pub user: Pubkey,
    pub wager_lost: u64,
}

#[event]
pub struct EpochClosed {
    pub epoch_id: u32,
    pub pool_lamports: u64,
    pub total_wake_earned: u64,
    pub claim_deadline_ts: i64,
}

#[event]
pub struct DistributionClaimed {
    pub user: Pubkey,
    pub epoch_id: u32,
    pub wake_earned: u64,
    pub share_lamports: u64,
}

#[event]
pub struct EpochSwept {
    pub epoch_id: u32,
    pub swept_lamports: u64,
}

// ─── Errors ─────────────────────────────────────────────────────────────────

#[error_code]
pub enum AlarmError {
    #[msg("Alarm time must be in the future")]
    AlarmInPast,
    #[msg("Alarm cannot be more than 24 hours in the future")]
    AlarmTooFar,
    #[msg("Minimum wager is 0.01 SOL (10_000_000 lamports)")]
    WagerTooSmall,
    #[msg("Reward already claimed")]
    AlreadyClaimed,
    #[msg("5-minute window has expired — SOL is forfeited")]
    WindowExpired,
    #[msg("5-minute window has not expired yet — alarm is still active")]
    WindowNotExpired,
    #[msg("Cannot cancel — the alarm has already fired")]
    AlarmAlreadyFired,
    #[msg("Account does not belong to the expected user")]
    WrongUser,
    #[msg("Only the program authority can call this instruction")]
    Unauthorized,
    #[msg("Insufficient prize pool balance (after reserving rent)")]
    InsufficientFunds,
    #[msg("Provided epoch_id does not match the current epoch from Clock")]
    WrongEpoch,
    #[msg("Epochs must be closed in order")]
    EpochOutOfOrder,
    #[msg("Epoch has already been closed")]
    EpochAlreadyClosed,
    #[msg("Epoch is still open — wait until end_ts has passed")]
    EpochStillOpen,
    #[msg("Epoch has not been closed yet — call close_epoch first")]
    EpochNotClosed,
    #[msg("Claim window for this epoch has expired")]
    ClaimWindowExpired,
    #[msg("Claim window is still open — cannot sweep yet")]
    ClaimWindowStillOpen,
    #[msg("No lamports available to claim for this user/epoch")]
    NothingToClaim,
    #[msg("Arithmetic overflow")]
    Overflow,
    #[msg("epoch_seconds out of allowed range")]
    InvalidEpochLength,
    #[msg("claim_window_seconds out of allowed range")]
    InvalidClaimWindow,
    #[msg("Alarm has not fired yet — cannot claim before alarm_time")]
    AlarmNotFired,
}
