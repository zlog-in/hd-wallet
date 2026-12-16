// 页面状态与事件。计算交给 core/pipeline，渲染交给 ui/view。
import './style.css';
import { type BtcType } from './core/address';
import { TEST_MNEMONIC, WORD_COUNTS, type WordCount, entropyBytes, fromEntropy } from './core/bip39';
import type { SolPreset } from './core/paths';
import { type Settings, run } from './core/pipeline';
import { type Chain, type Lang, dicts } from './ui/i18n';
import { type ChainSettings, esc, results, rich, setDict } from './ui/view';

const REPO = 'https://github.com/zlog-in/hd-wallet';
const LANG_KEY = 'hd-wallet.lang';

const REFS: [string, string][] = [
  ['BIP-39', 'https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki'],
  ['BIP-32', 'https://github.com/bitcoin/bips/blob/master/bip-0032.mediawiki'],
  ['BIP-44', 'https://github.com/bitcoin/bips/blob/master/bip-0044.mediawiki'],
  ['BIP-49', 'https://github.com/bitcoin/bips/blob/master/bip-0049.mediawiki'],
  ['BIP-84', 'https://github.com/bitcoin/bips/blob/master/bip-0084.mediawiki'],
  ['BIP-86', 'https://github.com/bitcoin/bips/blob/master/bip-0086.mediawiki'],
  ['BIP-173', 'https://github.com/bitcoin/bips/blob/master/bip-0173.mediawiki'],
  ['BIP-350', 'https://github.com/bitcoin/bips/blob/master/bip-0350.mediawiki'],
  ['SLIP-0010', 'https://github.com/satoshilabs/slips/blob/master/slip-0010.md'],
  ['SLIP-0044', 'https://github.com/satoshilabs/slips/blob/master/slip-0044.md'],
  ['EIP-55', 'https://eips.ethereum.org/EIPS/eip-55'],
];

interface State extends ChainSettings {
  lang: Lang;
  mode: 'random' | 'manual';
  words: WordCount;
  entropy: Uint8Array;
  text: string;
  passphrase: string;
  chain: Chain;
}

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // 隐私模式等情况下读不到本地存储，按浏览器语言来。
  }
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

const randomEntropy = (words: WordCount) => crypto.getRandomValues(new Uint8Array(entropyBytes(words)));

const state: State = {
  lang: initialLang(),
  mode: 'random',
  words: 12,
  entropy: randomEntropy(12),
  text: '',
  passphrase: '',
  chain: 'btc',
  btc: { type: 'p2wpkh', account: 0, change: 0, index: 0 },
  eth: { account: 0, index: 0 },
  sol: { preset: 'phantom', account: 0 },
};

const app = document.getElementById('app')!;
const T = () => dicts[state.lang];

