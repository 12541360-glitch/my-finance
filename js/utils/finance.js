import {
  ACCOUNT_TYPE_MAP,
  ALLOCATION_CLASSES,
  MANUAL_ASSET_TYPES
} from './defaults.js';
import {
  convertMinorToTwd,
  formatDateISO,
  formatYearMonth,
  isPriceStale,
  shiftYearMonth,
  toDate
} from './format.js';

const SIDE_PRIORITY = {
  split: 1,
  stockDividend: 2,
  buy: 3,
  sell: 4,
  cashDividend: 5
};

/**
 * 依 PRD 計算各帳戶即時餘額（期初餘額 + 該帳戶所有交易）
 * - 支出：扣減 accountId
 * - 收入：增加 accountId
 * - 轉帳：扣減 accountId、增加 toAccountId
 * - 餘額調整：直接加上 amount（可為正或負整數）
 */
export function computeAccountBalances(accounts = [], transactions = [], fxRates = {}) {
  const balanceMap = new Map();
  for (const acc of accounts) {
    balanceMap.set(acc.id, Math.round(Number(acc.openingBalance) || 0));
  }

  for (const tx of transactions) {
    const amt = Math.round(Number(tx.amount) || 0);
    if (tx.type === 'expense') {
      if (balanceMap.has(tx.accountId)) {
        balanceMap.set(tx.accountId, balanceMap.get(tx.accountId) - amt);
      }
    } else if (tx.type === 'income') {
      if (balanceMap.has(tx.accountId)) {
        balanceMap.set(tx.accountId, balanceMap.get(tx.accountId) + amt);
      }
    } else if (tx.type === 'transfer') {
      if (balanceMap.has(tx.accountId)) {
        balanceMap.set(tx.accountId, balanceMap.get(tx.accountId) - amt);
      }
      if (tx.toAccountId && balanceMap.has(tx.toAccountId)) {
        balanceMap.set(tx.toAccountId, balanceMap.get(tx.toAccountId) + amt);
      }
    } else if (tx.type === 'adjust') {
      if (balanceMap.has(tx.accountId)) {
        balanceMap.set(tx.accountId, balanceMap.get(tx.accountId) + amt);
      }
    }
  }

  return accounts.map((acc) => {
    const balanceMinor = balanceMap.get(acc.id) ?? 0;
    const fx = convertMinorToTwd(balanceMinor, acc.currency || 'TWD', fxRates);
    const typeMeta = ACCOUNT_TYPE_MAP[acc.type] || {
      id: acc.type,
      label: '其他',
      group: 'asset',
      allocationClass: 'other',
      icon: '📦'
    };
    return {
      ...acc,
      typeMeta,
      balanceMinor,
      balanceTwd: fx.twd,
      fxRate: fx.rate,
      fxRateDate: fx.rateDate,
      fxIsFallback: fx.isFallback
    };
  });
}

/**
 * XIRR 資金加權年化報酬率計算（PRD F5 定義）
 * sum( C_i / (1 + r)^((d_i - d_0) / 365) ) = 0
 *
 * @param {Array<{amount: number, date: Date|string}>} cashflows
 * @returns {number|null} 年化報酬率（小數，例如 0.1234 表示 12.34%），無法計算時回傳 null
 */
