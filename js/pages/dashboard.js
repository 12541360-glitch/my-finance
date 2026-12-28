import { state } from '../state.js';
import { upsertDailySnapshot } from '../services/db.js';
import {
  computeAllocation,
  computeBudgetStatus,
  computeMonthlyReport,
  computeNetWorthOverview
} from '../utils/finance.js';
import {
  escapeHtml,
  formatDateCompact,
  formatPercent,
  formatTwd,
  formatYearMonth,
  valueColorClass
} from '../utils/format.js';
import { renderDoughnutChart, renderLineChart } from '../components/charts.js';
import { bindOnboardingEvents, renderOnboardingHtml } from '../components/onboarding.js';
import { bindFxStatusBarEvents, renderFxStatusBarHtml } from '../components/fx-bar.js';
import { renderAppFooterHtml } from '../components/nav.js';

let trendRange = '1M'; // '1M' | '6M' | '1Y' | 'ALL'

function filterSnapshotsByRange(snapshots, range) {
  if (!snapshots.length) return [];
  if (range === 'ALL') return snapshots;
  const now = new Date();
  const cutoff = new Date(now);
  if (range === '1M') cutoff.setMonth(cutoff.getMonth() - 1);
  else if (range === '6M') cutoff.setMonth(cutoff.getMonth() - 6);
  else if (range === '1Y') cutoff.setFullYear(cutoff.getFullYear() - 1);
  const cutoffKey = formatDateCompact(cutoff);
  const filtered = snapshots.filter((s) => s.id >= cutoffKey);
  return filtered.length ? filtered : snapshots.slice(-1);
}

function findPrevMonthSnapshot(snapshots, currentNetWorth) {
  if (!snapshots.length) return null;
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  const targetKey = formatDateCompact(d);
  // 找最接近一個月前的快照（小於等於 targetKey 的最新一筆，若無則取最早一筆非今日快照）
  const older = snapshots.filter((s) => s.id <= targetKey);
  if (older.length) return older[older.length - 1];
  const todayKey = formatDateCompact(new Date());
  const nonToday = snapshots.filter((s) => s.id < todayKey);
  if (nonToday.length) return nonToday[0];
  return null;
}

export function syncTodaySnapshot(overview) {
  if (!state.user || !state.dataLoaded) return;
  const todayKey = formatDateCompact(new Date());
  upsertDailySnapshot(todayKey, {
    netWorth: overview.netWorth,
    assets: overview.totalAssets,
    liabilities: overview.totalLiabilities,
    byClass: overview.byClass
  }).catch(() => {});
}

