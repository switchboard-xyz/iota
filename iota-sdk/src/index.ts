import { Oracle } from './oracle/index.js';
import type { QueueData } from './queue/index.js';
import { Queue } from './queue/index.js';
import { State } from './state/index.js';

import type {
  IotaObjectResponse,
  MoveStruct,
  MoveValue,
} from '@iota/iota-sdk/client';
import type { IotaClient } from '@iota/iota-sdk/client';
import TTLCache from '@isaacs/ttlcache';
import { BN } from '@switchboard-xyz/common';

export { Oracle, Queue, State };

export * from './aggregator/index.js';
export * from './oracle/index.js';
export * from './queue/index.js';
export * from './state/index.js';

export const ON_DEMAND_MAINNET_OBJECT_PACKAGE_ID =
  '0x8650249db8ffcffe8eb08b0696a8cb71e325f2afb9abc646f45344077b073ba1';
export const ON_DEMAND_MAINNET_STATE_OBJECT_ID =
  '0xa005e0c89d6f038db38af2b521cffb41e3a7f41154a4105c2bace920be64d22e';
export const ON_DEMAND_TESTNET_OBJECT_PACKAGE_ID =
  '0xad9557529ba97ccf94a6a89d759fc8c8a6da5f0b98630c0fb53fe3b6d6a8e97a';
export const ON_DEMAND_TESTNET_STATE_OBJECT_ID =
  '0xa10a4f562e44ba5c23171f131fdbc4f82dcf20a14db9a5776bdc72cd621a487b';

// ==============================================================================
// Caching for Fetch Update Ix

// 1 min cache for iota cache
export const iotaQueueCache = new TTLCache<string, QueueData>({
  ttl: 1000 * 60,
});

// ==============================================================================

export interface SwitchboardState {
  switchboardAddress: string;
  guardianQueueId: string;
  oracleQueueId: string;
  mainnet: boolean;
}

export interface CommonOptions {
  switchboardAddress?: string;
  guardianQueueId?: string;
  oracleQueueId?: string;
  chainId?: string;
}

export class SwitchboardClient {
  state: Promise<SwitchboardState | undefined>;

  constructor(readonly client: IotaClient) {
    this.state = getSwitchboardState(client);
  }

  /**
   * Fetch the current state of the Switchboard (on-demand package ID, guardian queue ID, oracle queue ID)
   * @param retries Number of retries to fetch the state
   */
  async fetchState(
    options?: CommonOptions,
    retries: number = 3
  ): Promise<SwitchboardState> {
    if (retries <= 0) {
      throw new Error(
        'Failed to fetch Switchboard state after multiple attempts'
      );
    }

    try {
      const state = await this.state;
      if (!state) {
        this.state = getSwitchboardState(this.client, options);
        return this.fetchState(options, retries - 1);
      }

      return {
        switchboardAddress:
          options?.switchboardAddress ?? state.switchboardAddress,
        guardianQueueId: options?.guardianQueueId ?? state.guardianQueueId,
        oracleQueueId: options?.oracleQueueId ?? state.oracleQueueId,
        mainnet: state.mainnet,
      };
    } catch (e: unknown) {
      console.error('Error fetching Switchboard state, retrying...', e);
      return this.fetchState(options, retries - 1);
    }
  }
}

// Helper function to get the Switchboard state
export async function getSwitchboardState(
  client: IotaClient,
  options?: CommonOptions
): Promise<SwitchboardState | undefined> {
  try {
    const chainId = options?.chainId ?? (await client.getChainIdentifier());
    const mainnet = chainId !== '2304aa97'; // Check if mainnet or testnet
    const data = await State.fetch(
      client,
      mainnet
        ? ON_DEMAND_MAINNET_STATE_OBJECT_ID
        : ON_DEMAND_TESTNET_STATE_OBJECT_ID
    );

    return {
      switchboardAddress: options?.switchboardAddress ?? data.onDemandPackageId,
      guardianQueueId: options?.guardianQueueId ?? data.guardianQueue,
      oracleQueueId: options?.oracleQueueId ?? data.oracleQueue,
      mainnet,
    };
  } catch (error) {
    console.error('Failed to retrieve Switchboard state:', error);
  }
}

export function getFieldsFromObject(
  response: IotaObjectResponse
): MoveObjectFields {
  // Check if 'data' and 'content' exist and are of the expected type
  if (
    response.data?.content &&
    response.data.content.dataType === 'moveObject' &&
    !Array.isArray(response.data.content.fields) &&
    !('type' in response.data.content.fields)
  ) {
    // Safely return 'fields' from 'content'
    return response.data.content.fields;
  }

  throw new Error('Invalid response data');
}

export class ObjectParsingHelper {
  public static asString(value: MoveValue): string {
    if (typeof value === 'string') {
      return value;
    }
    throw new Error('Invalid Move String');
  }

  public static asNumber(value: MoveValue): number {
    try {
      return parseInt(value as string);
    } catch {
      throw new Error('Invalid Move Number');
    }
  }

  public static asArray(value: MoveValue): MoveValue[] {
    if (Array.isArray(value)) {
      return value;
    }
    throw new Error('Invalid MoveValueArray');
  }

  public static asUint8Array(value: MoveValue): Uint8Array {
    if (Array.isArray(value) && value.every(v => typeof v === 'number')) {
      return new Uint8Array(value as number[]);
    }
    throw new Error('Invalid Move Uint8Array');
  }

  public static asId(value: MoveValue): string {
    if (typeof value === 'object' && 'id' in value) {
      const idWrapper = value as { id: string };
      return idWrapper.id;
    }
    throw new Error('Invalid Move Id');
  }

  public static asStruct(value: MoveValue): MoveStruct {
    if (typeof value === 'object' && !Array.isArray(value)) {
      return value as MoveStruct;
    }
    throw new Error('Invalid Move Struct');
  }

  // Parse switchboard move decimal into BN, whether or not nested in "fields"
  public static asBN(value: MoveValue): BN {
    if (typeof value !== 'object') {
      throw new Error('Invalid Move BN Input Type');
    }

    const target = 'fields' in value ? value.fields : value;

    if (typeof target === 'object' && 'value' in target && 'neg' in target) {
      return new BN(target.value.toString()).mul(
        target.neg ? new BN(-1) : new BN(1)
      );
    }

    throw new Error('Invalid Move BN');
  }
}

export type MoveObjectFields = {
  [key: string]: MoveValue;
};
