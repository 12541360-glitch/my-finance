import { state, showToast } from '../state.js';
import { saveMonthlyBudget } from '../services/db.js';
import { computeBudgetStatus } from '../utils/finance.js';
import {
  escapeHtml,
  formatTwd,
  formatYearMonth,
  shiftYearMonth
} from '../utils/format.js';
import { renderAppFooterHtml } from '../components/nav.js';

let selectedBudgetMonth = formatYearMonth(new Date());

function getStatusMeta(status) {
  if (status === 'over') {
    return {
      barClass: 'progress-over',
      badgeClass: 'badge-danger',
      badgeText: '🚨 已超支（>100%）'
    };
  }
  if (status === 'warning') {
    return {
      barClass: 'progress-warning',
      badgeClass: 'badge-warning',
      badgeText: '⚠️ 接近上限（≥80%）'
    };
  }
  if (status === 'ok') {
    return {
      barClass: 'progress-ok',
      badgeClass: 'badge-info',
      badgeText: '✅ 正常範圍'
    };
  }
  return {
    barClass: 'progress-ok',
    badgeClass: '',
    badgeText: '未設定預算'
  };
}

export function renderBudgetPage(container) {
  const currentYm = formatYearMonth(new Date());
  const status = computeBudgetStatus(
    state.transactions,
    state.categories,
    state.budgets,
    selectedBudgetMonth,
    state.fxRates
  );

  const totalMeta = getStatusMeta(status.totalStatus);
  const totalWidth = status.totalUsagePct !== null ? Math.min(100, Math.max(0, status.totalUsagePct)) : 0;

  container.innerHTML = `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">🎯 每月預算管理</h1>
          <p class="page-subtitle">設定各支出分類的每月預算金額，即時追蹤使用率（達 80% 黃色提醒、超過 100% 紅色超支警示）。</p>
        </div>
        <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
          <div class="segmented" aria-label="切換預算月份">
            <button type="button" class="segmented-btn" id="btn-budget-prev" aria-label="上個月">◀</button>
            <span class="segmented-btn active num" style="cursor:default;">${escapeHtml(selectedBudgetMonth)}</span>
            <button type="button" class="segmented-btn" id="btn-budget-next" aria-label="下個月">▶</button>
          </div>
          ${
            selectedBudgetMonth !== currentYm
              ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-budget-today">回到本月</button>`
              : ''
          }
          <button type="button" class="btn btn-primary" id="btn-edit-budgets">✏️ 設定分類預算</button>
        </div>
      </div>

      <!-- 預算總覽卡片 -->
      <section class="card">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
            <h2 class="card-title">📊 ${escapeHtml(selectedBudgetMonth)} 總預算執行概況</h2>
            ${
              status.source === 'default'
                ? `<span class="badge">套用預設月預算</span>`
                : status.source === 'month'
                ? `<span class="badge badge-info">本月自訂預算</span>`
                : ''
            }
          </div>
          ${
            status.totalBudget > 0
              ? `<span class="badge ${totalMeta.badgeClass}">${totalMeta.badgeText}</span>`
              : ''
          }
        </div>

        ${
          status.totalBudget <= 0
            ? `<div class="empty-state" style="padding:1.75rem 1rem;">
                <div class="empty-state-icon">🎯</div>
                <p style="margin-bottom:0.85rem;">尚未為 ${escapeHtml(selectedBudgetMonth)} 設定任何支出分類預算。</p>
                <button type="button" class="btn btn-primary" id="btn-empty-setup-budget">＋ 立即設定每月預算</button>
              </div>`
            : `
              <div class="grid-3" style="margin-bottom:1rem;">
                <div>
                  <div class="text-sm text-secondary">每月預算合計（${status.budgetedCount} 個分類）</div>
                  <div class="kpi-value num" style="margin-top:0.25rem;">${formatTwd(status.totalBudget)}</div>
                </div>
                <div>
                  <div class="text-sm text-secondary">已支出（已設預算分類）</div>
                  <div class="kpi-value num ${status.totalStatus === 'over' ? 'val-negative' : ''}" style="margin-top:0.25rem;">
                    ${formatTwd(status.totalBudgetedSpent)}
                  </div>
                </div>
                <div>
                  <div class="text-sm text-secondary">${status.totalRemaining >= 0 ? '剩餘可用額度' : '已超支金額'}</div>
                  <div class="kpi-value num" style="margin-top:0.25rem;color:${
                    status.totalRemaining < 0
                      ? 'var(--danger-text)'
                      : status.totalStatus === 'warning'
                      ? 'var(--warning-text)'
                      : 'var(--brand-primary)'
                  };">
                    ${status.totalRemaining >= 0 ? formatTwd(status.totalRemaining) : formatTwd(status.totalOverAmount)}
                  </div>
                </div>
              </div>

              <div class="budget-progress-meta">
                <span class="text-sm text-secondary">總預算使用率</span>
                <strong class="num">${status.totalUsagePct.toFixed(1)}%</strong>
              </div>
              <div class="progress-track" role="progressbar" aria-valuenow="${Math.round(status.totalUsagePct)}" aria-valuemin="0" aria-valuemax="100" aria-label="總預算使用率">
                <div class="progress-fill ${totalMeta.barClass}" style="width:${totalWidth.toFixed(1)}%;"></div>
              </div>

              ${
                status.unbudgetedSpent > 0
                  ? `<div class="text-xs text-muted" style="margin-top:0.65rem;">
                      註：本月另有未設定預算分類之支出 <strong class="num">${formatTwd(status.unbudgetedSpent)}</strong>，本月全部分類總支出為 <strong class="num">${formatTwd(status.totalMonthlyExpense)}</strong>。
                    </div>`
                  : `<div class="text-xs text-muted" style="margin-top:0.65rem;">
                      本月全部分類總支出為 <strong class="num">${formatTwd(status.totalMonthlyExpense)}</strong>（不含帳戶轉帳與餘額調整）。
                    </div>`
              }
            `
        }
      </section>

      <!-- 超支與 80% 警示彙總 -->
      ${
        status.overItems.length > 0 || status.warningItems.length > 0
          ? `<div style="display:flex;flex-direction:column;gap:0.65rem;">
              ${
                status.overItems.length > 0
                  ? `<div class="alert alert-danger" role="alert">
                      <strong>🚨 超支警示（超過 100%）：</strong>
                      ${status.overItems
                        .map(
                          (i) =>
                            `${escapeHtml(i.icon)} ${escapeHtml(i.name)}（${i.usagePct.toFixed(1)}%，超支 ${formatTwd(i.overAmount)}）`
                        )
                        .join('、')}
                    </div>`
                  : ''
              }
              ${
                status.warningItems.length > 0
                  ? `<div class="alert alert-warning" role="status">
                      <strong>⚠️ 預算提醒（已達 80%）：</strong>
                      ${status.warningItems
                        .map(
                          (i) =>
                            `${escapeHtml(i.icon)} ${escapeHtml(i.name)}（${i.usagePct.toFixed(1)}%，剩餘 ${formatTwd(i.remaining)}）`
                        )
                        .join('、')}
                    </div>`
                  : ''
              }
            </div>`
          : ''
      }

      <!-- 已設定預算的分類進度條 -->
      ${
        status.budgetedItems.length > 0
          ? `<section class="card">
              <div class="card-header">
                <h2 class="card-title">📋 分類預算進度</h2>
                <span class="text-xs text-muted">依使用率由高到低排序</span>
              </div>
              <div class="budget-list">
                ${status.budgetedItems
                  .map((item) => {
                    const meta = getStatusMeta(item.status);
                    const width = Math.min(100, Math.max(0, item.usagePct || 0));
                    return `
                      <div class="budget-item">
                        <div class="budget-item-top">
                          <div class="budget-item-title">
                            <span aria-hidden="true">${escapeHtml(item.icon)}</span>
                            <strong>${escapeHtml(item.name)}</strong>
                            ${item.archived ? '<span class="badge">已封存</span>' : ''}
                            <span class="badge ${meta.badgeClass}">${meta.badgeText}</span>
                          </div>
                          <div class="budget-item-amounts num">
                            <strong>${formatTwd(item.spent)}</strong>
                            <span class="text-muted"> / ${formatTwd(item.budget)}</span>
                            <span class="budget-pct ${item.status === 'over' ? 'text-danger' : item.status === 'warning' ? 'text-warning' : ''}">
                              （${item.usagePct.toFixed(1)}%）
                            </span>
                          </div>
                        </div>

                        <div class="progress-track" role="progressbar" aria-valuenow="${Math.round(item.usagePct)}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeHtml(item.name)}預算使用率">
                          <div class="progress-fill ${meta.barClass}" style="width:${width.toFixed(1)}%;"></div>
                        </div>

                        <div class="budget-item-foot text-xs">
                          <span class="${item.status === 'over' ? 'text-danger' : item.status === 'warning' ? 'text-warning' : 'text-muted'} num">
                            ${
                              item.status === 'over'
                                ? `已超支 ${formatTwd(item.overAmount)}`
                                : `剩餘可用 ${formatTwd(item.remaining)}`
                            }
                          </span>
                          <button type="button" class="btn btn-ghost btn-sm" data-focus-cat="${escapeHtml(item.categoryId)}" style="min-height:28px;padding:0.15rem 0.55rem;">調整預算</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </section>`
          : ''
      }

      <!-- 尚未設定預算的支出分類 -->
      ${
        status.unbudgetedItems.length > 0
          ? `<section class="card">
              <div class="card-header">
                <h2 class="card-title">📝 尚未設定預算的支出分類</h2>
                <button type="button" class="btn btn-secondary btn-sm" id="btn-setup-unbudgeted">設定預算</button>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>支出分類</th>
                      <th class="right">本月實際支出</th>
                      <th class="right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${status.unbudgetedItems
                      .map(
                        (item) => `
                        <tr>
                          <td>
                            <span style="margin-right:0.35rem;">${escapeHtml(item.icon)}</span>
                            <strong>${escapeHtml(item.name)}</strong>
                          </td>
                          <td class="right num">${formatTwd(item.spent)}</td>
                          <td class="right">
                            <button type="button" class="btn btn-ghost btn-sm" data-focus-cat="${escapeHtml(item.categoryId)}">設定預算</button>
                          </td>
                        </tr>
                      `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </section>`
          : ''
      }

      ${renderAppFooterHtml()}
    </div>
  `;

  container.querySelector('#btn-budget-prev')?.addEventListener('click', () => {
    selectedBudgetMonth = shiftYearMonth(selectedBudgetMonth, -1);
    renderBudgetPage(container);
  });

  container.querySelector('#btn-budget-next')?.addEventListener('click', () => {
    selectedBudgetMonth = shiftYearMonth(selectedBudgetMonth, 1);
    renderBudgetPage(container);
  });

  container.querySelector('#btn-budget-today')?.addEventListener('click', () => {
    selectedBudgetMonth = currentYm;
    renderBudgetPage(container);
  });

  const openModal = (focusCatId = null) => openBudgetEditModal(selectedBudgetMonth, status, focusCatId);

  container.querySelector('#btn-edit-budgets')?.addEventListener('click', () => openModal());
  container.querySelector('#btn-empty-setup-budget')?.addEventListener('click', () => openModal());
  container.querySelector('#btn-setup-unbudgeted')?.addEventListener('click', () => openModal());

  container.querySelectorAll('[data-focus-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openModal(btn.dataset.focusCat);
    });
  });
}

