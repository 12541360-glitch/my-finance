import { state } from '../state.js';
import { CURRENCIES } from '../utils/defaults.js';
import { escapeHtml } from '../utils/format.js';
import { getFxSummaryList, refreshFxRates } from '../services/fx.js';

/**
 * 產生「匯率更新日期＋即時匯率摘要＋手動更新匯率按鈕＋錯誤退回警示」HTML
 */
export function renderFxStatusBarHtml({ compact = false } = {}) {
  const status = state.fxStatus || {};
  const list = getFxSummaryList(state.fxRates, compact ? ['USD', 'JPY', 'EUR'] : ['USD', 'JPY', 'EUR', 'HKD']);
  const isFallback = Boolean(status.isFallback || !status.lastUpdatedDate);
  const dateText = status.lastUpdatedDate ? status.lastUpdatedDate : '預設參考匯率';

  const ratesPills = list
    .map(
      (item) => `
        <span class="badge num" title="${escapeHtml(item.name)}兌新台幣">
          ${escapeHtml(item.code)}/TWD <strong>${item.rate}</strong>
        </span>
      `
    )
    .join('');

  return `
    <section class="card" style="padding:${compact ? '0.85rem 1rem' : '1rem 1.25rem'};">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
          <span class="badge ${isFallback ? 'badge-warning' : 'badge-info'}">
            ${isFallback ? '⚠️ 預設匯率' : '🌐 即時匯率'}
          </span>
          <span class="text-sm text-secondary">
            匯率更新日期：<strong class="num">${escapeHtml(dateText)}</strong>
          </span>
          <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
            ${ratesPills}
          </div>
        </div>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          data-action="refresh-fx"
          ${status.loading ? 'disabled' : ''}
        >
          ${status.loading ? '⏳ 更新匯率中...' : '🔄 更新匯率'}
        </button>
      </div>
      ${
        status.error
          ? `<div class="alert alert-danger text-sm" role="alert" style="margin-top:0.7rem;padding:0.65rem 0.85rem;">
              ⚠️ ${escapeHtml(status.error)}（目前退回預設匯率：USD ${CURRENCIES.USD.fallbackFxToTwd}、JPY ${CURRENCIES.JPY.fallbackFxToTwd}、EUR ${CURRENCIES.EUR.fallbackFxToTwd}）
            </div>`
          : ''
      }
    </section>
  `;
}

/**
 * 綁定手動「更新匯率」按鈕事件
 */
export function bindFxStatusBarEvents(container) {
  container.querySelectorAll('[data-action="refresh-fx"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      refreshFxRates();
    });
  });
}
