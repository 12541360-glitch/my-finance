import { state } from '../state.js';
import {
  ACCOUNT_TYPE_MAP,
  HORIZON_MAP,
  TRADE_SIDE_MAP
} from '../utils/defaults.js';
import { computeAccountBalances } from '../utils/finance.js';
import { formatDateISO, fromMinor, toDate } from '../utils/format.js';

const TX_TYPE_LABELS = {
  expense: '支出',
  income: '收入',
  transfer: '轉帳',
  adjust: '餘額調整'
};

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

function normalizeForJson(value) {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      return value.toDate().toISOString();
    }
    if (typeof value.seconds === 'number' && typeof value.nanoseconds === 'number' && Object.keys(value).length <= 2) {
      return toDate(value).toISOString();
    }
    if (Array.isArray(value)) {
      return value.map(normalizeForJson);
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = normalizeForJson(v);
    }
    return out;
  }
  return value;
}

export function buildTransactionsCsv(transactions = [], accounts = [], categories = []) {
  const accMap = Object.fromEntries(accounts.map((a) => [a.id, a.name]));
  const catMap = Object.fromEntries(categories.map((c) => [c.id, c.name]));

  const headers = ['日期', '類型', '類別', '帳戶', '轉入帳戶', '金額', '幣別', '備註', '標籤'];
  const rows = transactions.map((t) => [
    formatDateISO(t.date),
    TX_TYPE_LABELS[t.type] || t.type,
    catMap[t.categoryId] || '',
    accMap[t.accountId] || '',
    accMap[t.toAccountId] || '',
    fromMinor(t.amount, t.currency || 'TWD'),
    t.currency || 'TWD',
    t.note || '',
    Array.isArray(t.tags) ? t.tags.join('|') : ''
  ]);

  return '\uFEFF' + [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function buildAccountsCsv(accounts = [], transactions = [], fxRates = {}) {
  const computed = computeAccountBalances(accounts, transactions, fxRates);

  const headers = [
    '帳戶名稱',
    '金融機構',
    '類型',
    '資產/負債',
    '幣別',
    '期初餘額',
    '即時餘額',
    '折合新台幣(TWD)',
    '用途期限',
    '計入淨資產',
    '狀態'
  ];

  const rows = computed.map((acc) => {
    const typeMeta = acc.typeMeta || ACCOUNT_TYPE_MAP[acc.type] || { label: acc.type, group: 'asset' };
    const currency = acc.currency || 'TWD';
    return [
      acc.name || '',
      acc.institution || '',
      typeMeta.label || acc.type || '',
      typeMeta.group === 'liability' ? '負債' : '資產',
      currency,
      fromMinor(acc.openingBalance || 0, currency),
      fromMinor(acc.balanceMinor || 0, currency),
      acc.balanceTwd || 0,
      HORIZON_MAP[acc.horizon] || acc.horizon || '',
      acc.includeInNetWorth === false ? '否' : '是',
      acc.archived ? '已封存' : '使用中'
    ];
  });

  return '\uFEFF' + [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function exportAllAsJson() {
  const dateTag = formatDateISO(new Date());
  const computedAccounts = computeAccountBalances(state.accounts, state.transactions, state.fxRates);
  const payload = normalizeForJson({
    exportedAt: new Date().toISOString(),
    app: 'WealthNote',
    version: '1.1',
    profile: state.profile,
    settings: state.settings,
    accounts: computedAccounts.map((a) => ({
      ...a,
      balanceMajor: fromMinor(a.balanceMinor, a.currency || 'TWD')
    })),
    categories: state.categories,
    transactions: state.transactions.map((t) => ({ ...t, date: formatDateISO(t.date) })),
    trades: state.trades.map((t) => ({ ...t, date: formatDateISO(t.date) })),
    assets: state.assets.map((a) => ({ ...a, valuedAt: formatDateISO(a.valuedAt) })),
    allocationTarget: state.allocationTarget,
    budgets: state.budgets || {},
    snapshots: state.snapshots
  });
  triggerDownload(
    `wealthnote-backup-${dateTag}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}

export function exportTransactionsAsCsv() {
  const dateTag = formatDateISO(new Date());
  const csv = buildTransactionsCsv(state.transactions, state.accounts, state.categories);
  triggerDownload(`wealthnote-transactions-${dateTag}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportAccountsAsCsv() {
  const dateTag = formatDateISO(new Date());
  const csv = buildAccountsCsv(state.accounts, state.transactions, state.fxRates);
  triggerDownload(`wealthnote-accounts-${dateTag}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportTradesAsCsv() {
  const dateTag = formatDateISO(new Date());
  const accMap = Object.fromEntries(state.accounts.map((a) => [a.id, a.name]));

  const headers = ['日期', '標的代號', '名稱', '市場', '類型', '股數/單位', '單價/金額/比率', '手續費', '稅額', '幣別', '帳戶', '備註'];
  const rows = state.trades.map((t) => [
    formatDateISO(t.date),
    t.symbol,
    t.name || '',
    t.market || 'TW',
    TRADE_SIDE_MAP[t.side] || t.side,
    t.quantity,
    t.price,
    t.fee || 0,
    t.tax || 0,
    t.currency || 'TWD',
    accMap[t.accountId] || '',
    t.note || ''
  ]);

  const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
  triggerDownload(`wealthnote-trades-${dateTag}.csv`, csv, 'text/csv;charset=utf-8');
}
