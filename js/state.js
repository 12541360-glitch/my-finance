import { DEFAULT_ALLOCATION_TARGET, DEFAULT_SETTINGS } from './utils/defaults.js';
import { formatYearMonth } from './utils/format.js';

const listeners = new Set();

export const state = {
  authReady: false,
  user: null,
  profile: null,
  settings: { ...DEFAULT_SETTINGS },
  accounts: [],
  categories: [],
  transactions: [],
  trades: [],
  assets: [],
  allocationTarget: {
    targets: { ...DEFAULT_ALLOCATION_TARGET.targets },
    driftThreshold: DEFAULT_ALLOCATION_TARGET.driftThreshold
  },
  budgets: {},
  snapshots: [],
  marketPrices: {},
  fxRates: {},
  fxStatus: {
    loading: false,
    isFallback: true,
    lastUpdatedDate: null,
    fetchedAt: null,
    source: '內建預設匯率',
    error: null
  },
  dataLoaded: false,
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  selectedMonth: formatYearMonth(new Date()),
  lastAccountId: typeof localStorage !== 'undefined' ? localStorage.getItem('wn_last_account_id') || '' : ''
};

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify() {
  for (const fn of listeners) {
    try {
      fn(state);
    } catch (err) {
      console.error('[WealthNote] state listener error:', err);
    }
  }
}

export function setState(patch) {
  Object.assign(state, patch);
  notify();
}

export function setLastAccountId(accountId) {
  state.lastAccountId = accountId || '';
  try {
    if (accountId) localStorage.setItem('wn_last_account_id', accountId);
    else localStorage.removeItem('wn_last_account_id');
  } catch (_) {}
}

export function resetUserData() {
  state.user = null;
  state.profile = null;
  state.settings = { ...DEFAULT_SETTINGS };
  state.accounts = [];
  state.categories = [];
  state.transactions = [];
  state.trades = [];
  state.assets = [];
  state.allocationTarget = {
    targets: { ...DEFAULT_ALLOCATION_TARGET.targets },
    driftThreshold: DEFAULT_ALLOCATION_TARGET.driftThreshold
  };
  state.budgets = {};
  state.snapshots = [];
  state.marketPrices = {};
  state.fxRates = {};
  state.fxStatus = {
    loading: false,
    isFallback: true,
    lastUpdatedDate: null,
    fetchedAt: null,
    source: '內建預設匯率',
    error: null
  };
  state.dataLoaded = false;
  notify();
}

/**
 * 套用深淺色主題與台股／國際配色設定到 <html>
 */
export function applyAppearance(settings = state.settings) {
  const html = document.documentElement;
  const themePref = settings?.theme || 'system';
  let resolvedTheme = themePref;
  if (themePref === 'system' && typeof window !== 'undefined' && window.matchMedia) {
    resolvedTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  html.setAttribute('data-theme', resolvedTheme);
  html.setAttribute('data-color-scheme', settings?.colorScheme || 'tw');
}

/**
 * 簡易 Toast 通知
 */
export function showToast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'toast-error' : ''}`;
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3200);
}