function openBudgetEditModal(yearMonth, currentStatus, focusCatId = null) {
  const modalRoot = document.getElementById('modal-root');

  const budgetByCat = Object.fromEntries(currentStatus.items.map((i) => [i.categoryId, i.budget]));
  const spentByCat = Object.fromEntries(currentStatus.items.map((i) => [i.categoryId, i.spent]));

  const editableCats = state.categories
    .filter((c) => c.kind === 'expense' && (!c.archived || (budgetByCat[c.id] || 0) > 0))
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="budget-backdrop">
      <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="budget-modal-title">
        <div class="modal-header">
          <h2 class="modal-title" id="budget-modal-title">設定 ${escapeHtml(yearMonth)} 分類預算（TWD）</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-close-budget-modal">✕</button>
        </div>

        <form id="budget-edit-form">
          <p class="text-xs text-muted" style="margin-bottom:0.85rem;">
            輸入各支出分類的每月預算金額（新台幣整數）；留空或填 0 代表不設定該分類預算。
          </p>

          <div style="display:flex;flex-direction:column;gap:0.65rem;margin-bottom:1rem;">
            ${editableCats
              .map((cat) => {
                const curBudget = budgetByCat[cat.id] || 0;
                const curSpent = spentByCat[cat.id] || 0;
                return `
                  <div class="budget-edit-row">
                    <label for="budget-cat-${escapeHtml(cat.id)}" style="display:flex;flex-direction:column;gap:0.1rem;min-width:0;">
                      <span style="font-weight:600;">${escapeHtml(cat.icon || '📌')} ${escapeHtml(cat.name)}</span>
                      <span class="text-xs text-muted num">本月已花費 ${formatTwd(curSpent)}</span>
                    </label>
                    <input
                      class="form-input num budget-amount-input"
                      id="budget-cat-${escapeHtml(cat.id)}"
                      name="cat_${escapeHtml(cat.id)}"
                      data-cat-id="${escapeHtml(cat.id)}"
                      type="number"
                      inputmode="numeric"
                      min="0"
                      step="1"
                      placeholder="不限制"
                      value="${curBudget > 0 ? curBudget : ''}"
                      style="max-width:160px;text-align:right;"
                    />
                  </div>
                `;
              })
              .join('')}
          </div>

          <div class="alert alert-info" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:0.85rem;">
            <span class="text-sm">每月預算合計</span>
            <strong id="budget-modal-total" class="num" style="font-size:1.1rem;">NT$ 0</strong>
          </div>

          <label style="display:flex;align-items:center;gap:0.5rem;margin-bottom:1rem;cursor:pointer;" class="text-sm">
            <input type="checkbox" id="budget-save-default" checked />
            <span>同時儲存為未來月份預設預算</span>
          </label>

          <div id="budget-modal-error" class="form-error" style="display:none;"></div>

          <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
            <button type="button" class="btn btn-secondary" id="btn-cancel-budget-modal">取消</button>
            <button type="submit" class="btn btn-primary" id="btn-submit-budget-modal">儲存預算</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const close = () => {
    modalRoot.innerHTML = '';
  };

  modalRoot.querySelector('#btn-close-budget-modal').addEventListener('click', close);
  modalRoot.querySelector('#btn-cancel-budget-modal').addEventListener('click', close);
  modalRoot.querySelector('#budget-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'budget-backdrop') close();
  });

  const inputs = [...modalRoot.querySelectorAll('.budget-amount-input')];
  const totalEl = modalRoot.querySelector('#budget-modal-total');
  const errEl = modalRoot.querySelector('#budget-modal-error');

  const updateTotal = () => {
    const sum = inputs.reduce((acc, el) => {
      const n = Math.round(Number(el.value) || 0);
      return acc + (n > 0 ? n : 0);
    }, 0);
    totalEl.textContent = formatTwd(sum);
  };

  inputs.forEach((el) => el.addEventListener('input', updateTotal));
  updateTotal();

  if (focusCatId) {
    const targetInput = modalRoot.querySelector(`#budget-cat-${CSS.escape(focusCatId)}`);
    if (targetInput) {
      targetInput.focus();
      targetInput.select();
    }
  }

  modalRoot.querySelector('#budget-edit-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.style.display = 'none';

    const byCategory = {};
    for (const el of inputs) {
      const raw = el.value.trim();
      if (raw === '') continue;
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0) {
        errEl.textContent = '預算金額必須為大於或等於 0 的整數。';
        errEl.style.display = 'block';
        return;
      }
      const rounded = Math.round(num);
      if (rounded > 0) byCategory[el.dataset.catId] = rounded;
    }

    const saveAsDefault = Boolean(modalRoot.querySelector('#budget-save-default')?.checked);
    const submitBtn = modalRoot.querySelector('#btn-submit-budget-modal');
    submitBtn.disabled = true;

    try {
      await saveMonthlyBudget(yearMonth, byCategory, { saveAsDefault });
      close();
      showToast(`已儲存 ${yearMonth} 分類預算`);
    } catch (err) {
      errEl.textContent = err.message || '儲存失敗，請稍後再試';
      errEl.style.display = 'block';
      submitBtn.disabled = false;
    }
  });
}
