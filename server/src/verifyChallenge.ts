/**
 * Independent, server-side verification of the wake challenge.
 *
 * SECURITY — this is the trust anchor for audit finding C-1. The on-chain
 * program cannot verify the challenge itself, so it trusts THIS function's
 * verdict, carried by the verification-authority co-signature. The phone's
 * self-reported success is deliberately NOT trusted: the user controls the
 * phone and could fake it.
 *
 * The wake mechanic is a math challenge: the user must solve a streak of
 * escalating arithmetic problems. Here we re-solve every submitted problem
 * from its structure and confirm the user's answers — something the user
 * cannot forge, because a wrong answer simply won't recompute.
 */
import { verifyMathAttestation } from "./mathEvaluator";

export function verifyChallenge(
  mathAttestation: unknown,
  challengeId: string
): boolean {
  // challengeId is retained as an opaque deposit tag (it is hashed on-chain at
  // wager time) but is not part of the math verdict.
  void challengeId;
  return verifyMathAttestation(mathAttestation);
}
