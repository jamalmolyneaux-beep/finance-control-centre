"""Browser smoke test: python3 test/e2e/smoke.py [base_url]
Runs the real UI in a phone-sized headless Chrome and fails on any page error."""
import sys, re, os
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8080/'
SHOTS = os.environ.get('SHOTS', '/tmp/shots')
errors = []
PAGE = {}

def write_pdf(path, text):
    """A minimal one-page PDF, written by hand so the test needs no extra libraries."""
    content = f'BT /F1 24 Tf 60 760 Td ({text}) Tj ET'.encode()
    objs = [b'<</Type/Catalog/Pages 2 0 R>>', b'<</Type/Pages/Kids[3 0 R]/Count 1>>',
            b'<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
            b'<</Length ' + str(len(content)).encode() + b'>>stream\n' + content + b'\nendstream', b'<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']
    out = bytearray(b'%PDF-1.4\n'); offsets = []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out)); out += f'{i} 0 obj'.encode() + o + b'endobj\n'
    x = len(out)
    out += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n'.encode() + b''.join(f'{o:010d} 00000 n \n'.encode() for o in offsets)
    out += f'trailer<</Size {len(objs) + 1}/Root 1 0 R>>\nstartxref\n{x}\n%%EOF\n'.encode()
    open(path, 'wb').write(out)

def submit(pg, button):
    """Click a form's save button and wait until that form has closed (the save has finished).
    Before saving, confirm every field the test typed still holds its value; re-type and log if not."""
    form = button.locator('xpath=ancestor::form')
    for el in form.locator('input[data-type=money], input[type=date], input[name=name], input[name=merchant], input[name=supplier]').all():
        want = el.get_attribute('data-test-value')
        if want is not None and el.input_value() != want:
            print(f'NOTE: re-typed {el.get_attribute("name")} (was {el.input_value()!r})'); el.fill(want)
    handle = form.element_handle()
    button.click()
    try:
        pg.wait_for_function('el => !el.isConnected', arg=handle, timeout=15000)
    except Exception:
        print('FORM DID NOT CLOSE. Errors shown:', pg.locator('.sheet .errs').all_inner_texts())
        raise
    pg.wait_for_timeout(150)

def tracked_fill(locator, value):
    locator.fill(value)
    try:
        locator.evaluate('(el, v) => el.setAttribute("data-test-value", v)', locator.input_value())
    except Exception:
        pass

