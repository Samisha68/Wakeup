// Safe, tiered math-problem generator.
//
// Every problem is built by rejection sampling: assemble a candidate tree for
// the tier, then keep it only if `isSafeExpr` passes (non-negative integer
// result + intermediates, allowed ops, in bounds). This guarantees the rules:
//   • integer answers only            • no negative answers (final or partial)
//   • no divide-by-zero               • no non-integer division
//   • no floats / powers / roots      • bounded difficulty
// Difficulty escalates with the streak: easy → medium → hard.

import type { Expr, MathProblem, MathTier, Operator } from "./types";
import { evaluateExpr, isSafeExpr, stringify } from "./evaluator";

/** Tiers used for one full wake (problem 1, 2, 3). */
export const STREAK_TIERS: MathTier[] = ["easy", "medium", "hard"];
export const REQUIRED_STREAK = STREAK_TIERS.length;

/** Tier for a given 0-based streak position (clamped to the hardest). */
export function tierForPosition(position: number): MathTier {
  return STREAK_TIERS[Math.min(position, STREAK_TIERS.length - 1)];
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function num(value: number): Expr {
  return { kind: "num", value };
}

function op(o: Operator, left: Expr, right: Expr): Expr {
  return { kind: "op", op: o, left, right };
}

// ─── Tier candidate builders ──────────────────────────────────────────────

/** easy: a single `+` or `−`, e.g. 8 + 9, 12 − 5. */
function easyCandidate(): Expr {
  const o = pick<Operator>(["+", "-"]);
  let a = randInt(1, 12);
  let b = randInt(1, 12);
  if (o === "-" && b > a) [a, b] = [b, a]; // keep result ≥ 0
  return op(o, num(a), num(b));
}

/** medium: two ops with one multiply (precedence matters), e.g. 8 + 4 × 2. */
function mediumCandidate(): Expr {
  const o = pick<Operator>(["+", "-"]);
  const b = randInt(2, 9);
  const c = randInt(2, 9);
  const prod = b * c;
  // For subtraction keep the left side ≥ the product so the result stays ≥ 0.
  const a = o === "+" ? randInt(2, 12) : randInt(prod, prod + 12);
  return op(o, num(a), op("×", num(b), num(c)));
}

/** hard: a meaningful parenthesized group or an exact division. */
function hardCandidate(): Expr {
  switch (randInt(0, 2)) {
    case 0: {
      // (a + b) × c — parentheses genuinely change precedence.
      const a = randInt(1, 9);
      const b = randInt(1, 9);
      const c = randInt(2, 5);
      return op("×", op("+", num(a), num(b)), num(c));
    }
    case 1: {
      // a ÷ b + c — exact division by construction.
      const b = randInt(2, 9);
      const q = randInt(1, 9);
      const c = randInt(1, 12);
      return op("+", op("÷", num(b * q), num(b)), num(c));
    }
    default: {
      // a ÷ b − c — exact division, result kept ≥ 0.
      const b = randInt(2, 9);
      const q = randInt(2, 9);
      const c = randInt(0, q);
      return op("-", op("÷", num(b * q), num(b)), num(c));
    }
  }
}

const TIER_BUILDERS: Record<MathTier, () => Expr> = {
  easy: easyCandidate,
  medium: mediumCandidate,
  hard: hardCandidate,
};

// Guaranteed-safe fallbacks if rejection sampling somehow exhausts its budget.
const TIER_FALLBACKS: Record<MathTier, () => Expr> = {
  easy: () => op("+", num(2), num(3)),
  medium: () => op("+", num(2), op("×", num(3), num(4))),
  hard: () => op("×", op("+", num(1), num(2)), num(3)),
};

const MAX_ATTEMPTS = 50;

/** Generate one safe problem at the given difficulty tier. */
export function generateProblem(tier: MathTier): MathProblem {
  const build = TIER_BUILDERS[tier];
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const expr = build();
    if (isSafeExpr(expr)) {
      return { tier, expr, display: stringify(expr), answer: evaluateExpr(expr) };
    }
  }
  const expr = TIER_FALLBACKS[tier]();
  return { tier, expr, display: stringify(expr), answer: evaluateExpr(expr) };
}

/** Generate the problem for a given 0-based streak position. */
export function generateForPosition(position: number): MathProblem {
  return generateProblem(tierForPosition(position));
}
