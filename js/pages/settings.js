import { state, showToast } from '../state.js';
import {
  deleteCategory,
  saveCategory,
  updateUserSettings
} from '../services/db.js';
import { deleteAccountAndData, translateAuthError } from '../services/auth.js';
import {
  exportAccountsAsCsv,
  exportAllAsJson,
  exportTradesAsCsv,
  exportTransactionsAsCsv
} from '../services/export.js';
import { navigate } from '../router.js';
import { escapeHtml } from '../utils/format.js';
import { renderAppFooterHtml } from '../components/nav.js';

let catKindTab = 'expense';

export function renderSettingsPage(container) {
  const s = state.settings || {};
  const cats = state.categories
    .filter((c) => c.kind === catKindTab)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const usedCatIds = new Set(state.transactions.map((t) => t.categoryId).filter(Boolean));

  container.innerHTML = `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">設定與隱私</h1>
          <p class="page-subtitle">管理收支分類、主題配色，以及個人資料匯出與帳號刪除權（N6）。</p>
        </div>
      </div>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">🎨 介面與顯示偏好</h2>
        </div>
        <div class="grid-3">
          <div class="form-group">
            <label class="form-label" for="set-theme">深淺色主題</label>
            <select id="set-theme" class="form-select">
              <option value="system" ${s.theme === 'system' ? 'selected' : ''}>跟隨系統設定</option>
              <option value="light" ${s.theme === 'light' ? 'selected' : ''}>淺色模式</option>
              <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>深色模式</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="set-color-scheme">漲跌／收支配色習慣</label>
            <select id="set-color-scheme" class="form-select">
              <option value="tw" ${s.colorScheme !== 'intl' ? 'selected' : ''}>台股習慣（紅漲綠跌／紅收綠支）</option>
              <option value="intl" ${s.colorScheme === 'intl' ? 'selected' : ''}>國際習慣（綠漲紅跌／綠收紅支）</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">基準幣別</label>
            <input class="form-input" value="新台幣（TWD）" disabled />
            <div class="form-hint">所有淨資產與報表統一折合 TWD 顯示</div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">🏷️ 收支分類管理</h2>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <div class="segmented">
              <button type="button" class="segmented-btn ${catKindTab === 'expense' ? 'active' : ''}" data-cat-kind="expense">支出分類</button>
              <button type="button" class="segmented-btn ${catKindTab === 'income' ? 'active' : ''}" data-cat-kind="income">收入分類</button>
            </div>
            <button type="button" id="btn-add-category" class="btn btn-primary btn-sm">＋ 新增分類</button>
          </div>
        </div>

        <p class="text-xs text-muted" style="margin-bottom:0.75rem;">
          可新增、改名、調整排序或封存分類；已有交易使用的分類不可刪除，以確保歷史月報完整。
        </p>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>排序</th>
                <th>圖示與名稱</th>
                <th>狀態</th>
                <th class="right">操作</th>
              </tr>
            </thead>
            <tbody>
              ${cats
                .map((c, idx) => {
                  const isUsed = usedCatIds.has(c.id);
                  return `
                    <tr style="${c.archived ? 'opacity:0.6;' : ''}">
                      <td style="white-space:nowrap;">
                        <button type="button" class="btn btn-ghost btn-sm" data-move-cat="${c.id}:up" ${idx === 0 ? 'disabled' : ''} aria-label="上移">↑</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-move-cat="${c.id}:down" ${idx === cats.length - 1 ? 'disabled' : ''} aria-label="下移">↓</button>
                      </td>
                      <td>
                        <span style="font-size:1.15rem;margin-right:0.35rem;">${escapeHtml(c.icon || '📌')}</span>
                        <strong>${escapeHtml(c.name)}</strong>
                      </td>
                      <td>
                        ${c.archived ? '<span class="badge badge-warning">已封存</span>' : '<span class="badge">使用中</span>'}
                        ${isUsed ? '<span class="badge badge-info">已有交易</span>' : ''}
                      </td>
                      <td class="right" style="white-space:nowrap;">
                        <button type="button" class="btn btn-ghost btn-sm" data-edit-cat="${c.id}">改名</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-archive-cat="${c.id}">${c.archived ? '啟用' : '封存'}</button>
                        ${
                          !isUsed
                            ? `<button type="button" class="btn btn-ghost btn-sm" data-del-cat="${c.id}">刪除</button>`
                            : ''
                        }
                      </td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">📦 帳務資料匯出與隱私權（N5 / N6）</h2>
        </div>
        <p class="text-sm text-secondary" style="margin-bottom:0.5rem;">
          您的資料存放於 Cloud Firestore 個人路徑 <code>users/${escapeHtml(state.user?.uid || '')}</code>，並由安全規則限制僅本人可讀寫。您隨時可一鍵下載完整備份或 Excel 相容表格：
        </p>
        <p class="text-xs text-muted num" style="margin-bottom:0.9rem;">
          目前資料摘要：${state.accounts.length} 個帳戶・${state.transactions.length} 筆收支紀錄・${state.trades.length} 筆投資交易・${Object.keys(state.budgets || {}).length} 份預算設定。CSV 皆內含 <strong>UTF-8 BOM</strong> 編碼，使用 Microsoft Excel 開啟中文不亂碼。
        </p>
        <div style="display:flex;gap:0.65rem;flex-wrap:wrap;margin-bottom:1.25rem;">
          <button type="button" id="btn-export-tx-csv" class="btn btn-primary">⬇ 匯出收支明細 CSV（Excel 中文）</button>
          <button type="button" id="btn-export-acc-csv" class="btn btn-secondary">⬇ 匯出帳戶紀錄 CSV（Excel 中文）</button>
          <button type="button" id="btn-export-trade-csv" class="btn btn-secondary">⬇ 匯出投資交易 CSV</button>
          <button type="button" id="btn-export-json" class="btn btn-secondary">⬇ 匯出 JSON 完整備份</button>
        </div>

        <hr class="divider" />

        <div class="alert alert-danger" style="display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
          <div>
            <strong>危險區域：一鍵刪除帳號與全部資料</strong>
            <div class="text-xs" style="margin-top:0.2rem;">此操作將永久刪除您在 Firestore 的所有帳戶、交易、持股與快照，並刪除登入帳號，無法復原。</div>
          </div>
          <button type="button" id="btn-delete-account" class="btn btn-danger">永久刪除帳號與資料</button>
        </div>
      </section>

      ${renderAppFooterHtml()}
    </div>
  `;

  container.querySelector('#set-theme')?.addEventListener('change', async (e) => {
    await updateUserSettings({ theme: e.target.value });
    showToast('已更新主題設定');
  });

  container.querySelector('#set-color-scheme')?.addEventListener('change', async (e) => {
    await updateUserSettings({ colorScheme: e.target.value });
    showToast('已更新漲跌配色設定');
  });

  container.querySelectorAll('[data-cat-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      catKindTab = btn.dataset.catKind;
      renderSettingsPage(container);
    });
  });

  container.querySelector('#btn-add-category')?.addEventListener('click', () => {
    openCategoryModal(null, catKindTab);
  });

  container.querySelectorAll('[data-edit-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = state.categories.find((c) => c.id === btn.dataset.editCat);
      if (cat) openCategoryModal(cat, cat.kind);
    });
  });

  container.querySelectorAll('[data-archive-cat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cat = state.categories.find((c) => c.id === btn.dataset.archiveCat);
      if (!cat) return;
      await saveCategory({ ...cat, archived: !cat.archived }, cat.id);
      showToast(cat.archived ? '分類已重新啟用' : '分類已封存');
    });
  });

  container.querySelectorAll('[data-del-cat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('確定要刪除此分類嗎？')) return;
      try {
        await deleteCategory(btn.dataset.delCat);
        showToast('已刪除分類');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-move-cat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [id, dir] = btn.dataset.moveCat.split(':');
      const idx = cats.findIndex((c) => c.id === id);
      const targetIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || targetIdx < 0 || targetIdx >= cats.length) return;
      const a = cats[idx];
      const b = cats[targetIdx];
      await Promise.all([
        saveCategory({ ...a, order: b.order ?? targetIdx + 1 }, a.id),
        saveCategory({ ...b, order: a.order ?? idx + 1 }, b.id)
      ]);
      showToast('已更新分類排序');
    });
  });

  container.querySelector('#btn-export-json')?.addEventListener('click', () => {
    exportAllAsJson();
    showToast('已下載 JSON 完整備份檔');
  });

  container.querySelector('#btn-export-tx-csv')?.addEventListener('click', () => {
    exportTransactionsAsCsv();
    showToast('已下載收支明細 CSV（UTF-8 BOM）');
  });

  container.querySelector('#btn-export-acc-csv')?.addEventListener('click', () => {
    exportAccountsAsCsv();
    showToast('已下載帳戶紀錄 CSV（UTF-8 BOM）');
  });

  container.querySelector('#btn-export-trade-csv')?.addEventListener('click', () => {
    exportTradesAsCsv();
    showToast('已下載投資交易 CSV（UTF-8 BOM）');
  });

  container.querySelector('#btn-delete-account')?.addEventListener('click', async () => {
    const confirmText = prompt('此操作將永久刪除帳號及所有帳務資料且無法復原。\n請輸入 DELETE 以確認刪除：');
    if (confirmText !== 'DELETE') {
      if (confirmText !== null) showToast('輸入不符，已取消刪除', 'error');
      return;
    }
    try {
      await deleteAccountAndData();
      showToast('已永久刪除帳號與全部個人資料');
      navigate('/login');
    } catch (err) {
      showToast(translateAuthError(err), 'error');
    }
  });
}

function openCategoryModal(existing, kind) {
  const modalRoot = document.getElementById('modal-root');
  const isEdit = Boolean(existing);

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="cat-backdrop">
      <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="cat-modal-title">
        <div class="modal-header">
          <h2 class="modal-title" id="cat-modal-title">${isEdit ? '編輯分類' : `新增${kind === 'expense' ? '支出' : '收入'}分類`}</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-close-cat">✕</button>
        </div>
        <form id="cat-form">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="cat-icon">圖示（Emoji）</label>
              <input class="form-input" id="cat-icon" name="icon" value="${escapeHtml(existing?.icon || '📌')}" maxlength="4" />
            </div>
            <div class="form-group">
              <label class="form-label" for="cat-name">分類名稱 *</label>
              <input class="form-input" id="cat-name" name="name" required value="${escapeHtml(existing?.name || '')}" placeholder="例如：咖啡、寵物" />
            </div>
          </div>
          <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
            <button type="button" class="btn btn-secondary" id="btn-cancel-cat">取消</button>
            <button type="submit" class="btn btn-primary">儲存</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const close = () => {
    modalRoot.innerHTML = '';
  };
  modalRoot.querySelector('#btn-close-cat').addEventListener('click', close);
  modalRoot.querySelector('#btn-cancel-cat').addEventListener('click', close);
  modalRoot.querySelector('#cat-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'cat-backdrop') close();
  });

  modalRoot.querySelector('#cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const sameKind = state.categories.filter((c) => c.kind === kind);
    const maxOrder = sameKind.reduce((m, c) => Math.max(m, Number(c.order) || 0), 0);
    try {
      await saveCategory(
        {
          name: String(fd.get('name')),
          icon: String(fd.get('icon') || '📌'),
          kind,
          order: existing?.order ?? maxOrder + 1,
          archived: existing?.archived || false
        },
        existing?.id || null
      );
      close();
      showToast(isEdit ? '分類已更新' : '已新增分類');
    } catch (err) {
      showToast(err.message || '儲存失敗', 'error');
    }
  });
}