export function calculateXIRR(cashflows) {
  if (!Array.isArray(cashflows) || cashflows.length < 2) return null;

  const normalized = cashflows
    .map((cf) => ({ amount: Number(cf.amount), date: toDate(cf.date) }))
    .filter((cf) => Number.isFinite(cf.amount) && Math.abs(cf.amount) > 1e-9 && !Number.isNaN(cf.date.getTime()))
    .sort((a, b) => a.date - b.date);

  if (normalized.length < 2) return null;

  const hasPos = normalized.some((cf) => cf.amount > 0);
  const hasNeg = normalized.some((cf) => cf.amount < 0);
  if (!hasPos || !hasNeg) return null;

  const d0 = normalized[0].date.getTime();
  const totalSpanDays = (normalized[normalized.length - 1].date.getTime() - d0) / 86400000;
  if (totalSpanDays <= 0) return null;

  const points = normalized.map((cf) => ({
    amount: cf.amount,
    years: (cf.date.getTime() - d0) / 86400000 / 365
  }));

  const npv = (r) => {
    let sum = 0;
    for (const p of points) {
      sum += p.amount / Math.pow(1 + r, p.years);
    }
    return sum;
  };

  const dNpv = (r) => {
    let sum = 0;
    for (const p of points) {
      if (p.years === 0) continue;
      sum -= (p.years * p.amount) / Math.pow(1 + r, p.years + 1);
    }
    return sum;
  };

  // 先以多組初始值執行牛頓法
  const guesses = [0.1, 0.0, 0.25, -0.25, 0.5, -0.5, 1.0];
  for (const guess of guesses) {
    let r = guess;
    for (let iter = 0; iter < 100; iter += 1) {
      if (r <= -0.999999 || !Number.isFinite(r)) break;
      const f = npv(r);
      if (Math.abs(f) < 1e-7) return r;
      const df = dNpv(r);
      if (Math.abs(df) < 1e-12) break;
      const next = r - f / df;
      if (!Number.isFinite(next) || next <= -0.999999) break;
      if (Math.abs(next - r) < 1e-9 && Math.abs(npv(next)) < 1e-5) return next;
      r = next;
    }
  }

  // 保底：區間掃描 + 二分法
  const brackets = [-0.999, -0.95, -0.8, -0.5, -0.2, 0, 0.2, 0.5, 1, 2, 5, 10, 50, 200];
  for (let i = 0; i < brackets.length - 1; i += 1) {
    let lo = brackets[i];
    let hi = brackets[i + 1];
    let fLo = npv(lo);
    let fHi = npv(hi);
    if (!Number.isFinite(fLo) || !Number.isFinite(fHi)) continue;
    if (fLo * fHi <= 0) {
      for (let iter = 0; iter < 120; iter += 1) {
        const mid = (lo + hi) / 2;
        const fMid = npv(mid);
        if (Math.abs(fMid) < 1e-7 || (hi - lo) < 1e-10) return mid;
        if (fLo * fMid <= 0) {
          hi = mid;
          fHi = fMid;
        } else {
          lo = mid;
          fLo = fMid;
        }
      }
      return (lo + hi) / 2;
    }
  }

  return null;
}

/**
 * 依 PRD F5：一律由 trades 即時計算持股成本、損益、股利、報酬率與 XIRR（平均成本法）
 * 不另存持股成本，確保所有數字皆可追溯公式與來源（N3）
 */
