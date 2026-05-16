# Wakeup Mobile App

This package contains the Expo React Native app for Wakeup. It is optimized for Android and Solana Mobile devices.

## Responsibilities

- Account linking through Solana Mobile Wallet Adapter.
- Paid alarm setup and transaction signing.
- Free trial alarm flow.
- Native Android alarm scheduling and ringing handoff.
- Camera-based wake challenge verification.
- Claim flow for returning SOL commitments and receiving WAKE rewards.
- Local history for successful, missed, and practice alarms.

## Running Locally

Use an Expo development client. Expo Go is not sufficient because the app depends on Solana Mobile, TFLite, and native alarm functionality.

```sh
npm install
npx expo start --dev-client
```

## Environment

Set the attestation endpoint through an Expo public environment variable when using a real verifier:

```text
EXPO_PUBLIC_ATTEST_URL=https://your-attestation-service.example.com
```

Do not store private keys, mint authorities, or server keypairs in the mobile app.

## Important Files

```text
app/(tabs)/index.tsx      Alarm setup and active alarm states
app/verify.tsx            Camera verification and claim flow
app/(tabs)/history.tsx    Alarm history and summary
lib/anchor.ts             Anchor transaction builders
lib/alarm.ts              Alarm scheduling wrapper
lib/attest.ts             Claim attestation client
lib/storage.ts            Local alarm, account, settings, and history storage
modules/native-alarm/     Android native alarm module
```