def run():
    with sync_playwright() as p:
        exe = os.environ.get('CHROME'); b = p.chromium.launch(**({'executable_path': exe} if exe else {}), args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = ctx.new_page()
        PAGE['pg'] = pg
        try:
            pg.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
            pg.on('console', lambda m: errors.append(f'console: {m.text}') if m.type == 'error' and 'fonts.g' not in m.text and 'ERR_TUNNEL' not in m.text and 'ERR_NAME' not in m.text else None)
            pg.goto(BASE + '#/overview'); pg.wait_for_selector('text=Enter opening position')
            pg.screenshot(path=f'{SHOTS}/01-welcome.png')

            # Opening position
            pg.click('text=Enter opening position'); pg.wait_for_selector('form[data-form=setup]')
            pg.fill('[name=openingDate]', '2026-11-01')
            pg.fill('[name="acc.acc_current"]', '1500')
            pg.fill('[name="acc.acc_chase"]', '2000')
            pg.fill('[name="acc.acc_t212"]', '4100.50')
            pg.fill('[name="acc.acc_tax"]', '300')
            pg.fill('[name="tax.payeGross"]', '17500')
            pg.fill('[name="tax.payeTax"]', '986')
            pg.fill('[name="biz.van.revenueToDate"]', '9000')
            pg.fill('[name="biz.van.expensesToDate"]', '3000')
            pg.click('text=Save opening position'); pg.wait_for_selector('h1:has-text("Overview")')
            pg.wait_for_timeout(300)

            # Marston pay via quick add
            pg.click('#fab'); pg.click('.quick >> text=Marston pay')
            f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-11-28'); tracked_fill(f.locator('[name=amount]'), '1912.40')
            tracked_fill(f.locator('[name=payeGross]'), '2450'); f.locator('[name=payeTax]').fill('280.50'); f.locator('[name=payeNI]').fill('117.60')
            f.locator('button[type=submit]').click()
            pg.wait_for_selector('.sheet-wrap', state='detached'); pg.wait_for_timeout(300)
            assert pg.locator('text=Fund your budget?').count() == 0, 'no funding prompt any more'

            # Lime weekly payment with suggested tax set-aside
            pg.click('#fab'); pg.click('.quick >> text=Lime weekly payment')
            f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-04'); f.locator('[name=weekEnding]').fill('2026-11-30'); tracked_fill(f.locator('[name=amount]'), '512.75')
            tracked_fill(f.locator('[name=vanRental]'), '250'); f.locator('[name=vanRental]').dispatch_event('input')
            assert 'Lime earnings £762.75 − van rental £250.00 = £512.75 paid to you' in f.locator('.lime-sum').inner_text().replace('\n', ' '), 'Lime summary shows rental deduction'
            f.locator('[name=costSetAside]').fill('60')
            f.locator('[data-suggest]').click(); pg.wait_for_timeout(200)
            sug = f.locator('[name=taxSetAside]').input_value()
            assert float(sug) > 0, 'tax set-aside suggestion should be positive'
            f.locator('button[type=submit]').click(); pg.wait_for_selector('.sheet-wrap', state='detached'); pg.wait_for_timeout(300)
            pg.goto(BASE + '#/biz/van'); pg.wait_for_timeout(400)
            if 'Lime payments' not in pg.inner_text('main'):
                pg.locator('[data-k=bizPeriod][data-v=ty], button:has-text("Tax year")').first.click(); pg.wait_for_timeout(300)
            txt = pg.inner_text('main')
            assert 'Lime payments' in txt and '£762.75' in txt and '£250.00' in txt and '£512.75' in txt and 'Taken by Lime' in txt, 'Van page shows Lime earnings, rental and paid'
            pg.screenshot(path=f'{SHOTS}/02b-van-lime.png', full_page=True)

            # Business expense with a receipt image
            pg.goto(BASE + '#/bizexp'); pg.wait_for_selector('h1:has-text("Business Expenses")')
            pg.click('[data-act=new][data-type=biz_expense]')
            f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-05'); tracked_fill(f.locator('[name=amount]'), '62.40'); tracked_fill(f.locator('[name=supplier]'), 'Shell')
            f.locator('[name=categoryId]').select_option('fuel')
            f.locator('[name=__files]').set_input_files(os.path.join(os.path.dirname(__file__), '..', '..', 'icons', 'icon-192.png'))
            f.locator('button[type=submit]').click()
            pg.wait_for_selector('.sheet h2:has-text("Keep a copy in Photos")'); assert 'Save Image' in pg.locator('.sheet').last.inner_text()
            assert pg.locator('.sheet [data-yes]:has-text("Save to Photos")').count() == 1
            pg.click('.sheet [data-no]'); pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000)
            # Evidence opens in the in-app viewer (images) and PDFs render or explain
            pg.fill('#q', 'Shell'); pg.wait_for_selector('[data-act=search-open]'); pg.wait_for_timeout(500)
            pg.locator('[data-act=search-open]').first.click(); pg.wait_for_selector('text=Audit trail')
            pg.locator('.sheet button.btn[data-view="0"]').click(); pg.wait_for_selector('.viewer img')
            assert pg.locator('.viewer-t').inner_text() == 'icon-192.png'
            assert pg.locator('.viewer [data-share]').count() == 1
            pg.screenshot(path=f'{SHOTS}/13-viewer.png')
            pg.click('.viewer [data-x]'); pg.wait_for_selector('.viewer', state='detached')
            pdf = os.path.join(SHOTS, 'invoice.pdf')
            write_pdf(pdf, 'INVOICE  Van insurance  820.00')
            pg.locator('.sheet [data-addfile]').set_input_files(pdf)
            pg.wait_for_selector('.sheet h2:has-text("Record")'); pg.wait_for_timeout(500)
            assert pg.locator('.sheet h2:has-text("Keep a copy in Photos")').count() == 0, 'no Photos offer for a PDF'
            pg.locator('.sheet button.btn[data-view="1"]').click(); pg.wait_for_selector('.viewer')
            pg.wait_for_function("document.querySelector('.viewer canvas.pdf-page') || /can't be shown/.test(document.querySelector('.viewer-b').innerText)", timeout=30000)
            assert pg.locator('.viewer canvas.pdf-page').count() >= 1, 'PDF rendered inside the app: ' + pg.inner_text('.viewer-b')
            assert pg.locator('.viewer-n').inner_text() == '2 of 2'
            pg.click('.viewer [data-prev]'); pg.wait_for_selector('.viewer img')
            pg.click('.viewer [data-x]'); pg.locator('.sheet [data-close]').last.click(); pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000)
            pg.goto(BASE + '#/bizexp'); pg.wait_for_selector('h1:has-text("Business Expenses")')
            # expense without evidence -> flagged
            pg.click('[data-act=new][data-type=biz_expense]')
            f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-06'); tracked_fill(f.locator('[name=amount]'), '12'); f.locator('[name=categoryId]').select_option('parking')
            submit(pg, f.locator('button[type=submit]'))
            assert pg.locator('text=No evidence').count() >= 1

            # Personal expense
            pg.click('#fab'); pg.click('.quick >> text=Personal expense')
            f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-06'); tracked_fill(f.locator('[name=amount]'), '42.50'); tracked_fill(f.locator('[name=merchant]'), 'Tesco')
            f.locator('[name=categoryId]').select_option('food_shop')
            assert f.locator('[name=budgetCategoryId]').input_value() == 'food'
            f.locator('button[type=submit]').click()
            pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000); pg.wait_for_timeout(300)
            pg.goto(BASE + '#/personal'); pg.wait_for_selector('h1:has-text("Personal Finances")')
            pg.fill('.picker input', '2026-12'); pg.dispatch_event('.picker input', 'change'); pg.wait_for_timeout(300)
            assert 'Tesco' in pg.inner_text('main'), 'personal expense saved'

            # Transfer to ATM (internal capital)
            pg.click('#fab'); pg.click('.quick >> text=Transfer / saving')
            f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-01'); tracked_fill(f.locator('[name=amount]'), '400')
            f.locator('[name=toAccountId]').select_option('acc_atm'); pg.wait_for_timeout(100)
            submit(pg, pg.locator('.sheet form').last.locator('button[type=submit]'))

            # Budget page checks
            pg.goto(BASE + '#/budget'); pg.wait_for_selector('.hero')
            pg.fill('.picker input', '2026-12'); pg.dispatch_event('.picker input', 'change'); pg.wait_for_timeout(200)
            txt = pg.inner_text('main')
            assert '£3,000.00' in txt, 'budget total should be £3,000'
            pg.screenshot(path=f'{SHOTS}/03-budget.png', full_page=True)

            # Edit a category target via Editor Mode: +£100 food
            pg.goto(BASE + '#/settings/budget'); pg.wait_for_selector('text=Current monthly total')
            pg.locator('[data-ed=cat][data-op=edit][data-i="1"]').click()
            f = pg.locator('.sheet form').last; tracked_fill(f.locator('[name=amount]'), '400'); f.locator('button.primary').click()
            pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000)
            pg.wait_for_selector('main >> text=£3,100.00', timeout=10000)  # budget total updates to £3,100

            # Search
            pg.fill('#q', 'Lime'); pg.wait_for_timeout(600)
            assert 'Lime weekly payment' in pg.inner_text('main')
            pg.fill('#q', 'December 2026'); pg.wait_for_timeout(600)
            pg.screenshot(path=f'{SHOTS}/04-search.png')
            pg.fill('#q', 'icon-192'); pg.wait_for_timeout(600)
            assert 'Evidence file' in pg.inner_text('main')

            # Record detail: edit with audit note
            pg.fill('#q', 'Tesco'); pg.wait_for_timeout(600)
            pg.click('[data-act=search-open]'); pg.wait_for_selector('text=Audit trail')
            pg.click('[data-edit]'); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=amount]'), '44.10'); f.locator('[name=__note]').fill('Receipt total corrected'); f.locator('button[type=submit]').click()
            pg.wait_for_selector('.sheet-wrap', state='detached'); pg.wait_for_timeout(300)
            pg.fill('#q', ''); pg.fill('#q', 'Tesco'); pg.wait_for_selector('[data-act=search-open]'); pg.wait_for_timeout(600)
            pg.locator('[data-act=search-open]').first.click(); pg.wait_for_selector('text=Receipt total corrected')
            pg.click('[data-close]')

            # Debts: add, repay, interest, statement update, edit, delete
            pg.goto(BASE + '#/debts'); pg.wait_for_selector('h1:has-text("Debts")')
            pg.click('main [data-act=debt-add] >> nth=0')
            f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=name]'), 'Barclaycard'); tracked_fill(f.locator('[name=owed]'), '1200'); tracked_fill(f.locator('[name=asOf]'), '2026-12-01'); f.locator('[name=rate]').fill('24')
            f.locator('[name=payment]').fill('100'); f.locator('[name=paymentDay]').fill('5'); f.locator('[name=limit]').fill('3000')
            submit(pg, f.locator('button.primary'))
            assert '£1,200.00' in pg.inner_text('main'), 'debt owed shown'
            pg.click('[data-act=debt-pay]'); f = pg.locator('.sheet form').last
            assert f.locator('[name=amount]').input_value() == '100.00', 'repayment pre-filled with monthly payment'
            tracked_fill(f.locator('[name=date]'), '2026-12-05'); submit(pg, f.locator('button[type=submit]'))
            assert '£1,100.00' in pg.inner_text('main'), 'repayment reduces owed'
            pg.click('[data-act=debt-charge]'); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-06'); tracked_fill(f.locator('[name=amount]'), '22.50'); submit(pg, f.locator('button[type=submit]'))
            assert '£1,122.50' in pg.inner_text('main'), 'interest increases owed'
            pg.click('[data-act=debt-balance]'); pg.wait_for_selector('.sheet form [name=owed]'); pg.wait_for_timeout(400); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-07'); tracked_fill(f.locator('[name=owed]'), '1150'); submit(pg, f.locator('button[type=submit]'))
            assert '£1,150.00' in pg.inner_text('main'), 'statement balance sets owed'
            pg.screenshot(path=f'{SHOTS}/08-debts.png', full_page=True)
            pg.click('[data-act=debt-edit]'); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=name]'), 'Barclaycard Platinum'); submit(pg, f.locator('button.primary'))
            assert 'Barclaycard Platinum' in pg.inner_text('main')
            # a debt with no activity can be deleted; one with activity is archived instead
            pg.click('main [data-act=debt-add] >> nth=0'); pg.wait_for_selector('.sheet form [name=owed]'); pg.wait_for_timeout(400); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=name]'), 'Test loan'); pg.wait_for_timeout(200); tracked_fill(f.locator('[name=owed]'), '500'); pg.wait_for_timeout(200)
            if f.locator('[name=owed]').input_value() != '500.00' and f.locator('[name=owed]').input_value() != '500': tracked_fill(f.locator('[name=owed]'), '500')
            submit(pg, f.locator('button.primary'))
            pg.locator('section.debt', has_text='Test loan').locator('[data-act=debt-edit]').dispatch_event('click'); pg.wait_for_timeout(300)
            pg.locator('.sheet [data-danger]').last.click(); pg.wait_for_timeout(200)
            pg.locator('.sheet [data-yes]').last.click(); pg.wait_for_timeout(500)
            assert 'Test loan' not in pg.inner_text('main'), 'unused debt deleted'
            pg.goto(BASE + '#/personal'); pg.wait_for_timeout(300)
            assert 'Barclaycard Platinum' in pg.inner_text('main') and '£1,150.00' in pg.inner_text('main')
            # interest record found by search, editable and reversible
            pg.fill('#q', 'Interest / charge'); pg.wait_for_timeout(600)
            pg.click('[data-act=search-open] >> nth=0'); pg.wait_for_selector('text=Reverse (keep on record)')
            pg.click('[data-reverse]'); f = pg.locator('.sheet form').last; f.locator('[name=v]').fill('Charge refunded'); submit(pg, f.locator('button.primary'))
            pg.locator('.sheet [data-close]').last.click() if pg.locator('.sheet').count() else None
            pg.goto(BASE + '#/debts'); pg.wait_for_timeout(300)
            assert '£1,150.00' in pg.inner_text('main'), 'later statement balance still governs'
            # Reported case: update the balance, then a £50 repayment on the same day
            pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000)
            pg.click('[data-act=debt-balance]'); pg.wait_for_selector('.sheet form [name=owed]'); pg.wait_for_timeout(400); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-10'); tracked_fill(f.locator('[name=owed]'), '1100'); submit(pg, f.locator('button[type=submit]'))
            assert '£1,100.00' in pg.locator('section.debt').first.inner_text(), 'balance update on 10 Dec: ' + pg.locator('section.debt').first.inner_text()[:300]
            pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000)
            pg.click('[data-act=debt-pay]'); pg.wait_for_selector('.sheet form [name=amount]'); pg.wait_for_timeout(400); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-10'); tracked_fill(f.locator('[name=amount]'), '50'); submit(pg, f.locator('button[type=submit]'))
            pg.wait_for_timeout(300)
            assert '£1,050.00' in pg.locator('section.debt').first.inner_text(), 'same-day repayment after a balance update counts: ' + pg.locator('section.debt').first.inner_text()[:400]
            # Update the balance, then repay with the default (today's) date: the repayment must come off
            pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000)
            pg.click('[data-act=debt-balance]'); pg.wait_for_selector('.sheet form [name=owed]'); pg.wait_for_timeout(400); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=owed]'), '526.85'); submit(pg, f.locator('button[type=submit]'))
            assert '£526.85' in pg.locator('section.debt').first.inner_text(), 'balance update today'
            pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000)
            pg.click('[data-act=debt-pay]'); pg.wait_for_selector('.sheet form [name=amount]'); pg.wait_for_timeout(400); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=amount]'), '50'); submit(pg, f.locator('button[type=submit]'))
            assert '£476.85' in pg.locator('section.debt').first.inner_text(), 'repayment after a balance update comes off it'
            assert 'since then −£50.00' in pg.locator('section.debt').first.inner_text(), 'card shows the change since the balance entered'
            pg.screenshot(path=f'{SHOTS}/08b-debt-card.png', full_page=True)

            # Spending moves the budget by itself; overspending can be covered by moving money
            pg.goto(BASE + '#/budget'); pg.wait_for_selector('.hero')
            pg.fill('.picker input', '2027-01'); pg.dispatch_event('.picker input', 'change'); pg.wait_for_timeout(200)
            pg.click('#fab'); pg.click('.quick >> text=Personal expense')
            f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2027-01-03'); tracked_fill(f.locator('[name=amount]'), '410'); tracked_fill(f.locator('[name=merchant]'), 'Costco')
            f.locator('[name=categoryId]').select_option('food_shop'); f.locator('button[type=submit]').click()
            pg.wait_for_selector('.sheet h2:has-text("Over budget")'); assert '£10.00 over budget' in pg.locator('.sheet', has_text='over budget for').last.inner_text()
            pg.click('[data-mv]'); f = pg.locator('.sheet form.move').last
            assert f.locator('[name=to]').input_value() == 'food' and f.locator('[name=amount]').input_value() == '10.00'
            f.locator('[name=from]').select_option('discretionary'); pg.wait_for_timeout(150)
            pg.locator('.sheet form.move').last.locator('button.primary').click(); pg.wait_for_timeout(400)
            food = pg.locator('.brow-item', has_text='Food').first.inner_text()
            assert 'Over by' not in food and 'All used' in food and 'Spent £410.00 of £410.00' in food, food
            main = pg.inner_text('main')
            assert 'Fund budget' not in main and 'funded' not in main.lower(), 'no funding language on the budget'
            disc = pg.locator('.brow-item', has_text='Discretionary').first.inner_text()
            assert '£240.00 left' in disc, disc
            assert '£3,100.00' in pg.inner_text('.hero'), 'monthly total unchanged by the move (Food was raised to £400 earlier)'
            pg.screenshot(path=f'{SHOTS}/09-budget-move.png', full_page=True)

            # Extra income above the budget is shared out 80/10/10 into the budget
            pg.click('#fab'); pg.click('.quick >> text=Marston pay')
            f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2027-02-26'); tracked_fill(f.locator('[name=amount]'), '3600')
            f.locator('button[type=submit]').click(); pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000)
            pg.goto(BASE + '#/budget'); pg.wait_for_selector('.hero')
            pg.fill('.picker input', '2027-02'); pg.dispatch_event('.picker input', 'change'); pg.wait_for_timeout(300)
            main = pg.inner_text('main')
            assert '£500.00 more than your £3,100.00 budget' in main, 'Food was raised to £400 earlier, so the budget is £3,100'
            assert '+£400.00' in main and '+£50.00' in main
            t212 = pg.locator('.brow-item', has_text='Trading 212').first.inner_text()
            assert 'Includes £400.00 from extra income' in t212 and 'of £1,045.00' in t212, t212
            pg.screenshot(path=f'{SHOTS}/10-extra-income.png', full_page=True)

            # One list of every transaction, filterable, tap to open
            pg.goto(BASE + '#/transactions'); pg.wait_for_selector('h1:has-text("Transactions")')
            pg.click('[data-name=txPeriod][data-v=all]'); pg.wait_for_timeout(300)
            main = pg.inner_text('main')
            assert 'Tesco' in main and 'Shell' in main and 'Marston Holdings pay' in main and 'Money in' in main, 'all kinds listed'
            assert pg.locator('nav.bottom >> text=Transactions').count() == 1, 'pinned in the bottom bar'
            pg.fill('.tx-q', 'tesco'); pg.wait_for_timeout(700)
            assert pg.locator('ul.txns li').count() == 1 and pg.evaluate('document.activeElement.className') == 'tx-q', 'filters as you type, keeps focus'
            pg.locator('ul.txns li button').first.click(); pg.wait_for_selector('text=Audit trail'); pg.locator('.sheet [data-close]').last.click()
            pg.fill('.tx-q', ''); pg.wait_for_timeout(700)
            pg.click('[data-act=tx-type][data-v=out]'); pg.wait_for_timeout(300)
            assert 'Marston Holdings pay' not in pg.inner_text('main') and 'Tesco' in pg.inner_text('main'), 'money out only'
            pg.screenshot(path=f'{SHOTS}/11-transactions.png', full_page=True)
            pg.click('[data-act=tx-type][data-v=all]'); pg.wait_for_timeout(200)

            # Trading 212: deposits kept separate from net gain/loss (opening value £4,100.50 from setup)
            pg.goto(BASE + '#/savings'); pg.wait_for_selector('section.inv')
            card = pg.locator('section.inv', has_text='Trading 212').first
            card.locator('[data-act=inv-deposit]').click(); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-02'); tracked_fill(f.locator('[name=amount]'), '645'); f.locator('button[type=submit]').click()
            pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000)
            pg.locator('section.inv', has_text='Trading 212').first.locator('[data-act=inv-value]').click(); f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-15'); tracked_fill(f.locator('[name=amount]'), '4900'); f.locator('button[type=submit]').click()
            pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000); pg.wait_for_timeout(300)
            inv = pg.locator('section.inv', has_text='Trading 212').first.inner_text()
            assert 'Deposited\n£4,745.50' in inv and 'Current value\n£4,900.00' in inv and 'Net gain\n+£154.50' in inv, inv
            pg.locator('section.inv', has_text='Trading 212').first.screenshot(path=f'{SHOTS}/12-t212.png')

            # A year-to-date gross typed in the period box is caught and moved
            pg.click('#fab'); pg.click('.quick >> text=Marston pay')
            f = pg.locator('.sheet form').last
            tracked_fill(f.locator('[name=date]'), '2026-12-19'); tracked_fill(f.locator('[name=amount]'), '1912.40'); tracked_fill(f.locator('[name=payeGross]'), '22050')
            f.locator('button[type=submit]').click()
            pg.wait_for_selector('.sheet >> text=your gross pay so far this tax year'); pg.click('.sheet [data-yes]')
            pg.wait_for_selector('.sheet-wrap', state='detached', timeout=10000)
            pg.goto(BASE + '#/tax'); pg.wait_for_selector('h1:has-text("Tax")')
            t = pg.inner_text('main')
            assert 'year-to-date figures from your payslip of 19 Dec 2026' in t and 'taxed before you\'re paid' in t, t[:600]
            assert 'Less tax on Marston pay alone' in t

            # Visit every section
            for v in ['overview', 'transactions', 'budget', 'personal', 'debts', 'income', 'businesses', 'biz/van', 'bizexp', 'tax', 'savings', 'atm', 'reports', 'settings', 'settings/budget', 'settings/accounts', 'settings/businesses', 'settings/tax', 'settings/atm', 'settings/data', 'settings/nav', 'settings/fields', 'settings/log', 'setup', 'search']:
                pg.goto(BASE + '#/' + v); pg.wait_for_timeout(250)
                assert 'Something went wrong' not in pg.inner_text('main'), v
            pg.goto(BASE + '#/tax'); pg.wait_for_timeout(200)
            t = pg.inner_text('main'); assert 'Provisional estimates only' in t
            pg.screenshot(path=f'{SHOTS}/05-tax.png', full_page=True)
            for tab in ['compare', 'snapshots', 'timeline', 'reports']:
                pg.goto(BASE + '#/reports'); pg.click(f'[data-name=reportsTab][data-v={tab}]'); pg.wait_for_timeout(250)
                assert 'Something went wrong' not in pg.inner_text('main'), tab
            pg.click('[data-name=reportsTab][data-v=snapshots]'); pg.wait_for_timeout(200)
            pg.click('[data-act=snap-manual]'); f = pg.locator('.sheet form').last; f.locator('[name=v]').fill('Test snapshot'); submit(pg, f.locator('button.primary'))
            pg.goto(BASE + '#/reports'); pg.click('[data-name=reportsTab][data-v=snapshots]'); pg.wait_for_timeout(200)
            assert 'Test snapshot' in pg.inner_text('main')

            # Persistence: reload and confirm records remain
            pg.reload(); pg.wait_for_timeout(800); pg.goto(BASE + '#/bizexp'); pg.wait_for_timeout(300)
            assert 'Shell' in pg.inner_text('main'), 'records persist after reload'
            pg.screenshot(path=f'{SHOTS}/06-bizexp.png')

            # Demo environment is separate
            pg.goto(BASE + '#/settings/data'); pg.click('text=Open demonstration environment'); pg.wait_for_timeout(2500)
            assert pg.is_visible('#demo-banner')
            for v in ['overview', 'budget', 'personal', 'income', 'businesses', 'biz/van', 'bizexp', 'tax', 'savings', 'atm', 'reports']:
                pg.goto(BASE + '#/' + v); pg.wait_for_timeout(350)
                assert 'Something went wrong' not in pg.inner_text('main'), 'demo ' + v
                pg.screenshot(path=f'{SHOTS}/demo-{v.replace("/", "-")}.png', full_page=True)
            pg.goto(BASE + '#/reports'); pg.click('[data-name=reportsTab][data-v=timeline]'); pg.wait_for_timeout(300); pg.screenshot(path=f'{SHOTS}/demo-timeline.png', full_page=True)
            pg.goto(BASE + '#/overview'); pg.click('[data-name=overview][data-v=holistic]'); pg.wait_for_timeout(300); pg.screenshot(path=f'{SHOTS}/demo-holistic.png', full_page=True)
            pg.goto(BASE + '#/settings/data'); pg.click('text=Back to my real records'); pg.wait_for_timeout(1500)
            assert not pg.is_visible('#demo-banner')
            pg.goto(BASE + '#/bizexp'); pg.wait_for_timeout(300)
            assert 'Northgate' not in pg.inner_text('main'), 'demo data must not appear in real records'

            # Desktop layout
            pg.set_viewport_size({'width': 1280, 'height': 900}); pg.goto(BASE + '#/overview'); pg.wait_for_timeout(300)
            pg.screenshot(path=f'{SHOTS}/07-desktop.png')
        except Exception:
            try:
                pg.screenshot(path=f'{SHOTS}/FAILURE.png', full_page=True)
                print('--- main at failure ---\n' + pg.inner_text('main')[:1500])
                print('--- open sheets ---\n' + '\n'.join(pg.locator('.sheet').all_inner_texts())[:2000])
                print('--- page errors ---\n' + '\n'.join(errors))
            except Exception as e:
                print('could not capture failure state', e)
            raise
        b.close()

run()
if errors:
    print('\n'.join(errors)); sys.exit(1)
print('E2E OK')