export function computePortfolio(trades = [], marketPrices = {}, fxRates = {}, refDate = new Date()) {
  const sorted = [...trades].sort((a, b) => {
    const diff = toDate(a.date) - toDate(b.date);
    if (diff !== 0) return diff;
    return (SIDE_PRIORITY[a.side] || 99) - (SIDE_PRIORITY[b.side] || 99);
  });

  const bySymbol = new Map();
  for (const t of sorted) {
    const sym = String(t.symbol || '').trim().toUpperCase();
    if (!sym) continue;
    if (!bySymbol.has(sym)) {
      bySymbol.set(sym, {
        symbol: sym,
        name: t.name || marketPrices[sym]?.name || sym,
        market: t.market || 'TW',
        currency: t.currency || (t.market === 'US' ? 'USD' : 'TWD'),
        accountIds: new Set(),
        trades: [],
        shares: 0,
        costBasis: 0,
        realizedPnl: 0,
        dividendIncome: 0,
        totalBuyOutflow: 0,
        totalSellInflow: 0,
        lastTradePrice: 0,
        lastTradeDate: null,
        cashflows: []
      });
    }
    const rec = bySymbol.get(sym);
    if (t.name) rec.name = t.name;
    if (t.accountId) rec.accountIds.add(t.accountId);
    rec.trades.push(t);

    const qty = Number(t.quantity) || 0;
    const price = Number(t.price) || 0;
    const fee = Number(t.fee) || 0;
    const tax = Number(t.tax) || 0;
    const dt = toDate(t.date);

    if (t.side === 'buy') {
      const gross = qty * price;
      const totalOutflow = gross + fee + tax;
      rec.shares += qty;
      rec.costBasis += totalOutflow;
      rec.totalBuyOutflow += totalOutflow;
      if (price > 0) {
        rec.lastTradePrice = price;
        rec.lastTradeDate = formatDateISO(dt);
      }
      rec.cashflows.push({ amount: -totalOutflow, date: dt, side: 'buy', id: t.id });
    } else if (t.side === 'sell') {
      const sellQty = qty;
      const avgCost = rec.shares > 1e-9 ? rec.costBasis / rec.shares : 0;
      const soldCost = avgCost * sellQty;
      const netProceeds = sellQty * price - fee - tax;
      rec.realizedPnl += netProceeds - soldCost;
      rec.totalSellInflow += netProceeds;
      rec.shares -= sellQty;
      rec.costBasis -= soldCost;
      if (rec.shares <= 1e-7) {
        rec.shares = 0;
        rec.costBasis = 0;
      }
      if (price > 0) {
        rec.lastTradePrice = price;
        rec.lastTradeDate = formatDateISO(dt);
      }
      rec.cashflows.push({ amount: netProceeds, date: dt, side: 'sell', id: t.id });
    } else if (t.side === 'cashDividend') {
      const grossDiv = qty > 0 && price > 0 ? qty * price : price > 0 ? price : qty;
      const netDiv = grossDiv - fee - tax;
      rec.dividendIncome += netDiv;
      if (Math.abs(netDiv) > 1e-9) {
        rec.cashflows.push({ amount: netDiv, date: dt, side: 'cashDividend', id: t.id });
      }
    } else if (t.side === 'stockDividend') {
      // 配股增加股數，總持有成本不變（平均成本下降）
      rec.shares += qty;
      if (fee + tax > 0) {
        rec.costBasis += fee + tax;
        rec.totalBuyOutflow += fee + tax;
        rec.cashflows.push({ amount: -(fee + tax), date: dt, side: 'stockDividend', id: t.id });
      }
    } else if (t.side === 'split') {
      // 分割／合併：比率填於 price（例如 1 拆 4 為 4；2 合 1 為 0.5），若未填則取 quantity
      const ratio = price > 0 ? price : qty;
      if (ratio > 0) {
        rec.shares *= ratio;
        if (rec.lastTradePrice > 0) {
          rec.lastTradePrice = rec.lastTradePrice / ratio;
        }
      }
    }
  }

  const holdings = [];
  const allCashflowsTwd = [];
  let totalMarketValueTwd = 0;
  let totalCostBasisTwd = 0;
  let totalUnrealizedPnlTwd = 0;
  let totalRealizedPnlTwd = 0;
  let totalDividendIncomeTwd = 0;
  let totalBuyOutflowTwd = 0;

  for (const rec of bySymbol.values()) {
    const mp = marketPrices[rec.symbol];
    const hasOfficialPrice = Boolean(mp && Number(mp.close) > 0);
    const isManualPrice = Boolean(hasOfficialPrice && mp.isManual);
    const currentPrice = hasOfficialPrice ? Number(mp.close) : rec.lastTradePrice;
    const priceDate = hasOfficialPrice ? mp.priceDate || null : rec.lastTradeDate;
    const priceSource = hasOfficialPrice
      ? mp.source || (isManualPrice ? '手動參考市價' : '公開市場收盤價')
      : '尚無官方收盤價（暫以最近成交價估算）';
    const isEstimated = !hasOfficialPrice;
    const stale = hasOfficialPrice ? isPriceStale(priceDate, refDate) : true;

    const avgCost = rec.shares > 1e-7 ? rec.costBasis / rec.shares : 0;
    const marketValue = rec.shares * currentPrice;
    const unrealizedPnl = marketValue - rec.costBasis;
    const unrealizedReturnPct = rec.costBasis > 1e-7 ? (unrealizedPnl / rec.costBasis) * 100 : 0;
    const totalPnl = unrealizedPnl + rec.realizedPnl + rec.dividendIncome;
    const totalReturnPct = rec.totalBuyOutflow > 1e-7 ? (totalPnl / rec.totalBuyOutflow) * 100 : 0;

    const holdingCashflows = [...rec.cashflows];
    if (marketValue > 1e-7) {
      holdingCashflows.push({ amount: marketValue, date: refDate, side: 'terminal' });
    }
    const xirr = calculateXIRR(holdingCashflows);

    // 換算為基準幣別 TWD（用於總覽與跨幣別彙總）
    const fxInfo =
      rec.currency === 'TWD'
        ? { rate: 1, rateDate: null, isFallback: false }
        : convertMinorToTwd(100, rec.currency, fxRates);
    const fxRate = fxInfo.rate;

    const marketValueTwd = Math.round(marketValue * fxRate);
    const costBasisTwd = Math.round(rec.costBasis * fxRate);
    const unrealizedPnlTwd = Math.round(unrealizedPnl * fxRate);
    const realizedPnlTwd = Math.round(rec.realizedPnl * fxRate);
    const dividendIncomeTwd = Math.round(rec.dividendIncome * fxRate);
    const totalPnlTwd = Math.round(totalPnl * fxRate);
    const buyOutflowTwd = Math.round(rec.totalBuyOutflow * fxRate);

    totalMarketValueTwd += marketValueTwd;
    totalCostBasisTwd += costBasisTwd;
    totalUnrealizedPnlTwd += unrealizedPnlTwd;
    totalRealizedPnlTwd += realizedPnlTwd;
    totalDividendIncomeTwd += dividendIncomeTwd;
    totalBuyOutflowTwd += buyOutflowTwd;

    for (const cf of rec.cashflows) {
      allCashflowsTwd.push({ amount: cf.amount * fxRate, date: cf.date });
    }

    holdings.push({
      symbol: rec.symbol,
      name: mp?.name || rec.name,
      market: rec.market,
      currency: rec.currency,
      accountIds: [...rec.accountIds],
      shares: rec.shares,
      avgCost,
      costBasis: rec.costBasis,
      currentPrice,
      priceDate,
      priceSource,
      isEstimated,
      isManualPrice,
      isStale: stale,
      fxRate,
      fxRateDate: fxInfo.rateDate,
      fxIsFallback: fxInfo.isFallback,
      marketValue,
      unrealizedPnl,
      unrealizedReturnPct,
      realizedPnl: rec.realizedPnl,
      dividendIncome: rec.dividendIncome,
      totalPnl,
      totalBuyOutflow: rec.totalBuyOutflow,
      totalReturnPct,
      xirr,
      xirrPct: xirr !== null ? xirr * 100 : null,
      marketValueTwd,
      costBasisTwd,
      unrealizedPnlTwd,
      realizedPnlTwd,
      dividendIncomeTwd,
      totalPnlTwd,
      trades: rec.trades,
      cashflows: holdingCashflows
    });
  }

  if (totalMarketValueTwd > 0) {
    allCashflowsTwd.push({ amount: totalMarketValueTwd, date: refDate });
  }

  const totalPnlTwd = totalUnrealizedPnlTwd + totalRealizedPnlTwd + totalDividendIncomeTwd;
  const totalReturnPct = totalBuyOutflowTwd > 0 ? (totalPnlTwd / totalBuyOutflowTwd) * 100 : 0;
  const unrealizedReturnPct = totalCostBasisTwd > 0 ? (totalUnrealizedPnlTwd / totalCostBasisTwd) * 100 : 0;
  const portfolioXirr = calculateXIRR(allCashflowsTwd);

  holdings.sort((a, b) => b.marketValueTwd - a.marketValueTwd || b.totalPnlTwd - a.totalPnlTwd);

  return {
    holdings,
    summary: {
      marketValueTwd: totalMarketValueTwd,
      costBasisTwd: totalCostBasisTwd,
      unrealizedPnlTwd: totalUnrealizedPnlTwd,
      unrealizedReturnPct,
      realizedPnlTwd: totalRealizedPnlTwd,
      dividendIncomeTwd: totalDividendIncomeTwd,
      totalPnlTwd,
      totalBuyOutflowTwd,
      totalReturnPct,
      xirr: portfolioXirr,
      xirrPct: portfolioXirr !== null ? portfolioXirr * 100 : null,
      staleCount: holdings.filter((h) => h.shares > 0 && h.isStale).length,
      cashflowCount: allCashflowsTwd.length
    }
  };
}

