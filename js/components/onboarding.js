import { state } from '../state.js';
import { updateUserSettings } from '../services/db.js';
import { navigate } from '../router.js';
import { openAccountModal } from '../pages/accounts.js';
import { openQuickTxModal } from './quick-tx-modal.js';

/**
 * 首次使用 3 步驟引導（建立帳戶 → 記第一筆 → 設定目標配置），可跳過
 */
export function renderOnboardingHtml() {
  if (state.settings?.onboardingDismissed) return '';
  const hasAccount = state.accounts.length > 0;
  const hasTx = state.transactions.length > 0;
  const hasCustomTarget = Boolean(state.allocationTarget?.targets);
  if (hasAccount && hasTx) return '';

  return `
    <section class="card" style="border-color:var(--brand-primary);background:var(--brand-soft);">
      <div class="card-header" style="margin-bottom:0.65rem;">
        <div>
          <h2 class="card-title">👋 歡迎使用 WealthNote！3 步驟開始管理資產</h2>
          <p class="text-sm text-secondary" style="margin:0.15rem 0 0;">您的資料完全私密，只存於個人帳號空間。您可以隨時跳過引導。</p>
        </div>
        <button type="button" id="btn-skip-onboarding" class="btn btn-ghost btn-sm">跳過引導</button>
      </div>
      <div class="grid-3">
        <div class="card" style="padding:0.9rem;">
          <div style="font-weight:700;margin-bottom:0.35rem;">${hasAccount ? '✅' : '1️⃣'} 建立第一個帳戶</div>
          <p class="text-xs text-secondary" style="margin-bottom:0.65rem;">新增常用銀行活存、現金或證券帳戶。</p>
          <button type="button" id="btn-ob-account" class="btn btn-secondary btn-sm">${hasAccount ? '管理帳戶' : '立即建立'}</button>
        </div>
        <div class="card" style="padding:0.9rem;">
          <div style="font-weight:700;margin-bottom:0.35rem;">${hasTx ? '✅' : '2️⃣'} 記下第一筆收支</div>
          <p class="text-xs text-secondary" style="margin-bottom:0.65rem;">輸入金額、點選類別，10 秒完成記帳。</p>
          <button type="button" id="btn-ob-tx" class="btn btn-secondary btn-sm">快速記帳</button>
        </div>
        <div class="card" style="padding:0.9rem;">
          <div style="font-weight:700;margin-bottom:0.35rem;">${hasCustomTarget && hasAccount && hasTx ? '✅' : '3️⃣'} 設定目標配置</div>
          <p class="text-xs text-secondary" style="margin-bottom:0.65rem;">自訂股票／現金／債券理想比例（合計 100%）。</p>
          <button type="button" id="btn-ob-alloc" class="btn btn-secondary btn-sm">前往設定</button>
        </div>
      </div>
    </section>
  `;
}

export function bindOnboardingEvents(container) {
  container.querySelector('#btn-skip-onboarding')?.addEventListener('click', async () => {
    await updateUserSettings({ onboardingDismissed: true });
  });
  container.querySelector('#btn-ob-account')?.addEventListener('click', () => {
    openAccountModal();
  });
  container.querySelector('#btn-ob-tx')?.addEventListener('click', () => {
    openQuickTxModal();
  });
  container.querySelector('#btn-ob-alloc')?.addEventListener('click', () => {
    navigate('/allocation');
  });
}
