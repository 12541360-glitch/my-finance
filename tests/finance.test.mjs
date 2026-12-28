import assert from 'node:assert/strict';
import {
  calculateInstallment,
  calculateXIRR,
  computeAccountBalances,
  computeBudgetStatus,
  computeMonthlyReport,
  computeNetWorthOverview,
  computePortfolio
} from '../js/utils/finance.js';
import { parseOpenErApiPayload } from '../js/services/fx.js';
import { buildAccountsCsv, buildTransactionsCsv } from '../js/services/export.js';
import { computeLineYAxisBounds, formatYAxisTick } from '../js/components/charts.js';

function assertClose(actual, expected, tolerance = 0.01, label = '') {
  assert.ok(
    actual !== null && actual !== undefined && Math.abs(actual - expected) < tolerance,
    `${label}: expected ${expected} ± ${tolerance}, got ${actual}`
  );
}

const refDate = new Date('2026-01-01T00:00:00Z');

// 案例 1：單筆買進持滿 1 年（365 天），無手續費，上漲 20%
{
  const trades = [
    { id: 't1', symbol: '0050', side: 'buy', quantity: 1000, price: 100, fee: 0, tax: 0, date: '2025-01-01T00:00:00Z' }
  ];
  const prices = { '0050': { close: 120, priceDate: '2026-01-01' } };
  const { holdings } = computePortfolio(trades, prices, {}, refDate);
  const h = holdings[0];
  assertClose(h.avgCost, 100, 0.001, 'Case 1 avgCost');
  assertClose(h.unrealizedPnl, 20000, 0.01, 'Case 1 unrealizedPnl');
  assertClose(h.totalReturnPct, 20.0, 0.01, 'Case 1 totalReturnPct');
  assertClose(h.xirrPct, 20.0, 0.01, 'Case 1 XIRR');
}

// 案例 2：分批買進 + 手續費（平均成本法）
{
  // 買 1000 股 @100 + fee 142 = 100,142；買 1000 股 @120 + fee 171 = 120,171
  // 總投入 = 220,313，平均成本 = 110.1565，現價 130 => 市值 260,000，未實現 = 39,687，總報酬率 = 18.0139%
  const trades = [
    { id: 't1', symbol: '0050', side: 'buy', quantity: 1000, price: 100, fee: 142, tax: 0, date: '2025-01-01T00:00:00Z' },
    { id: 't2', symbol: '0050', side: 'buy', quantity: 1000, price: 120, fee: 171, tax: 0, date: '2025-07-02T00:00:00Z' }
  ];
  const prices = { '0050': { close: 130, priceDate: '2026-01-01' } };
  const { holdings } = computePortfolio(trades, prices, {}, refDate);
  const h = holdings[0];
  assertClose(h.avgCost, 110.1565, 0.001, 'Case 2 avgCost');
  assertClose(h.unrealizedPnl, 39687, 0.01, 'Case 2 unrealizedPnl');
  assertClose(h.totalReturnPct, 18.0139, 0.01, 'Case 2 totalReturnPct');
  // 驗證 XIRR 代回原方程 NPV ≈ 0
  const r = h.xirr;
  const npv =
    -100142 +
    -120171 / Math.pow(1 + r, 182 / 365) +
    260000 / Math.pow(1 + r, 365 / 365);
  assertClose(npv, 0, 0.1, 'Case 2 XIRR NPV check');
}

// 案例 3：部分賣出（含手續費與證交稅）
{
  // 買 2000 股 @50 + fee 100 => 總成本 100,100，均價 50.05
  // 賣 1000 股 @60 - fee 85 - tax 180 => 淨收 59,735；賣出成本 50,050；已實現 = 9,685
  // 剩 1000 股，成本 50,050；現價 65 => 市值 65,000，未實現 = 14,950
  // 總損益 = 24,635；總報酬率 = 24,635 / 100,100 = 24.6104%
  const trades = [
    { id: 't1', symbol: '2330', side: 'buy', quantity: 2000, price: 50, fee: 100, tax: 0, date: '2025-01-01T00:00:00Z' },
    { id: 't2', symbol: '2330', side: 'sell', quantity: 1000, price: 60, fee: 85, tax: 180, date: '2025-07-02T00:00:00Z' }
  ];
  const prices = { '2330': { close: 65, priceDate: '2026-01-01' } };
  const { holdings } = computePortfolio(trades, prices, {}, refDate);
  const h = holdings[0];
  assertClose(h.shares, 1000, 0.001, 'Case 3 shares');
  assertClose(h.realizedPnl, 9685, 0.01, 'Case 3 realizedPnl');
  assertClose(h.unrealizedPnl, 14950, 0.01, 'Case 3 unrealizedPnl');
  assertClose(h.totalReturnPct, 24.6104, 0.01, 'Case 3 totalReturnPct');
}

