// BIP-32（secp256k1）：主密钥、逐级派生和扩展密钥编码，保留每一步的中间值。
import { secp256k1 } from '@noble/curves/secp256k1.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { HARDENED, base58check, concat, hash160, ser32, to32Bytes, toBigInt, utf8 } from './bytes';

export const N = secp256k1.Point.Fn.ORDER;
export const MASTER_KEY = 'Bitcoin seed';

export interface SecpNode {
  depth: number;
  index: number;
  parentFingerprint: Uint8Array;
  privateKey: Uint8Array;
  chainCode: Uint8Array;
  /** 压缩公钥，33 字节。 */
  publicKey: Uint8Array;
}

export interface SecpMaster {
  hmacKey: string;
  I: Uint8Array;
  IL: Uint8Array;
  IR: Uint8Array;
  node: SecpNode;
}

export interface SecpChild {
  parent: SecpNode;
  index: number;
  hardened: boolean;
  /** HMAC 数据的各段：硬化为 [0x00, k, ser32(i)]，普通为 [K, ser32(i)]。 */
  dataParts: Uint8Array[];
  I: Uint8Array;
  IL: Uint8Array;
  IR: Uint8Array;
  node: SecpNode;
}

function checkKey(k: bigint): bigint {
  // 概率约 2^-127，按 BIP-32 应跳到下一个索引；演示里直接报错。
  if (k <= 0n || k >= N) throw new Error('derived key out of range');
  return k;
}

export function master(seed: Uint8Array): SecpMaster {
  const I = hmac(sha512, utf8(MASTER_KEY), seed);
  const IL = I.slice(0, 32);
  const IR = I.slice(32);
  checkKey(toBigInt(IL));
  return {
    hmacKey: MASTER_KEY,
    I,
    IL,
    IR,
    node: {
      depth: 0,
      index: 0,
      parentFingerprint: new Uint8Array(4),
      privateKey: IL,
      chainCode: IR,
      publicKey: secp256k1.getPublicKey(IL, true),
    },
  };
}

export const fingerprint = (publicKey: Uint8Array) => hash160(publicKey).slice(0, 4);

export function deriveChild(parent: SecpNode, index: number): SecpChild {
  const hardened = index >= HARDENED;
  const dataParts = hardened
    ? [Uint8Array.of(0), parent.privateKey, ser32(index)]
    : [parent.publicKey, ser32(index)];
  const I = hmac(sha512, parent.chainCode, concat(...dataParts));
  const IL = I.slice(0, 32);
  const IR = I.slice(32);
  const k = checkKey((checkKey(toBigInt(IL)) + toBigInt(parent.privateKey)) % N);
  const privateKey = to32Bytes(k);
  return {
    parent,
    index,
    hardened,
    dataParts,
    I,
    IL,
    IR,
    node: {
      depth: parent.depth + 1,
      index,
      parentFingerprint: fingerprint(parent.publicKey),
      privateKey,
      chainCode: IR,
      publicKey: secp256k1.getPublicKey(privateKey, true),
    },
  };
}

export function derivePath(root: SecpNode, indexes: number[]): SecpChild[] {
  const steps: SecpChild[] = [];
  let node = root;
  for (const i of indexes) {
    const step = deriveChild(node, i);
    steps.push(step);
    node = step.node;
  }
  return steps;
}

/** 扩展密钥的版本字节：x 用于 BIP-44/86，y 用于 BIP-49，z 用于 BIP-84。 */
const VERSIONS = {
  xprv: 0x0488ade4,
  xpub: 0x0488b21e,
  yprv: 0x049d7878,
  ypub: 0x049d7cb2,
  zprv: 0x04b2430c,
  zpub: 0x04b24746,
} as const;
export type ExtPrefix = 'x' | 'y' | 'z';

export function serialize(node: SecpNode, kind: 'prv' | 'pub', prefix: ExtPrefix = 'x'): string {
  const version = VERSIONS[`${prefix}${kind}`];
  const key = kind === 'prv' ? concat(Uint8Array.of(0), node.privateKey) : node.publicKey;
  const payload = concat(
    ser32(version),
    Uint8Array.of(node.depth),
    node.parentFingerprint,
    ser32(node.index),
    node.chainCode,
    key,
  );
  return base58check(payload).encoded;
}

export interface SecpPublicKey {
  x: Uint8Array;
  y: Uint8Array;
  yEven: boolean;
  compressed: Uint8Array;
  uncompressed: Uint8Array;
}

/** K = k·G，同时给出压缩和非压缩两种编码。 */
export function publicKeyOf(privateKey: Uint8Array): SecpPublicKey {
  const uncompressed = secp256k1.getPublicKey(privateKey, false);
  const x = uncompressed.slice(1, 33);
  const y = uncompressed.slice(33);
  return {
    x,
    y,
    yEven: (y[31] & 1) === 0,
    compressed: secp256k1.getPublicKey(privateKey, true),
    uncompressed,
  };
}