/**
 * 計算整體資產總覽（F2）：總資產、總負債、淨資產與各資產類別小計
 */
export function computeNetWorthOverview(
  accounts = [],
  transactions = [],
  trades = [],
  manualAssets = [],
  marketPrices = {},
  fxRates = {},
  refDate = new Date()
) {
  const computedAccounts = computeAccountBalances(accounts, transactions, fxRates);
  const portfolio = computePortfolio(trades, marketPrices, fxRates, refDate);

  let totalAssets = 0;
  let totalLiabilities = 0;
  const byClass = Object.fromEntries(ALLOCATION_CLASSES.map((c) => [c.id, 0]));
  const byTypeLabel = {};
  const usedFxDates = new Map();

  for (const acc of computedAccounts) {
    if (acc.includeInNetWorth === false) continue;
    if (acc.currency && acc.currency !== 'TWD') {
      usedFxDates.set(acc.currency, { rate: acc.fxRate, rateDate: acc.fxRateDate, isFallback: acc.fxIsFallback });
    }

    const val = acc.balanceTwd;
    if (acc.typeMeta.group === 'liability') {
      if (val < 0) {
        totalLiabilities += Math.abs(val);
        byTypeLabel[acc.typeMeta.label] = (byTypeLabel[acc.typeMeta.label] || 0) - Math.abs(val);
      } else if (val > 0) {
        totalAssets += val;
        byClass.cash += val;
        byTypeLabel[acc.typeMeta.label] = (byTypeLabel[acc.typeMeta.label] || 0) + val;
      }
    } else {
      if (val >= 0) {
        totalAssets += val;
        const cls = acc.type === 'brokerage' ? 'cash' : (acc.typeMeta.allocationClass || 'other');
        byClass[cls] = (byClass[cls] || 0) + val;
        byTypeLabel[acc.typeMeta.label] = (byTypeLabel[acc.typeMeta.label] || 0) + val;
      } else {
        totalLiabilities += Math.abs(val);
        byTypeLabel[acc.typeMeta.label] = (byTypeLabel[acc.typeMeta.label] || 0) + val;
      }
    }
  }

  // 加入投資持股現值（依 trades 計算，不重複計入券商交割現金）
  for (const h of portfolio.holdings) {
    if (h.shares > 0 && h.currency && h.currency !== 'TWD') {
      usedFxDates.set(h.currency, {
        rate: h.fxRate,
        rateDate: h.fxRateDate,
        isFallback: h.fxIsFallback
      });
    }
  }
  if (portfolio.summary.marketValueTwd > 0) {
    totalAssets += portfolio.summary.marketValueTwd;
    byClass.stock = (byClass.stock || 0) + portfolio.summary.marketValueTwd;
    byTypeLabel['股票／ETF 持股'] = (byTypeLabel['股票／ETF 持股'] || 0) + portfolio.summary.marketValueTwd;
  }

  // 加入手動估值資產（不動產、儲蓄型保險、債券等）
  const manualTypeMap = Object.fromEntries(MANUAL_ASSET_TYPES.map((m) => [m.id, m]));
  for (const asset of manualAssets) {
    const fx = convertMinorToTwd(asset.value || 0, asset.currency || 'TWD', fxRates);
    if (asset.currency && asset.currency !== 'TWD') {
      usedFxDates.set(asset.currency, { rate: fx.rate, rateDate: fx.rateDate, isFallback: fx.isFallback });
    }
    if (fx.twd > 0) {
      totalAssets += fx.twd;
      const meta = manualTypeMap[asset.type] || { label: '其他資產', allocationClass: 'other' };
      byClass[meta.allocationClass] = (byClass[meta.allocationClass] || 0) + fx.twd;
      byTypeLabel[meta.label] = (byTypeLabel[meta.label] || 0) + fx.twd;
    }
  }

  const netWorth = totalAssets - totalLiabilities;

  return {
    totalAssets,
    totalLiabilities,
    netWorth,
    byClass,
    byTypeLabel,
    computedAccounts,
    portfolio,
    usedFxDates: [...usedFxDates.entries()].map(([currency, info]) => ({ currency, ...info }))
  };
}

