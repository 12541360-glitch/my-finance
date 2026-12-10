import { state } from '../state.js';
import { formatDateISO, fromMinor } from '../utils/format.js';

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

export function exportAllAsJson() {
  const dateTag = formatDateISO(new Date());
  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'WealthNote',
    version: '1.0',
    profile: state.profile,
    settings: state.settings,
    accounts: state.accounts,
    categories: state.categories,
    transactions: state.transactions.map((t) => ({ ...t, date: formatDateISO(t.date) })),
    trades: state.trades.map((t) => ({ ...t, date: formatDateISO(t.date) })),
    assets: state.assets.map((a) => ({ ...a, valuedAt: formatDateISO(a.valuedAt) })),
    allocationTarget: state.allocationTarget,
    snapshots: state.snapshots
  };
  triggerDownload(
    `wealthnote-backup-${dateTag}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}

export function exportTransactionsAsCsv() {
  const dateTag = formatDateISO(new Date());
  const accMap = Object.fromEntries(state.accounts.map((a) => [a.id, a.name]));
  const catMap = Object.fromEntries(state.categories.map((c) => [c.id, c.name]));

  const headers = ['日期', '類型', '類別', '帳戶', '轉入帳戶', '金額', '幣別', '備註', '標籤'];
  const rows = state.transactions.map((t) => [
    formatDateISO(t.date),
    t.type,
    catMap[t.categoryId] || '',
    accMap[t.accountId] || '',
    accMap[t.toAccountId] || '',
    fromMinor(t.amount, t.currency || 'TWD'),
    t.currency || 'TWD',
    t.note || '',
    Array.isArray(t.tags) ? t.tags.join('|') : ''
  ]);

  const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
  triggerDownload(`wealthnote-transactions-${dateTag}.csv`, csv, 'text/csv;charset=utf-8');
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
    t.side,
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
