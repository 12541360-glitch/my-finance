import { TRADE_SIDE_MAP } from '../utils/defaults.js';
import {
  escapeHtml,
  formatDateISO,
  formatNumber,
  formatPercent,
  formatTwd
} from '../utils/format.js';

/**
 * 績效公式與來源追溯彈窗（N3 / N4）：
 * 點擊任一投資績效數字即可展開計算公式、代入數值、報價日期與完整交易清單。
 */
export function openFormulaModal({ title, formula, substitution, resultText, priceInfo, trades = [] }) {
  const modalRoot = document.getElementById('modal-root');

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="formula-backdrop">
      <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="formula-title" style="max-width:640px;">
        <div class="modal-header">
          <h2 class="modal-title" id="formula-title">🔍 ${escapeHtml(title)} — 計算公式與來源</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-close-formula">✕</button>
        </div>

        <div class="alert alert-info" style="margin-bottom:0.9rem;">
          <div><strong>計算公式：</strong><code>${escapeHtml(formula)}</code></div>
          <div style="margin-top:0.35rem;"><strong>代入數值：</strong><span class="num">${escapeHtml(substitution)}</span></div>
          <div style="margin-top:0.35rem;"><strong>計算結果：</strong><strong class="num">${escapeHtml(resultText)}</strong></div>
        </div>

        ${
          priceInfo
            ? `<div class="text-sm text-secondary" style="margin-bottom:0.9rem;">
                <strong>報價來源與日期：</strong>${escapeHtml(priceInfo)}
              </div>`
            : ''
        }

        <div class="text-sm" style="font-weight:700;margin-bottom:0.4rem;">納入計算的交易紀錄（共 ${trades.length} 筆）</div>
        ${
          trades.length === 0
            ? `<p class="text-sm text-muted">無交易紀錄。</p>`
            : `<div class="table-wrap" style="max-height:260px;overflow-y:auto;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>日期</th>
                      <th>標的</th>
                      <th>類型</th>
                      <th class="right">數量／比率</th>
                      <th class="right">價格／金額</th>
                      <th class="right">費稅</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${trades
                      .map(
                        (t) => `
                        <tr>
                          <td class="num text-secondary" style="white-space:nowrap;">${formatDateISO(t.date)}</td>
                          <td><strong>${escapeHtml(t.symbol)}</strong></td>
                          <td>${escapeHtml(TRADE_SIDE_MAP[t.side] || t.side)}</td>
                          <td class="right num">${formatNumber(t.quantity, 4)}</td>
                          <td class="right num">${formatNumber(t.price, 2)}</td>
                          <td class="right num text-secondary">${formatNumber((Number(t.fee) || 0) + (Number(t.tax) || 0), 0)}</td>
                        </tr>
                      `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }

        <p class="text-xs text-muted" style="margin:0.85rem 0 0;">
          依隱私與誠信原則（N3），系統不允許手動修改報酬率；所有績效皆由上方交易紀錄即時以平均成本法與 XIRR 公式計算。
        </p>
      </div>
    </div>
  `;

  const close = () => {
    modalRoot.innerHTML = '';
  };
  modalRoot.querySelector('#btn-close-formula').addEventListener('click', close);
  modalRoot.querySelector('#formula-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'formula-backdrop') close();
  });
}

export function buildHoldingFormulaPayload(holding, metric) {
  const fxNote =
    holding.currency !== 'TWD'
      ? `｜匯率：${holding.currency}/TWD = ${holding.fxRate}（${holding.fxRateDate ? `日期 ${holding.fxRateDate}` : '預設參考匯率'}）`
      : '';
  const priceDesc = `${formatNumber(holding.currentPrice, 2)} ${holding.currency}｜日期：${holding.priceDate || '無'}｜來源：${holding.priceSource}${fxNote}`;
  if (metric === 'unrealized') {
    const origPnl =
      holding.currency !== 'TWD'
        ? `${holding.unrealizedPnl > 0 ? '+' : ''}${formatNumber(holding.unrealizedPnl, 2)} ${holding.currency} ≈ `
        : '';
    return {
      title: `${holding.symbol} 未實現損益`,
      formula: '未實現損益 = (持有股數 × 參考價) − 平均持有成本',
      substitution: `(${formatNumber(holding.shares, 4)} × ${formatNumber(holding.currentPrice, 2)}) − ${formatNumber(holding.costBasis, 2)} ${holding.currency}`,
      resultText: `${origPnl}${formatTwd(holding.unrealizedPnlTwd, { signed: true })}（${formatPercent(holding.unrealizedReturnPct, { signed: true })}）`,
      priceInfo: priceDesc,
      trades: holding.trades
    };
  }
  if (metric === 'totalReturn') {
    const origTotal =
      holding.currency !== 'TWD'
        ? `${holding.totalPnl > 0 ? '+' : ''}${formatNumber(holding.totalPnl, 2)} ${holding.currency} ≈ `
        : '';
    return {
      title: `${holding.symbol} 總報酬率`,
      formula: '總報酬率 = (未實現損益 + 已實現損益 + 現金股利) ÷ 累計買進總投入 × 100%',
      substitution: `(${formatNumber(holding.unrealizedPnl, 2)} + ${formatNumber(holding.realizedPnl, 2)} + ${formatNumber(holding.dividendIncome, 2)}) ÷ ${formatNumber(holding.totalBuyOutflow, 2)} × 100%`,
      resultText: `${formatPercent(holding.totalReturnPct, { signed: true })}（總損益 ${origTotal}${formatTwd(holding.totalPnlTwd, { signed: true })}）`,
      priceInfo: priceDesc,
      trades: holding.trades
    };
  }
  return {
    title: `${holding.symbol} 資金加權年化報酬率（XIRR）`,
    formula: 'Σ [ Cᵢ / (1 + r)^((dᵢ − d₀) / 365) ] = 0（含買進負現金流、賣出／股利正現金流與期末市值）',
    substitution: `共 ${holding.cashflows.length} 筆現金流，期末現值 ${formatNumber(holding.marketValue, 2)} ${holding.currency}`,
    resultText: holding.xirrPct !== null ? formatPercent(holding.xirrPct, { signed: true }) : '資料不足（需至少跨日之買進與期末價值／賣出）',
    priceInfo: priceDesc,
    trades: holding.trades
  };
}
