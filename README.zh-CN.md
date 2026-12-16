# hd-wallet · 从助记词到地址

[English](README.md) · **在线演示：https://hd-wallet.zlog.in/**

一个交互式的讲解页面：从一组 BIP-39 助记词出发，一步一步算出比特币、以太坊和 Solana 的地址。每一步都列出输入、计算和输出，字节按颜色区分，可以跟着一个值从上一步走到下一步。页面支持中文和英文。

![截图](docs/screenshot-zh.png)

> 仅供学习。不要输入真实钱包的助记词。页面不发任何网络请求，所有计算都在浏览器里完成；构建产物带有禁止一切连接的内容安全策略（CSP）。

## 展示了哪些计算

```
熵 ──BIP-39──> 助记词 ──PBKDF2──> 64 字节种子
                                      │
            ┌─────────────────────────┴─────────────────────────┐
   HMAC-SHA512("Bitcoin seed")                      HMAC-SHA512("ed25519 seed")
   BIP-32 · secp256k1                               SLIP-0010 · ed25519
            │                                                    │
   ┌────────┴─────────┐                                          │
 BTC m/84'/0'/0'/0/0   ETH m/44'/60'/0'/0/0               SOL m/44'/501'/0'/0'
 HASH160 → Bech32      Keccak-256 → EIP-55                公钥 → Base58
```

1. **熵**：来自 `crypto.getRandomValues()` 的随机数，或者从你输入的单词反推出来。
2. **校验位与单词**：SHA-256 校验位、每 11 位一组、词表序号。
3. **种子**：PBKDF2-HMAC-SHA512，2048 轮，可以加密码短语。
4. **主密钥**：同一个种子分出两棵树，BTC 和 ETH 共用 secp256k1，SOL 用 ed25519。
5. **每一级派生**：这一级在 BIP-44 里的含义、是否硬化、HMAC 的输入、拆成 IL 和 IR、子私钥和子链码。账户这一级还会给出扩展公钥（xpub / ypub / zpub）。
6. **公钥和地址编码**：
   - BTC：四种地址类型都有，分别是 BIP-44 传统地址（`1…`）、BIP-49 兼容隔离见证（`3…`）、BIP-84 原生隔离见证（`bc1q…`）和 BIP-86 Taproot（`bc1p…`，含公钥调整）。
   - ETH：对非压缩公钥做 Keccak-256，再逐字符展示 EIP-55 的大小写校验。
   - SOL：私钥的 SHA-512 和钳位、ed25519 公钥、Base58 编码。
7. **交叉核对**：用独立的开源库再算一遍，结果一致才打勾。

每一步单独一页，可以用「上一步 / 下一步」、侧边的步骤列表或键盘的 ← → 键翻页；每一页有自己的网址（比如 `#/btc/level-3`）。助记词只保存在内存里，不会写进网址或浏览器存储。

每条链都可以改账户、找零和地址序号；BTC 可以切换地址类型，SOL 可以切换钱包的派生路径。

### Solana 的派生路径

SOL 没有统一的派生路径，同一组助记词在不同钱包里会显示不同的地址。演示里提供两个预设：

| 预设 | 路径 | 使用的钱包 |
| --- | --- | --- |
| Phantom / Solflare / Backpack | `m/44'/501'/账户'/0'` | Phantom、Solflare、Backpack（新账户的默认路径） |
| Trust Wallet / Ledger | `m/44'/501'/账户'` | Trust Wallet、Ledger 原生 |

来源：[Phantom 支持的派生路径](https://help.phantom.com/hc/en-us/articles/12988493966227)、[kobe-svm 的派生方式列表](https://docs.rs/kobe-svm/0.5.4/src/kobe_svm/derivation_style.rs.html)。

## 本地运行

需要 Node.js 22.12 或更新版本。

```sh
npm install
npm run dev      # 开发服务器
npm test         # 测试向量和交叉核对
npm run build    # 构建到 dist/
```

## 实现方式

- `src/core/` 用 [`@noble/hashes`](https://github.com/paulmillr/noble-hashes) 和 [`@noble/curves`](https://github.com/paulmillr/noble-curves) 的底层原语逐步计算，保留每一个中间值供页面展示。
- `src/core/verify.ts` 用 [`@scure/bip39`](https://github.com/paulmillr/scure-bip39)、[`@scure/bip32`](https://github.com/paulmillr/scure-bip32)、[`@scure/btc-signer`](https://github.com/paulmillr/scure-btc-signer) 和 [`micro-key-producer`](https://github.com/paulmillr/micro-key-producer)（SLIP-0010）再算一遍。
- `src/ui/` 负责渲染卡片，中英文案都在 `src/ui/i18n.ts`。
- `test/` 核对官方测试向量（BIP-39、BIP-32、BIP-84、EIP-55，以及 `abandon … about` 在 BIP-44/49/84/86、ETH、SOL 下的地址），并在随机输入上和上述库对照。

只用 TypeScript 和 Vite，没有前端框架。

## 参考标准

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
[EIP-55](https://eips.ethereum.org/EIPS/eip-55)

## 许可

[MIT](LICENSE)。Bitcoin、Ethereum、Solana 的名称和标志归各自权利人所有，本项目的图标是简化重绘，仅用于标识。