// 案例 4：全數出清（已結案部位，半年賺 10% => XIRR = (1.1)^(365/182.5) - 1 ≈ 21%）
{
  const trades = [
    { id: 't1', symbol: '0056', side: 'buy', quantity: 1000, price: 30, fee: 0, tax: 0, date: '2025-01-01T00:00:00Z' },
    { id: 't2', symbol: '0056', side: 'sell', quantity: 1000, price: 33, fee: 0, tax: 0, date: '2025-07-02T00:00:00Z' }
  ];
  const { holdings } = computePortfolio(trades, {}, {}, refDate);
  const h = holdings[0];
  assertClose(h.shares, 0, 0.0001, 'Case 4 shares');
  assertClose(h.costBasis, 0, 0.001, 'Case 4 costBasis');
  assertClose(h.realizedPnl, 3000, 0.01, 'Case 4 realizedPnl');
  assertClose(h.totalReturnPct, 10.0, 0.01, 'Case 4 totalReturnPct');
  // 182 天賺 10% => (1.1)^(365/182) - 1 = 21.069%
  const expectedXirr = (Math.pow(1.1, 365 / 182) - 1) * 100;
  assertClose(h.xirrPct, expectedXirr, 0.01, 'Case 4 XIRR');
}

// 案例 5：現金股利（含匯費）
{
  // 2025-01-01 買 1000 股 @100 => -100,000
  // 2025-07-02 現金股利 5,000 - 匯費 10 => +4,990
  // 2026-01-01 收盤價 105 => 市值 105,000；未實現 5,000；總損益 9,990；總報酬率 9.99%
  const trades = [
    { id: 't1', symbol: '00878', side: 'buy', quantity: 1000, price: 100, fee: 0, tax: 0, date: '2025-01-01T00:00:00Z' },
    { id: 't2', symbol: '00878', side: 'cashDividend', quantity: 1, price: 5000, fee: 10, tax: 0, date: '2025-07-02T00:00:00Z' }
  ];
  const prices = { '00878': { close: 105, priceDate: '2026-01-01' } };
  const { holdings } = computePortfolio(trades, prices, {}, refDate);
  const h = holdings[0];
  assertClose(h.dividendIncome, 4990, 0.01, 'Case 5 dividendIncome');
  assertClose(h.totalReturnPct, 9.99, 0.01, 'Case 5 totalReturnPct');
  const expectedXirr = calculateXIRR([
    { amount: -100000, date: '2025-01-01T00:00:00Z' },
    { amount: 4990, date: '2025-07-02T00:00:00Z' },
    { amount: 105000, date: '2026-01-01T00:00:00Z' }
  ]) * 100;
  assertClose(h.xirrPct, expectedXirr, 0.005, 'Case 5 XIRR');
}

// 案例 6：股票股利（配股：股數增加、成本不變、均價下降）
{
  // 買 1000 股 @22 => 成本 22,000
  // 配股 100 股 => 總股數 1100，均價 20.00
  // 收盤價 25 => 市值 27,500，未實現 5,500，總報酬率 25.00%
  const trades = [
    { id: 't1', symbol: '2884', side: 'buy', quantity: 1000, price: 22, fee: 0, tax: 0, date: '2025-01-01T00:00:00Z' },
    { id: 't2', symbol: '2884', side: 'stockDividend', quantity: 100, price: 0, fee: 0, tax: 0, date: '2025-08-01T00:00:00Z' }
  ];
  const prices = { '2884': { close: 25, priceDate: '2026-01-01' } };
  const { holdings } = computePortfolio(trades, prices, {}, refDate);
  const h = holdings[0];
  assertClose(h.shares, 1100, 0.001, 'Case 6 shares');
  assertClose(h.avgCost, 20.0, 0.001, 'Case 6 avgCost');
  assertClose(h.totalReturnPct, 25.0, 0.01, 'Case 6 totalReturnPct');
  assertClose(h.xirrPct, 25.0, 0.01, 'Case 6 XIRR');
}

