import { HDKey } from '@scure/bip32';
import { entropyToMnemonic, mnemonicToSeedSync } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import * as btc from '@scure/btc-signer';
import { HDKey as EdHDKey } from 'micro-key-producer/slip10.js';
import { describe, expect, it } from 'vitest';
import { BTC_TYPES, btcAddress, eip55, ethAddress, trxAddress } from '../src/core/address';
import * as bip32 from '../src/core/bip32';
import { TEST_MNEMONIC, fromEntropy, parseMnemonic, toSeed } from '../src/core/bip39';
import { HARDENED, hex, hexToBytes } from '../src/core/bytes';
import { type Settings, run } from '../src/core/pipeline';
import * as slip10 from '../src/core/slip10';

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const randomIndex = () => {
  const i = Math.floor(Math.random() * 1000);
  return Math.random() < 0.5 ? i + HARDENED : i;
};

const settings = (over: Partial<Settings> = {}): Settings => ({
  source: { mode: 'manual', text: TEST_MNEMONIC },
  passphrase: '',
  btc: { type: 'p2wpkh', account: 0, change: 0, index: 0 },
  eth: { account: 0, index: 0 },
  sol: { preset: 'phantom', account: 0 },
  trx: { account: 0, index: 0 },
  ...over,
});

describe('BIP-39', () => {
  it('matches the first official vector (passphrase TREZOR)', () => {
    const info = fromEntropy(new Uint8Array(16));
    expect(info.words.join(' ')).toBe(TEST_MNEMONIC);
    expect(hex(toSeed(info.words, 'TREZOR').seed)).toBe(
      'c55257c360c07c72029aebc1b53c05ed0362ada38ead3e3e9efa3708e53495531f09a6987599d18264c1e1c92f2cf141630c7a3c4ab7c81b2f001698e7463b04',
    );
  });

  it('agrees with @scure/bip39 for random entropy of every length', () => {
    for (const bytes of [16, 20, 24, 28, 32]) {
      for (let n = 0; n < 5; n++) {
        const entropy = random(bytes);
        const info = fromEntropy(entropy);
        const phrase = entropyToMnemonic(entropy, wordlist);
        expect(info.words.join(' ')).toBe(phrase);
        expect(info.checksumBits).toHaveLength(bytes / 4);
        expect(toSeed(info.words, 'pass ✓').seed).toEqual(mnemonicToSeedSync(phrase, 'pass ✓'));
        const parsed = parseMnemonic(phrase.toUpperCase());
        expect(parsed.ok && parsed.info.entropy).toEqual(entropy);
      }
    }
  });

  it('reports unknown words, bad counts and bad checksums', () => {
    expect(parseMnemonic('   ')).toEqual({ ok: false, error: { kind: 'empty' } });
    const unknown = parseMnemonic('abandon abandn about');
    expect(unknown.ok === false && unknown.error.kind === 'unknown' && unknown.error.words[0]).toMatchObject({
      position: 2,
      word: 'abandn',
    });
    expect(parseMnemonic('abandon about')).toEqual({ ok: false, error: { kind: 'count', count: 2 } });
    const bad = parseMnemonic(TEST_MNEMONIC.replace(/about$/, 'abandon'));
    expect(bad.ok === false && bad.error).toEqual({ kind: 'checksum', expected: '0011', actual: '0000' });
  });
});

describe('BIP-32', () => {
  it('matches test vector 1', () => {
    const m = bip32.master(hexToBytes('000102030405060708090a0b0c0d0e0f')).node;
    expect(bip32.serialize(m, 'prv')).toBe(
      'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi',
    );
    expect(bip32.serialize(m, 'pub')).toBe(
      'xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8',
    );
    const child = bip32.deriveChild(m, HARDENED).node;
    expect(bip32.serialize(child, 'prv')).toBe(
      'xprv9uHRZZhk6KAJC1avXpDAp4MDc3sQKNxDiPvvkX8Br5ngLNv1TxvUxt4cV1rGL5hj6KCesnDYUhd7oWgT11eZG7XnxHrnYeSvkzY7d2bhkJ7',
    );
  });

  it('agrees with @scure/bip32 on random seeds and paths', () => {
    for (let n = 0; n < 20; n++) {
      const seed = random(64);
      const indexes = Array.from({ length: 5 }, randomIndex);
      const steps = bip32.derivePath(bip32.master(seed).node, indexes);
      const leaf = steps[steps.length - 1].node;
      const lib = HDKey.fromMasterSeed(seed).derive(
        'm' + indexes.map((i) => (i >= HARDENED ? `/${i - HARDENED}'` : `/${i}`)).join(''),
      );
      expect(leaf.privateKey).toEqual(lib.privateKey);
      expect(leaf.chainCode).toEqual(lib.chainCode);
      expect(bip32.serialize(leaf, 'pub')).toBe(lib.publicExtendedKey);
    }
  });
});

describe('SLIP-0010 ed25519', () => {
  it('agrees with micro-key-producer on random seeds and paths', () => {
    for (let n = 0; n < 20; n++) {
      const seed = random(64);
      const values = Array.from({ length: 4 }, () => Math.floor(Math.random() * 1000));
      const steps = slip10.derivePath(slip10.master(seed).node, values.map((v) => v + HARDENED));
      const leaf = steps[steps.length - 1].node;
      const lib = EdHDKey.fromMasterSeed(seed).derive('m' + values.map((v) => `/${v}'`).join(''));
      expect(leaf.privateKey).toEqual(lib.privateKey);
      expect(leaf.chainCode).toEqual(lib.chainCode);
      expect(slip10.publicKeyOf(leaf.privateKey).publicKey).toEqual(lib.publicKeyRaw);
    }
  });

  it('refuses non-hardened derivation', () => {
    expect(() => slip10.deriveChild(slip10.master(random(64)).node, 0)).toThrow();
  });
});

