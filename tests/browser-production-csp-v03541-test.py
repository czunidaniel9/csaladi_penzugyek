'''Real Chromium, the real public/ files with the real public/_headers (production CSP), synthetic API. No network.'''
import base64, json, re, time
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
P = Path(__file__).resolve().parents[1] / 'public'
ORIGIN = 'https://penzugy.invalid'
U = '11111111-1111-4111-8111-111111111111'; SID = '55555555-5555-4555-8555-555555555555'; PROOF = 'a' * 64
W = '33333333-3333-4333-8333-333333333333'; V = '44444444-4444-4444-8444-444444444444'
day = lambda n=0: (date.today() + timedelta(days=n)).isoformat()
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.wav': 'audio/x-wav', '.json': 'application/json'}


def site_headers(path):
    out = {}; match = False
    for line in (P / '_headers').read_text(encoding='utf-8').splitlines():
        if not line.strip(): continue
        if not line[0].isspace(): match = re.fullmatch(re.escape(line.strip()).replace(r'\*', '.*'), path) is not None
        elif match: k, v = line.strip().split(':', 1); out[k] = v.strip()
    return out


def tx(i, kind, amount, cat, **o):
    return {'id': i, 'type': kind, 'amount': amount, 'date': day(), 'category': cat, 'name': cat, 'note': '', 'status': 'paid', 'fixed': False, 'from': None if kind == 'income' else 'a', 'to': 'a' if kind == 'income' else None, **o}