// 案例 7：股票分割（1 拆 4，如 ETF 分割）
{
  // 買 1000 股 @200 => 成本 200,000
  // 1 拆 4 => 4000 股，均價 50
  // 分割後收盤 55 => 市值 220,000，未實現 20,000，總報酬 10.00%
  const trades = [
    { id: 't1', symbol: '0050', side: 'buy', quantity: 1000, price: 200, fee: 0, tax: 0, date: '2025-01-01T00:00:00Z' },
    { id: 't2', symbol: '0050', side: 'split', quantity: 1, price: 4, fee: 0, tax: 0, date: '2025-06-18T00:00:00Z' }
  ];
  const prices = { '0050': { close: 55, priceDate: '2026-01-01' } };
  const { holdings } = computePortfolio(trades, prices, {}, refDate);
  const h = holdings[0];
  assertClose(h.shares, 4000, 0.001, 'Case 7 shares');
  assertClose(h.avgCost, 50.0, 0.001, 'Case 7 avgCost');
  assertClose(h.totalReturnPct, 10.0, 0.01, 'Case 7 totalReturnPct');
  assertClose(h.xirrPct, 10.0, 0.01, 'Case 7 XIRR');
}

// 案例 8：反分割／減資合併（2 合 1，ratio = 0.5）
{
  // 買 2000 股 @10 => 成本 20,000
  // 2 合 1 => 1000 股，均價 20
  // 合併後收盤 18 => 市值 18,000，未實現 -2,000，總報酬 -10.00%
  const trades = [
    { id: 't1', symbol: '2409', side: 'buy', quantity: 2000, price: 10, fee: 0, tax: 0, date: '2025-01-01T00:00:00Z' },
    { id: 't2', symbol: '2409', side: 'split', quantity: 1, price: 0.5, fee: 0, tax: 0, date: '2025-09-01T00:00:00Z' }
  ];
  const prices = { '2409': { close: 18, priceDate: '2026-01-01' } };
  const { holdings } = computePortfolio(trades, prices, {}, refDate);
  const h = holdings[0];
  assertClose(h.shares, 1000, 0.001, 'Case 8 shares');
  assertClose(h.avgCost, 20.0, 0.001, 'Case 8 avgCost');
  assertClose(h.totalReturnPct, -10.0, 0.01, 'Case 8 totalReturnPct');
  assertClose(h.xirrPct, -10.0, 0.01, 'Case 8 XIRR');
}

