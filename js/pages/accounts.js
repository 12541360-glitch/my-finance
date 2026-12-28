import { state, showToast } from '../state.js';
import {
  saveAccount,
  toggleArchiveAccount,
  saveTransaction,
  saveManualAsset,
  deleteManualAsset
} from '../services/db.js';
import { computeAccountBalances } from '../utils/finance.js';
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_MAP,
  CURRENCIES,
  HORIZONS,
  HORIZON_MAP,
  MANUAL_ASSET_TYPES
} from '../utils/defaults.js';
import {
  convertMinorToTwd,
  escapeHtml,
  formatDateISO,
  formatMoney,
  formatTwd,
  fromMinor,
  toMinor
} from '../utils/format.js';
import { renderAppFooterHtml } from '../components/nav.js';
import { bindFxStatusBarEvents, renderFxStatusBarHtml } from '../components/fx-bar.js';

let showArchived = false;

export function renderAccountsPage(container) {
  const computed = computeAccountBalances(state.accounts, state.transactions, state.fxRates);
  const visible = computed.filter((a) => (showArchived ? true : !a.archived));

  // 依類型分組並計算小計（F3 驗收條件）
  const groups = new Map();
  for (const acc of visible) {
    const key = acc.type;
    if (!groups.has(key)) {
      groups.set(key, {
        typeMeta: acc.typeMeta,
        items: [],
        subtotalTwd: 0
      });
    }
    const g = groups.get(key);
    g.items.push(acc);
    g.subtotalTwd += acc.balanceTwd;
  }

  const orderedGroups = ACCOUNT_TYPES
    .filter((t) => groups.has(t.id))
    .map((t) => groups.get(t.id));

  const assetTotal = visible
    .filter((a) => a.includeInNetWorth !== false && a.balanceTwd > 0)
    .reduce((s, a) => s + a.balanceTwd, 0);
  const liabilityTotal = visible
    .filter((a) => a.includeInNetWorth !== false && a.balanceTwd < 0)
    .reduce((s, a) => s + Math.abs(a.balanceTwd), 0);

  const manualTypeMap = Object.fromEntries(MANUAL_ASSET_TYPES.map((m) => [m.id, m.label]));
  const manualTotalTwd = state.assets.reduce(
    (s, a) => s + convertMinorToTwd(a.value || 0, a.currency || 'TWD', state.fxRates).twd,
    0
  );

  container.innerHTML = `
    <div class="page-container">
      <div class="page-header">
        <div>
          <h1 class="page-title">帳戶管理</h1>
          <p class="page-subtitle">整合台幣與外幣存款（USD／JPY／EUR 等）、現金、券商、信用卡與貸款帳戶，餘額由交易即時推算。</p>
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
          <a href="#/allocation" class="btn btn-secondary">🥧 查看資產配置</a>
          <button type="button" id="btn-add-asset" class="btn btn-secondary">＋ 手動估值資產</button>
          <button type="button" id="btn-add-account" class="btn btn-primary">＋ 新增帳戶</button>
        </div>
      </div>

      ${renderFxStatusBarHtml({ compact: true })}

      <div class="grid-3">
        <div class="card">
          <div class="text-sm text-secondary">帳戶資產合計（計入淨值）</div>
          <div class="kpi-value num" style="margin-top:0.35rem;">${formatTwd(assetTotal)}</div>
          <div class="text-xs text-muted" style="margin-top:0.25rem;">共 ${visible.length} 個帳戶（可建立 50+ 個）</div>
        </div>
        <div class="card">
          <div class="text-sm text-secondary">帳戶負債合計（計入淨值）</div>
          <div class="kpi-value num val-negative" style="margin-top:0.35rem;">${formatTwd(liabilityTotal)}</div>
          <div class="text-xs text-muted" style="margin-top:0.25rem;">含信用卡欠款、信貸、房貸</div>
        </div>
        <div class="card">
          <div class="text-sm text-secondary">手動估值資產（不動產／保險等）</div>
          <div class="kpi-value num" style="margin-top:0.35rem;">${formatTwd(manualTotalTwd)}</div>
          <div class="text-xs text-muted" style="margin-top:0.25rem;">共 ${state.assets.length} 筆手動估值</div>
        </div>
      </div>

      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">
        <div class="text-sm text-secondary">💡 證券帳戶餘額代表帳上現金（交割款）；股票與 ETF 市值由「投資績效」交易即時計算，不重複計入。</div>
        <label style="display:inline-flex;align-items:center;gap:0.4rem;font-size:0.9rem;cursor:pointer;">
          <input type="checkbox" id="toggle-archived" ${showArchived ? 'checked' : ''} />
          <span>顯示已封存帳戶</span>
        </label>
      </div>

      ${
        orderedGroups.length === 0
          ? `<div class="card empty-state">
              <div class="empty-state-icon">🏦</div>
              <p>尚未建立任何帳戶</p>
              <button type="button" id="btn-empty-add-acc" class="btn btn-primary">建立第一個帳戶</button>
            </div>`
          : orderedGroups
              .map(
                (group) => `
                <section class="card">
                  <div class="card-header">
                    <h2 class="card-title">${group.typeMeta.icon} ${escapeHtml(group.typeMeta.label)}（${group.items.length}）</h2>
                    <div class="num" style="font-weight:700;">小計：${formatTwd(group.subtotalTwd)}</div>
                  </div>
                  <div class="table-wrap">
                    <table class="data-table">
                      <thead>
                        <tr>
                          <th>帳戶名稱</th>
                          <th>機構</th>
                          <th>用途</th>
                          <th class="right">目前餘額</th>
                          <th class="right">折合 TWD</th>
                          <th class="right">操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${group.items
                          .map(
                            (acc) => `
                            <tr style="${acc.archived ? 'opacity:0.6;' : ''}">
                              <td>
                                <strong>${escapeHtml(acc.name)}</strong>
                                ${acc.includeInNetWorth === false ? '<span class="badge">不計入淨值</span>' : ''}
                                ${acc.archived ? '<span class="badge badge-warning">已封存</span>' : ''}
                              </td>
                              <td class="text-secondary">${escapeHtml(acc.institution || '—')}</td>
                              <td><span class="badge">${escapeHtml(HORIZON_MAP[acc.horizon] || '短期')}</span></td>
                              <td class="right num" style="font-weight:700;">
                                ${formatMoney(acc.balanceMinor, acc.currency)}
                              </td>
                              <td class="right num text-secondary">
                                ${formatTwd(acc.balanceTwd)}
                                ${
                                  acc.currency !== 'TWD'
                                    ? `<div class="text-xs text-muted">匯率 ${acc.fxRate}${acc.fxRateDate ? `（${acc.fxRateDate}）` : '（預設參考）'}</div>`
                                    : ''
                                }
                              </td>
                              <td class="right" style="white-space:nowrap;">
                                <button type="button" class="btn btn-secondary btn-sm" data-adjust="${acc.id}">調整餘額</button>
                                <button type="button" class="btn btn-ghost btn-sm" data-edit="${acc.id}">編輯</button>
                                <button type="button" class="btn btn-ghost btn-sm" data-archive="${acc.id}" data-archived="${acc.archived ? '1' : '0'}">${acc.archived ? '解除封存' : '封存'}</button>
                              </td>
                            </tr>
                          `
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                </section>
              `
              )
              .join('')
      }

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">🏠 無市場報價資產（手動估值）</h2>
          <button type="button" id="btn-add-asset-2" class="btn btn-secondary btn-sm">＋ 新增資產</button>
        </div>
        ${
          state.assets.length === 0
            ? `<p class="text-secondary text-sm" style="margin:0;">可記錄不動產、儲蓄型保險、債券等無每日報價之資產，系統將納入淨資產與資產配置統計。</p>`
            : `<div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>名稱</th>
                      <th>類型</th>
                      <th>估值日期</th>
                      <th class="right">估值</th>
                      <th class="right">折合 TWD</th>
                      <th class="right">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${state.assets
                      .map((a) => {
                        const fx = convertMinorToTwd(a.value || 0, a.currency || 'TWD', state.fxRates);
                        return `
                          <tr>
                            <td><strong>${escapeHtml(a.name)}</strong>${a.note ? `<div class="text-xs text-muted">${escapeHtml(a.note)}</div>` : ''}</td>
                            <td>${escapeHtml(manualTypeMap[a.type] || '其他資產')}</td>
                            <td class="text-secondary num">${formatDateISO(a.valuedAt)}</td>
                            <td class="right num">${formatMoney(a.value || 0, a.currency || 'TWD')}</td>
                            <td class="right num" style="font-weight:700;">
                              ${formatTwd(fx.twd)}
                              ${
                                (a.currency || 'TWD') !== 'TWD'
                                  ? `<div class="text-xs text-muted">匯率 ${fx.rate}${fx.rateDate ? `（${fx.rateDate}）` : '（預設參考）'}</div>`
                                  : ''
                              }
                            </td>
                            <td class="right" style="white-space:nowrap;">
                              <button type="button" class="btn btn-ghost btn-sm" data-edit-asset="${a.id}">編輯</button>
                              <button type="button" class="btn btn-ghost btn-sm" data-del-asset="${a.id}">刪除</button>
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

  bindFxStatusBarEvents(container);

  container.querySelector('#toggle-archived')?.addEventListener('change', (e) => {
    showArchived = e.target.checked;
    renderAccountsPage(container);
  });

  container.querySelector('#btn-add-account')?.addEventListener('click', () => openAccountModal());
  container.querySelector('#btn-empty-add-acc')?.addEventListener('click', () => openAccountModal());
  container.querySelector('#btn-add-asset')?.addEventListener('click', () => openManualAssetModal());
  container.querySelector('#btn-add-asset-2')?.addEventListener('click', () => openManualAssetModal());

  container.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const acc = state.accounts.find((a) => a.id === btn.dataset.edit);
      if (acc) openAccountModal(acc);
    });
  });

  container.querySelectorAll('[data-adjust]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const acc = computed.find((a) => a.id === btn.dataset.adjust);
      if (acc) openAdjustBalanceModal(acc);
    });
  });

  container.querySelectorAll('[data-archive]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.archive;
      const nextArchived = btn.dataset.archived !== '1';
      await toggleArchiveAccount(id, nextArchived);
      showToast(nextArchived ? '帳戶已封存（保留歷史紀錄）' : '帳戶已解除封存');
    });
  });

  container.querySelectorAll('[data-edit-asset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const asset = state.assets.find((a) => a.id === btn.dataset.editAsset);
      if (asset) openManualAssetModal(asset);
    });
  });

  container.querySelectorAll('[data-del-asset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('確定要刪除此手動估值資產嗎？')) return;
      await deleteManualAsset(btn.dataset.delAsset);
      showToast('已刪除手動估值資產');
    });
  });
}

export function openAccountModal(existing = null, onSaved = null) {
  const modalRoot = document.getElementById('modal-root');
  const isEdit = Boolean(existing);
  const currency = existing?.currency || 'TWD';
  const initMajor = existing ? fromMinor(existing.openingBalance || 0, currency) : 0;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="acc-modal-backdrop">
      <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="acc-modal-title">
        <div class="modal-header">
          <h2 class="modal-title" id="acc-modal-title">${isEdit ? '編輯帳戶' : '新增帳戶'}</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-close-modal">✕</button>
        </div>
        <form id="account-form">
          <div class="form-group">
            <label class="form-label" for="acc-name">帳戶名稱 *</label>
            <input class="form-input" id="acc-name" name="name" required placeholder="例如：台新薪轉戶、現金錢包、玉山信用卡" value="${escapeHtml(existing?.name || '')}" />
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="acc-type">帳戶類型 *</label>
              <select class="form-select" id="acc-type" name="type">
                <optgroup label="資產帳戶">
                  ${ACCOUNT_TYPES.filter((t) => t.group === 'asset')
                    .map((t) => `<option value="${t.id}" ${existing?.type === t.id ? 'selected' : ''}>${t.icon} ${t.label}</option>`)
                    .join('')}
                </optgroup>
                <optgroup label="負債帳戶">
                  ${ACCOUNT_TYPES.filter((t) => t.group === 'liability')
                    .map((t) => `<option value="${t.id}" ${existing?.type === t.id ? 'selected' : ''}>${t.icon} ${t.label}</option>`)
                    .join('')}
                </optgroup>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="acc-currency">幣別</label>
              <select class="form-select" id="acc-currency" name="currency">
                ${Object.values(CURRENCIES)
                  .map((c) => `<option value="${c.code}" ${currency === c.code ? 'selected' : ''}>${c.code}（${c.name}）</option>`)
                  .join('')}
              </select>
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="acc-institution">金融機構（選填）</label>
              <input class="form-input" id="acc-institution" name="institution" placeholder="例如：國泰世華、富邦證券" value="${escapeHtml(existing?.institution || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label" for="acc-horizon">資金期限用途</label>
              <select class="form-select" id="acc-horizon" name="horizon">
                ${HORIZONS.map((h) => `<option value="${h.id}" ${(existing?.horizon || 'short') === h.id ? 'selected' : ''}>${h.label}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="acc-opening">期初餘額</label>
            <input class="form-input num" id="acc-opening" name="openingBalance" type="number" step="any" value="${initMajor}" />
            <div class="form-hint" id="acc-twd-preview" style="display:none;color:var(--brand-primary);font-weight:600;"></div>
            <div class="form-hint" id="acc-opening-hint">負債帳戶（信用卡／貸款）欠款請輸入負數，例如 -50000；若輸入正數系統會於送出前提示或維持設定。</div>
          </div>

          <label style="display:flex;align-items:center;gap:0.5rem;margin-bottom:1rem;cursor:pointer;">
            <input type="checkbox" name="includeInNetWorth" ${existing?.includeInNetWorth === false ? '' : 'checked'} />
            <span>計入總資產／淨資產統計</span>
          </label>

          <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
            <button type="button" class="btn btn-secondary" id="btn-cancel-modal">取消</button>
            <button type="submit" class="btn btn-primary">${isEdit ? '儲存變更' : '建立帳戶'}</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const close = () => {
    modalRoot.innerHTML = '';
  };

  modalRoot.querySelector('#btn-close-modal').addEventListener('click', close);
  modalRoot.querySelector('#btn-cancel-modal').addEventListener('click', close);
  modalRoot.querySelector('#acc-modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'acc-modal-backdrop') close();
  });

  const typeSelect = modalRoot.querySelector('#acc-type');
  const curSelect = modalRoot.querySelector('#acc-currency');
  const openingInput = modalRoot.querySelector('#acc-opening');
  const previewEl = modalRoot.querySelector('#acc-twd-preview');

  function updateAccTwdPreview() {
    const cur = curSelect.value;
    const major = Number(openingInput.value) || 0;
    if (cur === 'TWD') {
      previewEl.style.display = 'none';
      return;
    }
    const fx = convertMinorToTwd(toMinor(major, cur), cur, state.fxRates);
    previewEl.style.display = 'block';
    previewEl.textContent = `即時換算約 ${formatTwd(fx.twd)}（${cur}/TWD = ${fx.rate}，${fx.rateDate ? `日期 ${fx.rateDate}` : '預設參考匯率'}）`;
  }

  typeSelect.addEventListener('change', () => {
    if (typeSelect.value === 'fx' && curSelect.value === 'TWD' && !isEdit) {
      curSelect.value = 'USD';
    }
    updateAccTwdPreview();
  });
  curSelect.addEventListener('change', updateAccTwdPreview);
  openingInput.addEventListener('input', updateAccTwdPreview);
  updateAccTwdPreview();

  modalRoot.querySelector('#account-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const type = String(fd.get('type'));
    const cur = String(fd.get('currency'));
    let openingMajor = Number(fd.get('openingBalance')) || 0;
    const typeMeta = ACCOUNT_TYPE_MAP[type];

    // 若使用者為負債帳戶輸入正數期初值，自動轉負數代表欠款，更直覺
    if (typeMeta?.group === 'liability' && openingMajor > 0 && !isEdit) {
      openingMajor = -openingMajor;
    }

    try {
      const saved = await saveAccount(
        {
          name: String(fd.get('name')),
          institution: String(fd.get('institution') || ''),
          type,
          currency: cur,
          openingBalance: toMinor(openingMajor, cur),
          horizon: String(fd.get('horizon') || 'short'),
          includeInNetWorth: fd.get('includeInNetWorth') === 'on',
          archived: existing?.archived || false
        },
        existing?.id || null
      );
      close();
      showToast(isEdit ? '帳戶已更新' : '已建立帳戶');
      onSaved?.(saved);
    } catch (err) {
      showToast(err.message || '儲存失敗', 'error');
    }
  });
}

function openAdjustBalanceModal(account) {
  const modalRoot = document.getElementById('modal-root');
  const curMajor = fromMinor(account.balanceMinor, account.currency);

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="adj-modal-backdrop">
      <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="adj-modal-title">
        <div class="modal-header">
          <h2 class="modal-title" id="adj-modal-title">餘額調整 — ${escapeHtml(account.name)}</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-close-adj">✕</button>
        </div>
        <p class="text-sm text-secondary">
          目前系統計算餘額：<strong class="num">${formatMoney(account.balanceMinor, account.currency)}</strong>。<br />
          輸入實際對帳後的餘額，系統將自動新增一筆「餘額調整」交易（不計入本月收支）並保留歷史紀錄。
        </p>
        <form id="adjust-form">
          <div class="form-group">
            <label class="form-label" for="adj-actual">實際餘額（${account.currency}）*</label>
            <input class="form-input num" id="adj-actual" name="actual" type="number" step="any" required value="${curMajor}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="adj-date">調整日期</label>
            <input class="form-input" id="adj-date" name="date" type="date" required value="${formatDateISO(new Date())}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="adj-note">備註（選填）</label>
            <input class="form-input" id="adj-note" name="note" placeholder="例如：對帳修正、銀行利息差額" />
          </div>
          <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
            <button type="button" class="btn btn-secondary" id="btn-cancel-adj">取消</button>
            <button type="submit" class="btn btn-primary">確認調整</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const close = () => {
    modalRoot.innerHTML = '';
  };
  modalRoot.querySelector('#btn-close-adj').addEventListener('click', close);
  modalRoot.querySelector('#btn-cancel-adj').addEventListener('click', close);
  modalRoot.querySelector('#adj-modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'adj-modal-backdrop') close();
  });

  modalRoot.querySelector('#adjust-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const targetMinor = toMinor(Number(fd.get('actual')), account.currency);
    const diffMinor = targetMinor - account.balanceMinor;
    if (diffMinor === 0) {
      showToast('實際餘額與目前餘額相同，不需調整');
      close();
      return;
    }

    try {
      await saveTransaction({
        type: 'adjust',
        amount: diffMinor,
        currency: account.currency,
        accountId: account.id,
        date: new Date(`${fd.get('date')}T12:00:00`),
        note: String(fd.get('note') || '餘額調整')
      });
      close();
      showToast('已完成餘額調整並寫入紀錄');
    } catch (err) {
      showToast(err.message || '調整失敗', 'error');
    }
  });
}

function openManualAssetModal(existing = null) {
  const modalRoot = document.getElementById('modal-root');
  const isEdit = Boolean(existing);
  const currency = existing?.currency || 'TWD';
  const initMajor = existing ? fromMinor(existing.value || 0, currency) : '';

  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="asset-modal-backdrop">
      <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="asset-modal-title">
        <div class="modal-header">
          <h2 class="modal-title" id="asset-modal-title">${isEdit ? '編輯手動估值資產' : '新增手動估值資產'}</h2>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-close-asset">✕</button>
        </div>
        <form id="manual-asset-form">
          <div class="form-group">
            <label class="form-label" for="asset-name">資產名稱 *</label>
            <input class="form-input" id="asset-name" name="name" required placeholder="例如：自住公寓、六年儲蓄險" value="${escapeHtml(existing?.name || '')}" />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="asset-type">類型</label>
              <select class="form-select" id="asset-type" name="type">
                ${MANUAL_ASSET_TYPES.map((t) => `<option value="${t.id}" ${existing?.type === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="asset-currency">幣別</label>
              <select class="form-select" id="asset-currency" name="currency">
                ${Object.values(CURRENCIES).map((c) => `<option value="${c.code}" ${currency === c.code ? 'selected' : ''}>${c.code}（${c.name}）</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="asset-value">目前估值 *</label>
              <input class="form-input num" id="asset-value" name="value" type="number" step="any" min="0" required value="${initMajor}" />
              <div class="form-hint" id="asset-twd-preview" style="display:none;color:var(--brand-primary);font-weight:600;"></div>
            </div>
            <div class="form-group">
              <label class="form-label" for="asset-date">估值日期</label>
              <input class="form-input" id="asset-date" name="valuedAt" type="date" required value="${formatDateISO(existing?.valuedAt || new Date())}" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="asset-horizon">用途期限</label>
            <select class="form-select" id="asset-horizon" name="horizon">
              ${HORIZONS.map((h) => `<option value="${h.id}" ${(existing?.horizon || 'long') === h.id ? 'selected' : ''}>${h.label}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="asset-note">備註（選填）</label>
            <input class="form-input" id="asset-note" name="note" value="${escapeHtml(existing?.note || '')}" placeholder="估值依據或備註" />
          </div>
          <div style="display:flex;gap:0.5rem;justify-content:flex-end;">
            <button type="button" class="btn btn-secondary" id="btn-cancel-asset">取消</button>
            <button type="submit" class="btn btn-primary">儲存</button>
          </div>
        </form>
      </div>
    </div>
  `;

  const close = () => {
    modalRoot.innerHTML = '';
  };
  modalRoot.querySelector('#btn-close-asset').addEventListener('click', close);
  modalRoot.querySelector('#btn-cancel-asset').addEventListener('click', close);
  modalRoot.querySelector('#asset-modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'asset-modal-backdrop') close();
  });

  const assetTypeSel = modalRoot.querySelector('#asset-type');
  const assetCurSel = modalRoot.querySelector('#asset-currency');
  const assetValInput = modalRoot.querySelector('#asset-value');
  const assetPreviewEl = modalRoot.querySelector('#asset-twd-preview');

  function updateAssetTwdPreview() {
    const cur = assetCurSel.value;
    const major = Number(assetValInput.value) || 0;
    if (cur === 'TWD') {
      assetPreviewEl.style.display = 'none';
      return;
    }
    const fx = convertMinorToTwd(toMinor(major, cur), cur, state.fxRates);
    assetPreviewEl.style.display = 'block';
    assetPreviewEl.textContent = `折合 ${formatTwd(fx.twd)}（${cur}/TWD = ${fx.rate}）`;
  }

  assetTypeSel.addEventListener('change', () => {
    if (assetTypeSel.value === 'fx_asset' && assetCurSel.value === 'TWD' && !isEdit) {
      assetCurSel.value = 'USD';
    }
    updateAssetTwdPreview();
  });
  assetCurSel.addEventListener('change', updateAssetTwdPreview);
  assetValInput.addEventListener('input', updateAssetTwdPreview);
  updateAssetTwdPreview();

  modalRoot.querySelector('#manual-asset-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const cur = String(fd.get('currency'));
    try {
      await saveManualAsset(
        {
          name: String(fd.get('name')),
          type: String(fd.get('type')),
          currency: cur,
          value: toMinor(Number(fd.get('value')), cur),
          valuedAt: new Date(`${fd.get('valuedAt')}T12:00:00`),
          horizon: String(fd.get('horizon') || 'long'),
          note: String(fd.get('note') || '')
        },
        existing?.id || null
      );
      close();
      showToast(isEdit ? '已更新資產估值' : '已新增手動估值資產');
    } catch (err) {
      showToast(err.message || '儲存失敗', 'error');
    }
  });
}
