// 把流水线的结果渲染成一张张卡片：说明、输入、计算、输出。
import { BTC_TYPES, type BtcAddress, type Bech32Step, type Base58CheckStep, type Hash160Step } from '../core/address';
import * as bip32 from '../core/bip32';
import type { MnemonicInfo, ParseError } from '../core/bip39';
import { hex, ser32 } from '../core/bytes';
import type { Level, SolPreset } from '../core/paths';
import { SOL_PRESETS } from '../core/paths';
import type { BtcResult, Check, EthResult, PipelineResult, SolResult } from '../core/pipeline';
import type { EdChild } from '../core/slip10';
import type { Chain, Dict } from './i18n';
import { icons } from './icons';

/** 颜色：t0 中性，t1 蓝，t2 青，t3 琥珀，t4 粉，t5 紫。同一类值在各张卡片里用同一种颜色。 */
type Tone = 't0' | 't1' | 't2' | 't3' | 't4' | 't5';
const TONE = { pad: 't0', il: 't1', cc: 't2', idx: 't3', sum: 't4', key: 't5' } as const;

interface Seg {
  bytes?: Uint8Array;
  text?: string;
  tone: Tone;
  label?: string;
}

export interface ChainSettings {
  btc: { type: (typeof BTC_TYPES)[number]; account: number; change: number; index: number };
  eth: { account: number; index: number };
  sol: { preset: SolPreset; account: number };
}

let T: Dict;
export const setDict = (d: Dict) => (T = d);

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const rich = (s: string) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

function segs(parts: Seg[], legend = true): string {
  const body = parts
    .map((p) => `<span class="seg ${p.tone}"${p.label ? ` title="${esc(p.label)}"` : ''}>${esc(p.text ?? hex(p.bytes!))}</span>`)
    .join('');
  const labelled = parts.filter((p) => p.label);
  const lg =
    legend && labelled.length
      ? `<div class="legend">${labelled.map((p) => `<span class="chip ${p.tone}">${esc(p.label!)}</span>`).join('')}</div>`
      : '';
  return `<div class="val mono">${body}</div>${lg}`;
}

const hexv = (bytes: Uint8Array, tone: Tone = 't0') => segs([{ bytes, tone }], false);
const textv = (s: string, cls = '') => `<div class="val ${cls}">${esc(s)}</div>`;

function field(label: string, value: string, opts: { note?: string; meta?: string } = {}): string {
  const meta = opts.meta ? `<span class="meta">${esc(opts.meta)}</span>` : '';
  const note = opts.note ? `<p class="fnote">${rich(opts.note)}</p>` : '';
  return `<div class="field"><div class="flabel">${rich(label)}${meta}</div>${value}${note}</div>`;
}

const bytesMeta = (b: Uint8Array) => T.bytes(b.length);

interface CardOpts {
  id?: string;
  step?: string;
  title: string;
  tag?: string;
  chain?: Chain;
  explain: string[];
  inputs?: string[];
  fx?: string[];
  outputs?: string[];
  extra?: string;
}

function card(o: CardOpts): string {
  const block = (title: string, body: string, cls: string) =>
    `<div class="block ${cls}"><h4>${esc(title)}</h4>${body}</div>`;
  return `<section class="card${o.chain ? ` chain-${o.chain}` : ''}"${o.id ? ` id="${o.id}"` : ''}>
    <header class="card-head">${o.step ? `<span class="step">${esc(o.step)}</span>` : ''}<h3>${esc(o.title)}</h3>${
      o.tag ? `<span class="tag">${esc(o.tag)}</span>` : ''
    }</header>
    <div class="explain">${o.explain.map((p) => `<p>${rich(p)}</p>`).join('')}</div>
    ${o.inputs?.length ? block(T.input, o.inputs.join(''), 'in') : ''}
    ${o.fx?.length ? block(T.compute, `<pre>${o.fx.map(esc).join('\n')}</pre>`, 'fx') : ''}
    ${o.outputs?.length ? block(T.output, o.outputs.join(''), 'out') : ''}
    ${o.extra ?? ''}
  </section>`;
}

// ---------- 错误 ----------

