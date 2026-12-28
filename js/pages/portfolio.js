import { state, showToast } from '../state.js';
import {
  saveTrade,
  deleteTrade,
  saveCustomMarketPrice,
  clearCustomMarketPrice
} from '../services/db.js';
import { computePortfolio } from '../utils/finance.js';
import { MARKETS, TRADE_SIDES, TRADE_SIDE_MAP } from '../utils/defaults.js';
import {
  escapeHtml,
  formatDateISO,
  formatNumber,
  formatPercent,
  formatTwd,
  getCurrencyMeta,
  toDate,
  valueColorClass
} from '../utils/format.js';
import {
  openFormulaModal,
  buildHoldingFormulaPayload
} from '../components/formula-modal.js';
import { bindFxStatusBarEvents, renderFxStatusBarHtml } from '../components/fx-bar.js';
import { renderAppFooterHtml } from '../components/nav.js';

let activeTab = 'holdings'; // 'holdings' | 'trades'

function formatMajorCurrency(majorValue, currency = 'TWD', { signed = false } = {}) {
  const meta = getCurrencyMeta(currency);
  const num = Number(majorValue) || 0;
  const absVal = Math.abs(num);
  let sign = '';
  if (num < 0) sign = '-';
  else if (signed && num > 0) sign = '+';
  const digits = meta.decimals > 0 ? meta.decimals : 2;
  return `${sign}${meta.symbol} ${formatNumber(absVal, digits)}`;
}

