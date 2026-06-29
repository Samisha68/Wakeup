import Mathlib.Algebra.BigOperators.Fin
import QEDGen.Solana.Account
import QEDGenMathlib.IndexedState

namespace FunAlarm

open QEDGen.Solana
open QEDGen.Solana.IndexedState

abbrev MIN_WAGER_LAMPORTS : Nat := 10000000
abbrev MAX_ALARM_DISTANCE : Nat := 86400
abbrev FIVE_MINS : Nat := 300
abbrev DEPOSIT_FEE_LAMPORTS : Nat := 40000
abbrev CANCEL_PENALTY_NUMERATOR : Nat := 10
abbrev CANCEL_PENALTY_DENOMINATOR : Nat := 100
abbrev WAKE_PER_WAKE : Nat := 100
abbrev MIN_EPOCH_SECONDS : Nat := 5
abbrev MAX_EPOCH_SECONDS : Nat := 2592000
abbrev MIN_CLAIM_WINDOW_SECONDS : Nat := 5
abbrev MAX_CLAIM_WINDOW_SECONDS : Nat := 31536000

abbrev AccountIdx : Type := Fin MAX_ALARM_DISTANCE

structure State where
  config_authority : Pubkey
  config_verification_pubkey : Pubkey
  escrow_user : Pubkey
  escrow_wager_lamports : Nat
  escrow_alarm_time : Int
  escrow_expiry : Int
  escrow_claimed : Nat
  pool_total_collected : Nat
  next_epoch_to_close : Nat
  streak : Nat
  total_wakes : Nat
  total_wagered : Nat
  epoch_total_wake_earned : Nat
  epoch_pool_lamports : Nat
  epoch_amount_distributed : Nat
  epoch_closed : Nat
  user_epoch_user : Pubkey
  user_epoch_wake_earned : Nat
  user_epoch_claimed : Nat
  deriving Repr, DecidableEq, BEq

instance : Inhabited State := ⟨{
  config_authority := default,
  config_verification_pubkey := default,
  escrow_user := default,
  escrow_wager_lamports := 0,
  escrow_alarm_time := 0,
  escrow_expiry := 0,
  escrow_claimed := 0,
  pool_total_collected := 0,
  next_epoch_to_close := 0,
  streak := 0,
  total_wakes := 0,
  total_wagered := 0,
  epoch_total_wake_earned := 0,
  epoch_pool_lamports := 0,
  epoch_amount_distributed := 0,
  epoch_closed := 0,
  user_epoch_user := default,
  user_epoch_wake_earned := 0,
  user_epoch_claimed := 0,
}⟩

structure State where

def initializeTransition (s : State) (signer : Pubkey) (verification_pubkey : Pubkey) (epoch_seconds : Nat) (claim_window_seconds : Nat) : Option State :=
  if (epoch_seconds ≥ 5) ∧ (epoch_seconds ≤ 2592000) ∧ (claim_window_seconds ≥ 5) ∧ (claim_window_seconds ≤ 31536000) then
    some { s with config_authority := s.payer, config_verification_pubkey := verification_pubkey, pool_total_collected := 0, next_epoch_to_close := 0 }
  else none

def deposit_wagerTransition (s : State) (signer : Pubkey) (now : Int) (alarm_time : Int) (challenge_hash : Pubkey) (wager_lamports : Nat) (window_seconds : Int) : Option State :=
  if (wager_lamports ≥ 10000000) ∧ (alarm_time > now) ∧ (alarm_time ≤ now + (((86400) : Int))) then
    some { s with escrow_user := s.user, escrow_wager_lamports := wager_lamports, escrow_alarm_time := alarm_time, escrow_expiry := s.alarm_time + 300, escrow_claimed := 0, pool_total_collected := s.pool_total_collected + s.DEPOSIT_FEE_LAMPORTS }
  else none

def cancel_alarmTransition (s : State) (signer : Pubkey) (now : Int) : Option State :=
  if (escrow_claimed = 0) ∧ (now < (((escrow_alarm_time) : Int))) then
    some s
  else none

def claim_rewardTransition (s : State) (signer : Pubkey) (now : Int) (epoch_id : Nat) : Option State :=
  if (escrow_claimed = 0) ∧ (now ≥ (((escrow_alarm_time) : Int))) ∧ (now ≤ (((escrow_expiry) : Int))) then
    some { s with escrow_claimed := 1, user_epoch_user := s.escrow_user }
  else none

def expire_alarmTransition (s : State) (signer : Pubkey) (now : Int) : Option State :=
  if (escrow_claimed = 0) ∧ (now > (((escrow_expiry) : Int))) then
    some { s with streak := 0 }
  else none

def close_epochTransition (s : State) (signer : Pubkey) (now : Int) (epoch_id : Nat) : Option State :=
  if (epoch_id = next_epoch_to_close) ∧ (epoch_closed = 0) then
    some { s with epoch_closed := 1, next_epoch_to_close := s.next_epoch_to_close + 1 }
  else none

def claim_distributionTransition (s : State) (signer : Pubkey) (now : Int) (epoch_id : Nat) : Option State :=
  if (epoch_closed = 1) ∧ (user_epoch_claimed = 0) ∧ (user_epoch_wake_earned > 0) ∧ (epoch_total_wake_earned > 0) ∧ (epoch_pool_lamports > 0) ∧ (share > 0) then
    some { s with user_epoch_claimed := 1 }
  else none

def sweep_epochTransition (s : State) (signer : Pubkey) (epoch_id : Nat) : Option State :=
  if (epoch_closed = 1) then
    some s
  else none

inductive Operation where
  | «initialize» (verification_pubkey : Pubkey) (epoch_seconds : Nat) (claim_window_seconds : Nat)
  | deposit_wager (now : Int) (alarm_time : Int) (challenge_hash : Pubkey) (wager_lamports : Nat) (window_seconds : Int)
  | cancel_alarm (now : Int)
  | claim_reward (now : Int) (epoch_id : Nat)
  | expire_alarm (now : Int)
  | close_epoch (now : Int) (epoch_id : Nat)
  | claim_distribution (now : Int) (epoch_id : Nat)
  | sweep_epoch (epoch_id : Nat)

def applyOp (s : State) (signer : Pubkey) : Operation → Option State
  | .«initialize» verification_pubkey epoch_seconds claim_window_seconds => «initialize»Transition s signer verification_pubkey epoch_seconds claim_window_seconds
  | .deposit_wager now alarm_time challenge_hash wager_lamports window_seconds => deposit_wagerTransition s signer now alarm_time challenge_hash wager_lamports window_seconds
  | .cancel_alarm now => cancel_alarmTransition s signer now
  | .claim_reward now epoch_id => claim_rewardTransition s signer now epoch_id
  | .expire_alarm now => expire_alarmTransition s signer now
  | .close_epoch now epoch_id => close_epochTransition s signer now epoch_id
  | .claim_distribution now epoch_id => claim_distributionTransition s signer now epoch_id
  | .sweep_epoch epoch_id => sweep_epochTransition s signer epoch_id

/-- Property: streak_le_wakes. -/
def streak_le_wakes (s : State) : Prop :=
  s.streak ≤ s.total_wakes

/-- Property: user_wake_le_epoch_wake. -/
def user_wake_le_epoch_wake (s : State) : Prop :=
  s.user_epoch_wake_earned ≤ s.epoch_total_wake_earned

end FunAlarm
