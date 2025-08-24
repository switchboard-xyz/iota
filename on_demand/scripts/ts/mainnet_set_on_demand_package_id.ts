import { IotaClient } from '@iota/iota-sdk/client';
import { IotaGraphQLClient } from '@iota/iota-sdk/graphql';
import { Ed25519Keypair } from '@iota/iota-sdk/keypairs/ed25519';
import { Transaction } from '@iota/iota-sdk/transactions';
import {
  fromBase64 as fromB64,
  IOTA_TYPE_ARG,
  toHex,
} from '@iota/iota-sdk/utils';
import {
  ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID,
  ON_DEMAND_MAINNET_STATE_OBJECT_ID,
  Queue,
  State,
  SwitchboardClient,
} from '@switchboard-xyz/iota-sdk';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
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

console.log('Initializing MAINNET Setup');
const chainID = await client.getChainIdentifier();

console.log(`Chain ID: ${chainID}`);

const stateAddress = ON_DEMAND_MAINNET_STATE_OBJECT_ID;
const state = new State(sb, stateAddress);
const stateData = await state.loadData();

console.log('State Data: ', stateData);

const queue = new Queue(sb, stateData.oracleQueue);
console.log('Queue Data: ', await queue.loadData());

// UPDATE THIS WHEN MAKING THE CHANGE
const switchboardAddress = ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID;

const adminCapAddress =
  '0xf0008943939a703e1568a0f6427402857ed183bea2b16856692dc58e9af68bbb';

const newSwitchboardAddress =
  '0x8650249db8ffcffe8eb08b0696a8cb71e325f2afb9abc646f45344077b073ba1';

const tx = new Transaction();
tx.moveCall({
  target: `${switchboardAddress}::set_package_id_action::run`,
  arguments: [
    tx.object(adminCapAddress),
    tx.object(stateAddress),
    tx.pure.id(newSwitchboardAddress),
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
