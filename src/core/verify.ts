// 用独立的开源库再算一遍，和逐步计算的结果对照。
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { createBase58check } from '@scure/base';
import { HDKey } from '@scure/bip32';
import { mnemonicToSeedSync } from '@scure/bip39';
import * as btc from '@scure/btc-signer';
import { HDKey as EdHDKey } from 'micro-key-producer/slip10.js';
import type { BtcType } from './address';
import { concat, equal } from './bytes';

export const seedMatches = (mnemonic: string, passphrase: string, seed: Uint8Array) =>
  equal(mnemonicToSeedSync(mnemonic, passphrase), seed);

export const secpKeyMatches = (seed: Uint8Array, path: string, privateKey: Uint8Array) =>
  equal(HDKey.fromMasterSeed(seed).derive(path).privateKey!, privateKey);

export const edKeyMatches = (seed: Uint8Array, path: string, privateKey: Uint8Array) =>
  equal(EdHDKey.fromMasterSeed(seed).derive(path).privateKey, privateKey);

export function btcAddressMatches(type: BtcType, compressedPub: Uint8Array, address: string): boolean {
  const lib = {
    p2pkh: () => btc.p2pkh(compressedPub),
    'p2sh-p2wpkh': () => btc.p2sh(btc.p2wpkh(compressedPub)),
    p2wpkh: () => btc.p2wpkh(compressedPub),
    p2tr: () => btc.p2tr(compressedPub.slice(1)),
  }[type]();
  return lib.address === address;
}

const tronBase58check = createBase58check(sha256);

/** 从私钥重新算公钥，再用 @scure/base 的 Base58Check 编码，不经过逐步计算用的代码。 */
export function trxAddressMatches(privateKey: Uint8Array, address: string): boolean {
  const xy = secp256k1.getPublicKey(privateKey, false).slice(1);
  return tronBase58check.encode(concat(Uint8Array.of(0x41), keccak_256(xy).slice(12))) === address;
}