export function renderDashboardPage(container) {
  const overview = computeNetWorthOverview(
    state.accounts,
    state.transactions,
    state.trades,
    state.assets,
    state.marketPrices,
    state.fxRates
  );

  // 每日首次開啟／數據變動時自動更新今日淨值快照（F2）
  syncTodaySnapshot(overview);

  const currentYm = formatYearMonth(new Date());
  const monthly = computeMonthlyReport(state.transactions, state.categories, currentYm, state.fxRates);
  const budgetStatus = computeBudgetStatus(
    state.transactions,
    state.categories,
    state.budgets,
    currentYm,
    state.fxRates
  );
  const allocation = computeAllocation(overview, state.assets, state.allocationTarget, state.fxRates);

  const prevSnap = findPrevMonthSnapshot(state.snapshots, overview.netWorth);
  const momDiff = prevSnap ? overview.netWorth - (prevSnap.netWorth || 0) : null;
  const momPct =
    prevSnap && Math.abs(prevSnap.netWorth) > 0
      ? (momDiff / Math.abs(prevSnap.netWorth)) * 100
      : null;

  const chartSnaps = filterSnapshotsByRange(state.snapshots, trendRange);
  const nonZeroClasses = allocation.byClass.filter((c) => c.value > 0);
  const typeEntries = Object.entries(overview.byTypeLabel).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));

  const alerts = [];
  for (const over of budgetStatus.overItems) {
    alerts.push({
      level: 'danger',
      text: `預算超支警示：「${over.name}」本月已支出 ${formatTwd(over.spent)}，超過預算 ${formatTwd(over.budget)}（使用率 ${over.usagePct.toFixed(1)}%，超支 ${formatTwd(over.overAmount)}）。`,
      actionHref: '#/budget',
      actionLabel: '檢視預算'
    });
  }
  for (const warn of budgetStatus.warningItems) {
    alerts.push({
      level: 'warning',
      text: `預算提醒：「${warn.name}」本月已支出 ${formatTwd(warn.spent)}／預算 ${formatTwd(warn.budget)}（使用率 ${warn.usagePct.toFixed(1)}%，已達 80% 提醒門檻）。`,
      actionHref: '#/budget',
      actionLabel: '檢視預算'
    });
  }
  for (const drifted of allocation.driftedClasses) {
    alerts.push({
      level: 'warning',
      text: `資產配置偏離提醒：「${drifted.label}」目前 ${drifted.actualPct.toFixed(1)}%（目標 ${drifted.targetPct.toFixed(1)}%，偏離 ${drifted.driftPct > 0 ? '+' : ''}${drifted.driftPct.toFixed(1)} 個百分點）。`,
      actionHref: '#/allocation',
      actionLabel: '查看再平衡金額'
    });
  }
  if (overview.portfolio.summary.staleCount > 0) {
    alerts.push({
      level: 'warning',
      text: `報價更新提醒：有 ${overview.portfolio.summary.staleCount} 檔持股超過 1 個交易日未更新官方收盤價或使用成交價估算。`,
      actionHref: '#/portfolio',
      actionLabel: '檢視投資持股'
    });
  }

  container.innerHTML = `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">資產總覽</h1>
          <p class="page-subtitle">一頁掌握淨資產走勢、本月收支、資產配置與即時提醒。</p>
        </div>
        <div class="text-xs text-muted">基準幣別：新台幣（TWD）</div>
      </div>

      ${renderOnboardingHtml()}

      ${renderFxStatusBarHtml()}

      <!-- 首頁嚴格精簡為 4 張核心卡片（N7 / UI 原則 #1） -->
      <div class="grid-2">
        <!-- 卡片 1：淨資產與走勢 + 各類型小計 -->
        <section class="card" style="grid-column:1 / -1;">
          <div class="card-header">
            <div>
              <div class="text-sm text-secondary">淨資產（總資產 − 總負債）</div>
              <div class="kpi-value num" style="margin-top:0.25rem;">${formatTwd(overview.netWorth)}</div>
              <div class="kpi-sub">
                ${
                  momDiff !== null
                    ? `<span class="num ${valueColorClass(momDiff)}" style="font-weight:700;">較上月 ${formatTwd(momDiff, { signed: true })}${momPct !== null ? `（${formatPercent(momPct, { signed: true })}）` : ''}</span>`
                    : `<span class="text-muted">尚無上月淨值快照（系統將於每日開啟時自動記錄走勢）</span>`
                }
              </div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:0.5rem;">
              <div class="segmented" aria-label="淨值走勢區間">
                ${['1M', '6M', '1Y', 'ALL']
                  .map(
                    (r) =>
                      `<button type="button" class="segmented-btn ${trendRange === r ? 'active' : ''}" data-range="${r}">${
                        r === '1M' ? '近 1 月' : r === '6M' ? '近 6 月' : r === '1Y' ? '近 1 年' : '全部'
                      }</button>`
                  )
                  .join('')}
              </div>
              <div class="text-sm num">
                <span>總資產 <strong>${formatTwd(overview.totalAssets)}</strong></span>
                <span class="text-muted"> ｜ </span>
                <span>總負債 <strong class="val-negative">${formatTwd(overview.totalLiabilities)}</strong></span>
              </div>
            </div>
          </div>

          <div class="chart-box-sm" style="margin-bottom:1rem;">
            <canvas id="dash-networth-chart"></canvas>
          </div>

          ${
            typeEntries.length > 0
              ? `<div style="display:flex;flex-wrap:wrap;gap:0.5rem;">
                  ${typeEntries
                    .map(
                      ([label, val]) => `
                      <span class="badge num" style="padding:0.35rem 0.7rem;">
                        ${escapeHtml(label)}：<strong>${formatTwd(val)}</strong>
                      </span>
                    `
                    )
                    .join('')}
                </div>`
              : `<p class="text-sm text-muted" style="margin:0;">尚未建立帳戶或資產，請先前往「帳戶管理」新增。</p>`
          }

          ${
            overview.usedFxDates.length > 0
              ? `<div class="text-xs text-muted" style="margin-top:0.65rem;">
                  外幣換算匯率：${overview.usedFxDates
                    .map((f) => `${f.currency}/TWD = ${f.rate}（${f.rateDate ? `日期 ${f.rateDate}` : '內建參考匯率'}）`)
                    .join('；')}
                </div>`
              : ''
          }
        </section>

        <!-- 卡片 2：本月收支 -->
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">🧾 本月收支（${currentYm}）</h2>
            <a href="#/transactions" class="btn btn-ghost btn-sm">查看月報 →</a>
          </div>
          <div style="display:flex;flex-direction:column;gap:0.75rem;">
            <div style="display:flex;justify-content:space-between;align-items:baseline;">
              <span class="text-secondary">本月收入</span>
              <strong class="num val-positive" style="font-size:1.25rem;">${formatTwd(monthly.income, { signed: true })}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:baseline;">
              <span class="text-secondary">本月支出</span>
              <strong class="num val-negative" style="font-size:1.25rem;">${formatTwd(-monthly.expense)}</strong>
            </div>
            <hr class="divider" style="margin:0.25rem 0;" />
            <div style="display:flex;justify-content:space-between;align-items:baseline;">
              <span style="font-weight:700;">本月結餘</span>
              <strong class="num ${monthly.net >= 0 ? 'val-positive' : 'val-negative'}" style="font-size:1.35rem;">${formatTwd(monthly.net, { signed: true })}</strong>
            </div>
            ${
              monthly.expenseBreakdown.length > 0
                ? `<div class="text-xs text-muted">最高支出類別：${escapeHtml(monthly.expenseBreakdown[0].icon)} ${escapeHtml(monthly.expenseBreakdown[0].name)}（${formatTwd(monthly.expenseBreakdown[0].amount)}，${monthly.expenseBreakdown[0].pct.toFixed(1)}%）</div>`
                : `<div class="text-xs text-muted">點右下角「＋」可在 10 秒內記下一筆支出。</div>`
            }
            <hr class="divider" style="margin:0.25rem 0;" />
            ${
              budgetStatus.totalBudget > 0
                ? `<div style="display:flex;flex-direction:column;gap:0.4rem;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
                      <span class="text-xs text-secondary">🎯 本月分類預算進度（${budgetStatus.budgetedCount} 類）</span>
                      <a href="#/budget" class="text-xs" style="font-weight:600;">管理預算 →</a>
                    </div>
                    <div class="progress-track progress-track-sm" role="progressbar" aria-valuenow="${Math.round(budgetStatus.totalUsagePct)}" aria-valuemin="0" aria-valuemax="100" aria-label="本月總預算使用率">
                      <div class="progress-fill ${
                        budgetStatus.totalStatus === 'over'
                          ? 'progress-over'
                          : budgetStatus.totalStatus === 'warning'
                          ? 'progress-warning'
                          : 'progress-ok'
                      }" style="width:${Math.min(100, Math.max(0, budgetStatus.totalUsagePct)).toFixed(1)}%;"></div>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;" class="text-xs num">
                      <span class="text-muted">${formatTwd(budgetStatus.totalBudgetedSpent)} / ${formatTwd(budgetStatus.totalBudget)}</span>
                      <strong class="${
                        budgetStatus.totalStatus === 'over'
                          ? 'text-danger'
                          : budgetStatus.totalStatus === 'warning'
                          ? 'text-warning'
                          : 'text-secondary'
                      }">
                        ${budgetStatus.totalUsagePct.toFixed(1)}%${
                          budgetStatus.overItems.length > 0
                            ? `・${budgetStatus.overItems.length} 類超支`
                            : budgetStatus.warningItems.length > 0
                            ? `・${budgetStatus.warningItems.length} 類達 80%`
                            : ''
                        }
                      </strong>
                    </div>
                  </div>`
                : `<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;" class="text-xs">
                    <span class="text-muted">🎯 尚未設定本月分類預算</span>
                    <a href="#/budget" style="font-weight:600;">前往設定 →</a>
                  </div>`
            }
          </div>
        </section>

        <!-- 卡片 3：資產配置環圖 -->
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">🥧 資產配置比例</h2>
            <a href="#/allocation" class="btn btn-ghost btn-sm">配置與再平衡 →</a>
          </div>
          ${
            nonZeroClasses.length === 0
              ? `<div class="empty-state" style="padding:1.25rem;">
                  <p class="text-sm" style="margin:0;">尚無正向資產可計算配置比例。</p>
                </div>`
              : `<div class="chart-box-sm">
                  <canvas id="dash-alloc-chart"></canvas>
                </div>`
          }
        </section>

        <!-- 卡片 4：提醒卡片 -->
        <section class="card" style="grid-column:1 / -1;">
          <div class="card-header">
            <h2 class="card-title">🔔 資產提醒</h2>
            <span class="text-xs text-muted">無廣告、僅顯示與您帳務相關之提醒</span>
          </div>
          ${
            alerts.length === 0
              ? `<p class="text-sm text-secondary" style="margin:0;">✅ 目前預算執行、資產配置偏離度與報價狀態皆正常，無待處理提醒。</p>`
              : `<div style="display:flex;flex-direction:column;gap:0.65rem;">
                  ${alerts
                    .map(
                      (a) => `
                      <div class="alert alert-${a.level}" style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap;">
                        <span>${escapeHtml(a.text)}</span>
                        <a href="${a.actionHref}" class="btn btn-secondary btn-sm">${escapeHtml(a.actionLabel)}</a>
                      </div>
                    `
                    )
                    .join('')}
                </div>`
          }
        </section>
      </div>

      ${renderAppFooterHtml()}
    </div>
  `;

  bindOnboardingEvents(container);
  bindFxStatusBarEvents(container);

  // 繪製淨值走勢圖
  const lineCanvas = container.querySelector('#dash-networth-chart');
  const points = chartSnaps.length
    ? chartSnaps.map((s) => ({
        label: `${s.id.slice(0, 4)}-${s.id.slice(4, 6)}-${s.id.slice(6, 8)}`,
        value: s.netWorth || 0
      }))
    : [{ label: '今日', value: overview.netWorth }];
  renderLineChart(lineCanvas, {
    labels: points.map((p) => p.label),
    values: points.map((p) => p.value)
  });

  // 繪製資產配置圓環圖
  if (nonZeroClasses.length > 0) {
    renderDoughnutChart(container.querySelector('#dash-alloc-chart'), {
      labels: nonZeroClasses.map((c) => c.label),
      values: nonZeroClasses.map((c) => c.value),
      colors: nonZeroClasses.map((c) => c.color)
    });
  }

  container.querySelectorAll('[data-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      trendRange = btn.dataset.range;
      renderDashboardPage(container);
    });
  });
}
