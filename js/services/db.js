import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  writeBatch,
  Timestamp,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import { db } from '../firebase.js';
import { state, setState, applyAppearance, showToast } from '../state.js';
import {
  DEFAULT_ALLOCATION_TARGET,
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS
} from '../utils/defaults.js';
import { toDate } from '../utils/format.js';
import { initFxRates } from './fx.js';

function userDocRef(uid) {
  return doc(db, 'users', uid);
}

function userColRef(uid, colName) {
  return collection(db, 'users', uid, colName);
}

function userItemRef(uid, colName, id) {
  return doc(db, 'users', uid, colName, id);
}

/**
 * 離線寫入輔助：
 * Firestore 開啟離線持久化後，離線時寫入會立即存入本地 IndexedDB，
 * 但 Promise 會等連網後才 resolve。為避免離線記帳卡住 UI，離線時不阻塞等待。
 */
async function safeWrite(promise) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    promise.catch((err) => {
      console.error('[WealthNote] 離線同步寫入失敗：', err);
      showToast('同步寫入失敗，請檢查欄位或權限', 'error');
    });
    return;
  }
  await promise;
}

/**
 * 首次登入初始化 users/{uid} 與預設收支分類
 */
export async function ensureUserInitialized(user) {
  const uid = user.uid;
  const uRef = userDocRef(uid);
  const snap = await getDoc(uRef);

  if (!snap.exists()) {
    const profileData = {
      displayName: user.displayName || user.email?.split('@')[0] || '使用者',
      email: user.email || '',
      baseCurrency: 'TWD',
      createdAt: serverTimestamp(),
      lastActiveAt: serverTimestamp(),
      settings: { ...DEFAULT_SETTINGS }
    };
    await safeWrite(setDoc(uRef, profileData));

    // 建立預設收支分類
    const batch = writeBatch(db);
    for (const cat of DEFAULT_CATEGORIES) {
      batch.set(userItemRef(uid, 'categories', cat.id), {
        name: cat.name,
        kind: cat.kind,
        icon: cat.icon,
        order: cat.order,
        archived: false
      });
    }
    // 建立預設目標配置
    batch.set(userItemRef(uid, 'allocationTargets', 'default'), {
      targets: { ...DEFAULT_ALLOCATION_TARGET.targets },
      driftThreshold: DEFAULT_ALLOCATION_TARGET.driftThreshold
    });
    await safeWrite(batch.commit());
  } else {
    // 背景更新最後活躍時間（不阻塞載入）
    updateDoc(uRef, { lastActiveAt: serverTimestamp() }).catch(() => {});
  }
}

/**
 * 載入使用者的所有核心個人資料與公用報價／匯率
 */
export async function loadAllUserData(uid) {
  const [
    profileSnap,
    accSnap,
    catSnap,
    txSnap,
    tradeSnap,
    assetSnap,
    allocSnap,
    budgetSnap,
    snapshotSnap
  ] = await Promise.all([
    getDoc(userDocRef(uid)),
    getDocs(userColRef(uid, 'accounts')),
    getDocs(query(userColRef(uid, 'categories'), orderBy('order', 'asc'))),
    getDocs(query(userColRef(uid, 'transactions'), orderBy('date', 'desc'))),
    getDocs(query(userColRef(uid, 'trades'), orderBy('date', 'asc'))),
    getDocs(userColRef(uid, 'assets')),
    getDoc(userItemRef(uid, 'allocationTargets', 'default')),
    getDocs(userColRef(uid, 'budgets')),
    getDocs(userColRef(uid, 'snapshots'))
  ]);

  const profile = profileSnap.exists() ? profileSnap.data() : null;
  const settings = { ...DEFAULT_SETTINGS, ...(profile?.settings || {}) };
  applyAppearance(settings);

  const accounts = accSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const categories = catSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const transactions = txSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const trades = tradeSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const assets = assetSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const allocationTarget = allocSnap.exists()
    ? {
        targets: { ...DEFAULT_ALLOCATION_TARGET.targets, ...(allocSnap.data().targets || {}) },
        driftThreshold: Number(allocSnap.data().driftThreshold ?? settings.driftThreshold ?? 5)
      }
    : {
        targets: { ...DEFAULT_ALLOCATION_TARGET.targets },
        driftThreshold: settings.driftThreshold ?? 5
      };
  const budgets = Object.fromEntries(budgetSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
  const snapshots = snapshotSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => a.id.localeCompare(b.id));

  // 公用市場報價與即時公開匯率（若 API 失敗則退回預設匯率並於介面提示）
  const [publicPrices, fxInit] = await Promise.all([
    loadPublicMarketPrices(trades),
    initFxRates()
  ]);

  const customPrices = settings?.customPrices && typeof settings.customPrices === 'object'
    ? settings.customPrices
    : {};
  const marketPrices = { ...publicPrices, ...customPrices };

  setState({
    profile,
    settings,
    accounts,
    categories: categories.length ? categories : [...DEFAULT_CATEGORIES],
    transactions,
    trades,
    assets,
    allocationTarget,
    budgets,
    snapshots,
    marketPrices,
    fxRates: fxInit.fxRates,
    fxStatus: fxInit.fxStatus,
    dataLoaded: true
  });

  if (fxInit.fxStatus?.error) {
    showToast(fxInit.fxStatus.error, 'error');
  }
}

