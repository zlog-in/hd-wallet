// SLIP-0010（ed25519）：只有硬化派生，子私钥直接取 IL。
import { ed25519 } from '@noble/curves/ed25519.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { HARDENED, concat, ser32, utf8 } from './bytes';

export const MASTER_KEY = 'ed25519 seed';

export interface EdNode {
  depth: number;
  index: number;
  privateKey: Uint8Array;
  chainCode: Uint8Array;
}

export interface EdMaster {
  hmacKey: string;
  I: Uint8Array;
  IL: Uint8Array;
  IR: Uint8Array;
  node: EdNode;
}

export interface EdChild {
  parent: EdNode;
  index: number;
  /** [0x00, k, ser32(i)] */
  dataParts: Uint8Array[];
  I: Uint8Array;
  IL: Uint8Array;
  IR: Uint8Array;
  node: EdNode;
}

export function master(seed: Uint8Array): EdMaster {
  const I = hmac(sha512, utf8(MASTER_KEY), seed);
  const IL = I.slice(0, 32);
  const IR = I.slice(32);
  return { hmacKey: MASTER_KEY, I, IL, IR, node: { depth: 0, index: 0, privateKey: IL, chainCode: IR } };
}

export function deriveChild(parent: EdNode, index: number): EdChild {
  if (index < HARDENED) throw new Error('ed25519 supports hardened derivation only');
  const dataParts = [Uint8Array.of(0), parent.privateKey, ser32(index)];
  const I = hmac(sha512, parent.chainCode, concat(...dataParts));
  const IL = I.slice(0, 32);
  const IR = I.slice(32);
  return {
    parent,
    index,
    dataParts,
    I,
    IL,
    IR,
    node: { depth: parent.depth + 1, index, privateKey: IL, chainCode: IR },
  };
}

export function derivePath(root: EdNode, indexes: number[]): EdChild[] {
  const steps: EdChild[] = [];
  let node = root;
  for (const i of indexes) {
    const step = deriveChild(node, i);
    steps.push(step);
    node = step.node;
  }
  return steps;
}

export interface EdPublicKey {
  /** SHA-512(私钥)，64 字节。 */
  hash: Uint8Array;
  /** 前 32 字节钳位后的结果。 */
  clamped: Uint8Array;
  /** 钳位后的字节按小端序读成的整数，再对群阶取模。 */
  scalar: bigint;
  publicKey: Uint8Array;
}

/** A = a·B，a 来自 SHA-512(私钥) 前半段的钳位。 */
export function publicKeyOf(privateKey: Uint8Array): EdPublicKey {
  const ext = ed25519.utils.getExtendedPublicKey(privateKey);
  return { hash: sha512(privateKey), clamped: ext.head, scalar: ext.scalar, publicKey: ext.pointBytes };
}
