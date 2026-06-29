# fun_alarm attestation service

The trust anchor for audit finding **C-1**. The on-chain program cannot verify
the wake challenge itself, so `claim_reward` requires a second signature from a
`verification_pubkey` key. This service holds that key: it independently
re-solves the user's math challenge and, only if every answer checks out,
co-signs the user's `claim_reward` transaction.

Without this service running, **no one can claim a reward** — the program
rejects any `claim_reward` that lacks the verification signature.

## Setup

```bash
cd server
npm install
cp .env.example .env

# Create the verification keypair. Keep verification-key.json secret.
solana-keygen new -o verification-key.json

npm run dev          # or: npm run build && npm start
```

On startup the service prints its **verification pubkey** — pass that exact
value as `VERIFICATION_PUBKEY` when you run `program/scripts/initialize.ts`.

## Endpoint

`POST /attest`

```jsonc
// request
{
  "transaction": "<base64 user-signed tx>",
  "user": "<base58>",
  "challengeId": "math",
  "mathAttestation": {
    "solves": [
      { "problem": { "tier": "easy",   "expr": { /* AST */ }, "display": "8 + 9",     "answer": 17 }, "submittedAnswer": 17 },
      { "problem": { "tier": "medium", "expr": { /* AST */ }, "display": "8 + 4 × 2", "answer": 16 }, "submittedAnswer": 16 },
      { "problem": { "tier": "hard",   "expr": { /* AST */ }, "display": "(1 + 2) × 3", "answer": 9 }, "submittedAnswer": 9 }
    ]
  }
}
// response
{ "transaction": "<base64 fully-signed tx>" }
```

The client (`app/lib/attest.ts`) sends the wallet-signed `claim_reward`
transaction plus the math attestation; the service returns it with the
verification signature added, ready to broadcast.

## How verification works

`src/mathEvaluator.ts` re-evaluates every submitted problem from its structured
expression tree (never a string) and confirms:

- exactly `REQUIRED_STREAK` (3) solves, in the escalating tiers `easy, medium, hard`;
- each expression is structurally safe (non-negative integers, allowed ops, bounded);
- each problem is internally consistent (`evaluate(expr) === problem.answer`); and
- the user's `submittedAnswer` matches.

This is the verbatim counterpart of `app/lib/math/evaluator.ts` — **keep the two
in sync.** Because the verdict is recomputed here, the phone's self-reported
success is never trusted: a wrong answer simply won't recompute, so it can't be
forged.

## Hardening before production

- Serve over HTTPS; put it behind your API gateway.
- Rate-limit `/attest` per user.
- Store `verification-key.json` in a secret manager / KMS, not on disk.
- Consider anti-replay/anti-bot: have the server issue and sign the problems so
  they can't be pre-computed, and/or bind solves to a per-alarm nonce. (See the
  plan's Outstanding Questions.)