export function errorCard(e: ParseError): string {
  let body = '';
  if (e.kind === 'empty') body = `<p>${rich(T.errEmpty)}</p>`;
  if (e.kind === 'count') body = `<p>${rich(T.errCount(e.count))}</p>`;
  if (e.kind === 'checksum') body = `<p>${rich(T.errChecksum)}</p><p>${rich(T.errChecksumDetail(e.expected, e.actual))}</p>`;
  if (e.kind === 'unknown') {
    body = `<p>${rich(T.errUnknown)}</p><ul>${e.words
      .map(
        (w) =>
          `<li><span class="mono">#${w.position} ${esc(w.word)}</span>${
            w.suggestions.length ? ` · ${esc(T.errSuggest)} <span class="mono">${esc(w.suggestions.join(', '))}</span>` : ''
          }</li>`,
      )
      .join('')}</ul><p class="fnote">${rich(T.errPrefix)}</p>`;
  }
  return `<section class="card error" role="alert">${body}</section>`;
}

// ---------- 助记词、种子、主密钥 ----------

function entropyCard(m: MnemonicInfo, manual: boolean): string {
  return card({
    step: '1',
    title: T.entropyTitle,
    explain: manual ? T.entropyManual : T.entropyRandom,
    inputs: [field(T.entropySource, textv(manual ? T.entropySourceManual : T.entropySourceRandom, 'mono'))],
    outputs: [
      field(T.entropyHex, hexv(m.entropy), { meta: `${T.bits(m.entropy.length * 8)} · ${bytesMeta(m.entropy)}` }),
      field(T.entropyBin, textv(m.entropyBits, 'mono bits')),
    ],
  });
}

function checksumCard(m: MnemonicInfo): string {
  const cs = m.checksumBits.length;
  const words = m.groups
    .map((g, i) => {
      const plain = g.bits.slice(0, 11 - g.checksumBits);
      const sum = g.bits.slice(11 - g.checksumBits);
      return `<div class="word"><span class="wpos">${i + 1}</span><span class="wbits mono">${plain}${
        sum ? `<span class="seg t4">${sum}</span>` : ''
      }</span><span class="widx mono">${g.index}</span><span class="wword mono">${esc(g.word)}</span></div>`;
    })
    .join('');
  return card({
    step: '2',
    title: T.checksumTitle,
    explain: T.checksumExplain,
    inputs: [field(T.entropyHex, hexv(m.entropy))],
    fx: T.checksumFx,
    outputs: [
      field(T.sha256Entropy, hexv(m.hash), { meta: bytesMeta(m.hash) }),
      field(T.checksumBits, segs([{ text: m.checksumBits, tone: 't4' }], false), { meta: T.bits(cs) }),
      field(
        T.groups,
        `<div class="words">${words}</div><div class="legend"><span class="chip t0">${esc(T.legendEntropy)}</span><span class="chip t4">${esc(
          T.legendChecksum,
        )}</span></div>`,
      ),
      field(T.mnemonic, textv(m.words.join(' '), 'mono phrase')),
    ],
  });
}

function seedCard(r: Extract<PipelineResult, { ok: true }>): string {
  return card({
    step: '3',
    title: T.seedTitle,
    explain: T.seedExplain,
    inputs: [field(T.seedPassword, textv(r.seed.password, 'mono')), field(T.seedSalt, textv(r.seed.salt, 'mono'))],
    fx: T.seedFx,
    outputs: [field(T.seedOut, hexv(r.seed.seed), { meta: bytesMeta(r.seed.seed) })],
  });
}

