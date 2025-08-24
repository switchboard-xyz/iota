// iota client upgrade --upgrade-capability 0x75c9afab64928bbb62039f0b4f4bb4437e5312557583c4f3d350affd705cb1ba
import { IotaClient } from '@iota/iota-sdk/client';
import { Transaction } from '@iota/iota-sdk/transactions';
import { Ed25519Keypair } from '@iota/iota-sdk/keypairs/ed25519';
import { fromBase64 as fromB64, toHex, fromHex } from '@iota/iota-sdk/utils';
import {
  Oracle,
  Queue,
  State,
  ON_DEMAND_TESTNET_STATE_OBJECT_ID,
  SwitchboardClient,
  ON_DEMAND_TESTNET_OBJECT_PACKAGE_ID,
} from '@switchboard-xyz/iota-sdk';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { IotaGraphQLClient } from '@iota/iota-sdk/graphql';
import {
  getDefaultDevnetQueue,
  getDefaultQueue,
  Oracle as SolanaOracle,
} from '@switchboard-xyz/on-demand';
import { filterNulls, IotaOracle } from './shared';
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

console.log(`User account ${userAddress} loaded.`);

console.log('Initializing TESTNET Oracle Queue Setup');
const chainID = await client.getChainIdentifier();

console.log(`Chain ID: ${chainID}`);

const state = new State(sb, ON_DEMAND_TESTNET_STATE_OBJECT_ID);
const stateData = await state.loadData();

console.log('State Data: ', stateData);

const queue = new Queue(sb, stateData.oracleQueue);
console.log('Queue Data: ', await queue.loadData());

const switchboardObjectAddress = ON_DEMAND_TESTNET_OBJECT_PACKAGE_ID;
const gql = new IotaGraphQLClient({
  url: 'https://api.testnet.iota.cafe/graphql',
});

const allOracles = await queue.loadOracleData();
console.log('All Oracles: ', allOracles);

//================================================================================================
// Initialize Oracles
//================================================================================================

// Load all the oracles on the solana queue
const solanaQueue = await getDefaultDevnetQueue();
const solanaOracleKeys = await solanaQueue.fetchOracleKeys();
const solanaOracles = (await SolanaOracle.loadMany(
  solanaQueue.program,
  solanaOracleKeys
).then(oracles => {
  let filteredOracles = filterNulls(oracles);
  filteredOracles.forEach((o, i) => {
    (o as any).pubkey = solanaOracleKeys[i];
  });
  return filteredOracles;
})) as IotaOracle[];

// Initialize the oracles
console.log(
  'Initializing/Updating Solana Oracles, oracles:',
  solanaOracles.length
);

const oracleTx = new Transaction();

let oracleInits = 0;
let oracleUpdates = 0;

for (const oracle of solanaOracles) {
  if (allOracles.find(o => o.oracleKey === oracle.pubkey.toBase58())) {
    const o = allOracles.find(o => o.oracleKey === oracle.pubkey.toBase58());
    // console.log(o);
    if (o && o.secp256k1Key === toHex(oracle.enclave.secp256K1Signer)) {
      console.log('Oracle already initialized');
      continue;
    } else if (o) {
      console.log('Oracle found, updating', oracle.pubkey.toBase58());
      oracleUpdates++;
      queue.overrideOracleTx(oracleTx, {
        switchboardAddress: switchboardObjectAddress,
        oracleQueueId: stateData.oracleQueue,
        oracle: o.id, // iota oracle id
        secp256k1Key: toHex(oracle.enclave.secp256K1Signer),
        mrEnclave: toHex(oracle.enclave.mrEnclave),
        expirationTimeMs: Date.now() + 1000 * 60 * 60 * 24 * 365 * 5,
      });
    }
  } else {
    console.log('Oracle not found, initializing', oracle.pubkey.toBase58());
    oracleInits++;
    console.log(toHex(oracle.pubkey.toBuffer()));
    Oracle.initTx(sb, oracleTx, {
      oracleKey: toHex(oracle.pubkey.toBuffer()),
    });
  }
}

const senderClient = new IotaClient({
  url: TESTNET_IOTA_RPC,
});

if (oracleInits > 0 || oracleUpdates > 0) {
  const res = await senderClient.signAndExecuteTransaction({
    signer: keypair,
    transaction: oracleTx,
    options: {
      showEffects: true,
      showObjectChanges: true,
    },
  });
  console.log(res);
}

// load all oracles
const allOraclesAfter = await Oracle.loadAllOracles(
  gql,
  switchboardObjectAddress
);
console.log('All Oracles After: ', allOraclesAfter);