// 案例 9：複合事件（2 次買進 + 現金股利 + 股票股利 + 1 拆 2 分割 + 部分賣出）
{
  // 1) 買 1000 @100 => 1000 股，成本 100,000
  // 2) 買 1000 @120 => 2000 股，成本 220,000
  // 3) 配股 200 股 => 2200 股，成本 220,000（均價 100）
  // 4) 1 拆 2 => 4400 股，成本 220,000（均價 50）
  // 5) 現金股利 4,400
  // 6) 賣 1400 @60 => 淨收 84,000；成本 1400 * 50 = 70,000；已實現 = 14,000；剩 3000 股，成本 150,000
  // 7) 收盤 65 => 市值 195,000；未實現 = 45,000
  // 總損益 = 45,000 + 14,000 + 4,400 = 63,400；總報酬率 = 63,400 / 220,000 = 28.8182%
  const trades = [
    { id: 't1', symbol: 'TEST', side: 'buy', quantity: 1000, price: 100, fee: 0, tax: 0, date: '2024-01-01T00:00:00Z' },
    { id: 't2', symbol: 'TEST', side: 'buy', quantity: 1000, price: 120, fee: 0, tax: 0, date: '2024-07-01T00:00:00Z' },
    { id: 't3', symbol: 'TEST', side: 'stockDividend', quantity: 200, price: 0, fee: 0, tax: 0, date: '2024-09-01T00:00:00Z' },
    { id: 't4', symbol: 'TEST', side: 'split', quantity: 1, price: 2, fee: 0, tax: 0, date: '2025-01-01T00:00:00Z' },
    { id: 't5', symbol: 'TEST', side: 'cashDividend', quantity: 1, price: 4400, fee: 0, tax: 0, date: '2025-06-01T00:00:00Z' },
    { id: 't6', symbol: 'TEST', side: 'sell', quantity: 1400, price: 60, fee: 0, tax: 0, date: '2025-10-01T00:00:00Z' }
  ];
  const prices = { TEST: { close: 65, priceDate: '2026-01-01' } };
  const { holdings } = computePortfolio(trades, prices, {}, refDate);
  const h = holdings[0];
  assertClose(h.shares, 3000, 0.001, 'Case 9 shares');
  assertClose(h.avgCost, 50.0, 0.001, 'Case 9 avgCost');
  assertClose(h.realizedPnl, 14000, 0.01, 'Case 9 realizedPnl');
  assertClose(h.unrealizedPnl, 45000, 0.01, 'Case 9 unrealizedPnl');
  assertClose(h.dividendIncome, 4400, 0.01, 'Case 9 dividendIncome');
  assertClose(h.totalReturnPct, 28.8182, 0.01, 'Case 9 totalReturnPct');
}

// 案例 10：多標的組合彙總 + 轉帳不影響月報收支但雙邊帳戶餘額正確
{
  const trades = [
    { id: 'a1', symbol: '0050', side: 'buy', quantity: 1000, price: 100, fee: 0, tax: 0, date: '2025-01-01T00:00:00Z' },
    { id: 'b1', symbol: '2330', side: 'buy', quantity: 100, price: 1000, fee: 0, tax: 0, date: '2025-01-01T00:00:00Z' }
  ];
  // 0050: 100k -> 110k (+10%), 2330: 100k -> 130k (+30%) => 整體 200k -> 240k (+20%, XIRR 20%)
  const prices = {
    '0050': { close: 110, priceDate: '2026-01-01' },
    '2330': { close: 130, priceDate: '2026-01-01' }
  };
  const { summary } = computePortfolio(trades, prices, {}, refDate);
  assertClose(summary.marketValueTwd, 240000, 0.01, 'Case 10 portfolio MV');
  assertClose(summary.totalReturnPct, 20.0, 0.01, 'Case 10 portfolio totalReturnPct');
  assertClose(summary.xirrPct, 20.0, 0.01, 'Case 10 portfolio XIRR');

  // 驗證 F1 轉帳不影響月報收支，但帳戶餘額正確增減
  const accs = [
    { id: 'bank', name: '銀行', type: 'checking', currency: 'TWD', openingBalance: 50000 },
    { id: 'cash', name: '現金', type: 'cash', currency: 'TWD', openingBalance: 1000 }
  ];
  const txs = [
    { id: 'x1', type: 'income', amount: 40000, currency: 'TWD', accountId: 'bank', categoryId: 'inc_salary', date: '2026-03-05' },
    { id: 'x2', type: 'expense', amount: 1500, currency: 'TWD', accountId: 'cash', categoryId: 'exp_food', date: '2026-03-06' },
    { id: 'x3', type: 'transfer', amount: 5000, currency: 'TWD', accountId: 'bank', toAccountId: 'cash', date: '2026-03-07' }
  ];
  const balances = computeAccountBalances(accs, txs, {});
  const bankBal = balances.find((a) => a.id === 'bank').balanceMinor;
  const cashBal = balances.find((a) => a.id === 'cash').balanceMinor;
  assert.equal(bankBal, 85000, 'Case 10 bank balance after income & transfer');
  assert.equal(cashBal, 4500, 'Case 10 cash balance after expense & transfer');

  const report = computeMonthlyReport(txs, [], '2026-03', {});
  assert.equal(report.income, 40000, 'Case 10 monthly income excludes transfer');
  assert.equal(report.expense, 1500, 'Case 10 monthly expense excludes transfer');
  assert.equal(report.net, 38500, 'Case 10 monthly net');
}

