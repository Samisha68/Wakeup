/-
Proofs.lean — user-owned preservation proofs.

`qedgen codegen` bootstraps this file once and never touches it again.
Spec.lean is regenerated; this file is durable. `qedgen check`
(and `qedgen reconcile`) flag orphan theorems (handler removed from
spec) and missing obligations (new `preserved_by` declared).
-/
import Spec

namespace FunAlarm

open QEDGen.Solana

-- Preservation obligations the spec expects.
-- Write each theorem against the signature generated in Spec.lean
-- (the handler's transition + the property predicate). Close with
-- tactics like `unfold`, `omega`, or `simp_all` as appropriate, or
-- `QEDGen.Solana.IndexedState.forall_update_pres` for per-account
-- invariants in Map-backed specs.
--
--   theorem streak_le_wakes_preserved_by_cancel_alarm
--   theorem streak_le_wakes_preserved_by_claim_distribution
--   theorem streak_le_wakes_preserved_by_claim_reward
--   theorem streak_le_wakes_preserved_by_close_epoch
--   theorem streak_le_wakes_preserved_by_deposit_wager
--   theorem streak_le_wakes_preserved_by_expire_alarm
--   theorem streak_le_wakes_preserved_by_initialize
--   theorem streak_le_wakes_preserved_by_sweep_epoch
--   theorem user_wake_le_epoch_wake_preserved_by_claim_distribution
--   theorem user_wake_le_epoch_wake_preserved_by_claim_reward

end FunAlarm
