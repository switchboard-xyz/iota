import { IotaClient } from "@iota/iota-sdk/client";
import { Ed25519Keypair } from "@iota/iota-sdk/keypairs/ed25519";
import { Transaction } from "@iota/iota-sdk/transactions";
import { fromBase64 as fromB64 } from "@iota/iota-sdk/utils";
import { decodeIotaPrivateKey } from '@iota/iota-sdk/cryptography';

import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const MAINNET_IOTA_RPC = "https://api.mainnet.iota.cafe:443";
const client = new IotaClient({
  url: MAINNET_IOTA_RPC,
});
let keypair: Ed25519Keypair | null = null;

try {
  // Read the keystore file (usually in JSON format)
  const keystorePath = path.join(
    os.homedir(),
    ".iota",
    "iota_config",
    "iota.keystore"
  );
  const keystore = JSON.parse(fs.readFileSync(keystorePath, "utf-8"));
  const { secretKey } = decodeIotaPrivateKey(keystore.keys[0].key.value);
  keypair = Ed25519Keypair.fromSecretKey(secretKey); // Slice to remove the first byte if needed
} catch (error) {
  console.log("Error:", error);
}

if (!keypair) {
  throw new Error("Keypair not loaded");
}

//================================================================================================
// Initialization and Logging
//================================================================================================

// create new user
const userAddress = keypair.getPublicKey().toIotaAddress();

console.log(`User account ${userAddress} loaded.`);

const exampleAddress =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

const aggregatorAddress =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

const tx = new Transaction();

tx.moveCall({
  target: `${exampleAddress}::legacy::example_legacy`,
  arguments: [tx.object(aggregatorAddress)],
});

const res = await client.signAndExecuteTransaction({
  signer: keypair,
  transaction: tx,
  options: {
    showEffects: true,
    showObjectChanges: true,
  },
});

console.log("On Demand Legacy Move Example run response: ", res);