function shell(): string {
  const t = T();
  const tab = (mode: State['mode'], label: string) =>
    `<button role="tab" class="mode${state.mode === mode ? ' active' : ''}" aria-selected="${state.mode === mode}" data-act="mode" data-mode="${mode}">${esc(label)}</button>`;
  const source =
    state.mode === 'random'
      ? `<div class="ctls">
          <label class="ctl"><span>${esc(t.wordCount)}</span><select id="words">${WORD_COUNTS.map(
            (n) => `<option value="${n}"${n === state.words ? ' selected' : ''}>${n}</option>`,
          ).join('')}</select></label>
          <button class="btn" data-act="regen">${esc(t.regenerate)}</button>
        </div>`
      : `<textarea id="mnemonic" rows="3" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="${esc(
          t.placeholder,
        )}">${esc(state.text)}</textarea>`;
  return `<header class="top">
      <div><h1>${esc(t.title)}</h1><p class="muted">${rich(t.subtitle)}</p></div>
      <button class="btn lang" data-act="lang" lang="${state.lang === 'zh' ? 'en' : 'zh-CN'}">${esc(t.switchLang)}</button>
    </header>
    <p class="warning" role="note">${rich(t.warning)}</p>
    <section class="card controls">
      <header class="card-head"><h2>${esc(t.mnemonic)}</h2></header>
      <div class="modes" role="tablist">${tab('random', t.modeRandom)}${tab('manual', t.modeManual)}</div>
      ${source}
      <p class="fnote"><button class="link" data-act="sample">${esc(t.useSample)}</button> · ${rich(t.sampleNote)}</p>
      <label class="ctl wide"><span>${esc(t.passphrase)}</span><input id="passphrase" type="text" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="${esc(
        t.passphrasePlaceholder,
      )}" value="${esc(state.passphrase)}"></label>
      <p class="fnote">${rich(t.passphraseNote)}</p>
    </section>
    <div id="results"></div>
    <footer>
      <p><strong>${esc(t.refs)}</strong> · ${REFS.map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`).join(' · ')}</p>
      <p><a href="${REPO}" target="_blank" rel="noopener">${esc(t.source)}</a> · ${esc(t.license)}</p>
      <p class="muted">${esc(t.trademark)}</p>
    </footer>`;
}

function settings(): Settings {
  return {
    source: state.mode === 'random' ? { mode: 'random', entropy: state.entropy } : { mode: 'manual', text: state.text },
    passphrase: state.passphrase,
    btc: state.btc,
    eth: state.eth,
    sol: state.sol,
  };
}

function renderResults() {
  const focused = document.activeElement?.id;
  document.getElementById('results')!.innerHTML = results(run(settings()), state.mode === 'manual', state.chain, state);
  if (focused) document.getElementById(focused)?.focus();
}

function renderAll() {
  const t = T();
  setDict(t);
  document.documentElement.lang = t.htmlLang;
  document.title = t.title;
  app.innerHTML = shell();
  renderResults();
}

let timer: number | undefined;
const renderSoon = () => {
  clearTimeout(timer);
  timer = window.setTimeout(renderResults, 120);
};

const toIndex = (v: string) => Math.min(0x7fffffff, Math.max(0, Math.floor(Number(v)) || 0));

app.addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLElement>('[data-act]');
  if (!el) return;
  switch (el.dataset.act) {
    case 'lang':
      state.lang = state.lang === 'zh' ? 'en' : 'zh';
      try {
        localStorage.setItem(LANG_KEY, state.lang);
      } catch {
        // 存不了就只在本次访问生效。
      }
      renderAll();
      break;
    case 'mode': {
      const mode = el.dataset.mode as State['mode'];
      if (mode === state.mode) return;
      // 切到手动输入时带上当前的助记词，方便改一个词看看校验位怎么失败。
      if (mode === 'manual' && !state.text) state.text = fromEntropy(state.entropy).words.join(' ');
      state.mode = mode;
      renderAll();
      break;
    }
    case 'regen':
      state.entropy = randomEntropy(state.words);
      renderResults();
      break;
    case 'sample':
      state.mode = 'manual';
      state.text = TEST_MNEMONIC;
      renderAll();
      break;
    case 'chain': {
      state.chain = el.dataset.chain as Chain;
      const fromSummary = el.classList.contains('tile');
      renderResults();
      if (fromSummary) document.getElementById('chains')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      break;
    }
  }
});

app.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === 'mnemonic') state.text = el.value;
  else if (el.id === 'passphrase') state.passphrase = el.value;
  else return;
  renderSoon();
});

app.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.id === 'words') {
    state.words = Number(el.value) as WordCount;
    state.entropy = randomEntropy(state.words);
    renderResults();
    return;
  }
  const name = el.dataset.field;
  if (!name) return;
  switch (name) {
    case 'btc.type':
      state.btc.type = el.value as BtcType;
      break;
    case 'sol.preset':
      state.sol.preset = el.value as SolPreset;
      break;
    default: {
      const [chain, key] = name.split('.') as ['btc' | 'eth' | 'sol', string];
      (state[chain] as unknown as Record<string, number>)[key] = toIndex(el.value);
    }
  }
  renderResults();
});

renderAll();
