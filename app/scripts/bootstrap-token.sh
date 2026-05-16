#!/usr/bin/env bash
# Bootstrap the WAKE devnet token + mint authority for Fun Alarm.
# Run once. Prints the values you paste into lib/solana.ts.
set -euo pipefail

cd "$(dirname "$0")/.."
KEY=mint-authority.json

solana config set --url devnet >/dev/null
if [[ ! -f "$KEY" ]]; then
  solana-keygen new -o "$KEY" --no-bip39-passphrase --force --silent
fi

PUB=$(solana-keygen pubkey "$KEY")
echo "→ Mint authority pubkey: $PUB"

# Need SOL on devnet to pay rent
echo "→ Requesting airdrop (2 SOL)..."
solana airdrop 2 "$PUB" --url devnet >/dev/null || true
sleep 4
solana balance "$PUB" --url devnet

# Create the SPL mint (decimals 2). The keypair becomes both fee-payer and mint authority.
echo "→ Creating WAKE mint..."
MINT_OUT=$(spl-token create-token --decimals 2 --fee-payer "$KEY" --mint-authority "$PUB" --url devnet)
MINT=$(echo "$MINT_OUT" | awk '/Creating token/ {print $3}')
echo "→ WAKE mint: $MINT"

echo
echo "==============================================================="
echo "Paste into lib/solana.ts:"
echo
echo "  WAKE_MINT  = \"$MINT\""
echo
echo "  MINT_AUTHORITY_SECRET = $(cat "$KEY")"
echo "==============================================================="
echo
echo "Keep $KEY out of git!"
