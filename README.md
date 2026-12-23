# Finance control centre

A mobile-first web app (installable PWA) for personal finances, the monthly budget, separate self-employed businesses (Van and ATM), provisional UK tax, savings, investments and historical comparisons. Amounts are in GBP.

- **No build step and no server.** It's plain HTML, CSS and ES modules, so it runs on GitHub Pages as it is.
- **Your data stays on your device.** It's saved automatically in the browser's IndexedDB, including receipt photos and PDFs. Nothing is sent anywhere. Use **Settings → Your data → Full backup** regularly.
- **The financial logic is tested first.** `src/engine/` is pure JavaScript with no DOM, and 91 unit tests cover it. The interface only reads from it.

## Put it on GitHub Pages

1. Create a **private or public** repository and push this folder to the `main` branch.
2. In the repository go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Push to `main`. The *Test and deploy* workflow runs the engine tests and then a browser smoke test, and it deploys **only if both pass**.
4. Open the Pages URL on your phone and add it to your home screen ("Add to Home Screen" on iPhone, "Install app" on Android).

> GitHub Pages sites are publicly reachable even from a private repo (unless your plan offers private Pages). That's fine here: the site contains only code. Your records live in your phone's browser storage. To stop casual access on a shared device, set a passcode in Settings.

## Run it locally

```bash
npm test                         # engine unit tests (Node 20+)
python3 -m http.server 8080      # then open http://localhost:8080
# optional browser test (needs: pip install playwright && python -m playwright install chromium)
python3 test/e2e/smoke.py http://localhost:8080/
```

If you add or remove a file under `src/`, run `node scripts/build-sw.mjs` so that offline mode caches it. A test fails if you forget. Bump `VERSION` in `sw.js` when you release, so installed copies update.

## Structure

```
index.html                 app shell (header search, side/bottom navigation)
src/engine/                calculation logic – no UI, fully unit-tested
  util.js                  pence-integer money, dates, UK tax years, quarters
  defaults.js              starting configuration (budget, accounts, businesses, 2025/26 + 2026/27 tax rules)
  ledger.js                records, audit trail, validation, balances, personal money available
  budget.js                monthly budget (spending limit per line), budget moves, carry-forward
  business.js              per-business P&L, weekly/monthly series, ATM ledger, high-water mark
  tax.js                   combined Income Tax, Class 4/Class 2, PAYE credit, forecast, reserve
  savings.js               savings accounts, emergency fund, £5,000 threshold proposal
  investments.js           investment deposits vs value vs net gain/loss, per period
  transactions.js          one list of all records: money in/out rule, filters, totals
  debts.js                 debts owed, repayments, interest, payoff estimates, missed-payment flags
  snapshots.js             period/position figures, snapshots, restatements, comparisons
  search.js                global search index (records, evidence, structure, snapshots, reports)
  exporter.js              CSV (formula-injection safe), JSON backup/restore
src/app/                   UI: storage (IndexedDB), forms, views, Editor Mode, demo data
test/                      node:test unit tests by build stage + browser smoke test
sw.js, manifest.webmanifest  offline/PWA support
```

## How the money logic works

- **One ledger.** Every figure is derived from the list of records, never stored, so editing or backdating any record recalculates the budget, business profit, tax, savings, comparisons and restatements.
- **Money is held as integer pence.** Floating-point drift isn't possible.
- **The budget is a spending limit per line.** Each line shows what you've spent (or, for savings, investment and ATM lines, paid in) against its budget for the month, and whether you're within it or over. Spending counts the moment you record it. Paying more than planned into a savings line shows as "more than planned", not as an overspend. An optional setting rolls anything unspent into next month.
- **Extra income rule (80/10/10).** If the personal income received in a month (net pay, business income after cost and tax set-asides, other personal income) is more than that month's budget, the extra is added to the budget for that month: 80% Trading 212, 10% Payment to Mum, 10% Discretionary by default. It recalculates as income arrives or is reversed, can be edited or switched off in Settings, and next month starts from the normal budget.
- **Move budget** lowers one line and raises another for one month only, so the monthly total and future months stay the same. It's a record you can edit or reverse.
- **Target changes are dated.** A new target applies from a chosen month, so past months, and snapshots, keep their original targets. Removing a category archives it from a month and keeps its history.
- **Debts** (credit cards, loans, overdrafts, BNPL, car finance, money owed to family) are personal accounts with a negative balance. You add a debt with what you owe on a date. A repayment is a transfer, so it isn't spending. Card purchases count as spending once, when made. Interest and charges are spending in "Debt interest and charges". "Update balance" sets the amount owed from a statement. Payoff dates and interest are estimates from the APR and monthly payment. A debt with records is archived rather than deleted, so its history is kept.
- **Transactions** lists every record newest first, grouped by day, with money in (green), money out (red) and neutral moves (transfers, opening balances, budget moves) that aren't counted either way. Filter by period, type, account or text, with in/out/net totals and a CSV export.
- **Investments (Trading 212)** keep *deposited* (starting value + deposits − withdrawals) separate from *value* (your latest valuation) and *net gain/loss* (value − deposited). Dividends paid into the account count as gain. Gain is shown since start, for this month, for this tax year and per valuation, plus all-time if you enter what you'd deposited before the start date. Gains are never income.
- **Opening balances are checkpoints.** A record dated before an account's opening balance still counts for spending, the budget, profit and tax, but doesn't change that account's balance, because the opening figure already includes it.
- **Transfers** between your own accounts are never income or spending. A transfer to a savings, Trading 212 or ATM account counts against its linked budget line.
- **ATM.** The £400 a month is a transfer to an ATM account: it counts against the budget's internal-capital line and the internal capital ledger, never as personal spending or an ATM expense. ATM costs paid from a personal account count as capital introduced.
- **Tax.** Van and ATM P&Ls stay separate. Their *taxable* profits (allowable expenses only; mixed use at its business %; "requires review" excluded) are combined with PAYE gross pay before tax is worked out, so income moves through the bands correctly. Class 4 is charged on combined profits. Marston (PAYE) pay is treated as fully taxed at source: the estimate is the *extra* tax that business and other income add on top of salary, so PAYE alone or a business loss never creates a reserve. Year-to-date figures from the latest payslip are used as the year's PAYE totals when given. (A setting switches to reconciling against PAYE tax recorded on payslips, for a wrong tax code.) Class 1 NI is shown separately and is never set against Class 4. Tax rules are data in Settings → Tax rules, so a new year is added without code changes.

