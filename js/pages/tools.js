import { calculateInstallment } from '../utils/finance.js';
import { escapeHtml, formatNumber } from '../utils/format.js';
import { renderAppFooterHtml } from '../components/nav.js';

let lastPrincipal = '36000';
let lastPeriods = '12';
let lastRate = '0';

const PERIOD_PRESETS = [3, 6, 12, 24, 36, 60];
const RATE_PRESETS = [
  { label: '0% 零利率', value: 0 },
  { label: '2.5%', value: 2.5 },
  { label: '6%', value: 6 },
  { label: '12%', value: 12 }
];

function renderResultHtml(principalStr, periodsStr, rateStr) {
  const principal = Number(principalStr);
  const periods = Number(periodsStr);
  const annualRatePct = rateStr === '' ? 0 : Number(rateStr);

  if (principalStr === '' || periodsStr === '') {
    return `
      <div class="card empty-state">
        <div class="empty-state-icon">🧮</div>
        <p style="margin:0;">請輸入總金額與分期期數，系統將即時試算每期應繳金額與總利息。</p>
      </div>
    `;
  }

  if (!Number.isFinite(principal) || principal <= 0) {
    return `<div class="alert alert-danger" role="alert">⚠️ 總金額必須大於 0。</div>`;
  }
  if (!Number.isInteger(periods) || periods < 1 || periods > 600) {
    return `<div class="alert alert-danger" role="alert">⚠️ 分期期數必須為 1 至 600 之間的正整數。</div>`;
  }
  if (!Number.isFinite(annualRatePct) || annualRatePct < 0 || annualRatePct > 200) {
    return `<div class="alert alert-danger" role="alert">⚠️ 年利率必須為 0% 至 200% 之間的數值（零利率請填 0）。</div>`;
  }

  const res = calculateInstallment({ principal, periods, annualRatePct });
  if (!res) {
    return `<div class="alert alert-danger" role="alert">⚠️ 無法計算，請檢查輸入數值。</div>`;
  }

  const isZeroRate = res.annualRatePct === 0;
  const formulaDesc = isZeroRate
    ? `零利率均攤：每期應繳 = ${formatNumber(res.principal, 2)} ÷ ${res.periods} 期`
    : `本息平均攤還法（PMT）：月利率 = ${res.annualRatePct}% ÷ 12 = ${(res.monthlyRate * 100).toFixed(4)}%`;

  return `
    <div class="grid-3">
      <div class="card">
        <div class="text-sm text-secondary">每期應繳金額</div>
        <div class="kpi-value num" style="margin-top:0.35rem;color:var(--brand-primary);">
          NT$ ${formatNumber(res.monthlyPayment, 2)}
        </div>
        <div class="text-xs text-muted" style="margin-top:0.25rem;">
          共 ${res.periods} 期・${isZeroRate ? '0% 零利率' : `年利率 ${formatNumber(res.annualRatePct, 2)}%`}
        </div>
      </div>

      <div class="card">
        <div class="text-sm text-secondary">總利息</div>
        <div class="kpi-value num ${res.totalInterest > 0 ? 'val-negative' : ''}" style="margin-top:0.35rem;">
          NT$ ${formatNumber(res.totalInterest, 2)}
        </div>
        <div class="text-xs text-muted" style="margin-top:0.25rem;">
          ${
            isZeroRate
              ? '零利率分期，無須支付額外利息'
              : `約佔本金 ${res.interestRatioPct.toFixed(2)}%`
          }
        </div>
      </div>

      <div class="card">
        <div class="text-sm text-secondary">總還款金額（本金＋利息）</div>
        <div class="kpi-value num" style="margin-top:0.35rem;">
          NT$ ${formatNumber(res.totalPayment, 2)}
        </div>
        <div class="text-xs text-muted" style="margin-top:0.25rem;">
          本金 NT$ ${formatNumber(res.principal, 2)}
        </div>
      </div>
    </div>

    <div class="alert alert-info text-sm">
      <strong>計算方式：</strong>${escapeHtml(formulaDesc)}。實際各銀行／發卡機構尾數四捨五入規則可能略有 ±1 元差異。
    </div>

    ${
      res.schedule.length > 0
        ? `<section class="card">
            <details ${res.periods <= 12 ? 'open' : ''}>
              <summary style="cursor:pointer;font-weight:700;font-size:1rem;">
                📅 查看每期攤還明細（共 ${res.schedule.length} 期）
              </summary>
              <div class="table-wrap" style="margin-top:0.9rem;max-height:380px;overflow-y:auto;">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>期數</th>
                      <th class="right">每期應繳</th>
                      <th class="right">償還本金</th>
                      <th class="right">本期利息</th>
                      <th class="right">剩餘本金</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${res.schedule
                      .map(
                        (row) => `
                        <tr>
                          <td class="num">第 ${row.period} 期</td>
                          <td class="right num" style="font-weight:600;">NT$ ${formatNumber(row.payment, 2)}</td>
                          <td class="right num">NT$ ${formatNumber(row.principalPart, 2)}</td>
                          <td class="right num text-secondary">NT$ ${formatNumber(row.interestPart, 2)}</td>
                          <td class="right num text-secondary">NT$ ${formatNumber(row.remainingPrincipal, 2)}</td>
                        </tr>
                      `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </details>
          </section>`
        : ''
    }
  `;
}

export function renderToolsPage(container) {
  container.innerHTML = `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">🧮 分期試算工具</h1>
          <p class="page-subtitle">輸入總金額、分期期數與年利率（支援 0% 零利率），即時計算每期應繳金額、總利息與總還款金額。</p>
        </div>
      </div>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">試算條件</h2>
          <button type="button" id="btn-inst-reset" class="btn btn-ghost btn-sm">重設範例</button>
        </div>

        <div class="grid-3">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="inst-principal">總金額（TWD）*</label>
            <input
              class="form-input num"
              id="inst-principal"
              type="number"
              inputmode="decimal"
              min="1"
              step="any"
              placeholder="例如：36000"
              value="${escapeHtml(lastPrincipal)}"
            />
            <div class="form-hint">刷卡分期、商品分期或貸款本金</div>
          </div>

          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="inst-periods">分期期數（期／月）*</label>
            <input
              class="form-input num"
              id="inst-periods"
              type="number"
              inputmode="numeric"
              min="1"
              max="600"
              step="1"
              placeholder="例如：12"
              value="${escapeHtml(lastPeriods)}"
            />
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-top:0.4rem;">
              ${PERIOD_PRESETS.map(
                (p) => `<button type="button" class="btn btn-secondary btn-sm" data-preset-period="${p}" style="min-height:28px;padding:0.15rem 0.5rem;font-size:0.8rem;">${p} 期</button>`
              ).join('')}
            </div>
          </div>

          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="inst-rate">年利率（%，可填 0）</label>
            <input
              class="form-input num"
              id="inst-rate"
              type="number"
              inputmode="decimal"
              min="0"
              max="200"
              step="0.01"
              placeholder="0"
              value="${escapeHtml(lastRate)}"
            />
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-top:0.4rem;">
              ${RATE_PRESETS.map(
                (r) => `<button type="button" class="btn btn-secondary btn-sm" data-preset-rate="${r.value}" style="min-height:28px;padding:0.15rem 0.5rem;font-size:0.8rem;">${r.label}</button>`
              ).join('')}
            </div>
          </div>
        </div>
      </section>

      <div id="installment-result" style="display:flex;flex-direction:column;gap:1rem;"></div>

      ${renderAppFooterHtml()}
    </div>
  `;

  const principalInput = container.querySelector('#inst-principal');
  const periodsInput = container.querySelector('#inst-periods');
  const rateInput = container.querySelector('#inst-rate');
  const resultRoot = container.querySelector('#installment-result');

  function updateResult() {
    lastPrincipal = principalInput.value.trim();
    lastPeriods = periodsInput.value.trim();
    lastRate = rateInput.value.trim();
    resultRoot.innerHTML = renderResultHtml(lastPrincipal, lastPeriods, lastRate);
  }

  principalInput.addEventListener('input', updateResult);
  periodsInput.addEventListener('input', updateResult);
  rateInput.addEventListener('input', updateResult);

  container.querySelectorAll('[data-preset-period]').forEach((btn) => {
    btn.addEventListener('click', () => {
      periodsInput.value = btn.dataset.presetPeriod;
      updateResult();
    });
  });

  container.querySelectorAll('[data-preset-rate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      rateInput.value = btn.dataset.presetRate;
      updateResult();
    });
  });

  container.querySelector('#btn-inst-reset')?.addEventListener('click', () => {
    principalInput.value = '36000';
    periodsInput.value = '12';
    rateInput.value = '0';
    updateResult();
  });

  updateResult();
}
