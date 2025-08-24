// iota client upgrade --upgrade-capability 0xda0d1de2ce8afde226f66b1963c3f6afc929ab49eaeed951c723a481499e31e9
import { IotaClient } from '@iota/iota-sdk/client';
import { Transaction } from '@iota/iota-sdk/transactions';
import { Ed25519Keypair } from '@iota/iota-sdk/keypairs/ed25519';
import { fromBase64 as fromB64, toHex, fromHex } from '@iota/iota-sdk/utils';
import {
  Oracle,
  Queue,
  State,
  Aggregator,
  ON_DEMAND_MAINNET_STATE_OBJECT_ID,
  SwitchboardClient,
  ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID,
} from '@switchboard-xyz/iota-sdk';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { IotaGraphQLClient } from '@iota/iota-sdk/graphql';
import {
  getDefaultGuardianQueue,
  Oracle as SolanaOracle,
} from '@switchboard-xyz/on-demand';
import { decodeIotaPrivateKey } from '@iota/iota-sdk/cryptography';

const MAINNET_IOTA_RPC = 'https://api.mainnet.iota.cafe:443';
const client = new IotaClient({
  url: MAINNET_IOTA_RPC,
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

console.log(`User account ${userAddress} loaded.`);

console.log('Initializing MAINNET Guardian Queue Setup');
const chainID = await client.getChainIdentifier();

console.log(`Chain ID: ${chainID}`);

const state = new State(sb, ON_DEMAND_MAINNET_STATE_OBJECT_ID);
const stateData = await state.loadData();

console.log('State Data: ', stateData);

const queue = new Queue(sb, stateData.guardianQueue);
console.log('Queue Data: ', await queue.loadData());

const switchboardObjectAddress = ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID;
const gql = new IotaGraphQLClient({
  url: 'https://api.mainnet.iota.cafe/graphql',
});

const allOracles = await queue.loadOracleData();
console.log('All Oracles: ', allOracles);

//================================================================================================
// Initialize Feed Flow
//================================================================================================

const aggregator = new Aggregator(
  sb,
  '0x0c9a07f75b227e167320781402ba6398a544574704a6f50ad62ccdba3bfbe1eb'
);

console.log('Aggregator Data: ', await aggregator.loadData());

let feedTx = new Transaction();

const iotaQueue = new Queue(sb, stateData.oracleQueue);
const iotaQueueData = await iotaQueue.loadData();

console.log('Iota Queue Data: ', iotaQueueData);

const response = await aggregator.fetchUpdateTx(feedTx, {
  crossbarUrl: 'http://localhost:8000',
  // crossbarUrl: "https://crossbar.switchboard.xyz",
});

console.log('Fetch Update Response: ', JSON.stringify(response, null, 2));

// send the transaction
// const feedResponse = await client.signAndExecuteTransaction({
// signer: keypair,
// transaction: feedTx,
// options: {
// showEffects: true,
// },
// });
//
// console.log("Feed response:", feedResponse);
