// Starting configuration. Everything here is editable in Editor Mode;
// nothing in the engine relies on these specific ids or amounts.

export const KINDS = {
  opening: 'Opening balance',
  opening_tax: 'Opening tax position',
  opening_business: 'Opening business position',
  income: 'Income',
  biz_income: 'Business income',
  expense: 'Personal expense',
  biz_expense: 'Business expense',
  transfer: 'Transfer',
  allocation: 'Budget funding',
  budget_move: 'Budget move',
  valuation: 'Valuation',
  interest: 'Interest',
  tax_payment: 'Tax payment',
  tax_confirmation: 'Accountant-confirmed tax',
};

export const INCOME_CLASSES = {
  paye: 'PAYE income',
  self_employed: 'Self-employed income',
  other_taxable: 'Other taxable income',
  non_taxable: 'Non-taxable receipt',
  refund: 'Refund',
  reimbursement: 'Reimbursement',
  transfer: 'Transfer between my own accounts',
  review: 'Other / requires review',
};

export const TAX_TREATMENTS = {
  allowable: 'Potentially allowable business expense',
  non_allowable: 'Non-allowable personal expense',
  capital: 'Capital purchase',
  mixed: 'Mixed business/personal use',
  review: 'Requires review',
};

export const CATEGORY_KINDS = {
  spending: 'Spending',
  saving: 'Saving',
  investment: 'Investment',
  commitment: 'Commitment',
  internal_capital: 'Internal capital allocation',
};

export const ACCOUNT_TYPES = {
  current: 'Current account',
  cash: 'Cash',
  savings: 'Savings',
  investment: 'Investment',
  tax_reserve: 'Tax reserve',
  debt: 'Debt (credit card, loan, overdraft…)',
  business: 'Business bank',
  trading: 'Trading account',
};

export const DEFAULT_TAX_RULES = {
  '2025/26': {
    jurisdiction: 'England', personalAllowance: 1257000, taperThreshold: 10000000,
    basicBand: 3770000, additionalThreshold: 12514000, basicRate: 20, higherRate: 40, additionalRate: 45,
    savings: { startingBand: 500000, psaBasic: 100000, psaHigher: 50000, psaAdditional: 0 },
    class4: { lpl: 1257000, upl: 5027000, mainRate: 6, upperRate: 2 },
    class2: { spt: 684500, weeklyRate: 350 },
    class1: { pt: 1257000, uel: 5027000, mainRate: 8, upperRate: 2 },
  },
  '2026/27': {
    jurisdiction: 'England', personalAllowance: 1257000, taperThreshold: 10000000,
    basicBand: 3770000, additionalThreshold: 12514000, basicRate: 20, higherRate: 40, additionalRate: 45,
    savings: { startingBand: 500000, psaBasic: 100000, psaHigher: 50000, psaAdditional: 0 },
    class4: { lpl: 1257000, upl: 5027000, mainRate: 6, upperRate: 2 },
    class2: { spt: 710500, weeklyRate: 365 },
    class1: { pt: 1257000, uel: 5027000, mainRate: 8, upperRate: 2 },
  },
};

const cat = (id, name, groupId, kind, tier, amount, extra = {}) => ({
  id, name, description: '', groupId, kind, tier, targetHistory: [{ from: '0000-00', amount, included: true }],
  targetDate: null, recurring: true, carryForward: false, notes: '', createdFrom: '0000-00', archivedFrom: null,
  linkAccountId: null, ...extra,
});

