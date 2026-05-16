import { LAMPORTS_PER_SOL } from "@solana/web3.js";

/**
 * Backwards-compat constant for places that still reference the old fixed
 * stake. New code should read `stakeUsd` from Settings and pass it to
 * `fetchStakeQuote(stakeUsd)`.
 */
export const FIXED_STAKE_USD = 10;

type CoinbaseRatesResponse = {
  data?: {
    rates?: Record<string, string>;
  };
};

export type StakeQuote = {
  stakeUsd: number;
  solUsd: number;
  stakeSol: number;
  stakeLamports: number;
};

export async function fetchSolUsdPrice(): Promise<number> {
  const response = await fetch("https://api.coinbase.com/v2/exchange-rates?currency=SOL");
  if (!response.ok) {
    throw new Error(`price lookup failed (${response.status})`);
  }

  const json = (await response.json()) as CoinbaseRatesResponse;
  const usd = Number(json.data?.rates?.USD);
  if (!Number.isFinite(usd) || usd <= 0) {
    throw new Error("invalid SOL/USD price");
  }

  return usd;
}

/**
 * Quotes a stake of `stakeUsd` USD worth of SOL at the current Coinbase rate.
 * Defaults to FIXED_STAKE_USD for callers that haven't migrated to the
 * variable-stake API.
 */
export async function fetchStakeQuote(stakeUsd: number = FIXED_STAKE_USD): Promise<StakeQuote> {
  const solUsd = await fetchSolUsdPrice();
  const stakeSol = stakeUsd / solUsd;
  const stakeLamports = Math.round(stakeSol * LAMPORTS_PER_SOL);

  return {
    stakeUsd,
    solUsd,
    stakeSol,
    stakeLamports,
  };
}

/** Legacy alias — kept so existing call sites don't break in this PR. */
export const fetchFixedStakeQuote = () => fetchStakeQuote(FIXED_STAKE_USD);
