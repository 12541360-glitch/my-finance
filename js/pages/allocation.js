import { state, showToast } from '../state.js';
import { saveAllocationTarget } from '../services/db.js';
import { computeAllocation, computeNetWorthOverview } from '../utils/finance.js';
import { ALLOCATION_CLASSES } from '../utils/defaults.js';
import {
  escapeHtml,
  formatPercent,
  formatTwd
} from '../utils/format.js';
import { PALETTE, renderDoughnutChart } from '../components/charts.js';
import { renderAppFooterHtml } from '../components/nav.js';

let activeDimension = 'class'; // 'class' | 'currency' | 'market' | 'horizon'

export function renderAllocationPage(container) {
  const overview = computeNetWorthOverview(
    state.accounts,
    state.transactions,
    state.trades,
    state.assets,
    state.marketPrices,
    state.fxRates
  );
  const allocation = computeAllocation(
    overview,
    state.assets,
    state.allocationTarget,
    state.fxRates
  );

  const dimRows =
    activeDimension === 'class'
      ? allocation.byClass
      : activeDimension === 'currency'
        ? allocation.byCurrency
        : activeDimension === 'market'
          ? allocation.byMarket
          : allocation.byHorizon;

  const nonZeroRows = dimRows.filter((r) => r.value > 0);
  const currentTargets = state.allocationTarget?.targets || {};
  const threshold = Number(state.allocationTarget?.driftThreshold ?? 5);

  container.innerHTML = `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">資產配置與再平衡</h1>
          <p class="page-subtitle">檢視資產分布與目標比例偏離程度，僅計算再平衡金額，不推薦個股或標的。</p>
        </div>
        <div class="segmented">
          <button type="button" class="segmented-btn ${activeDimension === 'class' ? 'active' : ''}" data-dim="class">資產類別</button>
          <button type="button" class="segmented-btn ${activeDimension === 'currency' ? 'active' : ''}" data-dim="currency">幣別</button>
          <button type="button" class="segmented-btn ${activeDimension === 'market' ? 'active' : ''}" data-dim="market">市場</button>
          <button type="button" class="segmented-btn ${activeDimension === 'horizon' ? 'active' : ''}" data-dim="horizon">短期／長期</button>
        </div>
      </div>

      ${
        allocation.driftedClasses.length > 0
          ? `<div class="alert alert-warning">
              ⚠️ 以下類別偏離目標配置已達 <strong>${threshold} 個百分點</strong>以上：
              ${allocation.driftedClasses
                .map((d) => `<strong>${escapeHtml(d.label)}</strong>（${d.driftPct > 0 ? '+' : ''}${d.driftPct.toFixed(1)}%）`)
                .join('、')}
            </div>`
          : ''
      }

      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">🥧 目前資產分布</h2>
            <span class="num text-sm text-secondary">總資產：<strong>${formatTwd(allocation.totalAssets)}</strong></span>
          </div>
          ${
            nonZeroRows.length === 0
              ? `<div class="empty-state">
                  <div class="empty-state-icon">🥧</div>
                  <p>尚無正向資產可繪製配置圖，請先新增帳戶餘額或投資持股。</p>
                </div>`
              : `<div class="chart-box">
                  <canvas id="alloc-doughnut-chart"></canvas>
                </div>`
          }
        </section>

        <section class="card">
          <div class="card-header">
            <h2 class="card-title">📋 配置明細${activeDimension === 'class' ? '與再平衡金額' : ''}</h2>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>項目</th>
                  <th class="right">目前金額</th>
                  <th class="right">實際比例</th>
                  ${
                    activeDimension === 'class'
                      ? `<th class="right">目標比例</th>
                         <th class="right">偏離</th>
                         <th class="right">再平衡金額</th>`
                      : ''
                  }
                </tr>
              </thead>
              <tbody>
                ${dimRows
                  .map((r) => {
                    if (activeDimension !== 'class') {
                      return `
                        <tr>
                          <td><strong>${escapeHtml(r.label)}</strong></td>
                          <td class="right num">${formatTwd(r.value)}</td>
                          <td class="right num">${formatPercent(r.actualPct)}</td>
                        </tr>
                      `;
                    }
                    const rebText =
                      r.rebalanceAmount > 0
                        ? `買入 ${formatTwd(r.rebalanceAmount)}`
                        : r.rebalanceAmount < 0
                          ? `賣出 ${formatTwd(Math.abs(r.rebalanceAmount))}`
                          : '無需調整';
                    return `
                      <tr>
                        <td>
                          <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${r.color};margin-right:6px;"></span>
                          <strong>${escapeHtml(r.label)}</strong>
                        </td>
                        <td class="right num">${formatTwd(r.value)}</td>
                        <td class="right num">${r.actualPct.toFixed(1)}%</td>
                        <td class="right num text-secondary">${r.targetPct.toFixed(1)}%</td>
                        <td class="right num">
                          ${r.driftPct > 0 ? '+' : ''}${r.driftPct.toFixed(1)}%
                          ${r.isDrifted ? '<span class="badge badge-warning">超標</span>' : ''}
                        </td>
                        <td class="right num" style="font-weight:600;white-space:nowrap;">${rebText}</td>
                      </tr>
                    `;
                  })
                  .join('')}
              </tbody>
            </table>
          </div>
          <p class="text-xs text-muted" style="margin:0.85rem 0 0;">
            免責聲明：再平衡試算僅依您自訂的目標百分比與目前總資產相減得出金額，不構成任何投資建議，亦不推薦個別標的。
          </p>
        </section>
      </div>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">🎯 設定目標配置比例（合計須等於 100%）</h2>
          <span id="alloc-sum-badge" class="badge badge-info num">目前合計：100.0%</span>
        </div>
        <form id="alloc-target-form">
          <div id="alloc-form-error" class="form-error" style="display:none;" role="alert"></div>
          <div class="grid-4" style="margin-bottom:1rem;">
            ${ALLOCATION_CLASSES.map(
              (cls) => `
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label" for="target-${cls.id}">${escapeHtml(cls.label)}（%）</label>
                  <input
                    class="form-input num alloc-target-input"
                    id="target-${cls.id}"
                    name="${cls.id}"
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    value="${Number(currentTargets[cls.id] || 0)}"
                  />
                </div>
              `
            ).join('')}
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="drift-threshold">偏離提醒門檻（百分點）</label>
              <input
                class="form-input num"
                id="drift-threshold"
                name="driftThreshold"
                type="number"
                step="0.5"
                min="1"
                max="50"
                value="${threshold}"
              />
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">
            <span class="text-sm text-secondary">偏離超過設定門檻時，首頁儀表板會主動顯示提醒。</span>
            <button type="submit" id="btn-save-alloc" class="btn btn-primary">儲存目標配置</button>
          </div>
        </form>
      </section>

      ${renderAppFooterHtml()}
    </div>
  `;

  if (nonZeroRows.length > 0) {
    const canvas = container.querySelector('#alloc-doughnut-chart');
    renderDoughnutChart(canvas, {
      labels: nonZeroRows.map((r) => r.label),
      values: nonZeroRows.map((r) => r.value),
      colors: nonZeroRows.map((r, i) => r.color || PALETTE[i % PALETTE.length])
    });
  }

  container.querySelectorAll('[data-dim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeDimension = btn.dataset.dim;
      renderAllocationPage(container);
    });
  });

  const inputs = [...container.querySelectorAll('.alloc-target-input')];
  const sumBadge = container.querySelector('#alloc-sum-badge');
  const errBox = container.querySelector('#alloc-form-error');
  const saveBtn = container.querySelector('#btn-save-alloc');

  function updateSumValidation() {
    const sum = inputs.reduce((acc, inp) => acc + (Number(inp.value) || 0), 0);
    const valid = Math.abs(sum - 100) <= 0.001;
    sumBadge.textContent = `目前合計：${sum.toFixed(1)}%`;
    sumBadge.className = `badge num ${valid ? 'badge-info' : 'badge-danger'}`;
    if (!valid) {
      errBox.style.display = 'block';
      errBox.textContent = `目標配置比例合計必須等於 100%，目前為 ${sum.toFixed(1)}%（相差 ${(100 - sum).toFixed(1)}%），無法儲存。`;
      saveBtn.disabled = true;
    } else {
      errBox.style.display = 'none';
      saveBtn.disabled = false;
    }
    return valid;
  }

  inputs.forEach((inp) => inp.addEventListener('input', updateSumValidation));
  updateSumValidation();

  container.querySelector('#alloc-target-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!updateSumValidation()) return;
    const targets = {};
    for (const inp of inputs) {
      targets[inp.name] = Number(inp.value) || 0;
    }
    const drift = Number(container.querySelector('#drift-threshold').value) || 5;
    try {
      await saveAllocationTarget(targets, drift);
      showToast('已儲存目標資產配置');
    } catch (err) {
      showToast(err.message || '儲存失敗', 'error');
    }
  });
}