class Api:
    def __init__(self):
        state = lambda: {'version': 1, 'people': [{'id': 'p', 'name': 'Teszt'}], 'accounts': [{'id': 'a', 'name': 'Számla', 'kind': 'cash', 'owner': 'p', 'opening': 0}], 'transactions': [tx('t1', 'expense', 1000, 'Bevásárlás'), tx('t2', 'income', 5000, 'Főállás'), tx('t3', 'expense', 4806, 'Étterem', note='[Deviza: 12 EUR; 1 EUR = 400.5 Ft; átszámítva: 4806 Ft]'), tx('t4', 'expense', 70, 'Étterem', status='planned')]}
        self.spaces = {W: {'name': 'Otthon', 'mode': 'solo', 'role': 'owner', 'revision': 1, 'state': state()}, V: {'name': 'Nagyi', 'mode': 'solo', 'role': 'viewer', 'revision': 1, 'state': state()}}
        self.saves = []; self.fail = {}

    def secure(self, op, a):
        if op in self.fail:
            self.fail[op] -= 1
            if self.fail[op] <= 0: del self.fail[op]
            return 503, {'message': 'Teszt szerverhiba'}
        if op == 'list_spaces': return 200, [{'id': k, 'name': s['name'], 'mode': s['mode'], 'role': s['role']} for k, s in self.spaces.items()]
        if op == 'get_space': s = self.spaces[a['w']]; return 200, {**s, 'unchanged': True, 'state': None} if a['known_rev'] == s['revision'] else s
        if op == 'save_delta':
            s = self.spaces[a['w']]; assert s['role'] == 'owner' and a['rev'] == s['revision']; self.saves.append(a); s['revision'] += 1
            gone = {t['id'] for t in a['upserts']} | set(a['deletes'])
            s['state'] = {**(a['meta'] or s['state']), 'transactions': [t for t in s['state']['transactions'] if t['id'] not in gone] + a['upserts']}
            return 200, s['revision']
        if op == 'pending_invites': return 200, []
        raise AssertionError('Unexpected operation ' + op)

    def handle(self, url, body):
        if url.endswith('/get-session'): return 200, {'user': {'id': U, 'name': 'Teszt', 'email': 'teszt@example.invalid', 'emailVerified': True}, 'session': {'id': SID, 'token': 't' * 40}}
        if url.endswith('/token'):
            enc = lambda x: base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
            return 200, {'token': enc({'alg': 'test'}) + '.' + enc({'sub': U, 'exp': int(time.time()) + 900}) + '.signature'}
        if url.endswith('/finance_release_status'): return 200, '0.35.22-minor'
        a = body['args']; exp = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 3600))
        if body['op'] == 'mfa_status': return 200, {'enabled': True, 'authorized': a.get('proof') == PROOF, 'expires_at': exp, 'rememberSupported': False}
        if body['op'] == 'mfa_verify': return 200, {'ok': True, 'proof': PROOF, 'expires_at': exp, 'recovery_codes': []}
        assert body['op'] == 'secure' and a['proof'] == PROOF; return self.secure(a['op'], a.get('args') or {})


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])

    def start(theme='light', login=True, **prefs):
        api = Api(); log = []
        ctx = browser.new_context(service_workers='block', viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, locale='hu-HU')
        ctx.add_init_script("window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI));if(!localStorage.getItem('finance-ui-v016'))localStorage.setItem('finance-ui-v016'," + json.dumps(json.dumps({'theme': theme, **prefs})) + ");")
        page = ctx.new_page(); page.set_default_timeout(5000); page.on('pageerror', lambda e: log.append(str(e))); page.on('dialog', lambda d: d.accept())

        def route(r):
            u = urlsplit(r.request.url)
            if u.netloc == 'penzugy.invalid':
                f = P / ('index.html' if u.path == '/' else u.path[1:])
                if not f.is_file(): log.append('404 ' + u.path); return r.fulfill(status=404, headers=site_headers(u.path))
                return r.fulfill(status=200, body=f.read_bytes(), headers={**site_headers(u.path), 'Content-Type': TYPES.get(f.suffix, 'application/octet-stream')})
            if not u.netloc.endswith('.neon.tech'): log.append('external ' + r.request.url); return r.abort()
            code, b = api.handle(u.path, json.loads(r.request.post_data or '{}'))
            return r.fulfill(status=code, body=json.dumps(b), headers={'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true', 'Content-Type': 'application/json'})
        ctx.route('**/*', route); page.goto(ORIGIN + '/'); page.locator('#mfaCode').wait_for()
        if login: page.fill('#mfaCode', '123456'); page.click('#mfaSubmit'); ready(page)
        return ctx, page, api, log

    def wait(page, expr, message=''):
        # The production CSP forbids eval, therefore wait_for_function is not usable here.
        end = time.time() + 6
        while time.time() < end:
            if page.evaluate(expr): return
            page.wait_for_timeout(40)
        raise AssertionError('Timeout: ' + (message or expr))
    ready = lambda page: wait(page, "!!activeSpace&&!busy&&!dirty&&!$('appMain').hidden")

    def done(ctx, page, log, expected=()):
        assert page.evaluate('window.__csp') == [], page.evaluate('window.__csp')
        assert [x for x in log if x not in expected] == [], log; ctx.close()

    def add(page, amount='777'):
        page.click('#fullAddChooser'); page.click('#modernCategoryGrid [data-category="Bevásárlás"]')
        for k in amount: page.click(f'[data-entry-key="{k}"]')
        page.click('#txForm .actions.right .primary')

    # 1. A forced close (repeated Escape / Android Back) must not strand the user on an empty page.
    ctx, page, api, log = start(login=False)
    for _ in range(4): page.keyboard.press('Escape'); page.wait_for_timeout(50)
    page.locator('#mfaCode').wait_for(state='visible',timeout=3000); page.locator('#mfaExit').wait_for(state='visible',timeout=3000)
    page.fill('#mfaCode', '123456'); page.click('#mfaSubmit'); ready(page); assert not page.evaluate("$('mfaDialog').open")
    # 2. The budget shortcut is usable after the first load, which renders while the page is busy.
    assert page.locator('.budget-summary button').is_enabled(); page.click('.budget-summary button'); assert page.evaluate('view') == 'planning'
    # 3. An invalid custom period keeps its own date fields reachable on the home screen.
    page.click('#appMain .tabs [data-view=overview]'); page.click('#modernPeriod'); page.select_option('#periodMode', 'custom'); page.fill('#startDate', day(40)); page.locator('#startDate').dispatch_event('change')
    assert 'érvényes' in page.inner_text('#content') and page.locator('#endDate').is_visible()
    page.fill('#endDate', day(50)); page.locator('#endDate').dispatch_event('change'); assert page.locator('#v033Summary').is_visible(); done(ctx, page, log)

    # 4. Undo never reverts a different, earlier operation after an existing entry was deleted.
    ctx, page, api, log = start(); add(page); ready(page); new = page.evaluate('data.transactions.at(-1).id')
    undo = page.locator('#financeAssistantDialog button', has_text='visszavonása')
    page.click('#financeAssistantOpen'); assert undo.count() == 1; page.keyboard.press('Escape')
    page.click('.modern-row[data-tx-id=t1]'); page.click('#modernTxDetail footer button:nth-child(2)'); wait(page, "!data.transactions.some(t=>t.id==='t1')"); ready(page)
    page.click('#financeAssistantOpen'); assert undo.count() == 0; page.keyboard.press('Escape'); assert page.evaluate('id=>data.transactions.some(t=>t.id===id)', new); done(ctx, page, log)

    # 5. A failed save is visible from any scroll position; a discarded entry is really discarded, even if reloading fails.
    ctx, page, api, log = start(); page.evaluate('scrollTo(0,1e6)'); api.fail = {'save_delta': 1, 'get_space': 1}; add(page); wait(page, 'dirty&&!busy')
    assert page.evaluate("(r=>r.top>=0&&r.bottom<=innerHeight)($('cloudNotice').getBoundingClientRect())")
    page.click('#discardSave'); wait(page, '!dirty&&!busy'); assert not page.evaluate('data.transactions.some(t=>t.amount===777)')
    add(page, '55'); ready(page); assert [[t['amount'] for t in s['upserts']] for s in api.saves] == [[55]]
    # 6. A server error is readable inside the open dialog, and it is gone when the dialog is opened again.
    api.fail = {'create_space': 1}; page.click('#appMain .tabs [data-view=settings]'); page.click('#createSpace'); page.fill('#createName', 'Új'); page.click('#createForm .primary')
    page.locator('#createDialog [role=alert]', has_text='Teszt szerverhiba').wait_for(); page.keyboard.press('Escape'); page.click('#createSpace'); assert page.locator('#createDialog [role=alert]').count() == 0; page.keyboard.press('Escape'); done(ctx, page, log)

    # 7. A viewer cannot change even the local copy of the ledger.
    ctx, page, api, log = start(); page.click('#appMain .tabs [data-view=settings]'); page.select_option('#spacePicker', V); wait(page, "role==='viewer'&&!busy"); page.click('#appMain .tabs [data-view=transactions]')
    for q in ['', 'bev']:
        page.fill('#v033Search', q); assert page.locator('#txList [data-act]').count() and page.locator('#txList [data-act=edit]:enabled,#txList [data-act=pay]:enabled,#txList [data-act=delete]:enabled').count() == 0
    done(ctx, page, log)

    # 8. Hidden amounts: generated notes are masked too, the entry calculator stays usable, stored data is unchanged.
    ctx, page, api, log = start(privacy=True); page.click('.modern-row[data-tx-id=t3]'); assert '4806' not in page.inner_text('#modernTxDetail') and 'Deviza' in page.inner_text('#modernTxDetail'); page.keyboard.press('Escape')
    page.evaluate("view='transactions';render()"); assert '4806' not in page.inner_text('#txList') and '400.5' not in page.inner_text('#txList'); assert page.evaluate("data.transactions.find(t=>t.id==='t3').note").endswith('4806 Ft]')
    page.click('#fullAddChooser'); page.click('#modernCategoryGrid [data-category="Bevásárlás"]')
    for k in '12+3': page.click(f'[data-entry-key="{k}"]')
    assert '15 Ft' in page.inner_text('#calcResult'); done(ctx, page, log)

    # 9. The three main figures are readable in both themes with every selectable accent colour.
    ratio = """()=>{const P=c=>c.match(/[\\d.]+/g).map(Number),L=c=>{const f=x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2])};return Math.min(...[...document.querySelectorAll('.modern-overview-card .modern-eyebrow,.modern-metrics span,.modern-metrics strong')].map(e=>{let b;for(let x=e;x;x=x.parentElement){b=P(getComputedStyle(x).backgroundColor);if(b.length<4||b[3]>.9)break;}const p=L(P(getComputedStyle(e).color)),q=L(b);return (Math.max(p,q)+.05)/(Math.min(p,q)+.05);}))}"""
    for theme in ['light', 'dark']:
        ctx, page, api, log = start(theme)
        for c in page.evaluate('financeFeedback.presets'):
            page.evaluate("c=>{localStorage.setItem('finance-feedback-v03534',JSON.stringify({color:c}))}", c); page.reload(); ready(page); assert page.evaluate(ratio) >= 3, (theme, c, page.evaluate(ratio))
        done(ctx, page, log)
    browser.close()
print('PASS: production CSP without violations; MFA cannot be lost; undo, discard, failed save, dialog errors, viewer rights, hidden notes, period filter, theme contrast')
