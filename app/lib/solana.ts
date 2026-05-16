import "./polyfills";
import {
  PublicKey,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import {
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { wakeMintPDA } from "./anchor";
import { connection } from "./rpc";

export const WAKE_DECIMALS = 2;

export async function fetchWakeBalance(userPubkey: PublicKey): Promise<number> {
  const ata = getAssociatedTokenAddressSync(wakeMintPDA()[0], userPubkey);
  try {
    const acc = await getAccount(connection, ata);
    return Number(acc.amount) / 10 ** WAKE_DECIMALS;
  } catch {
    return 0;
  }
}

export async function fetchSolBalance(userPubkey: PublicKey): Promise<number> {
  const lamports = await connection.getBalance(userPubkey);
  return lamports / LAMPORTS_PER_SOL;
}
