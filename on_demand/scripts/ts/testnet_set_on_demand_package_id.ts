// iota client upgrade --upgrade-capability 0x75c9afab64928bbb62039f0b4f4bb4437e5312557583c4f3d350affd705cb1ba
import { IotaClient } from '@iota/iota-sdk/client';
import { decodeIotaPrivateKey } from '@iota/iota-sdk/cryptography';
import { IotaGraphQLClient } from '@iota/iota-sdk/graphql';
import { Ed25519Keypair } from '@iota/iota-sdk/keypairs/ed25519';
import { Transaction } from '@iota/iota-sdk/transactions';
import {
  fromBase64 as fromB64,
  IOTA_TYPE_ARG,
  toHex,
} from '@iota/iota-sdk/utils';
import {
  ON_DEMAND_TESTNET_OBJECT_PACKAGE_ID,
  ON_DEMAND_TESTNET_STATE_OBJECT_ID,
  Queue,
  State,
  SwitchboardClient,
} from '@switchboard-xyz/iota-sdk';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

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

console.log(`User account ${userAddress} loaded.`);

console.log('Initializing TESTNET Setup');
const chainID = await client.getChainIdentifier();

console.log(`Chain ID: ${chainID}`);

const stateAddress = ON_DEMAND_TESTNET_STATE_OBJECT_ID;
const state = new State(sb, stateAddress);
const stateData = await state.loadData();

console.log('State Data: ', stateData);

const queue = new Queue(sb, stateData.oracleQueue);
console.log('Queue Data: ', await queue.loadData());

const switchboardAddress = ON_DEMAND_TESTNET_OBJECT_PACKAGE_ID;

const adminCapAddress =
  '0x94cbee78f233d427ca31c28b74526ebb21870927ef164be00aabe5a9c2d3a215';

const new_on_demand_package_id =
  '0xad9557529ba97ccf94a6a89d759fc8c8a6da5f0b98630c0fb53fe3b6d6a8e97a';

const tx = new Transaction();
tx.moveCall({
  target: `${switchboardAddress}::set_package_id_action::run`,
  arguments: [
    tx.object(adminCapAddress),
    tx.object(stateAddress),
    tx.pure.id(new_on_demand_package_id),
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

console.log('On Demand Set Package ID Response: ', res);
