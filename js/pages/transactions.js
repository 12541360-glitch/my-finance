import { state, setState, showToast } from '../state.js';
import { deleteTransaction } from '../services/db.js';
import { computeMonthlyReport } from '../utils/finance.js';
import {
  escapeHtml,
  formatDateISO,
  formatMoney,
  formatTwd,
  shiftYearMonth
} from '../utils/format.js';
import { openQuickTxModal } from '../components/quick-tx-modal.js';
import { renderHorizontalBarChart } from '../components/charts.js';
import { renderAppFooterHtml } from '../components/nav.js';

let filterCategory = '';
let filterAccount = '';
let filterKeyword = '';

const TYPE_LABEL = {
  expense: '支出',
  income: '收入',
  transfer: '轉帳',
  adjust: '餘額調整'
};

export function renderTransactionsPage(container) {
  const ym = state.selectedMonth;
  const report = computeMonthlyReport(state.transactions, state.categories, ym, state.fxRates);
  const accMap = Object.fromEntries(state.accounts.map((a) => [a.id, a]));
  const catMap = Object.fromEntries(state.categories.map((c) => [c.id, c]));

  const filtered = report.monthTransactions.filter((tx) => {
    if (filterCategory && tx.categoryId !== filterCategory) return false;
    if (filterAccount && tx.accountId !== filterAccount && tx.toAccountId !== filterAccount) return false;
    if (filterKeyword) {
      const kw = filterKeyword.toLowerCase();
      const catName = catMap[tx.categoryId]?.name || '';
      const accName = accMap[tx.accountId]?.name || '';
      const note = tx.note || '';
      const tags = (tx.tags || []).join(' ');
      if (!`${catName} ${accName} ${note} ${tags}`.toLowerCase().includes(kw)) return false;
    }
    return true;
  });

  const expDiffText =
    report.prevExpense === 0
      ? '上月無支出紀錄'
      : `較上月 ${formatTwd(report.expenseDiff, { signed: true })}`;

  container.innerHTML = `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">記帳與月報</h1>
          <p class="page-subtitle">快速記錄每日收支與帳戶轉帳，掌握本月消費流向。</p>
        </div>
        <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-prev-month" aria-label="上個月">◀</button>
          <input type="month" id="input-month-picker" class="form-input" style="width:auto;min-height:36px;padding:0.25rem 0.6rem;" value="${ym}" />
          <button type="button" class="btn btn-secondary btn-sm" id="btn-next-month" aria-label="下個月">▶</button>
          <button type="button" class="btn btn-primary" id="btn-tx-add">＋ 記一筆</button>
        </div>
      </div>

      <div class="grid-3">
        <div class="card">
          <div class="text-sm text-secondary">本月收入（不含轉帳）</div>
          <div class="kpi-value num val-positive" style="margin-top:0.35rem;">${formatTwd(report.income, { signed: true })}</div>
          <div class="text-xs text-muted" style="margin-top:0.25rem;">上月：${formatTwd(report.prevIncome)}</div>
        </div>
        <div class="card">
          <div class="text-sm text-secondary">本月支出（不含轉帳）</div>
          <div class="kpi-value num val-negative" style="margin-top:0.35rem;">${formatTwd(-report.expense)}</div>
          <div class="text-xs text-muted" style="margin-top:0.25rem;">${expDiffText}</div>
        </div>
        <div class="card">
          <div class="text-sm text-secondary">本月結餘</div>
          <div class="kpi-value num ${report.net >= 0 ? 'val-positive' : 'val-negative'}" style="margin-top:0.35rem;">${formatTwd(report.net, { signed: true })}</div>
          <div class="text-xs text-muted" style="margin-top:0.25rem;">上月結餘：${formatTwd(report.prevNet, { signed: true })}</div>
        </div>
      </div>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">📊 ${ym} 支出分類排行與佔比</h2>
          <span class="text-sm text-muted">僅統計支出，不含轉帳與餘額調整</span>
        </div>
        ${
          report.expenseBreakdown.length === 0
            ? `<p class="text-secondary text-sm" style="margin:0;">本月尚無支出紀錄。</p>`
            : `<div class="grid-2" style="align-items:center;">
                <div class="chart-box-sm">
                  <canvas id="tx-expense-chart"></canvas>
                </div>
                <div class="table-wrap">
                  <table class="data-table">
                    <thead>
                      <tr>
                        <th>類別</th>
                        <th class="right">金額</th>
                        <th class="right">佔比</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${report.expenseBreakdown
                        .map(
                          (item) => `
                          <tr>
                            <td>${escapeHtml(item.icon)} ${escapeHtml(item.name)}</td>
                            <td class="right num">${formatTwd(item.amount)}</td>
                            <td class="right num text-secondary">${item.pct.toFixed(1)}%</td>
                          </tr>
                        `
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>
              </div>`
        }
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">🧾 交易明細（${filtered.length} 筆）</h2>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <select id="filter-category" class="form-select" style="width:auto;min-height:36px;padding:0.25rem 0.6rem;">
              <option value="">全部類別</option>
              ${state.categories
                .map((c) => `<option value="${c.id}" ${filterCategory === c.id ? 'selected' : ''}>${escapeHtml(c.icon)} ${escapeHtml(c.name)}</option>`)
                .join('')}
            </select>
            <select id="filter-account" class="form-select" style="width:auto;min-height:36px;padding:0.25rem 0.6rem;">
              <option value="">全部帳戶</option>
              ${state.accounts
                .map((a) => `<option value="${a.id}" ${filterAccount === a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`)
                .join('')}
            </select>
            <input type="search" id="filter-keyword" class="form-input" style="width:170px;min-height:36px;padding:0.25rem 0.6rem;" placeholder="搜尋備註／標籤..." value="${escapeHtml(filterKeyword)}" />
          </div>
        </div>

        ${
          filtered.length === 0
            ? `<div class="empty-state">
                <div class="empty-state-icon">📝</div>
                <p>此月份尚無符合條件的交易紀錄</p>
                <button type="button" id="btn-empty-tx" class="btn btn-primary">新增一筆交易</button>
              </div>`
            : `<div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>日期</th>
                      <th>類型／類別</th>
                      <th>帳戶</th>
                      <th>備註</th>
                      <th class="right">金額</th>
                      <th class="right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filtered
                      .map((tx) => {
                        const cat = catMap[tx.categoryId];
                        const acc = accMap[tx.accountId];
                        const toAcc = accMap[tx.toAccountId];
                        const isIncome = tx.type === 'income';
                        const isExpense = tx.type === 'expense';
                        const signedMinor = isExpense ? -tx.amount : tx.amount;
                        const colorCls = isIncome
                          ? 'val-positive'
                          : isExpense
                            ? 'val-negative'
                            : 'val-neutral';

                        const labelHtml =
                          tx.type === 'transfer'
                            ? `<span class="badge badge-info">🔄 轉帳</span>`
                            : tx.type === 'adjust'
                              ? `<span class="badge badge-warning">⚖️ 餘額調整</span>`
                              : `${escapeHtml(cat?.icon || '📌')} <strong>${escapeHtml(cat?.name || TYPE_LABEL[tx.type])}</strong>`;

                        const accHtml =
                          tx.type === 'transfer'
                            ? `${escapeHtml(acc?.name || '—')} → ${escapeHtml(toAcc?.name || '—')}`
                            : escapeHtml(acc?.name || '—');

                        const tagsHtml =
                          Array.isArray(tx.tags) && tx.tags.length
                            ? tx.tags.map((t) => `<span class="badge">#${escapeHtml(t)}</span>`).join(' ')
                            : '';

                        return `
                          <tr>
                            <td class="num text-secondary" style="white-space:nowrap;">${formatDateISO(tx.date)}</td>
                            <td>${labelHtml}</td>
                            <td class="text-secondary">${accHtml}</td>
                            <td>${escapeHtml(tx.note || '')} ${tagsHtml}</td>
                            <td class="right num ${colorCls}" style="font-weight:700;white-space:nowrap;">
                              ${formatMoney(signedMinor, tx.currency || 'TWD', { signed: tx.type !== 'transfer' })}
                            </td>
                            <td class="right" style="white-space:nowrap;">
                              <button type="button" class="btn btn-ghost btn-sm" data-edit-tx="${tx.id}">編輯</button>
                              <button type="button" class="btn btn-ghost btn-sm" data-del-tx="${tx.id}">刪除</button>
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
        }
      </section>

      ${renderAppFooterHtml()}
    </div>
  `;

  if (report.expenseBreakdown.length > 0) {
    const canvas = container.querySelector('#tx-expense-chart');
    renderHorizontalBarChart(canvas, {
      labels: report.expenseBreakdown.slice(0, 8).map((i) => `${i.icon} ${i.name}`),
      values: report.expenseBreakdown.slice(0, 8).map((i) => i.amount)
    });
  }

  container.querySelector('#btn-prev-month')?.addEventListener('click', () => {
    setState({ selectedMonth: shiftYearMonth(ym, -1) });
  });
  container.querySelector('#btn-next-month')?.addEventListener('click', () => {
    setState({ selectedMonth: shiftYearMonth(ym, 1) });
  });
  container.querySelector('#input-month-picker')?.addEventListener('change', (e) => {
    if (e.target.value) setState({ selectedMonth: e.target.value });
  });

  container.querySelector('#btn-tx-add')?.addEventListener('click', () => openQuickTxModal());
  container.querySelector('#btn-empty-tx')?.addEventListener('click', () => openQuickTxModal());

  container.querySelector('#filter-category')?.addEventListener('change', (e) => {
    filterCategory = e.target.value;
    renderTransactionsPage(container);
  });
  container.querySelector('#filter-account')?.addEventListener('change', (e) => {
    filterAccount = e.target.value;
    renderTransactionsPage(container);
  });
  container.querySelector('#filter-keyword')?.addEventListener('input', (e) => {
    filterKeyword = e.target.value;
    const caret = e.target.selectionStart ?? filterKeyword.length;
    renderTransactionsPage(container);
    const nextInput = container.querySelector('#filter-keyword');
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(caret, caret);
    }
  });

  container.querySelectorAll('[data-edit-tx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tx = state.transactions.find((t) => t.id === btn.dataset.editTx);
      if (tx) openQuickTxModal(tx);
    });
  });

  container.querySelectorAll('[data-del-tx]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('確定刪除此筆交易嗎？帳戶餘額與統計將立即更新。')) return;
      await deleteTransaction(btn.dataset.delTx);
      showToast('已刪除交易');
    });
  });
}
