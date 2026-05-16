# Wakeup

Wakeup is a Solana Mobile alarm application for Android and Seeker devices. Users set an alarm, commit SOL, and must stop the alarm by photographing a randomly assigned household object. Successful verification returns the commitment and claims WAKE rewards. Missed alarms are later finalized by a crank and moved into a weekly reward pool.

The project is currently built for devnet and active product development.

## Repository Structure

```text
app/        Expo React Native app for Android and Solana Mobile
program/    Anchor smart contract and crank scripts
server/     Verification attestation service
branding/   App icon and launch asset generation
demo/       Lightweight browser demo
```

## Core Architecture

```text
Mobile app
  - alarm setup, account linking, camera verification, history
  - Mobile Wallet Adapter for user signatures
  - on-device object classification
  - native Android alarm module for reliable ringing behavior

Anchor program
  - locks SOL commitments in escrow accounts
  - returns commitments on successful claims
  - mints WAKE rewards
  - handles early cancellation and missed-alarm expiry
  - tracks weekly reward distribution

Attestation service
  - independently verifies wake-challenge photos
  - co-signs valid claim transactions with the verification authority
```

## User Signing Model

Users sign only when they intentionally move funds:

1. Set a paid alarm: signs `deposit_wager`.
2. End an alarm before it rings: signs `cancel_alarm`.
3. Stop the alarm successfully: signs `claim_reward`.

Users do not sign for missed alarm expiry, clearing a local missed alarm, wrong-photo attempts, or free trials.

## Development Setup

Install dependencies separately in each workspace:

```sh
cd app && npm install
cd ../program && npm install
cd ../server && npm install
```

Run the mobile app with an Expo dev client:

```sh
cd app
npx expo start --dev-client
```

Run the Anchor tests:

```sh
cd program
anchor test
```

Run the attestation service:

```sh
cd server
cp .env.example .env
npm run dev
```

Do not commit `.env` files, keypairs, generated Anchor targets, native build outputs, or local tool metadata.

## Current Production Notes

- The app is Android-only.
- The default chain is Solana devnet.
- A custom native Android alarm module is used for serious alarm-clock behavior.
- The attestation service must be deployed securely before any production use.
- Verification keys must be stored in a secret manager or KMS, not committed to the repository.