// 案例 11：分期試算（0% 零利率 與 6% 本息平均攤還）
{
  const zero = calculateInstallment({ principal: 36000, periods: 12, annualRatePct: 0 });
  assertClose(zero.monthlyPayment, 3000, 0.01, 'Case 11 zero-rate monthly');
  assertClose(zero.totalInterest, 0, 0.01, 'Case 11 zero-rate interest');
  assertClose(zero.totalPayment, 36000, 0.01, 'Case 11 zero-rate total');
  assert.equal(zero.schedule.length, 12, 'Case 11 zero-rate schedule count');
  assertClose(zero.schedule[11].remainingPrincipal, 0, 0.01, 'Case 11 zero-rate final remaining');

  // 本金 100,000、12 期、年利率 6%（月利率 0.5%）
  // PMT = 100000 * 0.005 * 1.005^12 / (1.005^12 - 1) = 8606.643
  // 總還款 = 103279.72，總利息 = 3279.72
  const loan = calculateInstallment({ principal: 100000, periods: 12, annualRatePct: 6 });
  assertClose(loan.monthlyPayment, 8606.64, 0.02, 'Case 11 6%-rate monthly');
  assertClose(loan.totalPayment, 103279.72, 0.1, 'Case 11 6%-rate total');
  assertClose(loan.totalInterest, 3279.72, 0.1, 'Case 11 6%-rate interest');
  assertClose(loan.schedule[11].remainingPrincipal, 0, 0.01, 'Case 11 6%-rate final remaining');
}

// 案例 12：美股（MU，USD 計價）損益計算與匯率換算納入總資產與淨資產
{
  const trades = [
    { id: 'u1', symbol: 'MU', name: 'Micron', market: 'US', currency: 'USD', side: 'buy', quantity: 10, price: 100, fee: 1.5, tax: 0, date: '2025-01-01T00:00:00Z' }
  ];
  const prices = {
    MU: { close: 120, priceDate: '2026-01-01', source: '手動參考市價', isManual: true }
  };
  const fxRates = {
    USDTWD: { pair: 'USDTWD', rate: 32.5, rateDate: '2026-01-01' }
  };
  const overview = computeNetWorthOverview([], [], trades, [], prices, fxRates, refDate);
  const h = overview.portfolio.holdings[0];
  // 成本 = 10 * 100 + 1.5 = 1001.5 USD；市值 = 1200 USD；未實現 = +198.5 USD
  assertClose(h.costBasis, 1001.5, 0.01, 'Case 12 MU USD costBasis');
  assertClose(h.marketValue, 1200, 0.01, 'Case 12 MU USD marketValue');
  assertClose(h.unrealizedPnl, 198.5, 0.01, 'Case 12 MU USD unrealizedPnl');
  // 折合 TWD = 1200 * 32.5 = 39,000
  assertClose(h.marketValueTwd, 39000, 1, 'Case 12 MU TWD marketValue');
  assertClose(overview.totalAssets, 39000, 1, 'Case 12 totalAssets includes MU');
  assertClose(overview.netWorth, 39000, 1, 'Case 12 netWorth includes MU');
  assert.ok(
    overview.usedFxDates.some((f) => f.currency === 'USD' && f.rate === 32.5 && f.rateDate === '2026-01-01'),
    'Case 12 usedFxDates includes US stock USD rate'
  );
}

