// 字节工具和几种常用哈希。所有计算步骤都从这里取原语。
import { ripemd160 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { base58 } from '@scure/base';

export { bytesToHex as hex, concatBytes as concat, hexToBytes, utf8ToBytes as utf8 };

export const HARDENED = 0x80000000;

/** BIP-32 的 ser32：4 字节大端序。 */
export function ser32(i: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, i >>> 0, false);
  return out;
}

export function toBigInt(bytes: Uint8Array): bigint {
  return bytes.length ? BigInt('0x' + bytesToHex(bytes)) : 0n;
}

/** 大整数写成 32 字节大端序。 */
export function to32Bytes(n: bigint): Uint8Array {
  return hexToBytes(n.toString(16).padStart(64, '0'));
}

export function toBits(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(2).padStart(8, '0')).join('');
}

export function equal(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export const sha256d = (data: Uint8Array) => sha256(sha256(data));

/** 比特币的 HASH160 = RIPEMD-160(SHA-256(x))。 */
export const hash160 = (data: Uint8Array) => ripemd160(sha256(data));

/** Base58Check：载荷后接两次 SHA-256 的前 4 字节。 */
export function base58check(payload: Uint8Array) {
  const checksum = sha256d(payload).slice(0, 4);
  const full = concatBytes(payload, checksum);
  return { payload, checksum, full, encoded: base58.encode(full) };
}