export function renderPortfolioPage(container) {
  const portfolio = computePortfolio(state.trades, state.marketPrices, state.fxRates, new Date());
  const { holdings, summary } = portfolio;
  const accMap = Object.fromEntries(state.accounts.map((a) => [a.id, a]));
  const sortedTradesDesc = [...state.trades].sort(
    (a, b) => toDate(b.date) - toDate(a.date)
  );

  container.innerHTML = `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">投資績效（台股／美股／ETF）</h1>
          <p class="page-subtitle">支援台股（TWD）與美股（USD，如 MU、AAPL），平均成本法即時計算，點擊數字可展開公式與交易來源。</p>
        </div>
        <button type="button" id="btn-add-trade" class="btn btn-primary">＋ 新增投資交易</button>
      </div>

      ${renderFxStatusBarHtml({ compact: true })}

      ${
        summary.staleCount > 0
          ? `<div class="alert alert-warning">
              ⚠️ 目前有 <strong>${summary.staleCount}</strong> 檔持股的報價超過 1 個交易日未更新或尚無官方收盤價，已於下方標示資料日期與狀態（N4）。
            </div>`
          : ''
      }

      <div class="grid-4">
        <div class="card">
          <div class="text-sm text-secondary">持股市值（折合 TWD）</div>
          <div class="kpi-value num" style="margin-top:0.35rem;">${formatTwd(summary.marketValueTwd)}</div>
          <div class="text-xs text-muted" style="margin-top:0.25rem;">持有成本：${formatTwd(summary.costBasisTwd)}</div>
        </div>
        <div class="card">
          <div class="text-sm text-secondary">未實現損益（點數字看公式）</div>
          <div class="kpi-value num ${valueColorClass(summary.unrealizedPnlTwd)}" style="margin-top:0.35rem;">
            <button type="button" class="kpi-trace-btn" data-summary-formula="unrealized">${formatTwd(summary.unrealizedPnlTwd, { signed: true })}</button>
          </div>
          <div class="text-xs ${valueColorClass(summary.unrealizedReturnPct)}" style="margin-top:0.25rem;">${formatPercent(summary.unrealizedReturnPct, { signed: true })}</div>
        </div>
        <div class="card">
          <div class="text-sm text-secondary">已實現損益＋股利</div>
          <div class="kpi-value num ${valueColorClass(summary.realizedPnlTwd + summary.dividendIncomeTwd)}" style="margin-top:0.35rem;">
            <button type="button" class="kpi-trace-btn" data-summary-formula="total">${formatTwd(summary.realizedPnlTwd + summary.dividendIncomeTwd, { signed: true })}</button>
          </div>
          <div class="text-xs text-muted" style="margin-top:0.25rem;">已實現 ${formatTwd(summary.realizedPnlTwd, { signed: true })}・股利 ${formatTwd(summary.dividendIncomeTwd)}</div>
        </div>
        <div class="card">
          <div class="text-sm text-secondary">總報酬率／年化 XIRR</div>
          <div class="kpi-value num ${valueColorClass(summary.totalReturnPct)}" style="margin-top:0.35rem;">
            <button type="button" class="kpi-trace-btn" data-summary-formula="xirr">${formatPercent(summary.totalReturnPct, { signed: true })}</button>
          </div>
          <div class="text-xs text-secondary" style="margin-top:0.25rem;">
            XIRR：<strong>${summary.xirrPct !== null ? formatPercent(summary.xirrPct, { signed: true }) : '—'}</strong>
          </div>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
        <div class="segmented">
          <button type="button" class="segmented-btn ${activeTab === 'holdings' ? 'active' : ''}" data-ptab="holdings">持股與績效（${holdings.length}）</button>
          <button type="button" class="segmented-btn ${activeTab === 'trades' ? 'active' : ''}" data-ptab="trades">交易紀錄（${state.trades.length}）</button>
        </div>
        <span class="text-xs text-muted">所有報酬率僅由交易紀錄計算，不可手動竄改（N3）。</span>
      </div>

      ${
        activeTab === 'holdings'
          ? renderHoldingsSection(holdings)
          : renderTradesSection(sortedTradesDesc, accMap)
      }

      ${renderAppFooterHtml()}
    </div>
  `;

  bindFxStatusBarEvents(container);

  container.querySelector('#btn-add-trade')?.addEventListener('click', () => openTradeModal());
  container.querySelector('#btn-empty-trade')?.addEventListener('click', () => openTradeModal());

  container.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.ptab;
      renderPortfolioPage(container);
    });
  });

  // 總覽卡片公式追溯
  container.querySelectorAll('[data-summary-formula]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.summaryFormula;
      if (kind === 'unrealized') {
        openFormulaModal({
          title: '投資組合未實現損益',
          formula: '總未實現損益 = 全部持股現值總和 − 全部持有成本總和',
          substitution: `${formatTwd(summary.marketValueTwd)} − ${formatTwd(summary.costBasisTwd)}`,
          resultText: `${formatTwd(summary.unrealizedPnlTwd, { signed: true })}（${formatPercent(summary.unrealizedReturnPct, { signed: true })}）`,
          priceInfo: '各標的以公用收盤報價（或無收盤價時以最近成交價）折算 TWD',
          trades: state.trades
        });
      } else if (kind === 'total') {
        openFormulaModal({
          title: '投資組合總損益與總報酬率',
          formula: '總損益 = 未實現損益 + 已實現損益 + 現金股利；總報酬率 = 總損益 ÷ 累計買進投入',
          substitution: `(${formatTwd(summary.unrealizedPnlTwd)} + ${formatTwd(summary.realizedPnlTwd)} + ${formatTwd(summary.dividendIncomeTwd)}) ÷ ${formatTwd(summary.totalBuyOutflowTwd)}`,
          resultText: `${formatTwd(summary.totalPnlTwd, { signed: true })}（${formatPercent(summary.totalReturnPct, { signed: true })}）`,
          priceInfo: '依平均成本法即時計算',
          trades: state.trades
        });
      } else {
        openFormulaModal({
          title: '投資組合資金加權年化報酬率（XIRR）',
          formula: 'Σ [ Cᵢ / (1 + r)^((dᵢ − d₀) / 365) ] = 0',
          substitution: `共 ${summary.cashflowCount} 筆折合 TWD 現金流，含期末持股市值 ${formatTwd(summary.marketValueTwd)}`,
          resultText: summary.xirrPct !== null ? formatPercent(summary.xirrPct, { signed: true }) : '需至少跨日之投入與市值／賣出紀錄',
          priceInfo: `檢視基準日：${formatDateISO(new Date())}`,
          trades: state.trades
        });
      }
    });
  });

  // 單一標的公式追溯
  container.querySelectorAll('[data-holding-formula]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [symbol, metric] = btn.dataset.holdingFormula.split(':');
      const holding = holdings.find((h) => h.symbol === symbol);
      if (holding) openFormulaModal(buildHoldingFormulaPayload(holding, metric));
    });
  });

  // 手動更新參考市價（美股 MU 等標的即時計算未實現損益）
  container.querySelectorAll('[data-update-price]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const symbol = btn.dataset.updatePrice;
      const holding = holdings.find((h) => h.symbol === symbol);
      if (holding) openUpdatePriceModal(holding);
    });
  });

  // 編輯與刪除交易
  container.querySelectorAll('[data-edit-trade]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const trade = state.trades.find((t) => t.id === btn.dataset.editTrade);
      if (trade) openTradeModal(trade);
    });
  });

  container.querySelectorAll('[data-del-trade]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('確定刪除此筆投資交易嗎？持股成本與績效將立即重新計算。')) return;
      await deleteTrade(btn.dataset.delTrade);
      showToast('已刪除投資交易');
    });
  });
}

