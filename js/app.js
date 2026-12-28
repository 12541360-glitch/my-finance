import {
  state,
  setState,
  subscribe,
  applyAppearance,
  resetUserData,
  showToast
} from './state.js';
import { observeAuth } from './services/auth.js';
import { ensureUserInitialized, loadAllUserData } from './services/db.js';
import { getCurrentRoute, navigate, startRouter } from './router.js';
import { renderNavigation } from './components/nav.js';
import { openQuickTxModal } from './components/quick-tx-modal.js';
import { destroyAllCharts } from './components/charts.js';
import { renderLoginPage } from './pages/login.js';
import { renderDashboardPage } from './pages/dashboard.js';
import { renderTransactionsPage } from './pages/transactions.js';
import { renderAccountsPage } from './pages/accounts.js';
import { renderAllocationPage } from './pages/allocation.js';
import { renderPortfolioPage } from './pages/portfolio.js';
import { renderBudgetPage } from './pages/budget.js';
import { renderToolsPage } from './pages/tools.js';
import { renderSettingsPage } from './pages/settings.js';

const mainEl = document.getElementById('main-content');
let currentRoute = getCurrentRoute();

function renderApp() {
  if (!state.authReady) {
    mainEl.innerHTML = `
      <div class="loading-screen">
        <div class="spinner" aria-hidden="true"></div>
        <p>驗證登入狀態中...</p>
      </div>
    `;
    return;
  }

  // 未登入一律導向登入頁
  if (!state.user) {
    destroyAllCharts();
    renderNavigation('/login', null);
    if (currentRoute !== '/login') {
      navigate('/login');
      return;
    }
    renderLoginPage(mainEl);
    return;
  }

  // 已登入但仍在登入頁則導回首頁
  if (currentRoute === '/login') {
    navigate('/');
    return;
  }

  renderNavigation(currentRoute, () => openQuickTxModal());

  if (!state.dataLoaded) {
    mainEl.innerHTML = `
      <div class="loading-screen">
        <div class="spinner" aria-hidden="true"></div>
        <p>同步您的個人帳務資料中...</p>
      </div>
    `;
    return;
  }

  destroyAllCharts();

  switch (currentRoute) {
    case '/':
      renderDashboardPage(mainEl);
      break;
    case '/transactions':
      renderTransactionsPage(mainEl);
      break;
    case '/accounts':
      renderAccountsPage(mainEl);
      break;
    case '/allocation':
      renderAllocationPage(mainEl);
      break;
    case '/portfolio':
      renderPortfolioPage(mainEl);
      break;
    case '/budget':
      renderBudgetPage(mainEl);
      break;
    case '/tools':
      renderToolsPage(mainEl);
      break;
    case '/settings':
      renderSettingsPage(mainEl);
      break;
    default:
      renderDashboardPage(mainEl);
  }
}

// 監聽系統深淺色切換
if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (state.settings?.theme === 'system') {
      applyAppearance(state.settings);
      renderApp();
    }
  });
}

// 監聽網路離線／上線狀態（F1 離線記帳提示）
window.addEventListener('online', () => {
  setState({ online: true });
  showToast('網路已恢復，離線資料將自動同步至雲端');
});
window.addEventListener('offline', () => {
  setState({ online: false });
  showToast('已切換為離線模式，仍可正常記帳');
});

// Esc 關閉彈窗
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const modalRoot = document.getElementById('modal-root');
    if (modalRoot && modalRoot.innerHTML) modalRoot.innerHTML = '';
  }
});

// 套用初始外觀
applyAppearance(state.settings);

// 狀態變更時即時重繪（確保刪改交易 1 秒內同步首頁與餘額）
subscribe(() => {
  renderApp();
});

// 啟動 Hash Router
startRouter((route) => {
  currentRoute = route;
  renderApp();
});

// 監聽 Firebase Auth 狀態
observeAuth(async (user) => {
  if (!user) {
    resetUserData();
    setState({ authReady: true, user: null });
    return;
  }

  setState({ authReady: true, user, dataLoaded: false });
  try {
    await ensureUserInitialized(user);
    await loadAllUserData(user.uid);
  } catch (err) {
    console.error('[WealthNote] 初始化或讀取資料失敗：', err);
    showToast('無法讀取雲端資料，請確認 Firestore 與安全規則已啟用。', 'error');
    setState({ dataLoaded: true });
  }
});
