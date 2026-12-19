// 页面状态、路由与事件。计算交给 core/pipeline，渲染交给 ui/view。
// 每一步是一页，地址形如 #/seed、#/btc/level-3；助记词只在内存里，不写进地址或本地存储。
import './style.css';
import { type BtcType } from './core/address';
import { TEST_MNEMONIC, WORD_COUNTS, type WordCount, entropyBytes, fromEntropy } from './core/bip39';
import type { SolPreset } from './core/paths';
import { type PipelineResult, type Settings, run } from './core/pipeline';
import { CHAINS, type Chain, type Lang, dicts } from './ui/i18n';
import { icons } from './ui/icons';
import { type Page, type ViewState, buildPages, esc, mnemonicLive, rich, setDict } from './ui/view';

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
  ['TRON', 'https://developers.tron.network/docs/account'],
];

interface State extends ViewState {
  lang: Lang;
  mode: 'random' | 'manual';
  words: WordCount;
  entropy: Uint8Array;
  text: string;
  passphrase: string;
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
  trx: { account: 0, index: 0 },
};

const app = document.getElementById('app')!;
const T = () => dicts[state.lang];

let result: PipelineResult;
let pages: Page[] = [];
let current = 0;

const routeId = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')) || 'mnemonic';

function settings(): Settings {
  return {
    source: state.mode === 'random' ? { mode: 'random', entropy: state.entropy } : { mode: 'manual', text: state.text },
    passphrase: state.passphrase,
    btc: state.btc,
    eth: state.eth,
    sol: state.sol,
    trx: state.trx,
  };
}

function compute() {
  result = run(settings());
  pages = buildPages(result, state);
}

// ---------- 各个区块 ----------

function header(): string {
  const t = T();
  return `<header class="top">
    <a class="brand" href="#/mnemonic"><img src="favicon.svg" alt="" width="32" height="32"><span>${esc(t.title)}</span></a>
    <button class="btn lang" data-act="lang" lang="${state.lang === 'zh' ? 'en' : 'zh-CN'}">${esc(t.switchLang)}</button>
  </header>`;
}

function nav(): string {
  const t = T();
  const item = (p: Page, i: number) =>
    `<a class="nitem${i === current ? ' active' : ''}" href="#/${p.id}"${i === current ? ' aria-current="step"' : ''}><span class="nnum">${i + 1}</span><span class="nlabel">${esc(
      p.nav,
    )}</span></a>`;
  const common = pages.filter((p) => !p.chain);
  const chain = pages.filter((p) => p.chain);
  const picker = result.ok
    ? `<div class="chainpick">${CHAINS.map(
        (c) =>
          `<a class="cpick chain-${c}${c === state.chain ? ' active' : ''}" href="#/${c}/path" title="${esc(t.chainName[c])}" aria-label="${esc(
            t.chainName[c],
          )}">${icons[c]}</a>`,
      ).join('')}</div>`
    : '';
  return `<div class="ngroup"><div class="nhead">${esc(t.groupCommon)}</div>${common.map((p) => item(p, pages.indexOf(p))).join('')}</div>
    ${
      result.ok
        ? `<div class="ngroup chain-${state.chain}"><div class="nhead">${esc(t.chainName[state.chain])}${picker}</div>${chain
            .map((p) => item(p, pages.indexOf(p)))
            .join('')}</div>`
        : ''
    }`;
}

function pager(): string {
  const t = T();
  const prev = pages[current - 1];
  const next = pages[current + 1];
  // 助记词无效时，第 1 步之后的页面只会提示回去，不让往后翻。
  const blocked = !result.ok && current === 0;
  return `<a class="btn${prev ? '' : ' disabled'}" ${prev ? `href="#/${prev.id}"` : 'aria-disabled="true"'}>← ${esc(t.prev)}</a>
    <span class="stepof">${esc(t.stepOf(current + 1, pages.length))}</span>
    <a class="btn primary${next && !blocked ? '' : ' disabled'}" ${next && !blocked ? `href="#/${next.id}"` : 'aria-disabled="true"'}>${esc(t.next)} →</a>`;
}

function controls(): string {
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
  return `<p class="intro">${rich(t.subtitle)}</p>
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
    <div id="live">${mnemonicLive(result, state.mode === 'manual')}</div>`;
}

function footer(): string {
  const t = T();
  return `<footer>
    <p><strong>${esc(t.refs)}</strong> · ${REFS.map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`).join(' · ')}</p>
    <p><a href="${REPO}" target="_blank" rel="noopener">${esc(t.source)}</a> · ${esc(t.license)} · ${esc(t.keysHint)}</p>
    <p class="muted">${esc(t.trademark)}</p>
  </footer>`;
}

// ---------- 渲染 ----------

