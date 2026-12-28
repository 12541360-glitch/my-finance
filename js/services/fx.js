import { state, setState, showToast } from '../state.js';
import { CURRENCIES } from '../utils/defaults.js';
import { convertMinorToTwd, formatDateISO } from '../utils/format.js';

export const FX_API_URL = 'https://open.er-api.com/v6/latest/TWD';
const FX_CACHE_KEY = 'wn_fx_rates_cache_v1';
const FX_SOURCE_NAME = 'ExchangeRate-API (open.er-api.com)';

/**
 * 解析 open.er-api.com/v6/latest/TWD 回傳資料
 * API 回傳格式為 1 TWD = X 外幣，需反算為 1 外幣 = (1 / X) TWD
 */
export function parseOpenErApiPayload(data) {
  if (!data || data.result !== 'success' || !data.rates || typeof data.rates !== 'object') {
    throw new Error('匯率 API 回傳格式異常');
  }

  let rateDate = formatDateISO(new Date());
  if (typeof data.time_last_update_unix === 'number' && data.time_last_update_unix > 0) {
    rateDate = formatDateISO(new Date(data.time_last_update_unix * 1000));
  } else if (data.time_last_update_utc) {
    const parsed = new Date(data.time_last_update_utc);
    if (!Number.isNaN(parsed.getTime())) {
      rateDate = formatDateISO(parsed);
    }
  }

  const ratesMap = {};
  for (const code of Object.keys(CURRENCIES)) {
    if (code === 'TWD') continue;
    const raw = Number(data.rates[code]);
    if (Number.isFinite(raw) && raw > 0) {
      const twdPerForeign = Number((1 / raw).toFixed(4));
      ratesMap[`${code}TWD`] = {
        pair: `${code}TWD`,
        rate: twdPerForeign,
        rateDate,
        source: FX_SOURCE_NAME
      };
    }
  }

  if (!ratesMap.USDTWD || !ratesMap.JPYTWD || !ratesMap.EURTWD) {
    throw new Error('匯率資料缺少必要幣別（USD / JPY / EUR）');
  }

  return { ratesMap, rateDate };
}

/**
 * 呼叫免金鑰公開匯率 API 取得即時匯率
 */
export async function fetchLiveFxRates({ timeoutMs = 8000 } = {}) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetch(FX_API_URL, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();
    return parseOpenErApiPayload(data);
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('連線逾時');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function readCachedFx() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(FX_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.ratesMap || !parsed.rateDate) return null;
    if (!parsed.ratesMap.USDTWD || !parsed.ratesMap.JPYTWD || !parsed.ratesMap.EURTWD) return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function writeCachedFx(ratesMap, rateDate) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      FX_CACHE_KEY,
      JSON.stringify({
        ratesMap,
        rateDate,
        cachedDate: formatDateISO(new Date()),
        fetchedAt: new Date().toISOString()
      })
    );
  } catch (_) {}
}

/**
 * 登入載入資料時初始化匯率：
 * - 若今日已有快取則先使用，否則主動呼叫公開 API
 * - 若 API 失敗則回傳空匯率表（自動退回 CURRENCIES 預設參考匯率）並標記錯誤訊息
 */
export async function initFxRates() {
  const today = formatDateISO(new Date());
  const cached = readCachedFx();
  if (cached && cached.cachedDate === today) {
    return {
      fxRates: cached.ratesMap,
      fxStatus: {
        loading: false,
        isFallback: false,
        lastUpdatedDate: cached.rateDate,
        fetchedAt: cached.fetchedAt || null,
        source: FX_SOURCE_NAME,
        error: null
      }
    };
  }

  try {
    const { ratesMap, rateDate } = await fetchLiveFxRates();
    writeCachedFx(ratesMap, rateDate);
    return {
      fxRates: ratesMap,
      fxStatus: {
        loading: false,
        isFallback: false,
        lastUpdatedDate: rateDate,
        fetchedAt: new Date().toISOString(),
        source: FX_SOURCE_NAME,
        error: null
      }
    };
  } catch (err) {
    const reason = err?.message || '網路異常';
    return {
      fxRates: {},
      fxStatus: {
        loading: false,
        isFallback: true,
        lastUpdatedDate: null,
        fetchedAt: null,
        source: '內建預設匯率',
        error: `無法取得即時匯率（${reason}），已退回預設參考匯率。`
      }
    };
  }
}

/**
 * 手動觸發「更新匯率」：強制重新呼叫 API；失敗時顯示錯誤提示並退回預設匯率
 */
export async function refreshFxRates({ silent = false } = {}) {
  if (state.fxStatus?.loading) return { ok: false, skipped: true };

  setState({
    fxStatus: {
      ...state.fxStatus,
      loading: true,
      error: null
    }
  });

  try {
    const { ratesMap, rateDate } = await fetchLiveFxRates();
    writeCachedFx(ratesMap, rateDate);
    setState({
      fxRates: ratesMap,
      fxStatus: {
        loading: false,
        isFallback: false,
        lastUpdatedDate: rateDate,
        fetchedAt: new Date().toISOString(),
        source: FX_SOURCE_NAME,
        error: null
      }
    });
    if (!silent) {
      showToast(`已更新最新匯率（更新日期：${rateDate}）`);
    }
    return { ok: true, rateDate, ratesMap };
  } catch (err) {
    const reason = err?.message || '網路異常';
    const errorMsg = `匯率更新失敗（${reason}），已退回預設參考匯率。`;
    setState({
      fxRates: {},
      fxStatus: {
        loading: false,
        isFallback: true,
        lastUpdatedDate: null,
        fetchedAt: null,
        source: '內建預設匯率',
        error: errorMsg
      }
    });
    if (!silent) {
      showToast(errorMsg, 'error');
    }
    return { ok: false, error: errorMsg };
  }
}

/**
 * 取得主要外幣對台幣的顯示清單（供畫面匯率列使用）
 */
export function getFxSummaryList(fxRates = state.fxRates, codes = ['USD', 'JPY', 'EUR', 'HKD']) {
  return codes
    .filter((code) => CURRENCIES[code] && code !== 'TWD')
    .map((code) => {
      const meta = CURRENCIES[code];
      const fx = convertMinorToTwd(meta.minorUnit, code, fxRates);
      return {
        code,
        name: meta.name,
        symbol: meta.symbol,
        rate: fx.rate,
        rateDate: fx.rateDate,
        isFallback: fx.isFallback
      };
    });
}
