# hd-wallet · From mnemonic to address

[中文](README.zh-CN.md) · **Live demo: https://hd-wallet.zlog.in/**

An interactive explainer that walks through every step from a BIP-39 mnemonic to Bitcoin, Ethereum, Solana and TRON addresses. Each step lists its input, the computation and its output, with colour-coded bytes so you can follow a value from one step to the next. The page is available in English and Chinese.

![Screenshot](docs/screenshot-en.png)

> For learning only. Never enter the mnemonic of a real wallet. The page makes no network requests: everything runs in your browser, and the build ships with a Content Security Policy that blocks all connections.

## What it shows

```
entropy ─BIP-39─> mnemonic ─PBKDF2─> 64-byte seed
                                           │
            ┌──────────────────────────────┴──────────────────────────────┐
   HMAC-SHA512("Bitcoin seed")                               HMAC-SHA512("ed25519 seed")
   BIP-32 · secp256k1                                        SLIP-0010 · ed25519
            │                                                             │
   ┌────────┴────────────┬──────────────────────┐                         │
 BTC m/84'/0'/0'/0/0   ETH m/44'/60'/0'/0/0   TRON m/44'/195'/0'/0/0    SOL m/44'/501'/0'/0'
 HASH160 → Bech32      Keccak-256 → EIP-55    Keccak-256 → Base58Check  public key → Base58
```

1. **Entropy**: random bits from `crypto.getRandomValues()`, or recovered from the words you type.
2. **Checksum and words**: SHA-256 checksum bits, 11-bit groups, wordlist indexes.
3. **Seed**: PBKDF2-HMAC-SHA512, 2048 rounds, with an optional passphrase.
4. **Master keys**: one secp256k1 tree for BTC, ETH and TRON, one ed25519 tree for SOL, from the same seed.
5. **Every derivation level**: what the level means in BIP-44, whether it is hardened, the HMAC input, the split into IL and IR, and the child key and chain code. The account level also shows the extended public key (xpub / ypub / zpub).
6. **Public key and address encoding** for each chain:
   - BTC: all four address types — BIP-44 legacy (`1…`), BIP-49 nested SegWit (`3…`), BIP-84 native SegWit (`bc1q…`) and BIP-86 Taproot (`bc1p…`, including the key tweak).
   - ETH: Keccak-256 of the uncompressed key, then the EIP-55 checksum casing, character by character.
   - SOL: SHA-512 and clamping of the private key, the ed25519 public key, Base58.
   - TRON: the same Keccak-256 as Ethereum, then version byte `0x41` and Base58Check (`T…`). The result page also shows the hex form (`41…`) and the Ethereum address of the same private key, to show that only the encoding differs while the mnemonic gives TRON and Ethereum different keys (coin type 195 versus 60).
7. **Cross-check**: the result is recomputed with independent libraries, and a tick shows they agree.

Each step has its own page. Move with Back / Next, the step list on the side, or the ← → keys; every page has its own URL (for example `#/btc/level-3`). The mnemonic stays in memory and never goes into the URL or browser storage.

You can change the account and address index for each chain (plus the change level for BTC), pick the BTC address type and pick the SOL wallet path.

### Solana paths

SOL has no single standard path, so the same mnemonic shows different addresses in different wallets. The demo offers two presets:

| Preset | Path | Used by |
| --- | --- | --- |
| Phantom / Solflare / Backpack | `m/44'/501'/account'/0'` | Phantom, Solflare, Backpack (default for new accounts) |
| Trust Wallet / Ledger | `m/44'/501'/account'` | Trust Wallet, Ledger native |

Sources: [Phantom: supported derivation paths](https://help.phantom.com/hc/en-us/articles/12988493966227), [kobe-svm derivation styles](https://docs.rs/kobe-svm/0.5.4/src/kobe_svm/derivation_style.rs.html).

### TRON paths

TRON uses coin type 195 with the usual BIP-44 layout. The [TRON wallet developer guide](https://developers.tron.network/docs/wallet-developer-guide) and [TronWeb's `fromMnemonic`](https://tronweb.network/docu/docs/5.3.2/API%20List/utils/fromMnemonic) use `m/44'/195'/0'/0/index` and step the address index; some wallets step the account instead, such as [TronWallet's Ledger adapter](https://www.npmjs.com/package/@tronweb3/tronwallet-adapter-ledger) with `m/44'/195'/account'/0/0`. Both levels can be changed in the demo.

## Run locally

Requires Node.js 22.12 or later.

```sh
npm install
npm run dev      # development server
npm test         # test vectors and cross-checks
npm run build    # production build in dist/
```

## How it is built

- `src/core/` does the cryptography step by step from primitives in [`@noble/hashes`](https://github.com/paulmillr/noble-hashes) and [`@noble/curves`](https://github.com/paulmillr/noble-curves), and keeps every intermediate value for display.
- `src/core/verify.ts` recomputes the results with [`@scure/bip39`](https://github.com/paulmillr/scure-bip39), [`@scure/bip32`](https://github.com/paulmillr/scure-bip32), [`@scure/btc-signer`](https://github.com/paulmillr/scure-btc-signer) and [`micro-key-producer`](https://github.com/paulmillr/micro-key-producer) (SLIP-0010).
- `src/ui/` renders the cards; `src/ui/i18n.ts` holds all English and Chinese text.
- `test/` checks the official vectors (BIP-39, BIP-32, BIP-84, EIP-55, the `abandon … about` addresses for BIP-44/49/84/86, ETH and SOL, and the public key example from the TRON docs), compares TRON addresses with reference values from TronWeb 6.5.1, and compares against the libraries on random inputs.

Plain TypeScript and Vite, no UI framework.

## Specifications

[BIP-39](https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki) ·
[BIP-32](https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki) ·
[BIP-44](https://github.com/bitcoin/bips/blob/master/bip-0044.mediawiki) ·
[BIP-49](https://github.com/bitcoin/bips/blob/master/bip-0049.mediawiki) ·
[BIP-84](https://github.com/bitcoin/bips/blob/master/bip-0084.mediawiki) ·
[BIP-86](https://github.com/bitcoin/bips/blob/master/bip-0086.mediawiki) ·
[BIP-173](https://github.com/bitcoin/bips/blob/master/bip-0173.mediawiki) ·
[BIP-350](https://github.com/bitcoin/bips/blob/master/bip-0350.mediawiki) ·
[SLIP-0010](https://github.com/satoshilabs/slips/blob/master/slip-0010.md) ·
[SLIP-0044](https://github.com/satoshilabs/slips/blob/master/slip-0044.md) ·
[EIP-55](https://eips.ethereum.org/EIPS/eip-55) ·
[TRON accounts](https://developers.tron.network/docs/account)

## License

[MIT](LICENSE). Bitcoin, Ethereum, Solana and TRON names and logos belong to their respective owners; the icons in this project are simplified redrawings used for identification only.
