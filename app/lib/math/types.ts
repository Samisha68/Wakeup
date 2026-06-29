// Math wake-challenge — shared types.
//
// A problem is a tiny, fixed-shape expression tree (AST). We never build math
// from string concatenation and never evaluate strings — the structure IS the
// source of truth, so the app and the server can evaluate it identically with
// zero parsing ambiguity. The `display` string is for rendering only.

export type Operator = "+" | "-" | "×" | "÷";

export type MathTier = "easy" | "medium" | "hard";

/** A literal non-negative integer. */
export type NumExpr = { kind: "num"; value: number };

/** A binary operation over two sub-expressions. */
export type OpExpr = { kind: "op"; op: Operator; left: Expr; right: Expr };

export type Expr = NumExpr | OpExpr;

export type MathProblem = {
  tier: MathTier;
  /** The expression tree — precedence is encoded by structure, not by parsing. */
  expr: Expr;
  /** Human-readable rendering (e.g. "8 + 4 × 2"). Never parsed back. */
  display: string;
  /** The correct answer, computed by the evaluator at generation time. */
  answer: number;
};

/** One solved problem submitted for attestation. */
export type MathSolve = {
  problem: MathProblem;
  submittedAnswer: number;
};

/** The full attestation payload sent in place of the old photo. */
export type MathAttestation = {
  solves: MathSolve[];
};
