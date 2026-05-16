import { Connection } from "@solana/web3.js";

export const RPC_URL = "https://api.devnet.solana.com";
export const connection = new Connection(RPC_URL, "confirmed");