async function loadPublicMarketPrices(trades) {
  const symbols = [...new Set(trades.map((t) => String(t.symbol || '').trim().toUpperCase()).filter(Boolean))];
  if (!symbols.length) return {};
  const result = {};
  await Promise.all(
    symbols.map(async (sym) => {
      try {
        const snap = await getDoc(doc(db, 'marketPrices', sym));
        if (snap.exists()) {
          result[sym] = { symbol: sym, ...snap.data() };
        }
      } catch (_) {
        // 尚無報價或離線時忽略
      }
    })
  );
  return result;
}

export async function refreshMarketPrice(symbol) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym) return null;
  try {
    const snap = await getDoc(doc(db, 'marketPrices', sym));
    if (snap.exists()) {
      const custom = state.settings?.customPrices?.[sym];
      const entry = custom || { symbol: sym, ...snap.data() };
      const next = { ...state.marketPrices, [sym]: entry };
      setState({ marketPrices: next });
      return next[sym];
    }
  } catch (_) {}
  return null;
}

/**
 * 儲存或清除使用者手動更新之標的參考市價（如美股 MU 等尚無公用報價之標的）
 * 存放於 users/{uid}.settings.customPrices，符合既有安全規則
 */
export async function saveCustomMarketPrice(symbol, closePrice, priceDate, currency = 'USD') {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym) throw new Error('無效的標的代號');
  const numPrice = Number(closePrice);
  if (!Number.isFinite(numPrice) || numPrice <= 0) {
    throw new Error('參考市價必須大於 0');
  }

  const entry = {
    symbol: sym,
    close: numPrice,
    priceDate,
    currency,
    source: '手動參考市價',
    isManual: true
  };
  const nextCustom = { ...(state.settings?.customPrices || {}), [sym]: entry };
  const nextSettings = { ...state.settings, customPrices: nextCustom };
  const nextPrices = { ...state.marketPrices, [sym]: entry };

  setState({ settings: nextSettings, marketPrices: nextPrices });
  const uid = state.user?.uid;
  if (uid) {
    await safeWrite(updateDoc(userDocRef(uid), { settings: nextSettings }));
  }
  return entry;
}

export async function clearCustomMarketPrice(symbol) {
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym) return;
  const nextCustom = { ...(state.settings?.customPrices || {}) };
  delete nextCustom[sym];
  const nextSettings = { ...state.settings, customPrices: nextCustom };
  const nextPrices = { ...state.marketPrices };
  delete nextPrices[sym];

  setState({ settings: nextSettings, marketPrices: nextPrices });
  const uid = state.user?.uid;
  if (uid) {
    await safeWrite(updateDoc(userDocRef(uid), { settings: nextSettings }));
  }
  await refreshMarketPrice(sym);
}

/* ---------------- Settings ---------------- */
export async function updateUserSettings(patch) {
  const uid = state.user?.uid;
  if (!uid) return;
  const nextSettings = { ...state.settings, ...patch };
  applyAppearance(nextSettings);
  setState({ settings: nextSettings });
  await safeWrite(updateDoc(userDocRef(uid), { settings: nextSettings }));
}

