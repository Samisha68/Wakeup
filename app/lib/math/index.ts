// Math wake-challenge engine — public surface.
export type {
  Operator,
  MathTier,
  Expr,
  NumExpr,
  OpExpr,
  MathProblem,
  MathSolve,
  MathAttestation,
} from "./types";

export {
  evaluate,
  evaluateExpr,
  stringify,
  isSafeExpr,
  isValidProblem,
} from "./evaluator";

export {
  generateProblem,
  generateForPosition,
  tierForPosition,
  STREAK_TIERS,
  REQUIRED_STREAK,
} from "./generator";