export function defaultConfig() {
  return {
    version: 3,
    nav: [
      { id: 'overview', label: 'Overview', visible: true, pinned: true },
      { id: 'transactions', label: 'Transactions', visible: true, pinned: true },
      { id: 'budget', label: 'Personal Budget', visible: true, pinned: true },
      { id: 'personal', label: 'Personal Finances', visible: true, pinned: false },
      { id: 'debts', label: 'Debts', visible: true, pinned: false },
      { id: 'income', label: 'Income', visible: true, pinned: false },
      { id: 'businesses', label: 'Businesses', visible: true, pinned: true },
      { id: 'bizexp', label: 'Business Expenses', visible: true, pinned: false },
      { id: 'tax', label: 'Tax', visible: true, pinned: false },
      { id: 'savings', label: 'Savings & Investments', visible: true, pinned: false },
      { id: 'atm', label: 'ATM', visible: true, pinned: false },
      { id: 'reports', label: 'Reports & Comparisons', visible: true, pinned: false },
      { id: 'settings', label: 'Settings / Editor', visible: true, pinned: false },
    ],
    widgets: [
      { id: 'budget', label: 'Monthly budget', visible: true },
      { id: 'recent', label: 'Recent transactions', visible: true },
      { id: 'personal', label: 'Personal position', visible: true },
      { id: 'businesses', label: 'Businesses', visible: true },
      { id: 'tax', label: 'Provisional tax', visible: true },
      { id: 'savings', label: 'Savings & investments', visible: true },
      { id: 'comparisons', label: 'Compared with last month', visible: true },
    ],
    accounts: [
      { id: 'acc_current', name: 'Current account', type: 'current', owner: 'personal' },
      { id: 'acc_cash', name: 'Personal cash', type: 'cash', owner: 'personal' },
      { id: 'acc_chase', name: 'Chase savings', type: 'savings', owner: 'personal', rate: 6.5, limit: null, emergency: true },
      { id: 'acc_lloyds', name: 'Lloyds Monthly Saver', type: 'savings', owner: 'personal', rate: 5, limit: null, emergency: true },
      { id: 'acc_natwest', name: 'NatWest Digital Regular Saver', type: 'savings', owner: 'personal', rate: 5.2, limit: null, emergency: true },
      { id: 'acc_t212', name: 'Trading 212 personal portfolio', type: 'investment', owner: 'personal' },
      { id: 'acc_tax', name: 'Tax reserve', type: 'tax_reserve', owner: 'personal' },
      { id: 'acc_van', name: 'Van business account', type: 'business', owner: 'van' },
      { id: 'acc_atm', name: 'ATM business account', type: 'business', owner: 'atm' },
      { id: 'acc_atm_live', name: 'ATM live trading account', type: 'trading', owner: 'atm' },
    ].map((a) => ({ archived: false, notes: '', rate: null, limit: null, emergency: false, ...a })),
    businesses: [
      {
        id: 'van', name: 'Van', structure: 'sole_trader', archived: false,
        description: 'Lime bike movements, retrievals and street moves, Relay courier jobs and other van contractor work.',
        clients: [{ id: 'lime', name: 'Lime' }, { id: 'relay', name: 'Relay' }, { id: 'other', name: 'Other client' }],
        workTypes: [
          { id: 'lime_weekly', name: 'Lime weekly payment' },
          { id: 'relay', name: 'Relay courier job' },
          { id: 'other_van', name: 'Other van work' },
        ],
        releaseToPersonal: true,
        weeklyRental: null, rentalDeductedByLime: true,
        expenseCategories: [
          ['van_rental', 'Van rental', 'allowable'], ['van_insurance', 'Van insurance', 'allowable'], ['fuel', 'Fuel', 'allowable'],
          ['road_charges', 'ULEZ / congestion / road charges', 'allowable'], ['parking', 'Parking', 'allowable'],
          ['repairs', 'Repairs and maintenance', 'allowable'], ['equipment', 'Equipment', 'capital'], ['cleaning', 'Cleaning', 'allowable'],
          ['van_phone', 'Phone and communications', 'mixed'], ['platform_fees', 'Platform fees', 'allowable'], ['van_other', 'Other operating costs', 'review'],
        ].map(([id, name, tax]) => ({ id, name, defaultTax: tax, archived: false })),
      },
      {
        id: 'atm', name: 'ATM', structure: 'sole_trader', archived: false,
        description: 'Trading business. Operated as a sole trader for tax; tracked as a separate management unit.',
        clients: [], workTypes: [
          { id: 'funded_payout', name: 'Funded account payout' },
          { id: 'live_realised', name: 'Realised live trading profit/loss' },
          { id: 'other_trading', name: 'Other trading business income' },
        ],
        releaseToPersonal: false,
        expenseCategories: [
          ['challenges', 'Trading challenges', 'review'], ['platforms', 'Trading platforms', 'allowable'], ['charting', 'Charting software', 'allowable'],
          ['backtesting', 'Backtesting software', 'allowable'], ['ai', 'AI subscriptions', 'review'], ['data', 'Data subscriptions', 'allowable'],
          ['atm_other', 'Other trading-related expenses', 'review'],
        ].map(([id, name, tax]) => ({ id, name, defaultTax: tax, archived: false })),
      },
    ],
    incomeSources: [
      { id: 'marston', name: 'Marston Holdings', type: 'paye', archived: false },
      { id: 'other', name: 'Other income', type: 'other', archived: false },
    ],
    personalCategories: [
      ['food_shop', 'Food shopping', 'food'], ['eating_out', 'Eating out', 'discretionary'], ['shopping', 'Personal shopping', 'discretionary'],
      ['entertainment', 'Entertainment', 'discretionary'], ['haircut', 'Haircuts', 'haircut'], ['hair', 'Hair maintenance', 'hair_retwist'],
      ['gym', 'Gym', 'gym'], ['spotify', 'Spotify', 'spotify'], ['travel', 'Travel to Marston', 'marston_travel'],
      ['mum', 'Payments to Mum', 'mum'], ['phone', 'Phone', 'phone'], ['debt_interest', 'Debt interest and charges', null], ['other_personal', 'Other personal purchases', null],
    ].map(([id, name, budgetCategoryId]) => ({ id, name, budgetCategoryId, archived: false })),
    budget: {
      groups: [
        { id: 'g_living', name: 'Living costs' }, { id: 'g_family', name: 'Family' }, { id: 'g_business', name: 'Business funding' },
        { id: 'g_saving', name: 'Savings' }, { id: 'g_invest', name: 'Investing' }, { id: 'g_flex', name: 'Flexible' },
      ],
      categories: [
        cat('marston_travel', 'Marston travel', 'g_living', 'commitment', 'essential', 31000),
        cat('food', 'Food', 'g_living', 'spending', 'essential', 30000),
        cat('mum', 'Payment to Mum', 'g_family', 'commitment', 'essential', 20000),
        cat('atm_funding', 'ATM trading business funding', 'g_business', 'internal_capital', 'atm_capital', 40000, { linkAccountId: 'acc_atm' }),
        cat('phone', 'Phone', 'g_living', 'commitment', 'essential', 5000),
        cat('discretionary', 'Discretionary spending', 'g_flex', 'spending', 'discretionary', 25000),
        cat('chase', 'Chase savings', 'g_saving', 'saving', 'cash_savings', 30000, { linkAccountId: 'acc_chase' }),
        cat('lloyds', 'Lloyds Monthly Saver', 'g_saving', 'saving', 'cash_savings', 25000, { linkAccountId: 'acc_lloyds' }),
        cat('natwest', 'NatWest Digital Regular Saver', 'g_saving', 'saving', 'cash_savings', 15000, { linkAccountId: 'acc_natwest' }),
        cat('hair_retwist', 'Hair retwist', 'g_living', 'spending', 'essential', 7000),
        cat('haircut', 'Haircut', 'g_living', 'spending', 'essential', 2500),
        cat('gym', 'Gym', 'g_living', 'commitment', 'essential', 4000),
        cat('spotify', 'Spotify', 'g_living', 'commitment', 'essential', 1000),
        cat('t212', 'Personal investment portfolio – Trading 212', 'g_invest', 'investment', 'investments', 64500, { linkAccountId: 'acc_t212' }),
      ],
    },
    // Order in which available money is applied. Business costs and tax are
    // taken off income before it reaches the budget.
    allocationPriority: ['business_costs', 'tax_reserve', 'essential', 'atm_capital', 'cash_savings', 'investments', 'discretionary'],
    tierLabels: {
      business_costs: 'Business operating costs and commitments', tax_reserve: 'Provisional tax reserve', essential: 'Essential personal expenditure',
      atm_capital: 'ATM capital funding', cash_savings: 'Cash savings', investments: 'Personal investments', discretionary: 'Discretionary spending',
    },
    surplusRule: {
      enabled: true,
      lines: [{ categoryId: 't212', pct: 80 }, { categoryId: 'mum', pct: 10 }, { categoryId: 'discretionary', pct: 10 }],
    },
    emergencyFund: { target: 500000 },
    savingsRule: {
      enabled: true, threshold: 500000, investmentCategoryId: 't212', status: 'watching', decidedAt: null,
      changes: [{ categoryId: 'chase', after: 15000 }, { categoryId: 'lloyds', after: 12500 }, { categoryId: 'natwest', after: 7500 }],
    },
    atm: {
      businessId: 'atm', operatorPayoutPct: 10, capitalThreshold: 10000000, livePct: 20,
      hwmUpdatesBeforeEligibility: true, entitlementMode: 'against_capital_first',
      openingCapitalIntroduced: 0, openingHWM: 0,
      entitlementTaxTreatment: 'Treated as drawings (not a deductible business expense). Management arrangement only: confirm the tax treatment with an accountant.',
    },
    taxRules: JSON.parse(JSON.stringify(DEFAULT_TAX_RULES)),
    tax: {
      currentYear: '2026/27', payeSettledAtSource: true, offsetTradingLosses: false, capitalPurchasesDeductible: true, payVoluntaryClass2: false,
      forecastOverrides: {}, // { '2026/27': { payeGross: pence, van: pence, ... } }
    },
    snapshots: { auto: true, graceDays: 3 },
    evidence: { offerSaveToPhotos: true },
    customFields: [], // { id, label, type: text|number|date|select, options:[], appliesTo:[kinds] }
    reportPresets: [],
    changeLog: [],
  };
}