// 案例 13：多外幣資產（USD / JPY / EUR）即時匯率與退回預設匯率換算總資產
{
  const accs = [
    { id: 'a_usd', name: '美元活存', type: 'fx', currency: 'USD', openingBalance: 100000, includeInNetWorth: true }, // 1000.00 USD
    { id: 'a_jpy', name: '日幣活存', type: 'fx', currency: 'JPY', openingBalance: 100000, includeInNetWorth: true }  // 100,000 JPY
  ];
  const manualAssets = [
    { id: 'm_eur', name: '歐元現鈔', type: 'fx_asset', currency: 'EUR', value: 50000 } // 500.00 EUR
  ];
  const liveFx = {
    USDTWD: { pair: 'USDTWD', rate: 31.5, rateDate: '2026-12-28' },
    JPYTWD: { pair: 'JPYTWD', rate: 0.21, rateDate: '2026-12-28' },
    EURTWD: { pair: 'EURTWD', rate: 35.0, rateDate: '2026-12-28' }
  };
  // 1000*31.5 + 100000*0.21 + 500*35.0 = 31,500 + 21,000 + 17,500 = 70,000
  const liveOverview = computeNetWorthOverview(accs, [], [], manualAssets, {}, liveFx, refDate);
  assert.equal(liveOverview.totalAssets, 70000, 'Case 13 live FX multi-currency totalAssets');
  assert.equal(liveOverview.netWorth, 70000, 'Case 13 live FX multi-currency netWorth');

  // 退回預設匯率（USD 32.0、JPY 0.215、EUR 34.8）
  // 1000*32 + 100000*0.215 + 500*34.8 = 32,000 + 21,500 + 17,400 = 70,900
  const fallbackOverview = computeNetWorthOverview(accs, [], [], manualAssets, {}, {}, refDate);
  assert.equal(fallbackOverview.totalAssets, 70900, 'Case 13 fallback FX multi-currency totalAssets');
}

// 案例 14：open.er-api.com 匯率 API 解析與反算驗證
{
  const parsed = parseOpenErApiPayload({
    result: 'success',
    time_last_update_unix: 1766880000,
    base_code: 'TWD',
    rates: { TWD: 1, USD: 0.03125, JPY: 4.6511628, EUR: 0.0285714, HKD: 0.2439024 }
  });
  assertClose(parsed.ratesMap.USDTWD.rate, 32.0, 0.001, 'Case 14 USD rate inversion');
  assertClose(parsed.ratesMap.JPYTWD.rate, 0.215, 0.001, 'Case 14 JPY rate inversion');
  assertClose(parsed.ratesMap.EURTWD.rate, 35.0, 0.001, 'Case 14 EUR rate inversion');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(parsed.rateDate), 'Case 14 rateDate ISO format');
  assert.throws(() => parseOpenErApiPayload({ result: 'error' }), 'Case 14 throws on error payload');
}

// 案例 15：每月分類預算進度與警示（正常 <80%、黃色提醒 >=80%、紅色超支 >100%、預設模板繼承）
{
  const categories = [
    { id: 'exp_food', name: '飲食', kind: 'expense', icon: '🍱', order: 1, archived: false },
    { id: 'exp_transport', name: '交通', kind: 'expense', icon: '🚇', order: 2, archived: false },
    { id: 'exp_ent', name: '娛樂', kind: 'expense', icon: '🎬', order: 3, archived: false },
    { id: 'exp_other', name: '其他', kind: 'expense', icon: '📌', order: 4, archived: false }
  ];
  const txs = [
    // 飲食：預算 10,000，支出 11,500 => 115% (over)
    { id: 'b1', type: 'expense', amount: 11500, currency: 'TWD', accountId: 'a1', categoryId: 'exp_food', date: '2026-12-05' },
    // 交通：預算 2,000，支出 1,600 => 80% (warning)
    { id: 'b2', type: 'expense', amount: 1600, currency: 'TWD', accountId: 'a1', categoryId: 'exp_transport', date: '2026-12-06' },
    // 娛樂：預算 3,000，支出 1,200 => 40% (ok)
    { id: 'b3', type: 'expense', amount: 1200, currency: 'TWD', accountId: 'a1', categoryId: 'exp_ent', date: '2026-12-07' },
    // 轉帳不應計入預算支出
    { id: 'b4', type: 'transfer', amount: 9000, currency: 'TWD', accountId: 'a1', toAccountId: 'a2', date: '2026-12-08' },
    // 未設預算分類支出 500
    { id: 'b5', type: 'expense', amount: 500, currency: 'TWD', accountId: 'a1', categoryId: 'exp_other', date: '2026-12-09' }
  ];
  const budgetsMap = {
    default: {
      total: 15000,
      byCategory: { exp_food: 10000, exp_transport: 2000, exp_ent: 3000 }
    }
  };

  const status = computeBudgetStatus(txs, categories, budgetsMap, '2026-12', {});
  assert.equal(status.source, 'default', 'Case 15 inherits default budget when month not customized');
  assert.equal(status.totalBudget, 15000, 'Case 15 totalBudget');
  assert.equal(status.totalBudgetedSpent, 14300, 'Case 15 totalBudgetedSpent excludes transfer and unbudgeted');
  assert.equal(status.unbudgetedSpent, 500, 'Case 15 unbudgetedSpent');
  assert.equal(status.totalMonthlyExpense, 14800, 'Case 15 totalMonthlyExpense');
  assert.equal(status.totalStatus, 'warning', 'Case 15 totalStatus 95.3% => warning');
  assert.equal(status.overItems.length, 1, 'Case 15 1 over item');
  assert.equal(status.overItems[0].categoryId, 'exp_food', 'Case 15 food is over');
  assert.equal(status.overItems[0].overAmount, 1500, 'Case 15 food overAmount');
  assert.equal(status.warningItems.length, 1, 'Case 15 1 warning item');
  assert.equal(status.warningItems[0].categoryId, 'exp_transport', 'Case 15 transport is warning at 80%');
  assertClose(status.warningItems[0].usagePct, 80.0, 0.01, 'Case 15 transport usagePct');
}