/* ---------------- Accounts ---------------- */
export async function saveAccount(accountData, id = null) {
  const uid = state.user?.uid;
  if (!uid) throw new Error('尚未登入');
  const ref = id ? userItemRef(uid, 'accounts', id) : doc(userColRef(uid, 'accounts'));
  const payload = {
    name: accountData.name.trim(),
    institution: (accountData.institution || '').trim(),
    type: accountData.type,
    currency: accountData.currency || 'TWD',
    openingBalance: Math.round(Number(accountData.openingBalance) || 0),
    includeInNetWorth: accountData.includeInNetWorth !== false,
    horizon: accountData.horizon || 'short',
    archived: Boolean(accountData.archived),
    updatedAt: Timestamp.now()
  };
  if (!id) payload.createdAt = Timestamp.now();

  const item = { id: ref.id, ...payload };
  const next = id
    ? state.accounts.map((a) => (a.id === id ? item : a))
    : [...state.accounts, item];
  setState({ accounts: next });

  await safeWrite(setDoc(ref, payload, { merge: true }));
  return item;
}

export async function toggleArchiveAccount(accountId, archived) {
  const uid = state.user?.uid;
  if (!uid) return;
  const next = state.accounts.map((a) => (a.id === accountId ? { ...a, archived } : a));
  setState({ accounts: next });
  await safeWrite(updateDoc(userItemRef(uid, 'accounts', accountId), { archived }));
}

/* ---------------- Manual Assets (F2 / F3) ---------------- */
export async function saveManualAsset(assetData, id = null) {
  const uid = state.user?.uid;
  if (!uid) throw new Error('尚未登入');
  const ref = id ? userItemRef(uid, 'assets', id) : doc(userColRef(uid, 'assets'));
  const payload = {
    type: assetData.type || 'other',
    name: assetData.name.trim(),
    value: Math.round(Number(assetData.value) || 0),
    currency: assetData.currency || 'TWD',
    horizon: assetData.horizon || 'long',
    valuedAt: Timestamp.fromDate(toDate(assetData.valuedAt || new Date())),
    note: (assetData.note || '').trim()
  };

  const item = { id: ref.id, ...payload };
  const next = id
    ? state.assets.map((a) => (a.id === id ? item : a))
    : [...state.assets, item];
  setState({ assets: next });

  await safeWrite(setDoc(ref, payload, { merge: true }));
  return item;
}

export async function deleteManualAsset(id) {
  const uid = state.user?.uid;
  if (!uid) return;
  setState({ assets: state.assets.filter((a) => a.id !== id) });
  await safeWrite(deleteDoc(userItemRef(uid, 'assets', id)));
}

/* ---------------- Categories ---------------- */
export async function saveCategory(catData, id = null) {
  const uid = state.user?.uid;
  if (!uid) throw new Error('尚未登入');
  const ref = id ? userItemRef(uid, 'categories', id) : doc(userColRef(uid, 'categories'));
  const payload = {
    name: catData.name.trim(),
    kind: catData.kind,
    icon: (catData.icon || '📌').trim(),
    order: Number(catData.order) || state.categories.length + 1,
    archived: Boolean(catData.archived)
  };
  const item = { id: ref.id, ...payload };
  const next = (
    id ? state.categories.map((c) => (c.id === id ? item : c)) : [...state.categories, item]
  ).sort((a, b) => (a.order || 0) - (b.order || 0));
  setState({ categories: next });

  await safeWrite(setDoc(ref, payload, { merge: true }));
  return item;
}

export async function deleteCategory(id) {
  const uid = state.user?.uid;
  if (!uid) return;
  const used = state.transactions.some((tx) => tx.categoryId === id);
  if (used) {
    throw new Error('此分類已有交易紀錄，依規定不可刪除，請改用「封存」。');
  }
  setState({ categories: state.categories.filter((c) => c.id !== id) });
  await safeWrite(deleteDoc(userItemRef(uid, 'categories', id)));
}

