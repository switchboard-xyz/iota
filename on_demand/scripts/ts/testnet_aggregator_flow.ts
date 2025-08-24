// iota client upgrade --upgrade-capability 0x75c9afab64928bbb62039f0b4f4bb4437e5312557583c4f3d350affd705cb1ba
import { IotaClient } from '@iota/iota-sdk/client';
import { Transaction } from '@iota/iota-sdk/transactions';
import { Ed25519Keypair } from '@iota/iota-sdk/keypairs/ed25519';
import { fromBase64 as fromB64, toHex, fromHex } from '@iota/iota-sdk/utils';
import {
  Oracle,
  Queue,
  State,
  Aggregator,
  ON_DEMAND_TESTNET_STATE_OBJECT_ID,
  SwitchboardClient,
  ON_DEMAND_TESTNET_OBJECT_PACKAGE_ID,
} from '@switchboard-xyz/iota-sdk';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { IotaGraphQLClient } from '@iota/iota-sdk/graphql';
import { decodeIotaPrivateKey } from '@iota/iota-sdk/cryptography';

const TESTNET_IOTA_RPC = 'https://api.testnet.iota.cafe:443';
const client = new IotaClient({
  url: TESTNET_IOTA_RPC,
});
const sb = new SwitchboardClient(client);

let keypair: Ed25519Keypair | null = null;

try {
  // Read the keystore file (usually in JSON format)
  const keystorePath = path.join(
    os.homedir(),
    '.iota',
    'iota_config',
    'iota.keystore'
  );
  const keystore = JSON.parse(fs.readFileSync(keystorePath, 'utf-8'));
  const { secretKey } = decodeIotaPrivateKey(keystore.keys[0].key.value);
  keypair = Ed25519Keypair.fromSecretKey(secretKey); // Slice to remove the first byte if needed
} catch (error) {
  console.log('Error:', error);
}

if (!keypair) {
  throw new Error('Keypair not loaded');
}

//================================================================================================
// Initialization and Logging
//================================================================================================

// create new user
const userAddress = keypair.getPublicKey().toIotaAddress();

// console.log(`User account ${userAddress} loaded.`);

// console.log("Initializing TESTNET Guardian Queue Setup");
// const chainID = await client.getChainIdentifier();

// console.log(`Chain ID: ${chainID}`);

const state = new State(sb, ON_DEMAND_TESTNET_STATE_OBJECT_ID);
const stateData = await state.loadData();

console.log('State Data: ', stateData);

// const queue = new Queue(sb, stateData.guardianQueue);
// console.log("Queue Data: ", await queue.loadData());

// const switchboardObjectAddress = ON_DEMAND_TESTNET_OBJECT_PACKAGE_ID;
// const gql = new IotaGraphQLClient({
//   url: "https://api.testnet.iota.cafe/graphql",
// });

// const allOracles = await queue.loadOracleData();
// console.log("All Oracles: ", allOracles);

// //================================================================================================
// // Initialize Feed Flow
// //================================================================================================

// // try creating a feed
const feedName = 'BTC/USDT';

// // BTC USDT
const feedHash =
  '0xf03694b72f771b19cbeb21c579773a18221a3091206ec775f5e84eb0aca40943';
const minSampleSize = 1;
const maxStalenessSeconds = 60;
const maxVariance = 1e9;
const minResponses = 1;
let transaction = new Transaction();
await Aggregator.initTx(sb, transaction, {
  feedHash,
  name: feedName,
  authority: userAddress,
  minSampleSize,
  maxStalenessSeconds,
  maxVariance,
  minResponses,
  oracleQueueId: stateData.oracleQueue,
});
const res = await client.signAndExecuteTransaction({
  signer: keypair,
  transaction,
  options: {
    showEffects: true,
  },
});
let aggregatorId;
res.effects?.created?.forEach(c => {
  if (c.reference.objectId) {
    aggregatorId = c.reference.objectId;
  }
});

// console.log("Aggregator init response:", res);

if (!aggregatorId) {
  throw new Error('Failed to create aggregator');
}

const aggregator = new Aggregator(sb, aggregatorId);

// wait for the transaction to be confirmed
await client.waitForTransaction({
  digest: res.digest,
});

console.log('Aggregator Data: ', await aggregator.loadData());

let feedTx = new Transaction();

const iotaQueue = new Queue(sb, stateData.oracleQueue);
const iotaQueueData = await iotaQueue.loadData();

console.log('Iota Queue Data: ', iotaQueueData);

const response = await aggregator.fetchUpdateTx(feedTx);

response.responses.map((r: any) => {
  return (r.receipts = []);
});

console.log(response);

// send the transaction
const feedResponse = await client.signAndExecuteTransaction({
  signer: keypair,
  transaction: feedTx,
  options: {
    showEffects: true,
  },
});

console.log('Feed response:', feedResponse);
