export const CURRENCIES = {
  TWD: { code: 'TWD', symbol: 'NT$', name: '新台幣', decimals: 0, minorUnit: 1, fallbackFxToTwd: 1 },
  USD: { code: 'USD', symbol: 'US$', name: '美元', decimals: 2, minorUnit: 100, fallbackFxToTwd: 32.0 },
  JPY: { code: 'JPY', symbol: '¥', name: '日圓', decimals: 0, minorUnit: 1, fallbackFxToTwd: 0.215 },
  EUR: { code: 'EUR', symbol: '€', name: '歐元', decimals: 2, minorUnit: 100, fallbackFxToTwd: 34.8 },
  HKD: { code: 'HKD', symbol: 'HK$', name: '港幣', decimals: 2, minorUnit: 100, fallbackFxToTwd: 4.1 }
};

export const ACCOUNT_TYPES = [
  { id: 'cash', label: '現金', group: 'asset', allocationClass: 'cash', icon: '💵' },
  { id: 'checking', label: '活存', group: 'asset', allocationClass: 'cash', icon: '🏦' },
  { id: 'savings', label: '定存', group: 'asset', allocationClass: 'cash', icon: '🔒' },
  { id: 'fx', label: '外幣存款', group: 'asset', allocationClass: 'cash', icon: '💱' },
  { id: 'brokerage', label: '證券／ETF 帳戶', group: 'asset', allocationClass: 'stock', icon: '📈' },
  { id: 'fund', label: '基金帳戶', group: 'asset', allocationClass: 'fund', icon: '🧺' },
  { id: 'insurance', label: '儲蓄型保險', group: 'asset', allocationClass: 'insurance', icon: '🛡️' },
  { id: 'property', label: '不動產', group: 'asset', allocationClass: 'property', icon: '🏠' },
  { id: 'other_asset', label: '其他資產', group: 'asset', allocationClass: 'other', icon: '📦' },
  { id: 'credit_card', label: '信用卡', group: 'liability', allocationClass: 'liability', icon: '💳' },
  { id: 'loan', label: '信用貸款', group: 'liability', allocationClass: 'liability', icon: '📄' },
  { id: 'mortgage', label: '房貸', group: 'liability', allocationClass: 'liability', icon: '🏡' },
  { id: 'other_liability', label: '其他負債', group: 'liability', allocationClass: 'liability', icon: '⚖️' }
];

export const ACCOUNT_TYPE_MAP = Object.fromEntries(ACCOUNT_TYPES.map((t) => [t.id, t]));

export const MANUAL_ASSET_TYPES = [
  { id: 'fx_asset', label: '外幣資產', allocationClass: 'cash' },
  { id: 'property', label: '不動產', allocationClass: 'property' },
  { id: 'insurance', label: '儲蓄型保險', allocationClass: 'insurance' },
  { id: 'bond', label: '債券／定存單', allocationClass: 'bond' },
  { id: 'other', label: '其他資產', allocationClass: 'other' }
];

export const ALLOCATION_CLASSES = [
  { id: 'cash', label: '現金與存款', color: '#0ea5e9' },
  { id: 'stock', label: '股票與 ETF', color: '#2563eb' },
  { id: 'bond', label: '債券', color: '#8b5cf6' },
  { id: 'fund', label: '基金', color: '#14b8a6' },
  { id: 'insurance', label: '儲蓄型保險', color: '#f59e0b' },
  { id: 'property', label: '不動產', color: '#ec4899' },
  { id: 'other', label: '其他資產', color: '#64748b' }
];

export const ALLOCATION_CLASS_MAP = Object.fromEntries(ALLOCATION_CLASSES.map((c) => [c.id, c]));

export const HORIZONS = [
  { id: 'short', label: '短期（1 年內）' },
  { id: 'mid', label: '中期（1–5 年）' },
  { id: 'long', label: '長期（5 年以上）' }
];

export const HORIZON_MAP = Object.fromEntries(HORIZONS.map((h) => [h.id, h.label]));

export const TRADE_SIDES = [
  { id: 'buy', label: '買進' },
  { id: 'sell', label: '賣出' },
  { id: 'cashDividend', label: '現金股利' },
  { id: 'stockDividend', label: '股票股利' },
  { id: 'split', label: '分割／合併' }
];

export const TRADE_SIDE_MAP = Object.fromEntries(TRADE_SIDES.map((s) => [s.id, s.label]));

export const MARKETS = [
  { id: 'TW', label: '台股／ETF（TW）' },
  { id: 'US', label: '美股（US）' }
];

export const DEFAULT_EXPENSE_CATEGORIES = [
  { id: 'exp_food', name: '飲食', kind: 'expense', icon: '🍱', order: 1, archived: false },
  { id: 'exp_transport', name: '交通', kind: 'expense', icon: '🚇', order: 2, archived: false },
  { id: 'exp_housing', name: '居住', kind: 'expense', icon: '🏠', order: 3, archived: false },
  { id: 'exp_daily', name: '日用', kind: 'expense', icon: '🧻', order: 4, archived: false },
  { id: 'exp_entertainment', name: '娛樂', kind: 'expense', icon: '🎬', order: 5, archived: false },
  { id: 'exp_medical', name: '醫療', kind: 'expense', icon: '🩺', order: 6, archived: false },
  { id: 'exp_education', name: '教育', kind: 'expense', icon: '📚', order: 7, archived: false },
  { id: 'exp_insurance', name: '保險', kind: 'expense', icon: '🛡️', order: 8, archived: false },
  { id: 'exp_other', name: '其他', kind: 'expense', icon: '📌', order: 9, archived: false }
];

export const DEFAULT_INCOME_CATEGORIES = [
  { id: 'inc_salary', name: '薪資', kind: 'income', icon: '💼', order: 1, archived: false },
  { id: 'inc_bonus', name: '獎金', kind: 'income', icon: '🎁', order: 2, archived: false },
  { id: 'inc_invest', name: '投資收益', kind: 'income', icon: '📈', order: 3, archived: false },
  { id: 'inc_other', name: '其他', kind: 'income', icon: '✨', order: 4, archived: false }
];

export const DEFAULT_CATEGORIES = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];

export const DEFAULT_ALLOCATION_TARGET = {
  targets: {
    stock: 60,
    cash: 20,
    bond: 20,
    fund: 0,
    insurance: 0,
    property: 0,
    other: 0
  },
  driftThreshold: 5
};

export const DEFAULT_SETTINGS = {
  theme: 'system',          // system | light | dark
  colorScheme: 'tw',        // tw (紅漲綠跌) | intl (綠漲紅跌)
  driftThreshold: 5,        // 百分點
  onboardingDismissed: false,
  customPrices: {}          // 使用者手動更新之標的參考價 { [symbol]: { close, priceDate, currency, source, isManual } }
};