/**
 * 計算月報收支（F1）：嚴格排除轉帳與餘額調整，不影響收支統計
 */
export function computeMonthlyReport(transactions = [], categories = [], yearMonth, fxRates = {}) {
  const prevYm = shiftYearMonth(yearMonth, -1);
  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));

  let income = 0;
  let expense = 0;
  let prevIncome = 0;
  let prevExpense = 0;
  const expenseByCat = new Map();
  const monthTxs = [];

  for (const tx of transactions) {
    const ym = formatYearMonth(tx.date);
    if (ym === yearMonth) {
      monthTxs.push(tx);
    }
    if (tx.type !== 'expense' && tx.type !== 'income') continue;

    const twd = convertMinorToTwd(tx.amount || 0, tx.currency || 'TWD', fxRates).twd;
    if (ym === yearMonth) {
      if (tx.type === 'income') {
        income += twd;
      } else {
        expense += twd;
        const cid = tx.categoryId || 'uncategorized';
        expenseByCat.set(cid, (expenseByCat.get(cid) || 0) + twd);
      }
    } else if (ym === prevYm) {
      if (tx.type === 'income') prevIncome += twd;
      else prevExpense += twd;
    }
  }

  const expenseBreakdown = [...expenseByCat.entries()]
    .map(([categoryId, amount]) => {
      const cat = catMap[categoryId];
      return {
        categoryId,
        name: cat ? cat.name : '未分類',
        icon: cat ? cat.icon : '📌',
        amount,
        pct: expense > 0 ? (amount / expense) * 100 : 0
      };
    })
    .sort((a, b) => b.amount - a.amount);

  return {
    yearMonth,
    prevYearMonth: prevYm,
    income,
    expense,
    net: income - expense,
    prevIncome,
    prevExpense,
    prevNet: prevIncome - prevExpense,
    expenseDiff: expense - prevExpense,
    incomeDiff: income - prevIncome,
    expenseBreakdown,
    monthTransactions: monthTxs
  };
}

