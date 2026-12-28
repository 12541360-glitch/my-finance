import { state } from '../state.js';
import { logoutUser } from '../services/auth.js';
import { navigate } from '../router.js';
import { escapeHtml } from '../utils/format.js';

const DESKTOP_ITEMS = [
  { path: '/', label: '首頁總覽', icon: '📊' },
  { path: '/transactions', label: '記帳與月報', icon: '🧾' },
  { path: '/accounts', label: '帳戶管理', icon: '🏦' },
  { path: '/allocation', label: '資產配置', icon: '🥧' },
  { path: '/portfolio', label: '投資績效', icon: '📈' },
  { path: '/budget', label: '預算管理', icon: '🎯' },
  { path: '/tools', label: '分期試算', icon: '🧮' },
  { path: '/settings', label: '設定與隱私', icon: '⚙️' }
];

let moreMenuOpen = false;

export function renderNavigation(currentRoute, onOpenQuickTx) {
  const shell = document.getElementById('app-shell');
  const navRoot = document.getElementById('nav-root');
  const fabRoot = document.getElementById('fab-root');

  if (!state.user || currentRoute === '/login') {
    shell.classList.remove('has-nav');
    navRoot.innerHTML = '';
    fabRoot.innerHTML = '';
    return;
  }

  shell.classList.add('has-nav');
  const displayName = state.profile?.displayName || state.user.displayName || state.user.email || '使用者';

  navRoot.innerHTML = `
    <aside class="sidebar" aria-label="主導覽列">
      <div class="brand">
        <img src="./assets/icon.svg" alt="WealthNote" />
        <span>WealthNote</span>
      </div>
      <nav class="nav-list">
        ${DESKTOP_ITEMS.map(
          (item) => `
            <a class="nav-link ${currentRoute === item.path ? 'active' : ''}" href="#${item.path}">
              <span aria-hidden="true">${item.icon}</span>
              <span>${item.label}</span>
            </a>
          `
        ).join('')}
      </nav>
      <div class="sidebar-footer">
        <div class="user-pill">
          <span class="user-name" title="${escapeHtml(displayName)}">${escapeHtml(displayName)}</span>
          <button type="button" id="btn-sidebar-logout" class="btn btn-ghost btn-sm">登出</button>
        </div>
        <div>🔒 僅本人可讀寫・無廣告</div>
      </div>
    </aside>

    <nav class="bottom-nav" aria-label="行動版導覽列">
      <a class="bottom-nav-item ${currentRoute === '/' ? 'active' : ''}" href="#/">
        <span class="nav-ico" aria-hidden="true">📊</span>
        <span>首頁</span>
      </a>
      <a class="bottom-nav-item ${currentRoute === '/transactions' ? 'active' : ''}" href="#/transactions">
        <span class="nav-ico" aria-hidden="true">🧾</span>
        <span>記帳</span>
      </a>
      <a class="bottom-nav-item ${currentRoute === '/accounts' ? 'active' : ''}" href="#/accounts">
        <span class="nav-ico" aria-hidden="true">🏦</span>
        <span>資產</span>
      </a>
      <a class="bottom-nav-item ${currentRoute === '/portfolio' ? 'active' : ''}" href="#/portfolio">
        <span class="nav-ico" aria-hidden="true">📈</span>
        <span>投資</span>
      </a>
      <button type="button" id="btn-mobile-more" class="bottom-nav-item ${currentRoute === '/allocation' || currentRoute === '/budget' || currentRoute === '/tools' || currentRoute === '/settings' ? 'active' : ''}">
        <span class="nav-ico" aria-hidden="true">⋯</span>
        <span>更多</span>
      </button>
    </nav>

    ${
      moreMenuOpen
        ? `<div class="mobile-more-menu" id="mobile-more-menu">
            <a class="nav-link ${currentRoute === '/budget' ? 'active' : ''}" href="#/budget">🎯 預算管理</a>
            <a class="nav-link ${currentRoute === '/allocation' ? 'active' : ''}" href="#/allocation">🥧 資產配置</a>
            <a class="nav-link ${currentRoute === '/tools' ? 'active' : ''}" href="#/tools">🧮 分期試算</a>
            <a class="nav-link ${currentRoute === '/settings' ? 'active' : ''}" href="#/settings">⚙️ 設定與隱私</a>
            <button type="button" id="btn-mobile-logout" class="nav-link" style="border:none;background:none;cursor:pointer;text-align:left;width:100%;">🚪 登出</button>
          </div>`
        : ''
    }
  `;

  fabRoot.innerHTML = `
    <button type="button" id="btn-fab-quick-tx" class="fab" aria-label="快速記帳" title="快速記帳（按 ＋）">＋</button>
  `;

  navRoot.querySelector('#btn-sidebar-logout')?.addEventListener('click', async () => {
    await logoutUser();
    navigate('/login');
  });

  navRoot.querySelector('#btn-mobile-logout')?.addEventListener('click', async () => {
    moreMenuOpen = false;
    await logoutUser();
    navigate('/login');
  });

  navRoot.querySelector('#btn-mobile-more')?.addEventListener('click', (e) => {
    e.stopPropagation();
    moreMenuOpen = !moreMenuOpen;
    renderNavigation(currentRoute, onOpenQuickTx);
  });

  if (moreMenuOpen) {
    const closeMore = () => {
      if (moreMenuOpen) {
        moreMenuOpen = false;
        renderNavigation(currentRoute, onOpenQuickTx);
      }
    };
    setTimeout(() => document.addEventListener('click', closeMore, { once: true }), 0);
  }

  fabRoot.querySelector('#btn-fab-quick-tx')?.addEventListener('click', () => {
    onOpenQuickTx?.();
  });
}

export function renderAppFooterHtml() {
  return `
    ${
      !state.online
        ? `<div class="status-banner" role="status">
            <span>📡 目前處於離線模式：記帳將暫存於本機，恢復網路後自動同步。</span>
          </div>`
        : ''
    }
    <footer class="app-footer">
      <div><strong>WealthNote 個人資產管理系統</strong> · 免費、無廣告、資料僅存於您的專屬帳號空間。</div>
      <div>防詐騙公告：本站不會主動聯繫您要求匯款、不索取網銀或券商密碼，亦不提供個股推薦或代操。官方存取網址：<code>${escapeHtml(window.location.origin)}</code></div>
    </footer>
  `;
}
