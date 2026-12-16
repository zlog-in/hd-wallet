// BIP-39：熵 → 助记词 → 种子，每一步的中间值都保留下来供页面展示。
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { toBits, utf8 } from './bytes';

export const WORD_COUNTS = [12, 15, 18, 21, 24] as const;
export type WordCount = (typeof WORD_COUNTS)[number];
export const TEST_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

/** 词数对应的熵字节数：12 → 16，24 → 32。 */
export const entropyBytes = (words: WordCount) => (words * 32) / 3 / 8;

export interface WordGroup {
  bits: string;
  index: number;
  word: string;
  /** 这一组末尾有几位是校验位（只有最后一组非零）。 */
  checksumBits: number;
}

export interface MnemonicInfo {
  entropy: Uint8Array;
  entropyBits: string;
  hash: Uint8Array;
  checksumBits: string;
  groups: WordGroup[];
  words: string[];
}

export function fromEntropy(entropy: Uint8Array): MnemonicInfo {
  const ent = entropy.length * 8;
  if (![128, 160, 192, 224, 256].includes(ent)) throw new Error(`invalid entropy length: ${ent} bits`);
  const hash = sha256(entropy);
  const entropyBits = toBits(entropy);
  const checksumBits = toBits(hash).slice(0, ent / 32);
  const all = entropyBits + checksumBits;
  const groups: WordGroup[] = [];
  for (let i = 0; i < all.length; i += 11) {
    const bits = all.slice(i, i + 11);
    const index = parseInt(bits, 2);
    groups.push({ bits, index, word: wordlist[index], checksumBits: Math.max(0, i + 11 - ent) });
  }
  return { entropy, entropyBits, hash, checksumBits, groups, words: groups.map((g) => g.word) };
}

export type ParseError =
  | { kind: 'empty' }
  | { kind: 'unknown'; words: { position: number; word: string; suggestions: string[] }[] }
  | { kind: 'count'; count: number }
  | { kind: 'checksum'; expected: string; actual: string };

export type ParseResult = { ok: true; info: MnemonicInfo } | { ok: false; error: ParseError };

export function splitWords(text: string): string[] {
  return text.normalize('NFKD').toLowerCase().trim().split(/\s+/).filter(Boolean);
}

/** 英文词表里每个词的前 4 个字母都不重复，按前缀给出候选。 */
function suggest(word: string): string[] {
  for (let len = Math.min(4, word.length); len > 0; len--) {
    const hits = wordlist.filter((w) => w.startsWith(word.slice(0, len)));
    if (hits.length) return hits.slice(0, 5);
  }
  return [];
}

/** 把用户输入的单词反推回熵，并核对校验位。 */
export function parseMnemonic(text: string): ParseResult {
  const words = splitWords(text);
  if (!words.length) return { ok: false, error: { kind: 'empty' } };
  const unknown = words
    .map((word, i) => ({ position: i + 1, word, index: wordlist.indexOf(word) }))
    .filter((w) => w.index < 0)
    .map(({ position, word }) => ({ position, word, suggestions: suggest(word) }));
  if (unknown.length) return { ok: false, error: { kind: 'unknown', words: unknown } };
  if (!(WORD_COUNTS as readonly number[]).includes(words.length)) {
    return { ok: false, error: { kind: 'count', count: words.length } };
  }
  const all = words.map((w) => wordlist.indexOf(w).toString(2).padStart(11, '0')).join('');
  const ent = (all.length * 32) / 33;
  const entropy = new Uint8Array(ent / 8);
  for (let i = 0; i < entropy.length; i++) entropy[i] = parseInt(all.slice(i * 8, i * 8 + 8), 2);
  const info = fromEntropy(entropy);
  const actual = all.slice(ent);
  if (info.checksumBits !== actual) {
    return { ok: false, error: { kind: 'checksum', expected: info.checksumBits, actual } };
  }
  return { ok: true, info };
}

export interface SeedInfo {
  /** PBKDF2 的密码：单词以单个空格连接，NFKD 规范化。 */
  password: string;
  /** 盐：字符串 "mnemonic" 加密码短语，NFKD 规范化。 */
  salt: string;
  iterations: number;
  seed: Uint8Array;
}

export function toSeed(words: string[], passphrase: string): SeedInfo {
  const password = words.join(' ').normalize('NFKD');
  const salt = ('mnemonic' + passphrase).normalize('NFKD');
  const iterations = 2048;
  const seed = pbkdf2(sha512, utf8(password), utf8(salt), { c: iterations, dkLen: 64 });
  return { password, salt, iterations, seed };
}