/**
 * 計算資產配置與再平衡建議（F4）：只算金額，不推薦標的
 */
export function computeAllocation(
  overview,
  manualAssets = [],
  allocationTarget = { targets: {}, driftThreshold: 5 },
  fxRates = {}
) {
  const totalAssets = overview.totalAssets;
  const targets = allocationTarget?.targets || {};
  const driftThreshold = Number(allocationTarget?.driftThreshold ?? 5);

  // 1. 依資產類別（對照目標配置）
  const byClassRows = ALLOCATION_CLASSES.map((cls) => {
    const value = overview.byClass[cls.id] || 0;
    const actualPct = totalAssets > 0 ? (value / totalAssets) * 100 : 0;
    const targetPct = Number(targets[cls.id] || 0);
    const driftPct = actualPct - targetPct;
    const targetAmount = (targetPct / 100) * totalAssets;
    const rebalanceAmount = Math.round(targetAmount - value);
    const isDrifted = totalAssets > 0 && Math.abs(driftPct) >= driftThreshold;
    return {
      id: cls.id,
      label: cls.label,
      color: cls.color,
      value,
      actualPct,
      targetPct,
      driftPct,
      rebalanceAmount,
      isDrifted
    };
  });

  // 2. 依幣別
  const currencyMap = new Map();
  const addDim = (map, key, val) => {
    if (val <= 0) return;
    map.set(key, (map.get(key) || 0) + val);
  };

  for (const acc of overview.computedAccounts) {
    if (acc.includeInNetWorth === false || acc.balanceTwd <= 0) continue;
    addDim(currencyMap, acc.currency || 'TWD', acc.balanceTwd);
  }
  for (const h of overview.portfolio.holdings) {
    if (h.marketValueTwd <= 0) continue;
    addDim(currencyMap, h.currency || 'TWD', h.marketValueTwd);
  }
  for (const a of manualAssets) {
    const twd = convertMinorToTwd(a.value || 0, a.currency || 'TWD', fxRates).twd;
    addDim(currencyMap, a.currency || 'TWD', twd);
  }

  // 3. 依市場（台股／美股／現金與存款／其他資產）
  const marketMap = new Map();
  for (const acc of overview.computedAccounts) {
    if (acc.includeInNetWorth === false || acc.balanceTwd <= 0) continue;
    addDim(marketMap, acc.typeMeta.allocationClass === 'cash' || acc.type === 'brokerage' ? '現金與存款' : acc.typeMeta.label, acc.balanceTwd);
  }
  for (const h of overview.portfolio.holdings) {
    if (h.marketValueTwd <= 0) continue;
    addDim(marketMap, h.market === 'US' ? '美股（US）' : '台股／ETF（TW）', h.marketValueTwd);
  }
  for (const a of manualAssets) {
    const twd = convertMinorToTwd(a.value || 0, a.currency || 'TWD', fxRates).twd;
    addDim(marketMap, '其他手動估值資產', twd);
  }

  // 4. 依短期／中期／長期用途
  const horizonMap = new Map();
  const accById = Object.fromEntries(overview.computedAccounts.map((a) => [a.id, a]));
  for (const acc of overview.computedAccounts) {
    if (acc.includeInNetWorth === false || acc.balanceTwd <= 0) continue;
    addDim(horizonMap, acc.horizon || 'short', acc.balanceTwd);
  }
  for (const h of overview.portfolio.holdings) {
    if (h.marketValueTwd <= 0) continue;
    const firstAcc = accById[h.accountIds[0]];
    addDim(horizonMap, firstAcc?.horizon || 'long', h.marketValueTwd);
  }
  for (const a of manualAssets) {
    const twd = convertMinorToTwd(a.value || 0, a.currency || 'TWD', fxRates).twd;
    addDim(horizonMap, a.horizon || 'long', twd);
  }

  const toRows = (map, labelResolver = (k) => k) =>
    [...map.entries()]
      .map(([key, value]) => ({
        id: key,
        label: labelResolver(key),
        value,
        actualPct: totalAssets > 0 ? (value / totalAssets) * 100 : 0
      }))
      .sort((a, b) => b.value - a.value);

  const horizonLabels = {
    short: '短期（1 年內）',
    mid: '中期（1–5 年）',
    long: '長期（5 年以上）'
  };

  return {
    totalAssets,
    driftThreshold,
    byClass: byClassRows,
    byCurrency: toRows(currencyMap),
    byMarket: toRows(marketMap),
    byHorizon: toRows(horizonMap, (k) => horizonLabels[k] || k),
    driftedClasses: byClassRows.filter((r) => r.isDrifted)
  };
}