// 案例 16：CSV 匯出（含 UTF-8 BOM、中文交易類型與帳戶即時餘額）
{
  const accs = [
    { id: 'a1', name: '玉山活存', institution: '玉山銀行', type: 'checking', currency: 'TWD', openingBalance: 10000, horizon: 'short', includeInNetWorth: true, archived: false }
  ];
  const cats = [{ id: 'exp_food', name: '飲食', kind: 'expense' }];
  const txs = [
    { id: 't1', type: 'expense', amount: 250, currency: 'TWD', accountId: 'a1', categoryId: 'exp_food', date: '2026-12-28', note: '午餐,便當', tags: ['日常'] }
  ];
  const txCsv = buildTransactionsCsv(txs, accs, cats);
  assert.ok(txCsv.startsWith('\uFEFF'), 'Case 16 transactions CSV starts with UTF-8 BOM');
  assert.ok(txCsv.includes('支出'), 'Case 16 transactions CSV translates type to Chinese');
  assert.ok(txCsv.includes('"午餐,便當"'), 'Case 16 transactions CSV escapes commas');

  const accCsv = buildAccountsCsv(accs, txs, {});
  assert.ok(accCsv.startsWith('\uFEFF'), 'Case 16 accounts CSV starts with UTF-8 BOM');
  assert.ok(accCsv.includes('玉山活存'), 'Case 16 accounts CSV includes account name');
  assert.ok(accCsv.includes('9750'), 'Case 16 accounts CSV includes computed live balance');
}

// 案例 17：首頁淨值走勢圖 Y 軸刻度區間與防重複標籤驗證
{
  // 單筆 12,000 時應自動展開合理上下界（避免出現多個 1.2萬）
  const singleBounds = computeLineYAxisBounds([12000]);
  assert.ok(singleBounds.suggestedMin < 12000 && singleBounds.suggestedMax > 12000, 'Case 17 single point expands Y bounds');
  assert.ok(singleBounds.suggestedMax - singleBounds.suggestedMin >= 4000, 'Case 17 expanded span >= 4000');

  // 刻度間距 >= 1000 時以「萬」顯示且彼此不同
  const labelsLargeStep = [10000, 11000, 12000, 13000, 14000].map((v) => formatYAxisTick(v, 1000));
  assert.deepEqual(labelsLargeStep, ['1萬', '1.1萬', '1.2萬', '1.3萬', '1.4萬'], 'Case 17 step=1000 distinct wan labels');

  // 刻度間距 < 1000（如 500）時應顯示完整千分位整數，避免重複顯示 1.2萬
  const labelsFineStep = [11500, 12000, 12500].map((v) => formatYAxisTick(v, 500));
  assert.equal(new Set(labelsFineStep).size, 3, 'Case 17 step=500 produces distinct labels');
  assert.deepEqual(labelsFineStep, ['11,500', '12,000', '12,500'], 'Case 17 step=500 exact integer formatting');
}

console.log('✅ All 17 financial & UI verification cases passed!');