describe('addresses', () => {
  it('agrees with @scure/btc-signer for every BTC address type', () => {
    for (let n = 0; n < 10; n++) {
      const pub = bip32.publicKeyOf(bip32.master(random(64)).node.privateKey).compressed;
      const lib = {
        p2pkh: btc.p2pkh(pub).address,
        'p2sh-p2wpkh': btc.p2sh(btc.p2wpkh(pub)).address,
        p2wpkh: btc.p2wpkh(pub).address,
        p2tr: btc.p2tr(pub.slice(1)).address,
      };
      for (const type of BTC_TYPES) expect(btcAddress(type, pub).address).toBe(lib[type]);
    }
  });

  it('produces the EIP-55 examples from the EIP', () => {
    for (const addr of [
      '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed',
      '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359',
      '0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB',
      '0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb',
    ]) {
      expect(eip55(addr.slice(2).toLowerCase()).address).toBe(addr);
    }
  });

  it('reproduces the public key example from the TRON docs', () => {
    // https://developers.tron.network/docs/account，Key pairs 一节
    const pub = hexToBytes(
      '045f81956d5826bad7d30daed2b5c8c98e72046c1ec8323da336445476183fb7ca54ba511b8b782bc5085962412e8b9879496e3b60bebee7c36987d1d5848b9a50',
    );
    const a = trxAddress(pub);
    expect(a.hexAddress).toBe('412a260a110bc7b03f19c40a0bd04ff2c5dcb57594');
    expect(a.address).toBe('TDp4x8kCJ6aHz8wnqZgkaVQAm2ajH1og3L');
  });

  it('gives TRON and Ethereum the same 20 bytes for one public key', () => {
    for (let n = 0; n < 10; n++) {
      const pub = bip32.publicKeyOf(bip32.master(random(64)).node.privateKey).uncompressed;
      const t = trxAddress(pub);
      const e = ethAddress(pub);
      expect(t.raw).toEqual(e.raw);
      expect(t.ethStyle).toBe(e.address);
    }
  });
});

describe('pipeline with the test mnemonic', () => {
  const r = run(settings());
  if (!r.ok) throw new Error('pipeline failed');

  it('derives the published BIP-84 / ETH / SOL addresses', () => {
    expect(r.btc.path).toBe("m/84'/0'/0'/0/0");
    expect(r.btc.address.address).toBe('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
    expect(bip32.serialize(r.btc.account, 'pub', 'z')).toBe(
      'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs',
    );
    expect(r.eth.path).toBe("m/44'/60'/0'/0/0");
    expect(r.eth.address.address).toBe('0x9858EfFD232B4033E47d90003D41EC34EcaEda94');
    expect(r.sol.path).toBe("m/44'/501'/0'/0'");
    expect(r.sol.address).toBe('HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk');
  });

  it('derives the published BIP-44 / 49 / 86 addresses', () => {
    const addr = (type: Settings['btc']['type']) => {
      const res = run(settings({ btc: { type, account: 0, change: 0, index: 0 } }));
      return res.ok ? res.btc.address.address : '';
    };
    expect(addr('p2pkh')).toBe('1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA');
    expect(addr('p2sh-p2wpkh')).toBe('37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf');
    expect(addr('p2tr')).toBe('bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr');
  });

  it('passes every cross-check', () => {
    for (const chain of [r.btc, r.eth, r.sol, r.trx]) for (const c of chain.checks) expect(c).toMatchObject({ ok: true });
  });
});

describe('TRON', () => {
  // 用 TronWeb 6.5.1 的 fromMnemonic 生成的参考值。
  const vectors: [string, number, number, string, string][] = [
    [TEST_MNEMONIC, 0, 0, 'TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH', 'b5a4cea271ff424d7c31dc12a3e43e401df7a40d7412a15750f3f0b6b5449a28'],
    [TEST_MNEMONIC, 0, 1, 'TSeJkUh4Qv67VNFwY8LaAxERygNdy6NQZK', 'edb728e259afca2ddcc428459e7681b8414668649aedbc8d25c0872da219b2e6'],
    [TEST_MNEMONIC, 1, 0, 'TLrpNTBuCpGMrB9TyVwgEhNVRhtWEQPHh4', 'fe06186947bc68444a097c97cce54cbc6ec8344313173346f1fc6d1f68876cd9'],
    [
      'legal winner thank year wave sausage worth useful legal winner thank yellow',
      0,
      0,
      'TUJ2YbSDGtCqzRz7quPQidRCMC98jDAPXc',
      'abde94314a030ae8860a58db8adde7fc962cca2455db9d2979e480038c49dcbc',
    ],
    [
      'zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo vote',
      3,
      7,
      'TTbZjoqdm3ZmpbDLtVZvHZcjnDf5LrLukU',
      '1419c9462392bcfa2eb183783444bc045f106e3b09de66175c63b4fc49b7dc7e',
    ],
  ];

  it('matches TronWeb for several mnemonics, accounts and indexes', () => {
    for (const [text, account, index, address, privateKey] of vectors) {
      const r = run(settings({ source: { mode: 'manual', text }, trx: { account, index } }));
      if (!r.ok) throw new Error('pipeline failed');
      expect(r.trx.path).toBe(`m/44'/195'/${account}'/0/${index}`);
      expect(r.trx.address.address).toBe(address);
      expect(r.trx.privateKeyHex).toBe(privateKey);
      for (const c of r.trx.checks) expect(c).toMatchObject({ ok: true });
    }
  });
});
