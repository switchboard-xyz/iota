import { OracleAccountData } from '@switchboard-xyz/on-demand';

export function filterNulls<T>(arr: (T | null | undefined)[]): T[] {
  return arr.filter((item): item is T => item != null);
}

export interface IotaOracle extends OracleAccountData {
  pubkey: any;
}
