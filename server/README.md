# fun_alarm attestation service

The trust anchor for audit finding **C-1**. The on-chain program cannot look at
a photo, so `claim_reward` requires a second signature from a `verification_pubkey`
key. This service holds that key: it independently verifies the wake-challenge
photo and, only if genuine, co-signs the user's `claim_reward` transaction.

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
{ "transaction": "<base64 user-signed tx>", "user": "<base58>", "challengeId": "mug", "photo": "<base64 jpeg>" }
// response
{ "transaction": "<base64 fully-signed tx>" }
```

The client (`app/lib/attest.ts`) sends the wallet-signed `claim_reward`
transaction plus the photo; the service returns it with the verification
signature added, ready to broadcast.

## What you must still implement

`src/verifyChallenge.ts` is a **stub that fails closed**. It rejects every
request until you implement real verification (or set
`ATTEST_SKIP_PHOTO_CHECK=true` for local plumbing tests — never in production).

Implement it by either porting `app/lib/classifier.ts` (TFLite) to run
server-side, or calling a hosted vision API. The check must be something the
user cannot influence.

## Hardening before production

- Serve over HTTPS; put it behind your API gateway.
- Rate-limit `/attest` per user — it runs image classification.
- Store `verification-key.json` in a secret manager / KMS, not on disk.
