// 把各个计算步骤串成一条流水线，页面只读结果，不做计算。
import {
  type BtcAddress,
  type BtcType,
  type EthAddress,
  type TrxAddress,
  btcAddress,
  ethAddress,
  solAddress,
  solSecretKey,
  trxAddress,
  wif,
} from './address';
import * as bip32 from './bip32';
import { type MnemonicInfo, type ParseError, type SeedInfo, fromEntropy, parseMnemonic, toSeed } from './bip39';
import { hex } from './bytes';
import { type Level, type SolPreset, btcPath, ethPath, pathString, solPath, trxPath } from './paths';
import * as slip10 from './slip10';
import * as verify from './verify';

export interface Settings {
  source: { mode: 'random'; entropy: Uint8Array } | { mode: 'manual'; text: string };
  passphrase: string;
  btc: { type: BtcType; account: number; change: number; index: number };
  eth: { account: number; index: number };
  sol: { preset: SolPreset; account: number };
  trx: { account: number; index: number };
}

export interface Check {
  /** i18n 键名，说明核对的是什么。 */
  what: 'seed' | 'secpKey' | 'edKey' | 'btcAddress' | 'trxAddress';
  ok: boolean;
}

export interface BtcResult {
  levels: Level[];
  path: string;
  steps: bip32.SecpChild[];
  account: bip32.SecpNode;
  pub: bip32.SecpPublicKey;
  address: BtcAddress;
  wif: string;
  checks: Check[];
}

export interface EthResult {
  levels: Level[];
  path: string;
  steps: bip32.SecpChild[];
  account: bip32.SecpNode;
  pub: bip32.SecpPublicKey;
  address: EthAddress;
  privateKeyHex: string;
  checks: Check[];
}

export interface SolResult {
  levels: Level[];
  path: string;
  steps: slip10.EdChild[];
  pub: slip10.EdPublicKey;
  address: string;
  secretKey: string;
  checks: Check[];
}

export interface TrxResult {
  levels: Level[];
  path: string;
  steps: bip32.SecpChild[];
  pub: bip32.SecpPublicKey;
  address: TrxAddress;
  privateKeyHex: string;
  checks: Check[];
}

export type PipelineResult =
  | { ok: false; error: ParseError }
  | {
      ok: true;
      mnemonic: MnemonicInfo;
      seed: SeedInfo;
      secp: bip32.SecpMaster;
      ed: slip10.EdMaster;
      btc: BtcResult;
      eth: EthResult;
      sol: SolResult;
      trx: TrxResult;
    };

export function run(s: Settings): PipelineResult {
  const parsed = s.source.mode === 'random' ? { ok: true as const, info: fromEntropy(s.source.entropy) } : parseMnemonic(s.source.text);
  if (!parsed.ok) return parsed;
  const mnemonic = parsed.info;
  const seed = toSeed(mnemonic.words, s.passphrase);
  const seedCheck: Check = { what: 'seed', ok: verify.seedMatches(mnemonic.words.join(' '), s.passphrase, seed.seed) };
  const secp = bip32.master(seed.seed);
  const ed = slip10.master(seed.seed);

  const btcLevels = btcPath(s.btc.type, s.btc.account, s.btc.change, s.btc.index);
  const btcSteps = bip32.derivePath(secp.node, btcLevels.map((l) => l.index));
  const btcLeaf = btcSteps[btcSteps.length - 1].node;
  const btcPub = bip32.publicKeyOf(btcLeaf.privateKey);
  const btcAddr = btcAddress(s.btc.type, btcPub.compressed);
  const btcPathStr = pathString(btcLevels);

  const ethLevels = ethPath(s.eth.account, s.eth.index);
  const ethSteps = bip32.derivePath(secp.node, ethLevels.map((l) => l.index));
  const ethLeaf = ethSteps[ethSteps.length - 1].node;
  const ethPub = bip32.publicKeyOf(ethLeaf.privateKey);
  const ethPathStr = pathString(ethLevels);

  const solLevels = solPath(s.sol.preset, s.sol.account);
  const solSteps = slip10.derivePath(ed.node, solLevels.map((l) => l.index));
  const solLeaf = solSteps[solSteps.length - 1].node;
  const solPub = slip10.publicKeyOf(solLeaf.privateKey);
  const solPathStr = pathString(solLevels);

  const trxLevels = trxPath(s.trx.account, s.trx.index);
  const trxSteps = bip32.derivePath(secp.node, trxLevels.map((l) => l.index));
  const trxLeaf = trxSteps[trxSteps.length - 1].node;
  const trxPub = bip32.publicKeyOf(trxLeaf.privateKey);
  const trxAddr = trxAddress(trxPub.uncompressed);
  const trxPathStr = pathString(trxLevels);

  return {
    ok: true,
    mnemonic,
    seed,
    secp,
    ed,
    btc: {
      levels: btcLevels,
      path: btcPathStr,
      steps: btcSteps,
      account: btcSteps[2].node,
      pub: btcPub,
      address: btcAddr,
      wif: wif(btcLeaf.privateKey),
      checks: [
        seedCheck,
        { what: 'secpKey', ok: verify.secpKeyMatches(seed.seed, btcPathStr, btcLeaf.privateKey) },
        { what: 'btcAddress', ok: verify.btcAddressMatches(s.btc.type, btcPub.compressed, btcAddr.address) },
      ],
    },
    eth: {
      levels: ethLevels,
      path: ethPathStr,
      steps: ethSteps,
      account: ethSteps[2].node,
      pub: ethPub,
      address: ethAddress(ethPub.uncompressed),
      privateKeyHex: '0x' + hex(ethLeaf.privateKey),
      checks: [seedCheck, { what: 'secpKey', ok: verify.secpKeyMatches(seed.seed, ethPathStr, ethLeaf.privateKey) }],
    },
    sol: {
      levels: solLevels,
      path: solPathStr,
      steps: solSteps,
      pub: solPub,
      address: solAddress(solPub.publicKey),
      secretKey: solSecretKey(solLeaf.privateKey, solPub.publicKey),
      checks: [seedCheck, { what: 'edKey', ok: verify.edKeyMatches(seed.seed, solPathStr, solLeaf.privateKey) }],
    },
    trx: {
      levels: trxLevels,
      path: trxPathStr,
      steps: trxSteps,
      pub: trxPub,
      address: trxAddr,
      privateKeyHex: hex(trxLeaf.privateKey),
      checks: [
        seedCheck,
        { what: 'secpKey', ok: verify.secpKeyMatches(seed.seed, trxPathStr, trxLeaf.privateKey) },
        { what: 'trxAddress', ok: verify.trxAddressMatches(trxLeaf.privateKey, trxAddr.address) },
      ],
    },
  };
}