/* ---------------- Transactions (F1) ---------------- */
export async function saveTransaction(txData, id = null) {
  const uid = state.user?.uid;
  if (!uid) throw new Error('尚未登入');

  const amount = Math.round(Number(txData.amount));
  if (!Number.isInteger(amount)) throw new Error('金額必須為整數最小單位');
  if (txData.type !== 'adjust' && amount <= 0) throw new Error('金額必須大於 0');
  if (txData.type === 'transfer' && (!txData.toAccountId || txData.toAccountId === txData.accountId)) {
    throw new Error('轉帳必須選擇兩個不同的帳戶');
  }

  const ref = id ? userItemRef(uid, 'transactions', id) : doc(userColRef(uid, 'transactions'));
  const nowTs = Timestamp.now();
  const payload = {
    type: txData.type,
    amount,
    currency: txData.currency || 'TWD',
    accountId: txData.accountId,
    toAccountId: txData.type === 'transfer' ? txData.toAccountId : null,
    categoryId: txData.type === 'expense' || txData.type === 'income' ? txData.categoryId || null : null,
    date: Timestamp.fromDate(toDate(txData.date)),
    note: (txData.note || '').trim(),
    tags: Array.isArray(txData.tags) ? txData.tags : [],
    updatedAt: nowTs
  };
  if (!id) payload.createdAt = nowTs;

  const item = { id: ref.id, ...payload };
  const next = (
    id ? state.transactions.map((t) => (t.id === id ? item : t)) : [item, ...state.transactions]
  ).sort((a, b) => toDate(b.date) - toDate(a.date));
  setState({ transactions: next });

  await safeWrite(setDoc(ref, payload, { merge: true }));
  return item;
}

export async function deleteTransaction(id) {
  const uid = state.user?.uid;
  if (!uid) return;
  setState({ transactions: state.transactions.filter((t) => t.id !== id) });
  await safeWrite(deleteDoc(userItemRef(uid, 'transactions', id)));
}

/* ---------------- Trades (F5) ---------------- */
export async function saveTrade(tradeData, id = null) {
  const uid = state.user?.uid;
  if (!uid) throw new Error('尚未登入');
  const symbol = String(tradeData.symbol || '').trim().toUpperCase();
  if (!symbol) throw new Error('請輸入標的代號（例如 0050、2330）');

  const ref = id ? userItemRef(uid, 'trades', id) : doc(userColRef(uid, 'trades'));
  const payload = {
    accountId: tradeData.accountId || '',
    symbol,
    name: (tradeData.name || '').trim(),
    market: tradeData.market || 'TW',
    currency: tradeData.currency || (tradeData.market === 'US' ? 'USD' : 'TWD'),
    side: tradeData.side,
    quantity: Number(tradeData.quantity) || 0,
    price: Number(tradeData.price) || 0,
    fee: Math.max(0, Number((Number(tradeData.fee) || 0).toFixed(2))),
    tax: Math.max(0, Number((Number(tradeData.tax) || 0).toFixed(2))),
    date: Timestamp.fromDate(toDate(tradeData.date)),
    note: (tradeData.note || '').trim(),
    updatedAt: Timestamp.now()
  };
  if (!id) payload.createdAt = Timestamp.now();

  const item = { id: ref.id, ...payload };
  const next = (
    id ? state.trades.map((t) => (t.id === id ? item : t)) : [...state.trades, item]
  ).sort((a, b) => toDate(a.date) - toDate(b.date));
  setState({ trades: next });

  await safeWrite(setDoc(ref, payload, { merge: true }));
  // 嘗試同步查詢該標的公用收盤報價
  refreshMarketPrice(symbol);
  return item;
}

export async function deleteTrade(id) {
  const uid = state.user?.uid;
  if (!uid) return;
  setState({ trades: state.trades.filter((t) => t.id !== id) });
  await safeWrite(deleteDoc(userItemRef(uid, 'trades', id)));
}