function masterCard(kind: 'secp' | 'ed', r: Extract<PipelineResult, { ok: true }>): string {
  const m = kind === 'secp' ? r.secp : r.ed;
  const outputs = [
    field(
      T.hmacOut,
      segs([
        { bytes: m.IL, tone: TONE.il, label: 'IL' },
        { bytes: m.IR, tone: TONE.cc, label: 'IR' },
      ]),
      { meta: bytesMeta(m.I) },
    ),
    field(T.masterPriv, hexv(m.IL, TONE.key), kind === 'secp' ? { note: T.rangeNote } : {}),
    field(T.masterCc, hexv(m.IR, TONE.cc)),
  ];
  if (kind === 'secp') {
    outputs.push(field(T.masterXprv, textv(bip32.serialize(r.secp.node, 'prv'), 'mono'), { note: T.masterXprvNote }));
  }
  return card({
    step: kind === 'secp' ? '4a' : '4b',
    title: kind === 'secp' ? T.secpTitle : T.edTitle,
    tag: kind === 'secp' ? T.secpTag : T.edTag,
    explain: kind === 'secp' ? T.secpExplain : T.edExplain,
    inputs: [field(T.hmacKey, textv(`"${m.hmacKey}"`, 'mono')), field(T.hmacData, hexv(r.seed.seed))],
    fx: T.masterFx(m.hmacKey),
    outputs,
  });
}

// ---------- 总览和链标签 ----------

function summary(r: Extract<PipelineResult, { ok: true }>, active: Chain): string {
  const tiles = (['btc', 'eth', 'sol'] as Chain[])
    .map((c) => {
      const res = r[c];
      const address = c === 'btc' ? r.btc.address.address : c === 'eth' ? r.eth.address.address : r.sol.address;
      return `<button class="tile chain-${c}${c === active ? ' active' : ''}" data-act="chain" data-chain="${c}" aria-pressed="${c === active}">
        <span class="tile-head">${icons[c]}<span>${esc(T.chainName[c])}</span><span class="mono path">${esc(res.path)}</span></span>
        <span class="mono addr">${esc(address)}</span>
      </button>`;
    })
    .join('');
  return `<section class="summary"><h2>${esc(T.summaryTitle)}</h2><p class="muted">${rich(T.summaryExplain)}</p><div class="tiles">${tiles}</div></section>`;
}

function numberInput(name: string, label: string, value: number): string {
  return `<label class="ctl"><span>${esc(label)}</span><input type="number" min="0" max="2147483647" step="1" inputmode="numeric" id="f-${name.replace('.', '-')}" data-field="${name}" value="${value}"></label>`;
}

