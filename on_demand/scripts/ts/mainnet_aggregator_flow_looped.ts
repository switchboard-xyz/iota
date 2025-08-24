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
  FetchUpdateResponse,
} from '@switchboard-xyz/iota-sdk';

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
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
// Fetch Updates - looped
//================================================================================================

const aggregatorIds = [
  '0x8b8730df2806ff5ed076b51a048e0cf8c87300538ec21cd80f10ebc5cbc8b19e',
  '0x1be91ae8a4d306c06afba46c4a2aa8331cf1daea6b0c3dddb3f2b3f29009418e',
];

// keep a ratio of successful and failed updates
let successfulUpdates = 0;
let failedUpdates = 0;

const loop = async (aggregatorIds: string[]) => {
  while (true) {
    let oracleResponses: {
      responses: FetchUpdateResponse[];
      failures: string[];
    } = { responses: [], failures: [] };
    try {
      const feedTx = new Transaction();

      // fetch the updates
      oracleResponses = await Aggregator.fetchManyUpdateTx(
        sb,
        aggregatorIds,
        feedTx,
        {
          crossbarUrl: 'http://localhost:8080',
        }
      );

      // sign and execute the transaction
      const feedResponse = await client.signAndExecuteTransaction({
        signer: keypair,
        transaction: feedTx,
        options: {
          showEvents: true,
        },
      });

      // check for successful update events
      let successful = false;
      if (feedResponse.events) {
        feedResponse.events.forEach(event => {
          if (event.type.endsWith('AggregatorUpdated')) {
            const parsedJsonAny = event.parsedJson as any;
            console.log('Successful Update Event', parsedJsonAny);
            successful = true;
          }
        });
      }

      if (successful) {
        successfulUpdates++;
      } else {
        failedUpdates++;
      }
    } catch (err: any) {
      console.log('Error:', err);
      console.log('Failures:', oracleResponses.failures);
      console.log('Responses:', oracleResponses.responses);
      failedUpdates++;
    }

    console.log('Successful Updates:', successfulUpdates);
    console.log('Failed Updates:', failedUpdates);
    console.log('Ratio:', (successfulUpdates / failedUpdates).toFixed(4));

    await new Promise(resolve => setTimeout(resolve, 1));
  }
};

loop(aggregatorIds);
