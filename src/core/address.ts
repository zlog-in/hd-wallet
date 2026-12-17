// 公钥 → 地址：BTC 四种地址类型、ETH（EIP-55）、SOL 和 TRON。
import { schnorr, secp256k1 } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { base58, bech32, bech32m } from '@scure/base';
import { base58check, concat, hash160, hex, toBigInt, utf8 } from './bytes';

export type BtcType = 'p2pkh' | 'p2sh-p2wpkh' | 'p2wpkh' | 'p2tr';
export const BTC_TYPES: BtcType[] = ['p2pkh', 'p2sh-p2wpkh', 'p2wpkh', 'p2tr'];
export const BTC_PURPOSE: Record<BtcType, number> = { p2pkh: 44, 'p2sh-p2wpkh': 49, p2wpkh: 84, p2tr: 86 };

export interface Hash160Step {
  input: Uint8Array;
  sha: Uint8Array;
  hash: Uint8Array;
}

const hash160Step = (input: Uint8Array): Hash160Step => ({ input, sha: sha256(input), hash: hash160(input) });

export interface Base58CheckStep {
  version: number;
  payload: Uint8Array;
  checksum: Uint8Array;
  full: Uint8Array;
  address: string;
}

function base58checkStep(version: number, payload: Uint8Array): Base58CheckStep {
  const r = base58check(concat(Uint8Array.of(version), payload));
  return { version, payload, checksum: r.checksum, full: r.full, address: r.encoded };
}

export interface Bech32Step {
  variant: 'bech32' | 'bech32m';
  hrp: string;
  version: number;
  program: Uint8Array;
  /** 程序按 5 位重新分组后的值。 */
  words: number[];
  address: string;
}

function segwitStep(version: number, program: Uint8Array): Bech32Step {
  const variant = version === 0 ? 'bech32' : 'bech32m';
  const codec = version === 0 ? bech32 : bech32m;
  const words = codec.toWords(program);
  return { variant, hrp: 'bc', version, program, words, address: codec.encode('bc', [version, ...words]) };
}

export interface TweakStep {
  /** 内部公钥 P 的 x 坐标（y 取偶数）。 */
  internal: Uint8Array;
  tweak: Uint8Array;
  /** 输出公钥 Q = P + t·G 的 x 坐标。 */
  output: Uint8Array;
}

export type BtcAddress =
  | { type: 'p2pkh'; h160: Hash160Step; b58: Base58CheckStep; address: string }
  | { type: 'p2sh-p2wpkh'; h160: Hash160Step; redeemScript: Uint8Array; scriptHash: Hash160Step; b58: Base58CheckStep; address: string }
  | { type: 'p2wpkh'; h160: Hash160Step; segwit: Bech32Step; address: string }
  | { type: 'p2tr'; tweak: TweakStep; segwit: Bech32Step; address: string };

export function btcAddress(type: BtcType, compressedPub: Uint8Array): BtcAddress {
  switch (type) {
    case 'p2pkh': {
      const h160 = hash160Step(compressedPub);
      const b58 = base58checkStep(0x00, h160.hash);
      return { type, h160, b58, address: b58.address };
    }
    case 'p2sh-p2wpkh': {
      const h160 = hash160Step(compressedPub);
      const redeemScript = concat(Uint8Array.of(0x00, 0x14), h160.hash);
      const scriptHash = hash160Step(redeemScript);
      const b58 = base58checkStep(0x05, scriptHash.hash);
      return { type, h160, redeemScript, scriptHash, b58, address: b58.address };
    }
    case 'p2wpkh': {
      const h160 = hash160Step(compressedPub);
      const segwit = segwitStep(0, h160.hash);
      return { type, h160, segwit, address: segwit.address };
    }
    case 'p2tr': {
      const internal = compressedPub.slice(1);
      const P = schnorr.utils.lift_x(toBigInt(internal));
      const tweak = schnorr.utils.taggedHash('TapTweak', internal);
      const Q = P.add(secp256k1.Point.BASE.multiply(toBigInt(tweak)));
      const output = Q.toBytes(true).slice(1);
      const segwit = segwitStep(1, output);
      return { type, tweak: { internal, tweak, output }, segwit, address: segwit.address };
    }
  }
}

/** WIF：0x80 ‖ 私钥 ‖ 0x01（压缩公钥标记），Base58Check 编码。 */
export const wif = (privateKey: Uint8Array) =>
  base58check(concat(Uint8Array.of(0x80), privateKey, Uint8Array.of(0x01))).encoded;

export interface Eip55Char {
  char: string;
  nibble: number;
  upper: boolean;
}

export interface KeccakStep {
  /** 去掉 0x04 前缀的 x ‖ y，64 字节。 */
  xy: Uint8Array;
  hash: Uint8Array;
  /** 哈希的最后 20 字节。 */
  raw: Uint8Array;
}

function keccakStep(uncompressedPub: Uint8Array): KeccakStep {
  const xy = uncompressedPub.slice(1);
  const hash = keccak_256(xy);
  return { xy, hash, raw: hash.slice(12) };
}

export interface EthAddress extends KeccakStep {
  lower: string;
  checksumHash: Uint8Array;
  chars: Eip55Char[];
  address: string;
}

/** EIP-55：小写地址的 Keccak-256 里，对应位置的十六进制数字 ≥ 8 时字母大写。 */
export function eip55(lower: string) {
  const checksumHash = keccak_256(utf8(lower));
  const hashHex = hex(checksumHash);
  const chars: Eip55Char[] = [...lower].map((char, i) => {
    const nibble = parseInt(hashHex[i], 16);
    return { char, nibble, upper: /[a-f]/.test(char) && nibble >= 8 };
  });
  const address = '0x' + chars.map((c) => (c.upper ? c.char.toUpperCase() : c.char)).join('');
  return { checksumHash, chars, address };
}

export function ethAddress(uncompressedPub: Uint8Array): EthAddress {
  const k = keccakStep(uncompressedPub);
  const lower = hex(k.raw);
  return { ...k, lower, ...eip55(lower) };
}

export interface TrxAddress extends KeccakStep {
  b58: Base58CheckStep;
  /** 41 ‖ 20 字节哈希的十六进制写法，TRON 的 API 和合约里常用。 */
  hexAddress: string;
  /** 同一个公钥在以太坊上的地址（EIP-55）。 */
  ethStyle: string;
  address: string;
}

/** TRON：和以太坊一样取 Keccak-256 的最后 20 字节，加上版本字节 0x41，再做 Base58Check。 */
export function trxAddress(uncompressedPub: Uint8Array): TrxAddress {
  const k = keccakStep(uncompressedPub);
  const b58 = base58checkStep(0x41, k.raw);
  return { ...k, b58, hexAddress: '41' + hex(k.raw), ethStyle: eip55(hex(k.raw)).address, address: b58.address };
}

/** SOL 地址就是 32 字节公钥的 Base58 编码。 */
export const solAddress = (publicKey: Uint8Array) => base58.encode(publicKey);

/** Phantom 等钱包导入用的 64 字节密钥：私钥 ‖ 公钥。 */
export const solSecretKey = (privateKey: Uint8Array, publicKey: Uint8Array) =>
  base58.encode(concat(privateKey, publicKey));