/**
 * 分期試算（本息平均攤還法 / 0% 零利率分期）
 * @param {{ principal: number, periods: number, annualRatePct?: number }} params
 * @returns {object|null}
 */
export function calculateInstallment({ principal, periods, annualRatePct = 0 }) {
  const P = Number(principal);
  const n = Math.floor(Number(periods));
  const R = Number(annualRatePct);

  if (!Number.isFinite(P) || P <= 0) return null;
  if (!Number.isInteger(n) || n < 1 || n > 600) return null;
  if (!Number.isFinite(R) || R < 0 || R > 200) return null;

  const monthlyRate = R / 100 / 12;
  let monthlyPayment;
  if (monthlyRate === 0) {
    monthlyPayment = P / n;
  } else {
    const factor = Math.pow(1 + monthlyRate, n);
    monthlyPayment = (P * monthlyRate * factor) / (factor - 1);
  }

  const totalPayment = monthlyPayment * n;
  const totalInterest = Math.max(0, totalPayment - P);
  const interestRatioPct = (totalInterest / P) * 100;

  // 產出各期攤還明細（上限 360 期避免龐大計算）
  const schedule = [];
  if (n <= 360) {
    let remaining = P;
    for (let i = 1; i <= n; i += 1) {
      const interestPart = monthlyRate === 0 ? 0 : remaining * monthlyRate;
      const principalPart = i === n ? remaining : monthlyPayment - interestPart;
      const payment = i === n ? principalPart + interestPart : monthlyPayment;
      remaining = Math.max(0, remaining - principalPart);
      schedule.push({
        period: i,
        payment,
        principalPart,
        interestPart,
        remainingPrincipal: i === n ? 0 : remaining
      });
    }
  }

  return {
    principal: P,
    periods: n,
    annualRatePct: R,
    monthlyRate,
    monthlyPayment,
    totalInterest,
    totalPayment,
    interestRatioPct,
    schedule
  };
}

/**
 * 計算每月分類預算執行進度與警示狀態（F9）
 * - 使用率 < 80%：ok（正常）
 * - 80% <= 使用率 <= 100%：warning（黃色提醒）
 * - 使用率 > 100%（實際支出 > 預算）：over（紅色超支警示）
 */