export function emptyState() {
  return {
    meta: { setupComplete: false, openingDate: null, setupCompletedAt: null, demo: false, recentSearches: [] },
    config: defaultConfig(),
    txns: [],
    snapshots: [],
  };
}

// Bring a saved configuration up to date without touching anything the user has set.
export function migrateConfig(stored) {
  const d = defaultConfig();
  if (!stored) return d;
  const out = { ...d, ...JSON.parse(JSON.stringify(stored)) };
  for (const k of ['atm', 'tax', 'snapshots', 'surplusRule', 'savingsRule', 'emergencyFund', 'tierLabels']) out[k] = { ...d[k], ...(stored[k] || {}) };
  out.taxRules = { ...d.taxRules, ...(stored.taxRules || {}) };
  if ((stored.version || 1) < 2) {
    // v2: Debts section and an "interest and charges" spending category
    if (!out.nav.some((n) => n.id === 'debts')) {
      const i = out.nav.findIndex((n) => n.id === 'personal');
      out.nav.splice(i >= 0 ? i + 1 : out.nav.length, 0, { id: 'debts', label: 'Debts', visible: true, pinned: false });
    }
    if (!out.personalCategories.some((c) => c.id === 'debt_interest')) {
      const i = out.personalCategories.findIndex((c) => c.id === 'other_personal');
      out.personalCategories.splice(i >= 0 ? i : out.personalCategories.length, 0, { id: 'debt_interest', name: 'Debt interest and charges', budgetCategoryId: null, archived: false });
    }
    out.version = 2;
  }
  if ((out.version || 1) < 3) {
    // v3: Transactions list, pinned to the bottom bar (Income moves to More if the bar is full)
    if (!out.nav.some((n) => n.id === 'transactions')) {
      const i = out.nav.findIndex((n) => n.id === 'overview');
      out.nav.splice(i >= 0 ? i + 1 : 0, 0, { id: 'transactions', label: 'Transactions', visible: true, pinned: true });
      const pinned = out.nav.filter((n) => n.pinned && n.visible);
      if (pinned.length > 4) {
        const drop = out.nav.find((n) => n.id === 'income' && n.pinned) || pinned.filter((n) => !['overview', 'transactions', 'budget'].includes(n.id)).at(-1);
        if (drop) drop.pinned = false;
      }
    }
    if (!out.widgets.some((w) => w.id === 'recent')) {
      const i = out.widgets.findIndex((w) => w.id === 'budget');
      out.widgets.splice(i >= 0 ? i + 1 : 0, 0, { id: 'recent', label: 'Recent transactions', visible: true });
    }
    out.version = 3;
  }
  return out;
}