## Interpretations to confirm

These are the decisions the spec left open. Each one can be changed in Settings.

1. **ATM entitlements "tracked against the internal capital balance".** Interpreted as: each entitlement first reduces (repays) the capital you've put into ATM. Once that balance reaches zero, further entitlements become "payable to you". You can switch to "payable immediately".
2. **High-water mark before £100k.** By default the HWM keeps rising with realised profits even before the threshold is reached, so only profit above the previous peak ever counts. This can be switched off.
3. **Trading losses.** A loss in one business is *not* set against the other's profit unless you turn that on (a loss-relief claim is needed in practice).
4. **Capital purchases** are deducted in full (cash basis) by default. ATM challenge fees, AI subscriptions and "other" costs start as *requires review*.
5. **"Reserve more now"** uses the higher of (a) the tax on income to date, as if the year ended today, and (b) the full-year forecast's share for the time elapsed. The forecast projects your figures to date across the year unless you enter your own full-year figures.
6. **Quarters** are calendar quarters (Jan–Mar and so on). Automatic snapshots are taken a few days after each period ends (3 by default, editable), the next time you open the app, and only for periods ending after setup.
7. **Personal net worth** = personal cash, savings, investments and tax reserve, less debts. It excludes business cash and ATM capital. A separate "combined management total" adds business cash.

All tax figures are **provisional estimates**, not HMRC calculations. 2026/27 England rates are pre-loaded: Personal Allowance £12,570; bands at 20/40/45%; Class 4 at 6% between £12,570 and £50,270 and 2% above; Class 2 treated as paid above £7,105, voluntary rate £3.65 a week. Check them against GOV.UK each April.

## Testing coverage (spec checklist)

| # | Requirement | Where |
|---|---|---|
| 1–2 | Budget total and progress update when categories change | `test/stage2-tracking.test.js`, browser test |
| 3 | Personal spending separate from business expenses | stage2 |
| 4 | Weekly Lime payments feed Van revenue and profit | stage2 |
| 5 | Backdating and editing, with audit trail | stage1, browser test |
| 6 | Receipts stay attached to the right expense | stage4, browser test |
| 7 | Van and ATM accounts independent | stage2 |
| 8 | Combined sole-trader profits feed tax | stage3 |
| 9 | PAYE tax reduces the additional Income Tax | stage3 |
| 10 | Net pay used for budgeting without double taxation | stage2 |
| 11 | Budget funds progressively | stage2 |
| 12 | Transfers are not income | stage1, repo test |
| 13 | £5,000 threshold change only after confirmation | stage2 |
| 14 | 80/10/10 surplus rule | stage2 |
| 15 | ATM capital not double-counted | stage2 |
| 16–17 | Snapshots, comparisons, flagged restatements | stage4 |
| 18 | Search finds current, historical and archived records | stage1, browser test |
| 19–20 | Editor changes don't corrupt history or calculations | stage4, browser test |

## Receipts and evidence

Tap a receipt to open it in the in-app viewer: images full screen (tap to zoom) and PDFs rendered page by page. PDF.js ships with the app in `vendor/pdfjs` (Apache-2.0), so PDFs open offline. **Share / Save** opens the iPhone Share menu.

iPhone doesn't let web apps save to Photos by themselves. After you add a new photo, the app offers **Save to Photos**, which opens the Share menu: one tap on **Save Image**. You can switch the offer off in Settings → Your data → Receipt photos. For fully automatic copies, take receipts with the Camera app and choose them from your library.

## Optional receipt reading (OCR)

"Read details from receipt photo" loads tesseract.js from jsDelivr the first time it's used (about 10 MB, needs internet). It runs on the device and always asks you to confirm the supplier, date and amount before using them.