/* ---------------- Allocation Targets (F4) ---------------- */
export async function saveAllocationTarget(targets, driftThreshold) {
  const uid = state.user?.uid;
  if (!uid) throw new Error('尚未登入');

  const sum = Object.values(targets).reduce((acc, v) => acc + (Number(v) || 0), 0);
  if (Math.abs(sum - 100) > 0.001) {
    throw new Error(`目標配置比例合計必須為 100%（目前為 ${sum.toFixed(1)}%）`);
  }

  const payload = {
    targets,
    driftThreshold: Number(driftThreshold) || 5,
    updatedAt: Timestamp.now()
  };

  setState({
    allocationTarget: { targets, driftThreshold: payload.driftThreshold },
    settings: { ...state.settings, driftThreshold: payload.driftThreshold }
  });

  await safeWrite(setDoc(userItemRef(uid, 'allocationTargets', 'default'), payload, { merge: true }));
  await safeWrite(updateDoc(userDocRef(uid), { 'settings.driftThreshold': payload.driftThreshold }));
}

/* ---------------- Monthly Budgets (F9) ---------------- */
export async function saveMonthlyBudget(yearMonth, byCategory = {}, { saveAsDefault = true } = {}) {
  const uid = state.user?.uid;
  if (!uid) throw new Error('尚未登入');

  const ymKey = String(yearMonth || '').replaceAll('-', '').trim();
  if (!/^\d{6}$/.test(ymKey)) {
    throw new Error('無效的預算月份格式');
  }

  const cleaned = {};
  for (const [catId, rawVal] of Object.entries(byCategory || {})) {
    const val = Math.round(Number(rawVal) || 0);
    if (val < 0) throw new Error('預算金額不可小於 0');
    if (val > 0) cleaned[catId] = val;
  }

  const total = Object.values(cleaned).reduce((sum, v) => sum + v, 0);
  const payload = {
    total,
    byCategory: cleaned,
    updatedAt: Timestamp.now()
  };

  const nextBudgets = {
    ...(state.budgets || {}),
    [ymKey]: { id: ymKey, ...payload }
  };
  if (saveAsDefault) {
    nextBudgets.default = { id: 'default', ...payload };
  }
  setState({ budgets: nextBudgets });

  const batch = writeBatch(db);
  batch.set(userItemRef(uid, 'budgets', ymKey), payload);
  if (saveAsDefault) {
    batch.set(userItemRef(uid, 'budgets', 'default'), payload);
  }
  await safeWrite(batch.commit());
  return nextBudgets[ymKey];
}

/* ---------------- Daily Net Worth Snapshots (F2) ---------------- */
export async function upsertDailySnapshot(yyyymmdd, snapshotData) {
  const uid = state.user?.uid;
  if (!uid) return;

  const netWorth = Math.round(Number(snapshotData.netWorth) || 0);
  const assets = Math.round(Number(snapshotData.assets) || 0);
  const liabilities = Math.round(Number(snapshotData.liabilities) || 0);

  const existing = state.snapshots.find((s) => s.id === yyyymmdd);
  if (
    existing &&
    existing.netWorth === netWorth &&
    existing.assets === assets &&
    existing.liabilities === liabilities
  ) {
    return;
  }

  const payload = {
    netWorth,
    assets,
    liabilities,
    byClass: snapshotData.byClass || {},
    updatedAt: Timestamp.now()
  };

  const item = { id: yyyymmdd, ...payload };
  const next = existing
    ? state.snapshots.map((s) => (s.id === yyyymmdd ? item : s))
    : [...state.snapshots, item].sort((a, b) => a.id.localeCompare(b.id));
  setState({ snapshots: next });

  await safeWrite(setDoc(userItemRef(uid, 'snapshots', yyyymmdd), payload, { merge: true }));
}

/* ---------------- Delete All User Data (N6) ---------------- */
export async function deleteAllUserFirestoreData(uid) {
  const subCols = [
    'accounts',
    'categories',
    'transactions',
    'trades',
    'assets',
    'allocationTargets',
    'budgets',
    'goals',
    'snapshots'
  ];

  for (const colName of subCols) {
    const snap = await getDocs(userColRef(uid, colName));
    if (snap.empty) continue;
    // 分批刪除（每批上限 400 筆）
    let batch = writeBatch(db);
    let count = 0;
    for (const d of snap.docs) {
      batch.delete(d.ref);
      count += 1;
      if (count >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        count = 0;
      }
    }
    if (count > 0) await batch.commit();
  }

  await deleteDoc(userDocRef(uid));
}