function renderHoldingsSection(holdings) {
  if (holdings.length === 0) {
    return `
      <div class="card empty-state">
        <div class="empty-state-icon">📈</div>
        <p>尚未記錄任何投資交易（例如台股 0050、2330 或美股 MU、AAPL）</p>
        <button type="button" id="btn-empty-trade" class="btn btn-primary">新增第一筆交易</button>
      </div>
    `;
  }

  return `
    <section class="card">
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>標的</th>
              <th class="right">持有股數</th>
              <th class="right">平均成本</th>
              <th class="right">參考市價與日期</th>
              <th class="right">現值（TWD）</th>
              <th class="right">未實現損益</th>
              <th class="right">已實現／股利</th>
              <th class="right">總報酬／XIRR</th>
            </tr>
          </thead>
          <tbody>
            ${holdings
              .map(
                (h) => `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:0.35rem;flex-wrap:wrap;">
                      <strong>${escapeHtml(h.symbol)}</strong>
                      <span class="badge ${h.market === 'US' ? 'badge-info' : ''}">${escapeHtml(h.market)} · ${escapeHtml(h.currency)}</span>
                    </div>
                    <div class="text-xs text-secondary">${escapeHtml(h.name)}</div>
                  </td>
                  <td class="right num">${formatNumber(h.shares, 4)}</td>
                  <td class="right num">${h.shares > 0 ? formatMajorCurrency(h.avgCost, h.currency) : '—'}</td>
                  <td class="right">
                    <div class="num" style="font-weight:600;">${formatMajorCurrency(h.currentPrice, h.currency)}</div>
                    <div class="text-xs text-muted">日期：${escapeHtml(h.priceDate || '無')}</div>
                    <div style="display:flex;justify-content:flex-end;align-items:center;gap:0.3rem;flex-wrap:wrap;margin-top:0.2rem;">
                      ${
                        h.isManualPrice
                          ? '<span class="badge badge-info">手動參考價</span>'
                          : h.shares > 0 && h.isEstimated
                            ? '<span class="badge badge-warning">暫以成交價估算</span>'
                            : h.shares > 0 && h.isStale
                              ? '<span class="badge badge-warning">價格可能過期</span>'
                              : ''
                      }
                      <button type="button" class="btn btn-ghost btn-sm" data-update-price="${escapeHtml(h.symbol)}" style="padding:0.1rem 0.45rem;min-height:26px;font-size:0.78rem;">✏️ 更新市價</button>
                    </div>
                  </td>
                  <td class="right num" style="font-weight:700;">
                    <div>${formatTwd(h.marketValueTwd)}</div>
                    ${
                      h.currency !== 'TWD'
                        ? `<div class="text-xs text-secondary" style="font-weight:500;">${formatMajorCurrency(h.marketValue, h.currency)}</div>
                           <div class="text-xs text-muted" style="font-weight:400;">匯率 ${h.fxRate}</div>`
                        : ''
                    }
                  </td>
                  <td class="right num ${valueColorClass(h.unrealizedPnlTwd)}">
                    <button type="button" class="kpi-trace-btn" data-holding-formula="${escapeHtml(h.symbol)}:unrealized">
                      ${formatTwd(h.unrealizedPnlTwd, { signed: true })}
                    </button>
                    ${
                      h.currency !== 'TWD'
                        ? `<div class="text-xs">${formatMajorCurrency(h.unrealizedPnl, h.currency, { signed: true })}</div>`
                        : ''
                    }
                    <div class="text-xs">${formatPercent(h.unrealizedReturnPct, { signed: true })}</div>
                  </td>
                  <td class="right num text-secondary">
                    <div>已實現：${formatTwd(h.realizedPnlTwd, { signed: true })}</div>
                    <div class="text-xs">股利：${formatTwd(h.dividendIncomeTwd)}</div>
                  </td>
                  <td class="right num ${valueColorClass(h.totalReturnPct)}">
                    <button type="button" class="kpi-trace-btn" data-holding-formula="${escapeHtml(h.symbol)}:totalReturn">
                      ${formatPercent(h.totalReturnPct, { signed: true })}
                    </button>
                    <div class="text-xs text-secondary">
                      <button type="button" class="kpi-trace-btn" data-holding-formula="${escapeHtml(h.symbol)}:xirr">
                        XIRR ${h.xirrPct !== null ? formatPercent(h.xirrPct, { signed: true }) : '—'}
                      </button>
                    </div>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderTradesSection(trades, accMap) {
  if (trades.length === 0) {
    return `
      <div class="card empty-state">
        <div class="empty-state-icon">📄</div>
        <p>尚無投資交易紀錄</p>
      </div>
    `;
  }

  return `
    <section class="card">
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>日期</th>
              <th>標的</th>
              <th>動作</th>
              <th>證券帳戶</th>
              <th class="right">股數／單位</th>
              <th class="right">單價／金額／比率</th>
              <th class="right">手續費／稅</th>
              <th class="right">操作</th>
            </tr>
          </thead>
          <tbody>
            ${trades
              .map(
                (t) => `
                <tr>
                  <td class="num text-secondary" style="white-space:nowrap;">${formatDateISO(t.date)}</td>
                  <td>
                    <strong>${escapeHtml(t.symbol)}</strong>
                    <span class="badge ${(t.market || 'TW') === 'US' ? 'badge-info' : ''}" style="margin-left:0.25rem;">${escapeHtml(t.market || 'TW')}</span>
                    ${t.name ? ` <span class="text-xs text-secondary">${escapeHtml(t.name)}</span>` : ''}
                  </td>
                  <td><span class="badge">${escapeHtml(TRADE_SIDE_MAP[t.side] || t.side)}</span></td>
                  <td class="text-secondary">${escapeHtml(accMap[t.accountId]?.name || '未指定')}</td>
                  <td class="right num">${formatNumber(t.quantity, 4)}</td>
                  <td class="right num">${formatNumber(t.price, 2)} <span class="text-xs text-muted">${escapeHtml(t.currency || (t.market === 'US' ? 'USD' : 'TWD'))}</span></td>
                  <td class="right num text-secondary">${formatNumber(t.fee || 0, 2)} / ${formatNumber(t.tax || 0, 2)}</td>
                  <td class="right" style="white-space:nowrap;">
                    <button type="button" class="btn btn-ghost btn-sm" data-edit-trade="${t.id}">編輯</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-del-trade="${t.id}">刪除</button>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function openTradeModal(existing = null) {
  const modalRoot = document.getElementById('modal-root');
  const isEdit = Boolean(existing);
  const brokerageAccounts = state.accounts.filter((a) => !a.archived);

  const formState = {
    side: existing?.side || 'buy',
    date: formatDateISO(existing?.date || new Date()),
    symbol: existing?.symbol || '',
    name: existing?.name || '',
    market: existing?.market || 'TW',
    accountId: existing?.accountId || '',
    quantity: existing?.quantity ?? '',
    price: existing?.price ?? '',
    fee: existing?.fee ?? 0,
    tax: existing?.tax ?? 0,
    note: existing?.note || ''
  };

  function getFieldLabels(s, cur) {
    if (s === 'cashDividend') {
      return {
        qtyLabel: '計息股數（若直接填總額可填 1）',
        priceLabel: `每股現金股利（${cur}，或直接填總額）`,
        qtyDefault: formState.quantity === '' ? 1 : formState.quantity,
        priceDefault: formState.price
      };
    }
    if (s === 'stockDividend') {
      return {
        qtyLabel: '配發股數（增加的股數）*',
        priceLabel: `參考價（${cur}，可填 0）`,
        qtyDefault: formState.quantity,
        priceDefault: formState.price === '' ? 0 : formState.price
      };
    }
    if (s === 'split') {
      return {
        qtyLabel: '備註單位（填 1 即可）',
        priceLabel: '分割／合併比率（例如 1 拆 4 填 4；2 合 1 填 0.5）*',
        qtyDefault: formState.quantity === '' ? 1 : formState.quantity,
        priceDefault: formState.price === '' ? 2 : formState.price
      };
    }
    return {
      qtyLabel: '成交股數（支援零股／碎股）*',
      priceLabel: `成交單價（${cur}）*`,
      qtyDefault: formState.quantity,
      priceDefault: formState.price
    };
  }

  function snapshotFormInputs() {
    const form = modalRoot.querySelector('#trade-form');
    if (!form) return;
    formState.date = form.querySelector('#tr-date')?.value || formState.date;
    formState.symbol = form.querySelector('#tr-symbol')?.value ?? formState.symbol;
    formState.name = form.querySelector('#tr-name')?.value ?? formState.name;
    formState.accountId = form.querySelector('#tr-account')?.value ?? formState.accountId;
    formState.quantity = form.querySelector('#tr-qty')?.value ?? formState.quantity;
    formState.price = form.querySelector('#tr-price')?.value ?? formState.price;
    formState.fee = form.querySelector('#tr-fee')?.value ?? formState.fee;
    formState.tax = form.querySelector('#tr-tax')?.value ?? formState.tax;
    formState.note = form.querySelector('#tr-note')?.value ?? formState.note;
  }

  function render() {
    const cur = formState.market === 'US' ? 'USD' : 'TWD';
    const labels = getFieldLabels(formState.side, cur);
    const symbolPlaceholder = formState.market === 'US' ? '例如：MU、AAPL、VOO' : '例如：0050、2330、0056';
    const namePlaceholder = formState.market === 'US' ? '例如：Micron Technology' : '例如：元大台灣50';

    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="trade-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="trade-modal-title">
          <div class="modal-header">
            <h2 class="modal-title" id="trade-modal-title">${isEdit ? '編輯投資交易' : '新增投資交易'}</h2>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-close-trade">✕</button>
          </div>
          <form id="trade-form">
            <div class="form-row">
              <div class="form-group">
                <label class="form-label" for="tr-side">交易類型 *</label>
                <select class="form-select" id="tr-side" name="side">
                  ${TRADE_SIDES.map((s) => `<option value="${s.id}" ${formState.side === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="tr-date">交易日期 *</label>
                <input class="form-input" id="tr-date" name="date" type="date" required value="${escapeHtml(formState.date)}" />
              </div>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label class="form-label" for="tr-market">市場與計價幣別</label>
                <select class="form-select" id="tr-market" name="market">
                  ${MARKETS.map((m) => `<option value="${m.id}" ${formState.market === m.id ? 'selected' : ''}>${m.label}${m.id === 'US' ? ' — USD' : ' — TWD'}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="tr-account">所屬帳戶（選填）</label>
                <select class="form-select" id="tr-account" name="accountId">
                  <option value="">不指定</option>
                  ${brokerageAccounts
                    .map((a) => `<option value="${a.id}" ${formState.accountId === a.id ? 'selected' : ''}>${escapeHtml(a.name)}（${escapeHtml(a.currency || 'TWD')}）</option>`)
                    .join('')}
                </select>
              </div>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label class="form-label" for="tr-symbol">標的代號 *</label>
                <input class="form-input" id="tr-symbol" name="symbol" required placeholder="${symbolPlaceholder}" value="${escapeHtml(formState.symbol)}" />
              </div>
              <div class="form-group">
                <label class="form-label" for="tr-name">標的名稱（選填）</label>
                <input class="form-input" id="tr-name" name="name" placeholder="${namePlaceholder}" value="${escapeHtml(formState.name)}" />
              </div>
            </div>

            <div class="form-row">
              <div class="form-group">
                <label class="form-label" for="tr-qty">${labels.qtyLabel}</label>
                <input class="form-input num" id="tr-qty" name="quantity" type="number" step="any" min="0" required value="${escapeHtml(labels.qtyDefault)}" />
              </div>
              <div class="form-group">
                <label class="form-label" for="tr-price">${labels.priceLabel}</label>
                <input class="form-input num" id="tr-price" name="price" type="number" step="any" min="0" required value="${escapeHtml(labels.priceDefault)}" />
              </div>
            </div>

            ${
              formState.market === 'US'
                ? `<div class="form-hint" style="margin:-0.35rem 0 0.85rem;">💡 美股以 <strong>USD</strong> 計價，系統會自動依最新 USD/TWD 匯率折算計入總資產與淨資產。</div>`
                : ''
            }

            <details ${isEdit && (formState.fee || formState.tax || formState.note) ? 'open' : ''} style="margin-bottom:1rem;background:var(--bg-subtle);padding:0.65rem 0.85rem;border-radius:var(--radius-sm);">
              <summary style="cursor:pointer;font-size:0.9rem;font-weight:600;color:var(--text-secondary);">進階欄位（手續費、稅額、備註）</summary>
              <div style="margin-top:0.75rem;">
                <div class="form-row">
                  <div class="form-group">
                    <label class="form-label" for="tr-fee">手續費（${cur}）</label>
                    <input class="form-input num" id="tr-fee" name="fee" type="number" step="any" min="0" value="${escapeHtml(formState.fee)}" />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="tr-tax">證交稅／稅額（${cur}）</label>
                    <input class="form-input num" id="tr-tax" name="tax" type="number" step="any" min="0" value="${escapeHtml(formState.tax)}" />
                  </div>
                </div>
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label" for="tr-note">備註（選填）</label>
                  <input class="form-input" id="tr-note" name="note" value="${escapeHtml(formState.note)}" placeholder="例如：定期定額、複委託買進" />
                </div>
              </div>
            </details>

            <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
              <button type="button" class="btn btn-secondary" id="btn-cancel-trade">取消</button>
              <button type="submit" class="btn btn-primary">${isEdit ? '更新交易' : '儲存交易'}</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const close = () => {
      modalRoot.innerHTML = '';
    };
    modalRoot.querySelector('#btn-close-trade').addEventListener('click', close);
    modalRoot.querySelector('#btn-cancel-trade').addEventListener('click', close);
    modalRoot.querySelector('#trade-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'trade-backdrop') close();
    });

    modalRoot.querySelector('#tr-side').addEventListener('change', (e) => {
      snapshotFormInputs();
      formState.side = e.target.value;
      render();
    });

    modalRoot.querySelector('#tr-market').addEventListener('change', (e) => {
      snapshotFormInputs();
      formState.market = e.target.value;
      render();
    });

    modalRoot.querySelector('#trade-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const market = String(fd.get('market') || 'TW');
      const currency = market === 'US' ? 'USD' : 'TWD';
      try {
        await saveTrade(
          {
            side: String(fd.get('side')),
            date: new Date(`${fd.get('date')}T12:00:00`),
            symbol: String(fd.get('symbol')),
            name: String(fd.get('name') || ''),
            market,
            currency,
            accountId: String(fd.get('accountId') || ''),
            quantity: Number(fd.get('quantity')),
            price: Number(fd.get('price')),
            fee: Number(fd.get('fee')) || 0,
            tax: Number(fd.get('tax')) || 0,
            note: String(fd.get('note') || '')
          },
          existing?.id || null
        );
        close();
        showToast(isEdit ? '投資交易已更新' : '已新增投資交易');
      } catch (err) {
        showToast(err.message || '儲存失敗', 'error');
      }
    });
  }

  render();
}

function openUpdatePriceModal(holding) {
  const modalRoot = document.getElementById('modal-root');

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="price-backdrop">
      <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="price-modal-title">
        <div class="modal-header">
          <h2 class="modal-title" id="price-modal-title">更新參考市價 — ${escapeHtml(holding.symbol)}（${escapeHtml(holding.currency)}）</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-close-price">✕</button>
        </div>
        <p class="text-sm text-secondary">
          輸入目前市場收盤價／參考價後，系統將以平均成本法即時重算未實現損益、報酬率與 XIRR，並依最新匯率折算計入總資產。
        </p>
        <form id="custom-price-form">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="cp-price">參考市價（${escapeHtml(holding.currency)}）*</label>
              <input class="form-input num" id="cp-price" name="close" type="number" step="any" min="0.0001" required value="${holding.currentPrice || ''}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="cp-date">報價日期 *</label>
              <input class="form-input" id="cp-date" name="priceDate" type="date" required value="${formatDateISO(new Date())}" />
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
            <div>
              ${
                holding.isManualPrice
                  ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-clear-price">清除手動價</button>`
                  : ''
              }
            </div>
            <div style="display:flex;gap:0.5rem;">
              <button type="button" class="btn btn-secondary" id="btn-cancel-price">取消</button>
              <button type="submit" class="btn btn-primary">套用參考市價</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;

  const close = () => {
    modalRoot.innerHTML = '';
  };

  modalRoot.querySelector('#btn-close-price').addEventListener('click', close);
  modalRoot.querySelector('#btn-cancel-price').addEventListener('click', close);
  modalRoot.querySelector('#price-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'price-backdrop') close();
  });

  modalRoot.querySelector('#btn-clear-price')?.addEventListener('click', async () => {
    try {
      await clearCustomMarketPrice(holding.symbol);
      close();
      showToast(`已清除 ${holding.symbol} 的手動參考市價`);
    } catch (err) {
      showToast(err.message || '操作失敗', 'error');
    }
  });

  modalRoot.querySelector('#custom-price-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await saveCustomMarketPrice(
        holding.symbol,
        Number(fd.get('close')),
        String(fd.get('priceDate')),
        holding.currency
      );
      close();
      showToast(`已更新 ${holding.symbol} 參考市價`);
    } catch (err) {
      showToast(err.message || '儲存失敗', 'error');
    }
  });
}
