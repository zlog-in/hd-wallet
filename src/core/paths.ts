// 各条链的派生路径。每一级带上它在 BIP-44 里的角色，页面按角色解释。
import { BTC_PURPOSE, type BtcType } from './address';
import { HARDENED } from './bytes';

export type Role = 'purpose' | 'coin' | 'account' | 'change' | 'index';

export interface Level {
  role: Role;
  value: number;
  hardened: boolean;
  /** 实际参与计算的索引，硬化时加上 0x80000000。 */
  index: number;
}

const lv = (role: Role, value: number, hardened: boolean): Level => ({
  role,
  value,
  hardened,
  index: hardened ? value + HARDENED : value,
});

export const pathString = (levels: Level[]) =>
  'm' + levels.map((l) => `/${l.value}${l.hardened ? "'" : ''}`).join('');

export const btcPath = (type: BtcType, account: number, change: number, index: number) => [
  lv('purpose', BTC_PURPOSE[type], true),
  lv('coin', 0, true),
  lv('account', account, true),
  lv('change', change, false),
  lv('index', index, false),
];

/** ETH、TRON 这类账户模型的链没有找零，这一级固定为 0。 */
const accountModelPath = (coin: number) => (account: number, index: number) => [
  lv('purpose', 44, true),
  lv('coin', coin, true),
  lv('account', account, true),
  lv('change', 0, false),
  lv('index', index, false),
];

export const ethPath = accountModelPath(60);
export const trxPath = accountModelPath(195);

/** phantom：Phantom、Solflare、Backpack；trust：Trust Wallet、Ledger 原生。 */
export type SolPreset = 'phantom' | 'trust';
export const SOL_PRESETS: SolPreset[] = ['phantom', 'trust'];

export const solPath = (preset: SolPreset, account: number) =>
  preset === 'phantom'
    ? [lv('purpose', 44, true), lv('coin', 501, true), lv('account', account, true), lv('change', 0, true)]
    : [lv('purpose', 44, true), lv('coin', 501, true), lv('account', account, true)];
