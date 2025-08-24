// iota client upgrade --upgrade-capability 0x75c9afab64928bbb62039f0b4f4bb4437e5312557583c4f3d350affd705cb1ba
import { IotaClient } from '@iota/iota-sdk/client';
import { Transaction } from '@iota/iota-sdk/transactions';
import { Ed25519Keypair } from '@iota/iota-sdk/keypairs/ed25519';
import { fromBase64 as fromB64, toHex, fromHex } from '@iota/iota-sdk/utils';
import {
  Oracle,
  Queue,
  State,
  ON_DEMAND_MAINNET_STATE_OBJECT_ID,
  ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID,
  SwitchboardClient,
} from '@switchboard-xyz/iota-sdk';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { IotaGraphQLClient } from '@iota/iota-sdk/graphql';
import {
  getDefaultGuardianQueue,
  ON_DEMAND_MAINNET_GUARDIAN_QUEUE,
  ON_DEMAND_MAINNET_QUEUE,
  ON_DEMAND_DEVNET_QUEUE,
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

const adminCap =
  '0xf0008943939a703e1568a0f6427402857ed183bea2b16856692dc58e9af68bbb';

// create new user
const userAddress = keypair.getPublicKey().toIotaAddress();

console.log(`User account ${userAddress} loaded.`);

const guardianQueueInitTx = new Transaction();

// =================================================================================================
// Guardian Queue
// =================================================================================================

await Queue.initTx(sb, guardianQueueInitTx, {
  queueKey: ON_DEMAND_MAINNET_GUARDIAN_QUEUE.toBuffer().toString('hex'),
  authority: userAddress,
  name: 'Mainnet Guardian Queue',
  fee: 0,
  feeRecipient: userAddress,
  minAttestations: 3,
  oracleValidityLengthMs: 1000 * 60 * 60 * 24 * 365 * 5,
  isGuardianQueue: true,
  switchboardAddress: ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID,
});

// send the transaction
const guardianQueueTxResponse = await client.signAndExecuteTransaction({
  signer: keypair,
  transaction: guardianQueueInitTx,
  options: {
    showEffects: true,
  },
});

const guardianTxResponseResult = await client.waitForTransaction(
  guardianQueueTxResponse
);
console.log('guardianTxResponse', guardianTxResponseResult);

let guardianQueueId = '';
guardianQueueTxResponse.effects?.created?.forEach(c => {
  if (c.reference.objectId) {
    guardianQueueId = c.reference.objectId;
  }
});
console.log('Guardian Queue ID:', guardianQueueId);

if (!guardianQueueId) {
  throw new Error('Failed to create guardian queue');
}

// =================================================================================================
// Oracle Queue
// =================================================================================================

const queueInitTx = new Transaction();

await Queue.initTx(sb, queueInitTx, {
  queueKey: ON_DEMAND_MAINNET_QUEUE.toBuffer().toString('hex'),
  authority: userAddress,
  name: 'Mainnet Oracle Queue',
  fee: 0,
  feeRecipient: userAddress,
  minAttestations: 3,
  oracleValidityLengthMs: 1000 * 60 * 60 * 24 * 365 * 5,
  guardianQueueId,
  switchboardAddress: ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID,
});

// send the transaction
const queueTxResponse = await client.signAndExecuteTransaction({
  signer: keypair,
  transaction: queueInitTx,
  options: {
    showEffects: true,
  },
});

const queueTxResponseResult = await client.waitForTransaction(queueTxResponse);
console.log('queueTxResponseResult', queueTxResponseResult);

let queueId = '';
queueTxResponse.effects?.created?.forEach(c => {
  if (c.reference.objectId) {
    queueId = c.reference.objectId;
  }
});
console.log('Queue ID:', queueId);

if (!queueId) {
  throw new Error('Failed to create queue');
}

// =================================================================================================
// State Object Initialization
// =================================================================================================
const tx = new Transaction();
tx.moveCall({
  target: `${ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID}::set_package_id_action::run`,
  arguments: [
    tx.object(adminCap),
    tx.object(ON_DEMAND_MAINNET_STATE_OBJECT_ID),
    tx.pure.id(ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID),
  ],
});

tx.moveCall({
  target: `${ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID}::set_guardian_queue_id_action::run`,
  arguments: [
    tx.object(adminCap),
    tx.object(ON_DEMAND_MAINNET_STATE_OBJECT_ID),
    tx.pure.id(guardianQueueId),
  ],
});

tx.moveCall({
  target: `${ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID}::set_oracle_queue_id_action::run`,
  arguments: [
    tx.object(adminCap),
    tx.object(ON_DEMAND_MAINNET_STATE_OBJECT_ID),
    tx.pure.id(queueId),
  ],
});

const res = await client.signAndExecuteTransaction({
  signer: keypair,
  transaction: tx,
  options: {
    showEffects: true,
    showObjectChanges: true,
  },
});

console.log(res);
console.log('Successfully initialized state object');
