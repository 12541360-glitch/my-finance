import { state, setLastAccountId, showToast } from '../state.js';
import { saveAccount, saveTransaction } from '../services/db.js';
import {
  escapeHtml,
  formatDateISO,
  fromMinor,
  toMinor
} from '../utils/format.js';

/**
 * 全域快速記帳彈窗（F1）：
 * - 打開後游標直接聚焦金額欄
 * - 必填只有金額與類別；日期預設今天、帳戶預設上次使用帳戶
 * - 備註與標籤等進階欄位預設收合（漸進揭露）
 * - 從首頁點「＋」→ 點選類別 → 點儲存 ≤ 3 次點擊
 */
export function openQuickTxModal(existing = null, { onSaved = null } = {}) {
  const modalRoot = document.getElementById('modal-root');
  const isEdit = Boolean(existing);

  const activeAccounts = state.accounts.filter((a) => !a.archived);
  let txType = existing?.type || 'expense';
  let selectedCategoryId = existing?.categoryId || '';
  let selectedAccountId =
    existing?.accountId ||
    (activeAccounts.some((a) => a.id === state.lastAccountId) ? state.lastAccountId : activeAccounts[0]?.id || '');
  let selectedToAccountId =
    existing?.toAccountId ||
    activeAccounts.find((a) => a.id !== selectedAccountId)?.id ||
    '';

  let amountText = existing
    ? String(fromMinor(existing.amount, existing.currency || 'TWD'))
    : '';
  let dateText = formatDateISO(existing?.date || new Date());
  let noteText = existing?.note || '';
  let tagsText = Array.isArray(existing?.tags) ? existing.tags.join(', ') : '';
  let advancedOpen = Boolean(isEdit && (noteText || tagsText || dateText !== formatDateISO(new Date())));

  function getCategoriesForType(type) {
    return state.categories
      .filter((c) => c.kind === type && (!c.archived || c.id === selectedCategoryId))
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  function ensureDefaultCategory() {
    if (txType !== 'expense' && txType !== 'income') return;
    const list = getCategoriesForType(txType);
    if (!list.some((c) => c.id === selectedCategoryId)) {
      selectedCategoryId = list[0]?.id || '';
    }
  }

  function render(shouldFocusAmount = false) {
    ensureDefaultCategory();
    const accountsNow = state.accounts.filter((a) => !a.archived || a.id === selectedAccountId);
    const activeAcc = accountsNow.find((a) => a.id === selectedAccountId);
    const currency = activeAcc?.currency || 'TWD';
    const cats = getCategoriesForType(txType);

    modalRoot.innerHTML = `
      <div class="modal-backdrop" id="qtx-backdrop">
        <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="qtx-title">
          <div class="modal-header">
            <h2 class="modal-title" id="qtx-title">${isEdit ? '編輯交易' : '快速記帳'}</h2>
            <button type="button" class="btn btn-ghost btn-sm" id="btn-close-qtx" aria-label="關閉">✕</button>
          </div>

          <div class="segmented" style="width:100%;margin-bottom:1rem;">
            <button type="button" class="segmented-btn ${txType === 'expense' ? 'active' : ''}" data-tx-type="expense" style="flex:1;">支出</button>
            <button type="button" class="segmented-btn ${txType === 'income' ? 'active' : ''}" data-tx-type="income" style="flex:1;">收入</button>
            <button type="button" class="segmented-btn ${txType === 'transfer' ? 'active' : ''}" data-tx-type="transfer" style="flex:1;">轉帳</button>
            <button type="button" class="segmented-btn ${txType === 'adjust' ? 'active' : ''}" data-tx-type="adjust" style="flex:1;">調整</button>
          </div>

          ${
            accountsNow.length === 0
              ? `<div class="alert alert-warning" style="margin-bottom:0.9rem;">
                  尚無可用帳戶。儲存時系統可自動建立預設「現金（TWD）」帳戶，或點此先建立：
                  <button type="button" id="btn-quick-create-cash" class="btn btn-secondary btn-sm" style="margin-top:0.5rem;">一鍵建立「現金」帳戶</button>
                </div>`
              : ''
          }

          <form id="qtx-form">
            <div class="form-group">
              <label class="form-label" for="qtx-amount">金額（${escapeHtml(currency)}）*</label>
              <input
                class="form-input num"
                id="qtx-amount"
                name="amount"
                type="number"
                inputmode="decimal"
                step="any"
                ${txType === 'adjust' ? '' : 'min="0.01"'}
                required
                placeholder="${txType === 'adjust' ? '輸入增減差額（可負數）' : '輸入金額，例如 120'}"
                value="${escapeHtml(amountText)}"
                style="font-size:1.5rem;font-weight:700;min-height:52px;"
              />
            </div>

            ${
              txType === 'expense' || txType === 'income'
                ? `<div class="form-group">
                    <span class="form-label">類別 *</span>
                    <div class="chip-grid" role="radiogroup" aria-label="交易類別">
                      ${cats
                        .map(
                          (c) => `
                          <button
                            type="button"
                            class="cat-chip ${c.id === selectedCategoryId ? 'selected' : ''}"
                            data-cat-id="${c.id}"
                            aria-pressed="${c.id === selectedCategoryId}"
                          >
                            <span style="font-size:1.25rem;" aria-hidden="true">${escapeHtml(c.icon || '📌')}</span>
                            <span>${escapeHtml(c.name)}</span>
                          </button>
                        `
                        )
                        .join('')}
                    </div>
                  </div>`
                : ''
            }

            ${
              txType === 'transfer'
                ? `<div class="form-row">
                    <div class="form-group">
                      <label class="form-label" for="qtx-from-acc">轉出帳戶 *</label>
                      <select class="form-select" id="qtx-from-acc" name="accountId" required>
                        ${accountsNow
                          .map((a) => `<option value="${a.id}" ${a.id === selectedAccountId ? 'selected' : ''}>${escapeHtml(a.name)}（${a.currency}）</option>`)
                          .join('')}
                      </select>
                    </div>
                    <div class="form-group">
                      <label class="form-label" for="qtx-to-acc">轉入帳戶 *</label>
                      <select class="form-select" id="qtx-to-acc" name="toAccountId" required>
                        ${accountsNow
                          .map((a) => `<option value="${a.id}" ${a.id === selectedToAccountId ? 'selected' : ''}>${escapeHtml(a.name)}（${a.currency}）</option>`)
                          .join('')}
                      </select>
                    </div>
                  </div>
                  <div class="form-hint" style="margin-bottom:0.75rem;">轉帳僅調整兩邊帳戶餘額，不計入月報收入或支出。</div>`
                : ''
            }

            <details id="qtx-advanced" ${advancedOpen ? 'open' : ''} style="margin-bottom:1rem;background:var(--bg-subtle);padding:0.65rem 0.85rem;border-radius:var(--radius-sm);">
              <summary style="cursor:pointer;font-size:0.9rem;font-weight:600;color:var(--text-secondary);">
                進階選項（帳戶：${escapeHtml(activeAcc?.name || '預設現金')} · 日期：${escapeHtml(dateText)} · 備註／標籤）
              </summary>
              <div style="margin-top:0.8rem;">
                ${
                  txType !== 'transfer'
                    ? `<div class="form-row">
                        <div class="form-group">
                          <label class="form-label" for="qtx-acc">帳戶</label>
                          <select class="form-select" id="qtx-acc" name="accountId">
                            ${accountsNow
                              .map((a) => `<option value="${a.id}" ${a.id === selectedAccountId ? 'selected' : ''}>${escapeHtml(a.name)}（${a.currency}）</option>`)
                              .join('')}
                          </select>
                        </div>
                        <div class="form-group">
                          <label class="form-label" for="qtx-date">日期</label>
                          <input class="form-input" id="qtx-date" name="date" type="date" value="${escapeHtml(dateText)}" required />
                        </div>
                      </div>`
                    : `<div class="form-group">
                        <label class="form-label" for="qtx-date">日期</label>
                        <input class="form-input" id="qtx-date" name="date" type="date" value="${escapeHtml(dateText)}" required />
                      </div>`
                }
                <div class="form-group">
                  <label class="form-label" for="qtx-note">備註（選填）</label>
                  <input class="form-input" id="qtx-note" name="note" placeholder="例如：午餐便當、捷運儲值" value="${escapeHtml(noteText)}" />
                </div>
                <div class="form-group" style="margin-bottom:0;">
                  <label class="form-label" for="qtx-tags">標籤（選填，以逗號分隔）</label>
                  <input class="form-input" id="qtx-tags" name="tags" placeholder="例如：固定開銷, 聚餐" value="${escapeHtml(tagsText)}" />
                </div>
              </div>
            </details>

            <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
              <button type="button" class="btn btn-secondary" id="btn-cancel-qtx">取消</button>
              <button type="submit" class="btn btn-primary" style="min-width:120px;">${isEdit ? '更新交易' : '儲存記帳'}</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const close = () => {
      modalRoot.innerHTML = '';
    };

    const amountInput = modalRoot.querySelector('#qtx-amount');
    if (shouldFocusAmount && amountInput) {
      setTimeout(() => {
        amountInput.focus();
        amountInput.select();
      }, 20);
    }

    amountInput?.addEventListener('input', (e) => {
      amountText = e.target.value;
    });

    modalRoot.querySelector('#qtx-date')?.addEventListener('change', (e) => {
      dateText = e.target.value;
    });

    modalRoot.querySelector('#qtx-note')?.addEventListener('input', (e) => {
      noteText = e.target.value;
    });

    modalRoot.querySelector('#qtx-tags')?.addEventListener('input', (e) => {
      tagsText = e.target.value;
    });

    modalRoot.querySelector('#qtx-advanced')?.addEventListener('toggle', (e) => {
      advancedOpen = e.currentTarget.open;
    });

    modalRoot.querySelector('#qtx-acc')?.addEventListener('change', (e) => {
      selectedAccountId = e.target.value;
      render(false);
    });

    modalRoot.querySelector('#qtx-from-acc')?.addEventListener('change', (e) => {
      selectedAccountId = e.target.value;
    });

    modalRoot.querySelector('#qtx-to-acc')?.addEventListener('change', (e) => {
      selectedToAccountId = e.target.value;
    });

    modalRoot.querySelectorAll('[data-tx-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        txType = btn.dataset.txType;
        render(true);
      });
    });

    modalRoot.querySelectorAll('[data-cat-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedCategoryId = btn.dataset.catId;
        modalRoot.querySelectorAll('[data-cat-id]').forEach((b) => {
          const isSel = b.dataset.catId === selectedCategoryId;
          b.classList.toggle('selected', isSel);
          b.setAttribute('aria-pressed', String(isSel));
        });
      });
    });

    modalRoot.querySelector('#btn-quick-create-cash')?.addEventListener('click', async () => {
      const created = await saveAccount({
        name: '現金錢包',
        institution: '',
        type: 'cash',
        currency: 'TWD',
        openingBalance: 0,
        horizon: 'short',
        includeInNetWorth: true
      });
      selectedAccountId = created.id;
      setLastAccountId(created.id);
      showToast('已建立「現金錢包」帳戶');
      render(true);
    });

    modalRoot.querySelector('#btn-close-qtx').addEventListener('click', close);
    modalRoot.querySelector('#btn-cancel-qtx').addEventListener('click', close);
    modalRoot.querySelector('#qtx-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'qtx-backdrop') close();
    });

    modalRoot.querySelector('#qtx-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        let accId = selectedAccountId;
        let cur = currency;

        // 若使用者尚未建立任何帳戶，自動建立「現金錢包」確保 10 秒記帳不中斷
        if (!accId) {
          const created = await saveAccount({
            name: '現金錢包',
            institution: '',
            type: 'cash',
            currency: 'TWD',
            openingBalance: 0,
            horizon: 'short',
            includeInNetWorth: true
          });
          accId = created.id;
          cur = 'TWD';
        }

        const rawAmount = Number(amountText);
        if (!Number.isFinite(rawAmount) || (txType !== 'adjust' && rawAmount <= 0)) {
          showToast('請輸入正確的金額', 'error');
          return;
        }

        if (txType === 'transfer') {
          if (!selectedToAccountId || selectedToAccountId === accId) {
            showToast('轉帳必須選擇兩個不同的帳戶', 'error');
            return;
          }
        }

        const tags = tagsText
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean);

        const saved = await saveTransaction(
          {
            type: txType,
            amount: toMinor(rawAmount, cur),
            currency: cur,
            accountId: accId,
            toAccountId: txType === 'transfer' ? selectedToAccountId : null,
            categoryId: txType === 'expense' || txType === 'income' ? selectedCategoryId : null,
            date: new Date(`${dateText}T12:00:00`),
            note: noteText,
            tags
          },
          existing?.id || null
        );

        setLastAccountId(accId);
        close();
        showToast(isEdit ? '交易已更新' : state.online ? '記帳已儲存' : '已離線暫存，連網後自動同步');
        onSaved?.(saved);
      } catch (err) {
        showToast(err.message || '儲存失敗', 'error');
      }
    });
  }

  render(true);
}