function render() {
  const t = T();
  setDict(t);
  document.documentElement.lang = t.htmlLang;
  compute();
  const id = routeId();
  const chain = id.split('/')[0] as Chain;
  if (CHAINS.includes(chain) && chain !== state.chain) {
    state.chain = chain;
    pages = buildPages(result, state);
  }
  current = pages.findIndex((p) => p.id === id);
  if (current < 0) {
    // 换了地址类型或助记词变无效后，原来的页面可能不存在了。
    location.replace(CHAINS.includes(chain) && result.ok ? `#/${chain}/path` : '#/mnemonic');
    return;
  }
  const page = pages[current];
  document.title = `${page.nav} · ${t.title}`;
  const focused = document.activeElement?.id;
  app.innerHTML = `${header()}
    <div class="layout">
      <nav class="steps" id="nav" aria-label="${esc(t.groupCommon)}">${nav()}</nav>
      <main class="content">
        <progress id="progress" max="${pages.length}" value="${current + 1}"></progress>
        <div id="page">${page.id === 'mnemonic' ? controls() : page.render()}</div>
        <div class="pager" id="pager">${pager()}</div>
      </main>
    </div>
    ${footer()}`;
  if (focused) document.getElementById(focused)?.focus();
  document.querySelector('.nitem.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

/** 第 1 步输入时只重绘计算结果、导航和翻页，不动输入框。 */
function renderLive() {
  compute();
  document.getElementById('live')!.innerHTML = mnemonicLive(result, state.mode === 'manual');
  document.getElementById('nav')!.innerHTML = nav();
  document.getElementById('pager')!.innerHTML = pager();
  const progress = document.getElementById('progress') as HTMLProgressElement;
  progress.max = pages.length;
}

let timer: number | undefined;
const renderSoon = () => {
  clearTimeout(timer);
  timer = window.setTimeout(renderLive, 120);
};

const toIndex = (v: string) => Math.min(0x7fffffff, Math.max(0, Math.floor(Number(v)) || 0));

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});

document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if ((e.target as Element).closest('input, textarea, select')) return;
  const target = e.key === 'ArrowLeft' ? pages[current - 1] : e.key === 'ArrowRight' ? pages[current + 1] : undefined;
  if (!target || (e.key === 'ArrowRight' && !result.ok && current === 0)) return;
  location.hash = `#/${target.id}`;
});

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
      render();
      break;
    case 'mode': {
      const mode = el.dataset.mode as State['mode'];
      if (mode === state.mode) return;
      // 切到手动输入时带上当前的助记词，方便改一个词看看校验位怎么失败。
      if (mode === 'manual' && !state.text) state.text = fromEntropy(state.entropy).words.join(' ');
      state.mode = mode;
      render();
      break;
    }
    case 'regen':
      state.entropy = randomEntropy(state.words);
      renderLive();
      break;
    case 'sample':
      state.mode = 'manual';
      state.text = TEST_MNEMONIC;
      render();
      break;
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
    renderLive();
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
      const [chain, key] = name.split('.') as [Chain, string];
      (state[chain] as unknown as Record<string, number>)[key] = toIndex(el.value);
    }
  }
  render();
});

// 长值横向滑动：鼠标按住拖动即可左右滑（CSS 给 .val.mono 设了 ↔ 光标并隐藏了滚动条）。
// 只处理鼠标；触控板 / 触屏保持原生横滑。
let xdrag: { el: HTMLElement; startX: number; startLeft: number; moved: boolean; pid: number } | null = null;
app.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  const el = (e.target as Element).closest<HTMLElement>('.val.mono');
  if (!el || el.scrollWidth <= el.clientWidth) return;
  xdrag = { el, startX: e.clientX, startLeft: el.scrollLeft, moved: false, pid: e.pointerId };
});
app.addEventListener('pointermove', (e) => {
  if (!xdrag || e.pointerId !== xdrag.pid) return;
  const dx = e.clientX - xdrag.startX;
  if (!xdrag.moved) {
    if (Math.abs(dx) < 4) return; // 阈值内算点击，不拦截选词
    xdrag.moved = true;
    document.body.classList.add('xdragging');
    try {
      xdrag.el.setPointerCapture(xdrag.pid);
    } catch {
      // 捕获不到就算了，pointermove 仍能滚动
    }
  }
  xdrag.el.scrollLeft = xdrag.startLeft - dx;
  e.preventDefault();
});
const endXdrag = () => {
  if (!xdrag) return;
  try {
    xdrag.el.releasePointerCapture(xdrag.pid);
  } catch {
    // 忽略
  }
  document.body.classList.remove('xdragging');
  xdrag = null;
};
app.addEventListener('pointerup', endXdrag);
app.addEventListener('pointercancel', endXdrag);

render();
