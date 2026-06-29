// Math evaluator — the single source of truth for "what does this expression
// equal". Used by the generator (to stamp the answer), by the wake screen (to
// check the user's input), and — duplicated verbatim in server/src/mathEvaluator.ts
// — by the backend to independently re-verify a claim. Keep the two copies in sync.

import type { Expr, MathProblem, Operator } from "./types";

const ALLOWED_OPS: ReadonlyArray<Operator> = ["+", "-", "×", "÷"];

/** Standard arithmetic precedence (higher binds tighter). */
function precedence(op: Operator): number {
  return op === "×" || op === "÷" ? 2 : 1;
}

/**
 * Evaluate an expression tree with exact integer arithmetic.
 * Throws on divide-by-zero or non-integer division — these can never be
 * produced by the generator, so a throw means a malformed/forged expression.
 */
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

export function evaluate(problem: MathProblem): number {
  return evaluateExpr(problem.expr);
}

/**
 * Render an expression to a string with the *minimal* parentheses required for
 * the reading to be unambiguous. Display only — never parsed back.
 */
export function stringify(expr: Expr): string {
  if (expr.kind === "num") return String(expr.value);
  const left = wrapChild(expr.left, expr.op, "left");
  const right = wrapChild(expr.right, expr.op, "right");
  return `${left} ${expr.op} ${right}`;
}

function wrapChild(child: Expr, parentOp: Operator, side: "left" | "right"): string {
  const rendered = stringify(child);
  if (child.kind === "num") return rendered;
  const needsParens =
    precedence(child.op) < precedence(parentOp) ||
    // Equal precedence on the right of a non-associative op (− or ÷) must be
    // parenthesized to preserve meaning, e.g. 8 − (2 − 1) ≠ 8 − 2 − 1.
    (precedence(child.op) === precedence(parentOp) &&
      side === "right" &&
      (parentOp === "-" || parentOp === "÷"));
  return needsParens ? `(${rendered})` : rendered;
}

const MAX_OPERAND = 999;
const MAX_RESULT = 200;
const MAX_DEPTH = 4;

/**
 * Structural safety check used by BOTH the generator (post-check) and the
 * server (anti-forgery): every node must be a non-negative integer within
 * bounds, every operator allowed, every intermediate result a non-negative
 * integer, and the tree shallow. Returns false instead of throwing.
 */
export function isSafeExpr(expr: Expr, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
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

/** A problem is valid iff its expression is safe and its stamped answer is correct. */
export function isValidProblem(problem: MathProblem): boolean {
  if (!problem || !problem.expr) return false;
  if (!isSafeExpr(problem.expr)) return false;
  try {
    return evaluateExpr(problem.expr) === problem.answer;
  } catch {
    return false;
  }
}
