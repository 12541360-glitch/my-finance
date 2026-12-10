import { CURRENCIES } from './defaults.js';

/**
 * 防止 XSS：所有使用者輸入輸出至 HTML 時皆須跳脫
 */
export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getCurrencyMeta(code = 'TWD') {
  return CURRENCIES[code] || CURRENCIES.TWD;
}

/**
 * 將使用者輸入的主單位金額（如 123.45 USD 或 500 TWD）轉為整數最小單位
 */
export function toMinor(majorValue, currency = 'TWD') {
  const meta = getCurrencyMeta(currency);
  const num = Number(majorValue);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * meta.minorUnit);
}

/**
 * 將整數最小單位轉回主單位數值
 */
export function fromMinor(minorValue, currency = 'TWD') {
  const meta = getCurrencyMeta(currency);
  const num = Number(minorValue) || 0;
  return num / meta.minorUnit;
}

/**
 * 格式化金額（以整數最小單位輸入）
 */
export function formatMoney(minorValue, currency = 'TWD', { signed = false, showCurrency = true } = {}) {
  const meta = getCurrencyMeta(currency);
  const major = fromMinor(minorValue, currency);
  const absMajor = Math.abs(major);
  const formatted = new Intl.NumberFormat('zh-TW', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals
  }).format(absMajor);

  let sign = '';
  if (major < 0) sign = '-';
  else if (signed && major > 0) sign = '+';

  return showCurrency ? `${sign}${meta.symbol} ${formatted}` : `${sign}${formatted}`;
}

/**
 * 格式化純 TWD 數值（已是元，支援小數四捨五入至整數）
 */
export function formatTwd(twdValue, { signed = false, showCurrency = true } = {}) {
  return formatMoney(Math.round(Number(twdValue) || 0), 'TWD', { signed, showCurrency });
}

export function formatPercent(ratioOrPct, { isRatio = false, signed = false, digits = 2 } = {}) {
  if (ratioOrPct === null || ratioOrPct === undefined || !Number.isFinite(Number(ratioOrPct))) {
    return '—';
  }
  const pct = isRatio ? Number(ratioOrPct) * 100 : Number(ratioOrPct);
  const sign = signed && pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(digits)}%`;
}

export function formatNumber(value, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return new Intl.NumberFormat('zh-TW', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits
  }).format(Number(value));
}

export function valueColorClass(num) {
  const n = Number(num) || 0;
  if (n > 0) return 'val-positive';
  if (n < 0) return 'val-negative';
  return 'val-neutral';
}

/**
 * 日期轉換工具（支援 Date / Firestore Timestamp / ISO string）
 */
export function toDate(input) {
  if (!input) return new Date();
  if (input instanceof Date) return input;
  if (typeof input.toDate === 'function') return input.toDate();
  if (typeof input.seconds === 'number') return new Date(input.seconds * 1000);
  return new Date(input);
}

export function formatDateISO(input) {
  const d = toDate(input);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateCompact(input) {
  return formatDateISO(input).replaceAll('-', '');
}

export function formatYearMonth(input) {
  const d = toDate(input);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftYearMonth(ym, deltaMonths) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return formatYearMonth(d);
}

/**
 * 計算兩個日期之間相隔的交易日數（簡化為工作日 Mon–Fri）
 * 依 PRD N4：超過 1 個交易日未更新時顯示「價格可能過期」
 */
export function businessDaysBetween(priceDateStr, refDate = new Date()) {
  if (!priceDateStr) return Infinity;
  const start = new Date(`${priceDateStr}T00:00:00`);
  const end = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  if (Number.isNaN(start.getTime()) || end <= start) return 0;

  let count = 0;
  const cur = new Date(start);
  cur.setDate(cur.getDate() + 1);
  while (cur <= end) {
    const day = cur.getDay();
    if (day !== 0 && day !== 6) count += 1;
    cur.setDate(cur.getDate() + 1);
  }
  return count;
}

export function isPriceStale(priceDateStr, refDate = new Date()) {
  if (!priceDateStr) return true;
  return businessDaysBetween(priceDateStr, refDate) > 1;
}

/**
 * 將任意外幣最小單位換算為 TWD（元，整數）
 */
export function convertMinorToTwd(minorAmount, currency = 'TWD', fxRates = {}) {
  const major = fromMinor(minorAmount, currency);
  if (currency === 'TWD') {
    return { twd: Math.round(major), rate: 1, rateDate: null, isFallback: false };
  }
  const pairKey = `${currency}TWD`;
  const fxDoc = fxRates[pairKey];
  if (fxDoc && Number(fxDoc.rate) > 0) {
    return {
      twd: Math.round(major * Number(fxDoc.rate)),
      rate: Number(fxDoc.rate),
      rateDate: fxDoc.rateDate || null,
      isFallback: false
    };
  }
  const fallback = getCurrencyMeta(currency).fallbackFxToTwd || 1;
  return {
    twd: Math.round(major * fallback),
    rate: fallback,
    rateDate: null,
    isFallback: true
  };
}