export function computeBudgetStatus(
  transactions = [],
  categories = [],
  budgetsMap = {},
  yearMonth,
  fxRates = {}
) {
  const ymKey = String(yearMonth || '').replaceAll('-', '').trim();
  const hasMonthDoc = Boolean(ymKey && budgetsMap && Object.prototype.hasOwnProperty.call(budgetsMap, ymKey));
  const hasDefaultDoc = Boolean(budgetsMap && Object.prototype.hasOwnProperty.call(budgetsMap, 'default'));

  let activeDoc = null;
  let source = 'none';
  if (hasMonthDoc) {
    activeDoc = budgetsMap[ymKey];
    source = 'month';
  } else if (hasDefaultDoc) {
    activeDoc = budgetsMap.default;
    source = 'default';
  }

  const byCategory = activeDoc?.byCategory && typeof activeDoc.byCategory === 'object' ? activeDoc.byCategory : {};
  const monthly = computeMonthlyReport(transactions, categories, yearMonth, fxRates);
  const spentByCat = new Map(monthly.expenseBreakdown.map((item) => [item.categoryId, item.amount]));

  const expenseCategories = categories
    .filter((c) => c.kind === 'expense')
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const items = [];
  const seenIds = new Set();

  for (const cat of expenseCategories) {
    const budget = Math.max(0, Math.round(Number(byCategory[cat.id]) || 0));
    const spent = Math.round(spentByCat.get(cat.id) || 0);
    if (cat.archived && budget <= 0 && spent <= 0) continue;
    seenIds.add(cat.id);

    const remaining = budget - spent;
    const overAmount = Math.max(0, spent - budget);
    const usagePct = budget > 0 ? (spent / budget) * 100 : null;
    let status = 'unbudgeted';
    if (budget > 0) {
      if (spent > budget) status = 'over';
      else if (usagePct >= 80) status = 'warning';
      else status = 'ok';
    }

    items.push({
      categoryId: cat.id,
      name: cat.name,
      icon: cat.icon || '📌',
      order: cat.order || 0,
      archived: Boolean(cat.archived),
      budget,
      spent,
      remaining,
      overAmount,
      usagePct,
      status
    });
  }

  // 補上未分類或已被移除分類但本月有支出或預算的項目
  for (const [catId, spent] of spentByCat.entries()) {
    if (seenIds.has(catId)) continue;
    const budget = Math.max(0, Math.round(Number(byCategory[catId]) || 0));
    const remaining = budget - spent;
    const overAmount = Math.max(0, spent - budget);
    const usagePct = budget > 0 ? (spent / budget) * 100 : null;
    let status = 'unbudgeted';
    if (budget > 0) {
      if (spent > budget) status = 'over';
      else if (usagePct >= 80) status = 'warning';
      else status = 'ok';
    }
    items.push({
      categoryId: catId,
      name: '未分類',
      icon: '📌',
      order: 9999,
      archived: false,
      budget,
      spent,
      remaining,
      overAmount,
      usagePct,
      status
    });
  }

  const budgetedItems = items
    .filter((i) => i.budget > 0)
    .sort((a, b) => (b.usagePct || 0) - (a.usagePct || 0) || a.order - b.order);
  const unbudgetedItems = items
    .filter((i) => i.budget <= 0)
    .sort((a, b) => b.spent - a.spent || a.order - b.order);

  const totalBudget = budgetedItems.reduce((s, i) => s + i.budget, 0);
  const totalBudgetedSpent = budgetedItems.reduce((s, i) => s + i.spent, 0);
  const unbudgetedSpent = unbudgetedItems.reduce((s, i) => s + i.spent, 0);
  const totalRemaining = totalBudget - totalBudgetedSpent;
  const totalOverAmount = Math.max(0, totalBudgetedSpent - totalBudget);
  const totalUsagePct = totalBudget > 0 ? (totalBudgetedSpent / totalBudget) * 100 : null;

  let totalStatus = 'unbudgeted';
  if (totalBudget > 0) {
    if (totalBudgetedSpent > totalBudget) totalStatus = 'over';
    else if (totalUsagePct >= 80) totalStatus = 'warning';
    else totalStatus = 'ok';
  }

  return {
    yearMonth,
    source,
    totalBudget,
    totalBudgetedSpent,
    totalMonthlyExpense: monthly.expense,
    unbudgetedSpent,
    totalRemaining,
    totalOverAmount,
    totalUsagePct,
    totalStatus,
    budgetedCount: budgetedItems.length,
    budgetedItems,
    unbudgetedItems,
    items: [...budgetedItems, ...unbudgetedItems],
    overItems: budgetedItems.filter((i) => i.status === 'over'),
    warningItems: budgetedItems.filter((i) => i.status === 'warning')
  };
}
