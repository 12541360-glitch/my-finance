import {
  loginWithGoogle,
  loginWithEmail,
  registerWithEmail,
  translateAuthError
} from '../services/auth.js';
import { escapeHtml } from '../utils/format.js';

export function renderLoginPage(container) {
  let mode = 'login'; // 'login' | 'register'
  let busy = false;
  let errorMsg = '';

  function render() {
    container.innerHTML = `
      <div class="login-page">
        <div class="card login-card">
          <div style="display:flex;align-items:center;gap:0.7rem;margin-bottom:0.65rem;">
            <img src="./assets/icon.svg" alt="WealthNote" width="40" height="40" />
            <div>
              <h1 style="font-size:1.35rem;margin:0;">WealthNote 個人資產管理</h1>
              <p class="text-sm text-secondary" style="margin:0;">免費、無廣告、資料只屬於您自己</p>
            </div>
          </div>

          <div class="segmented" style="width:100%;margin:1rem 0;">
            <button type="button" class="segmented-btn ${mode === 'login' ? 'active' : ''}" data-mode="login" style="flex:1;">Email 登入</button>
            <button type="button" class="segmented-btn ${mode === 'register' ? 'active' : ''}" data-mode="register" style="flex:1;">建立帳號</button>
          </div>

          ${errorMsg ? `<div class="form-error" role="alert">${escapeHtml(errorMsg)}</div>` : ''}

          <button type="button" id="btn-google-login" class="btn btn-secondary btn-block" ${busy ? 'disabled' : ''}>
            <span>🔐</span>
            <span>使用 Google 帳號繼續</span>
          </button>

          <div style="display:flex;align-items:center;gap:0.75rem;margin:1rem 0;color:var(--text-muted);font-size:0.875rem;">
            <hr class="divider" style="flex:1;margin:0;" />
            <span>或使用 Email</span>
            <hr class="divider" style="flex:1;margin:0;" />
          </div>

          <form id="email-auth-form">
            ${
              mode === 'register'
                ? `<div class="form-group">
                    <label class="form-label" for="auth-name">顯示名稱（選填）</label>
                    <input class="form-input" id="auth-name" name="displayName" type="text" placeholder="例如：小華" autocomplete="name" />
                  </div>`
                : ''
            }
            <div class="form-group">
              <label class="form-label" for="auth-email">Email</label>
              <input class="form-input" id="auth-email" name="email" type="email" required placeholder="you@example.com" autocomplete="email" />
            </div>
            <div class="form-group">
              <label class="form-label" for="auth-password">密碼</label>
              <input class="form-input" id="auth-password" name="password" type="password" required minlength="6" placeholder="至少 6 個字元" autocomplete="${mode === 'register' ? 'new-password' : 'current-password'}" />
            </div>

            ${
              mode === 'register'
                ? `<label style="display:flex;align-items:flex-start;gap:0.5rem;font-size:0.875rem;margin-bottom:0.9rem;cursor:pointer;">
                    <input type="checkbox" id="consent-check" required style="margin-top:4px;" />
                    <span>我已閱讀並同意下方《個人資料保護告知》與隱私原則，瞭解本系統僅為個人記帳與資產計算工具。</span>
                  </label>`
                : ''
            }

            <button type="submit" class="btn btn-primary btn-block" ${busy ? 'disabled' : ''}>
              ${busy ? '處理中...' : mode === 'register' ? '註冊並開始使用' : '登入'}
            </button>
          </form>

          <hr class="divider" />

          <div class="alert alert-info" style="font-size:0.85rem;margin-bottom:0.65rem;">
            <strong>隱私與個資告知（個人資料保護法）：</strong><br />
            本系統僅蒐集您的帳號識別碼及您主動輸入的帳務資料，並嚴格隔離儲存於您的個人專屬空間（<code>users/{uid}</code>）。不公開分享、不嵌入廣告與第三方追蹤，您隨時可於設定頁匯出全部資料或一鍵刪除帳號。
          </div>

          <p class="text-xs text-muted" style="margin:0;">
            防詐騙聲明：本站不提供下單、入金或代操，不會索取網銀／券商密碼，也不會主動聯繫您要求匯款。目前網址：<code>${escapeHtml(window.location.origin)}</code>
          </p>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mode;
        errorMsg = '';
        render();
      });
    });

    container.querySelector('#btn-google-login')?.addEventListener('click', async () => {
      busy = true;
      errorMsg = '';
      render();
      try {
        await loginWithGoogle();
      } catch (err) {
        errorMsg = translateAuthError(err);
        busy = false;
        render();
      }
    });

    container.querySelector('#email-auth-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const email = String(fd.get('email') || '');
      const password = String(fd.get('password') || '');
      const displayName = String(fd.get('displayName') || '');

      busy = true;
      errorMsg = '';
      render();
      try {
        if (mode === 'register') {
          await registerWithEmail(email, password, displayName);
        } else {
          await loginWithEmail(email, password);
        }
      } catch (err) {
        errorMsg = translateAuthError(err);
        busy = false;
        render();
      }
    });
  }

  render();
}
