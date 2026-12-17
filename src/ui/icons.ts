// 各条链的图标，按各自标志简化重绘。
import type { Chain } from './i18n';

export const icons: Record<Chain, string> = {
  btc: `<svg viewBox="0 0 32 32" class="icon" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#F7931A"/><g transform="rotate(14 16 16)" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M10 9.5h7.1a3.1 3.1 0 0 1 0 6.2H11.6M11.6 15.7h6.6a3.4 3.4 0 0 1 0 6.8H10M11.6 9.5v13"/><path d="M13.6 7.2v2.3M16.4 7.2v2.3M13.6 22.5v2.3M16.4 22.5v2.3"/></g></svg>`,
  eth: `<svg viewBox="0 0 32 32" class="icon" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#627EEA"/><g fill="#fff"><path fill-opacity=".6" d="M16.5 4v8.87l7.5 3.35z"/><path d="M16.5 4L9 16.22l7.5-3.35z"/><path fill-opacity=".6" d="M16.5 21.97V28L24 17.62z"/><path d="M16.5 28v-6.03L9 17.62z"/><path fill-opacity=".2" d="M16.5 20.57l7.5-4.35-7.5-3.35z"/><path fill-opacity=".6" d="M9 16.22l7.5 4.35v-7.7z"/></g></svg>`,
  sol: `<svg viewBox="0 0 32 32" class="icon" aria-hidden="true"><defs><linearGradient id="sol-gradient" x1="8" y1="23" x2="24" y2="9" gradientUnits="userSpaceOnUse"><stop stop-color="#9945FF"/><stop offset="1" stop-color="#14F195"/></linearGradient></defs><circle cx="16" cy="16" r="16" fill="#101018"/><g fill="url(#sol-gradient)"><path d="M11 9.4h13.2l-3.2 3.2H7.8z"/><path d="M7.8 14.4H21l3.2 3.2H11z"/><path d="M11 19.4h13.2l-3.2 3.2H7.8z"/></g></svg>`,
  trx: `<svg viewBox="0 0 32 32" class="icon" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#EF0027"/><g fill="none" stroke="#fff" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M7.5 8.5l15.2 3.7 2.8 2.8-10.4 11.7z"/><path d="M7.5 8.5l11.6 9.8 6.4-3.3M19.1 18.3l-4 7.4M22.7 12.2l-3.6 6.1"/></g></svg>`,
};