function select(name: string, label: string, options: [string, string][], value: string, wide = true): string {
  return `<label class="ctl${wide ? ' wide' : ''}"><span>${esc(label)}</span><select id="f-${name.replace('.', '-')}" data-field="${name}">${options
    .map(([v, text]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(text)}</option>`)
    .join('')}</select></label>`;
}

function pathBar(chain: Chain, levels: Level[], controls: string, note?: string): string {
  const chips = levels
    .map(
      (l, i) =>
        `<a class="pchip${l.hardened ? ' hard' : ''}" href="#lv-${chain}-${i + 1}"><span class="pv mono">${levelSeg(l)}</span><span class="pr">${esc(
          T.roleName[l.role],
        )}</span></a>`,
    )
    .join('<span class="sep mono">/</span>');
  return `<section class="card pathbar chain-${chain}">
    <header class="card-head">${icons[chain]}<h3>${esc(T.pathTitle)}</h3></header>
    <div class="ctls">${controls}</div>
    ${note ? `<p class="fnote">${rich(note)}</p>` : ''}
    <nav class="path"><span class="pchip root"><span class="pv mono">m</span><span class="pr">&nbsp;</span></span><span class="sep mono">/</span>${chips}</nav>
    <p class="muted">${rich(T.pathExplain)}</p>
  </section>`;
}

function roleText(level: Level, chain: Chain): string {
  switch (level.role) {
    case 'purpose':
      return T.rolePurpose(level.value, chain);
    case 'coin':
      return T.roleCoin(level.value, T.chainName[chain]);
    case 'account':
      return T.roleAccount;
    case 'change':
      return chain === 'btc' ? T.roleChangeBtc : chain === 'eth' ? T.roleChangeEth : T.roleChangeSol;
    case 'index':
      return T.roleIndex;
  }
}

const levelSeg = (l: Level) => `${l.value}${l.hardened ? "'" : ''}`;

function indexField(level: Level): string {
  return field(T.indexField, textv(T.indexValue(level.value, level.hardened, hex(ser32(level.index))), 'mono'), {
    note: T.ser32Note,
  });
}

function dataField(parts: Uint8Array[], hardened: boolean): string {
  const s: Seg[] = hardened
    ? [
        { bytes: parts[0], tone: TONE.pad, label: '0x00' },
        { bytes: parts[1], tone: TONE.key, label: 'k' },
        { bytes: parts[2], tone: TONE.idx, label: 'ser32(i)' },
      ]
    : [
        { bytes: parts[0], tone: TONE.key, label: 'K' },
        { bytes: parts[1], tone: TONE.idx, label: 'ser32(i)' },
      ];
  return field(T.dataField, segs(s), { meta: T.bytes(parts.reduce((n, p) => n + p.length, 0)) });
}

const iField = (IL: Uint8Array, IR: Uint8Array) =>
  field(
    T.iField,
    segs([
      { bytes: IL, tone: TONE.il, label: 'IL' },
      { bytes: IR, tone: TONE.cc, label: 'IR' },
    ]),
    { meta: T.bytes(64) },
  );

function secpLevelCard(chain: 'btc' | 'eth', n: number, level: Level, step: bip32.SecpChild, xpubPrefix: bip32.ExtPrefix): string {
  const outputs = [
    dataField(step.dataParts, step.hardened),
    iField(step.IL, step.IR),
    field(T.childPrivSecp, hexv(step.node.privateKey, TONE.key)),
    field(T.childCc, hexv(step.node.chainCode, TONE.cc)),
    field(T.fingerprint, hexv(step.node.parentFingerprint), { note: T.fingerprintNote }),
  ];
  if (level.role === 'account') {
    outputs.push(
      field(T.accountXpub(`${xpubPrefix}pub`), textv(bip32.serialize(step.node, 'pub', xpubPrefix), 'mono'), {
        note: T.accountXpubNote,
      }),
    );
  }
  return card({
    id: `lv-${chain}-${n}`,
    step: levelSeg(level),
    title: T.levelTitle(n, T.roleName[level.role]),
    chain,
    explain: [roleText(level, chain), step.hardened ? T.hardenedSecp : T.normalSecp],
    inputs: [
      step.hardened
        ? field(T.parentPriv, hexv(step.parent.privateKey, TONE.key))
        : field(T.parentPub, hexv(step.parent.publicKey, TONE.key)),
      field(T.parentCc, hexv(step.parent.chainCode, TONE.cc)),
      indexField(level),
    ],
    fx: [step.hardened ? T.fxHardened : T.fxNormal, T.fxHmac, ...T.fxChildSecp],
    outputs,
  });
}

function edLevelCard(n: number, level: Level, step: EdChild): string {
  return card({
    id: `lv-sol-${n}`,
    step: levelSeg(level),
    title: T.levelTitle(n, T.roleName[level.role]),
    chain: 'sol',
    explain: [roleText(level, 'sol'), T.edDerive],
    inputs: [
      field(T.parentPriv, hexv(step.parent.privateKey, TONE.key)),
      field(T.parentCc, hexv(step.parent.chainCode, TONE.cc)),
      indexField(level),
    ],
    fx: [T.fxHardened, T.fxHmac, ...T.fxChildEd],
    outputs: [
      dataField(step.dataParts, true),
      iField(step.IL, step.IR),
      field(T.childPrivEd, hexv(step.node.privateKey, TONE.key)),
      field(T.childCc, hexv(step.node.chainCode, TONE.cc)),
    ],
  });
}

function secpPubCard(chain: 'btc' | 'eth', privateKey: Uint8Array, pub: bip32.SecpPublicKey): string {
  return card({
    title: T.pubTitle,
    chain,
    explain: T.pubSecpExplain,
    inputs: [field(T.privK, hexv(privateKey, TONE.key))],
    fx: T.pubSecpFx,
    outputs: [
      field(T.pubX, hexv(pub.x, 't1')),
      field(T.pubY, hexv(pub.y, 't2'), { note: T.pubParity(pub.yEven) }),
      field(
        T.pubCompressed,
        segs([
          { bytes: pub.compressed.slice(0, 1), tone: 't3', label: T.pubParity(pub.yEven) },
          { bytes: pub.x, tone: 't1', label: 'x' },
        ]),
        { meta: bytesMeta(pub.compressed) },
      ),
      field(
        T.pubUncompressed,
        segs([
          { bytes: pub.uncompressed.slice(0, 1), tone: 't3', label: '04' },
          { bytes: pub.x, tone: 't1', label: 'x' },
          { bytes: pub.y, tone: 't2', label: 'y' },
        ]),
        { meta: bytesMeta(pub.uncompressed) },
      ),
    ],
  });
}

function hash160Card(h: Hash160Step, inputLabel: string): string {
  return card({
    title: T.h160Title,
    chain: 'btc',
    explain: [T.h160Explain],
    inputs: [field(inputLabel, hexv(h.input, 't1'), { meta: bytesMeta(h.input) })],
    fx: T.h160Fx,
    outputs: [field(T.sha256Pub, hexv(h.sha)), field(T.h160Out, hexv(h.hash, 't1'), { meta: bytesMeta(h.hash) })],
  });
}

function base58Card(b: Base58CheckStep, explain: string): string {
  const version = Uint8Array.of(b.version);
  return card({
    title: T.b58Title,
    chain: 'btc',
    explain: [explain, T.b58Note],
    inputs: [field(T.legendHash, hexv(b.payload, 't1'), { meta: bytesMeta(b.payload) })],
    fx: T.b58Fx,
    outputs: [
      field(
        T.b58Payload,
        segs([
          { bytes: version, tone: 't3', label: T.legendVersion },
          { bytes: b.payload, tone: 't1', label: T.legendHash },
        ]),
      ),
      field(T.b58Checksum, hexv(b.checksum, 't4'), { meta: bytesMeta(b.checksum) }),
      field(
        T.b58Full,
        segs([
          { bytes: version, tone: 't3', label: T.legendVersion },
          { bytes: b.payload, tone: 't1', label: T.legendHash },
          { bytes: b.checksum, tone: 't4', label: T.legendChecksum2 },
        ]),
        { meta: bytesMeta(b.full) },
      ),
      field(T.address, textv(b.address, 'mono addr-big')),
    ],
  });
}

function bech32Card(s: Bech32Step): string {
  const a = s.address;
  const progLen = a.length - s.hrp.length - 1 - 1 - 6;
  const structure = segs([
    { text: a.slice(0, s.hrp.length), tone: 't3', label: T.partHrp },
    { text: '1', tone: 't0', label: T.partSep },
    { text: a.slice(s.hrp.length + 1, s.hrp.length + 2), tone: 't2', label: T.partVer },
    { text: a.slice(s.hrp.length + 2, s.hrp.length + 2 + progLen), tone: 't1', label: T.partProg },
    { text: a.slice(-6), tone: 't4', label: T.partSum },
  ]);
  const words = `<div class="val mono"><span class="seg t2">${s.version}</span> <span class="seg t1">${s.words.join(' ')}</span></div>`;
  const v1 = s.variant === 'bech32m';
  return card({
    title: v1 ? T.bech32mTitle : T.bech32Title,
    chain: 'btc',
    explain: v1 ? T.bech32mExplain : T.bech32Explain,
    inputs: [
      field(T.witnessVersion, textv(String(s.version), 'mono')),
      field(T.witnessProgram, hexv(s.program, 't1'), { meta: bytesMeta(s.program) }),
    ],
    fx: T.bech32Fx,
    outputs: [field(T.words5, words), field(T.structure, structure), field(T.address, textv(a, 'mono addr-big'))],
  });
}

function btcAddressCards(a: BtcAddress): string {
  switch (a.type) {
    case 'p2pkh':
      return hash160Card(a.h160, T.pubCompressed) + base58Card(a.b58, T.b58ExplainP2pkh);
    case 'p2sh-p2wpkh':
      return (
        hash160Card(a.h160, T.pubCompressed) +
        card({
          title: T.redeemTitle,
          chain: 'btc',
          explain: [T.redeemExplain],
          inputs: [field('HASH160', hexv(a.h160.hash, 't1'))],
          fx: T.redeemFx,
          outputs: [
            field(
              T.redeemScript,
              segs([
                { bytes: a.redeemScript.slice(0, 1), tone: 't5', label: '0x00' },
                { bytes: a.redeemScript.slice(1, 2), tone: 't3', label: '0x14' },
                { bytes: a.h160.hash, tone: 't1', label: 'HASH160' },
              ]),
              { meta: bytesMeta(a.redeemScript) },
            ),
            field(T.scriptHash, hexv(a.scriptHash.hash, 't1'), { meta: bytesMeta(a.scriptHash.hash) }),
          ],
        }) +
        base58Card(a.b58, T.b58ExplainP2sh)
      );
    case 'p2wpkh':
      return hash160Card(a.h160, T.pubCompressed) + bech32Card(a.segwit);
    case 'p2tr':
      return (
        card({
          title: T.tweakTitle,
          chain: 'btc',
          explain: T.tweakExplain,
          inputs: [field(T.internalKey, hexv(a.tweak.internal, 't1'), { meta: bytesMeta(a.tweak.internal) })],
          fx: T.tweakFx,
          outputs: [field(T.tweakValue, hexv(a.tweak.tweak, 't3')), field(T.outputKey, hexv(a.tweak.output, 't1'))],
        }) + bech32Card(a.segwit)
      );
  }
}

function checksBlock(checks: Check[]): string {
  return `<div class="block checks"><h4>${esc(T.checks)}</h4><ul>${checks
    .map((c) => `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? '✓' : '✗'} ${esc(T.checkName[c.what])}${c.ok ? '' : ` · ${esc(T.checkFail)}`}</li>`)
    .join('')}</ul><p class="fnote">${rich(T.checksNote)}</p></div>`;
}

function resultCard(chain: Chain, path: string, address: string, priv: string, checks: Check[]): string {
  return `<section class="card result chain-${chain}">
    <header class="card-head">${icons[chain]}<h3>${esc(T.resultTitle)}</h3><span class="tag mono">${esc(path)}</span></header>
    ${field(T.address, textv(address, 'mono addr-big'))}
    ${field(T.privFormat[chain], textv(priv, 'mono'), { note: T.privNote })}
    ${checksBlock(checks)}
  </section>`;
}

function btcPanel(r: BtcResult, s: ChainSettings['btc']): string {
  const prefix: bip32.ExtPrefix = s.type === 'p2wpkh' ? 'z' : s.type === 'p2sh-p2wpkh' ? 'y' : 'x';
  const controls =
    select('btc.type', T.btcType, BTC_TYPES.map((t) => [t, T.btcTypeName[t]]), s.type) +
    numberInput('btc.account', T.account, s.account) +
    select('btc.change', T.change, [['0', '0'], ['1', '1']], String(s.change), false) +
    numberInput('btc.index', T.index, s.index);
  const leaf = r.steps[r.steps.length - 1].node;
  return (
    pathBar('btc', r.levels, controls) +
    r.steps.map((st, i) => secpLevelCard('btc', i + 1, r.levels[i], st, prefix)).join('') +
    secpPubCard('btc', leaf.privateKey, r.pub) +
    btcAddressCards(r.address) +
    resultCard('btc', r.path, r.address.address, r.wif, r.checks)
  );
}

function ethPanel(r: EthResult, s: ChainSettings['eth']): string {
  const controls = numberInput('eth.account', T.account, s.account) + numberInput('eth.index', T.index, s.index);
  const leaf = r.steps[r.steps.length - 1].node;
  const a = r.address;
  const table = `<div class="eip55">${a.chars
    .map(
      (c) =>
        `<div class="cell${c.upper ? ' up' : ''}${/[0-9]/.test(c.char) ? ' digit' : ''}"><span>${c.char}</span><span class="nib">${c.nibble.toString(
          16,
        )}</span><span class="res">${c.upper ? c.char.toUpperCase() : c.char}</span></div>`,
    )
    .join('')}</div>`;
  return (
    pathBar('eth', r.levels, controls) +
    r.steps.map((st, i) => secpLevelCard('eth', i + 1, r.levels[i], st, 'x')).join('') +
    secpPubCard('eth', leaf.privateKey, r.pub) +
    card({
      title: T.keccakTitle,
      chain: 'eth',
      explain: T.keccakExplain,
      inputs: [field(T.xy, segs([{ bytes: a.xy.slice(0, 32), tone: 't1', label: 'x' }, { bytes: a.xy.slice(32), tone: 't2', label: 'y' }]), { meta: bytesMeta(a.xy) })],
      fx: T.keccakFx,
      outputs: [
        field(T.keccakOut, segs([{ bytes: a.hash.slice(0, 12), tone: 't0', label: T.first12 }, { bytes: a.raw, tone: 't3', label: T.last20 }])),
        field(T.last20, hexv(a.raw, 't3'), { meta: bytesMeta(a.raw) }),
      ],
    }) +
    card({
      title: T.eip55Title,
      chain: 'eth',
      explain: T.eip55Explain,
      inputs: [field(T.lowerAddr, textv(a.lower, 'mono'))],
      fx: T.eip55Fx,
      outputs: [field(T.eip55Hash, hexv(a.checksumHash)), field(T.eip55Table, table), field(T.address, textv(a.address, 'mono addr-big'))],
    }) +
    resultCard('eth', r.path, a.address, r.privateKeyHex, r.checks)
  );
}

function solPanel(r: SolResult, s: ChainSettings['sol']): string {
  const controls =
    select('sol.preset', T.solPreset, SOL_PRESETS.map((p) => [p, T.solPresetName[p]]), s.preset) +
    numberInput('sol.account', T.account, s.account);
  const leaf = r.steps[r.steps.length - 1].node;
  return (
    pathBar('sol', r.levels, controls, T.solPresetNote) +
    r.steps.map((st, i) => edLevelCard(i + 1, r.levels[i], st)).join('') +
    card({
      title: T.pubTitle,
      chain: 'sol',
      explain: T.pubEdExplain,
      inputs: [field(T.privK, hexv(leaf.privateKey, TONE.key))],
      fx: T.pubEdFx,
      outputs: [
        field(
          T.edHash,
          segs([
            { bytes: r.pub.hash.slice(0, 32), tone: 't1', label: T.edHashHead },
            { bytes: r.pub.hash.slice(32), tone: 't0', label: T.edHashTail },
          ]),
        ),
        field(T.edClamped, hexv(r.pub.clamped, 't1')),
        field(T.edScalar, textv(r.pub.scalar.toString(), 'mono')),
        field(T.edPub, hexv(r.pub.publicKey, 't2'), { meta: bytesMeta(r.pub.publicKey) }),
      ],
    }) +
    card({
      title: T.solAddrTitle,
      chain: 'sol',
      explain: [T.solAddrExplain],
      inputs: [field(T.edPub, hexv(r.pub.publicKey, 't2'))],
      fx: T.solAddrFx,
      outputs: [field(T.address, textv(r.address, 'mono addr-big'))],
    }) +
    resultCard('sol', r.path, r.address, r.secretKey, r.checks)
  );
}

export function results(r: PipelineResult, manual: boolean, chain: Chain, s: ChainSettings): string {
  if (!r.ok) return errorCard(r.error);
  const tabs = (['btc', 'eth', 'sol'] as Chain[])
    .map(
      (c) =>
        `<button role="tab" class="tab chain-${c}${c === chain ? ' active' : ''}" aria-selected="${c === chain}" data-act="chain" data-chain="${c}">${icons[c]}<span>${esc(
          T.chainName[c],
        )}</span></button>`,
    )
    .join('');
  const panel = chain === 'btc' ? btcPanel(r.btc, s.btc) : chain === 'eth' ? ethPanel(r.eth, s.eth) : solPanel(r.sol, s.sol);
  return `${entropyCard(r.mnemonic, manual)}${checksumCard(r.mnemonic)}${seedCard(r)}
    <div class="masters">${masterCard('secp', r)}${masterCard('ed', r)}</div>
    ${summary(r, chain)}
    <div class="tabs" role="tablist" id="chains">${tabs}</div>
    <div class="panel chain-${chain}" role="tabpanel">${panel}</div>`;
}
