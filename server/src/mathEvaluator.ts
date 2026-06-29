// Server-side math verifier — the trust anchor for the wake challenge.
//
// SECURITY (audit finding C-1): the on-chain program cannot do arithmetic over
// a user's challenge, so it trusts THIS verdict, carried by the verification-
// authority co-signature. The phone's claim of "I solved it" is NOT trusted —
// we recompute every submitted expression here from its structure.
//
// The evaluator logic below is a verbatim duplicate of app/lib/math/evaluator.ts.
// Keep the two copies in sync. Structured expressions (a tiny AST) — never
// strings — so client and server evaluate identically with zero ambiguity.

export type Operator = "+" | "-" | "×" | "÷";
export type MathTier = "easy" | "medium" | "hard";

export type NumExpr = { kind: "num"; value: number };
export type OpExpr = { kind: "op"; op: Operator; left: Expr; right: Expr };
export type Expr = NumExpr | OpExpr;

export type MathProblem = {
  tier: MathTier;
  expr: Expr;
  display: string;
  answer: number;
};

export type MathSolve = {
  problem: MathProblem;
  submittedAnswer: number;
};

export type MathAttestation = {
  solves: MathSolve[];
};

/** The required difficulty sequence for one wake — must match the app. */
export const STREAK_TIERS: MathTier[] = ["easy", "medium", "hard"];
export const REQUIRED_STREAK = STREAK_TIERS.length;

const ALLOWED_OPS: ReadonlyArray<Operator> = ["+", "-", "×", "÷"];
const MAX_OPERAND = 999;
const MAX_RESULT = 200;
const MAX_DEPTH = 4;

export function evaluateExpr(expr: Expr): number {
  if (expr.kind === "num") return expr.value;
  const l = evaluateExpr(expr.left);
  const r = evaluateExpr(expr.right);
  switch (expr.op) {
    case "+":
      return l + r;
    case "-":
      return l - r;
    case "×":
      return l * r;
    case "÷":
      if (r === 0) throw new Error("division by zero");
      if (l % r !== 0) throw new Error("non-integer division");
      return l / r;
    default:
      throw new Error(`unknown operator: ${(expr as { op: string }).op}`);
  }
}

function isExprShape(value: unknown): value is Expr {
  if (!value || typeof value !== "object") return false;
  const e = value as { kind?: unknown };
  return e.kind === "num" || e.kind === "op";
}

/** Structural anti-forgery check: bounded, non-negative integers, allowed ops. */
export function isSafeExpr(expr: Expr, depth = 0): boolean {
  if (depth > MAX_DEPTH || !isExprShape(expr)) return false;
  if (expr.kind === "num") {
    return Number.isInteger(expr.value) && expr.value >= 0 && expr.value <= MAX_OPERAND;
  }
  if (expr.kind !== "op" || !ALLOWED_OPS.includes(expr.op)) return false;
  if (!isSafeExpr(expr.left, depth + 1) || !isSafeExpr(expr.right, depth + 1)) {
    return false;
  }
  try {
    const value = evaluateExpr(expr);
    return Number.isInteger(value) && value >= 0 && value <= MAX_RESULT;
  } catch {
    return false;
  }
}

/**
 * Verify a math attestation: exactly `REQUIRED_STREAK` solves, in the expected
 * escalating tiers, each problem structurally safe, internally consistent, and
 * answered correctly by the user. Returns false on any deviation — never throws.
 */
export function verifyMathAttestation(attestation: unknown): boolean {
  if (!attestation || typeof attestation !== "object") return false;
  const solves = (attestation as { solves?: unknown }).solves;
  if (!Array.isArray(solves) || solves.length !== REQUIRED_STREAK) return false;

  for (let i = 0; i < solves.length; i++) {
    const solve = solves[i] as MathSolve | undefined;
    if (!solve || typeof solve !== "object") return false;
    const { problem, submittedAnswer } = solve;
    if (!problem || typeof submittedAnswer !== "number") return false;
    if (problem.tier !== STREAK_TIERS[i]) return false;
    if (!isSafeExpr(problem.expr)) return false;
    let actual: number;
    try {
      actual = evaluateExpr(problem.expr);
    } catch {
      return false;
    }
    // The problem must be internally consistent AND the user's answer correct.
    if (actual !== problem.answer) return false;
    if (actual !== submittedAnswer) return false;
  }
  return true;
}
