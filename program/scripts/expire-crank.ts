import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { SystemProgram } from "@solana/web3.js";
import { FunAlarm } from "../target/types/fun_alarm";

const idl = require("../target/idl/fun_alarm.json");

const DEVNET_RPC_URL = process.env.RPC_URL ?? "https://api.devnet.solana.com";

function prizePoolPDA(programId: anchor.web3.PublicKey) {
  return anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("prize_pool")],
    programId
  );
}

function userStatsPDA(
  user: anchor.web3.PublicKey,
  programId: anchor.web3.PublicKey
) {
  return anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("user"), user.toBuffer()],
    programId
  );
}

async function main() {
  const baseProvider = anchor.AnchorProvider.env();
  const connection = new anchor.web3.Connection(DEVNET_RPC_URL, "confirmed");
  const provider = new anchor.AnchorProvider(
    connection,
    baseProvider.wallet,
    baseProvider.opts
  );

  anchor.setProvider(provider);

  const program = new Program<FunAlarm>(
    idl as FunAlarm,
    provider
  );

  const [prizePool] = prizePoolPDA(program.programId);
  const now = Math.floor(Date.now() / 1000);
  const escrows = await program.account.alarmEscrow.all();

  let expired = 0;
  let failed = 0;

  for (const { publicKey, account } of escrows) {
    if (account.claimed || account.expiry.toNumber() >= now) {
      continue;
    }

    const [userStats] = userStatsPDA(account.user, program.programId);

    try {
      const sig = await program.methods
        .expireAlarm()
        .accountsStrict({
          alarmEscrow: publicKey,
          userStats,
          prizePool,
          crank: provider.wallet.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      expired += 1;
      console.log(
        `expired ${publicKey.toBase58()} for ${account.user.toBase58()} -> ${sig}`
      );
    } catch (error: any) {
      failed += 1;
      console.error(
        `failed to expire ${publicKey.toBase58()}: ${String(error?.message ?? error)}`
      );
    }
  }

  console.log(`checked ${escrows.length} escrows, expired ${expired}, failed ${failed}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
