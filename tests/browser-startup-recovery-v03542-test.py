'''v0.35.42: startup screen, MFA layout, oversized server backup warning, owner recovery of an unreadable space. Real CSP, synthetic API, no network.'''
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
        self.saves = []; self.fail = {}; self.backups = {}; self.restored = []; self.remember = False; self.slow = 0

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
        if op == 'backup_list': return 200, self.backups.get(a['w'], [])
        if op == 'backup_restore':
            self.restored.append(a); nid = '66666666-6666-4666-8666-666666666666'; self.spaces[nid] = {'name': 'Visszaállított', 'mode': 'solo', 'role': 'owner', 'revision': 1, 'state': json.loads(json.dumps(self.spaces[W]['state']))}; return 200, nid
        raise AssertionError('Unexpected operation ' + op)

    def handle(self, url, body):
        if url.endswith('/get-session'):
            time.sleep(self.slow)
            return 200, {'user': {'id': U, 'name': 'Teszt', 'email': 'teszt@example.invalid', 'emailVerified': True}, 'session': {'id': SID, 'token': 't' * 40}}
        if url.endswith('/token'):
            enc = lambda x: base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
            return 200, {'token': enc({'alg': 'test'}) + '.' + enc({'sub': U, 'exp': int(time.time()) + 900}) + '.signature'}
        if url.endswith('/finance_release_status'): return 200, '0.35.22-minor'
        a = body['args']; exp = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 3600))
        if body['op'] == 'mfa_status': return 200, {'enabled': True, 'authorized': a.get('proof') == PROOF, 'expires_at': exp, 'rememberSupported': self.remember}
        if body['op'] == 'mfa_verify': return 200, {'ok': True, 'proof': PROOF, 'expires_at': exp, 'recovery_codes': []}
        assert body['op'] == 'secure' and a['proof'] == PROOF; return self.secure(a['op'], a.get('args') or {})


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])

    def start(theme='light', login=True, setup=None, **prefs):
        api = Api(); log = []
        if setup: setup(api)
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

    X = '77777777-7777-4777-8777-777777777777'
    # 1 Startup screen: branded, today's approved thought, never a blank page; then straight to MFA.
    ctx, page, api, log = start(login=False, setup=lambda a: setattr(a, 'slow', 0))
    ctx.close()
    api = Api(); api.slow = 1.2; log = []
    ctx = browser.new_context(service_workers='block', viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, locale='hu-HU'); page = ctx.new_page(); page.on('pageerror', lambda e: log.append(str(e)))
    def route2(r):
        u = urlsplit(r.request.url)
        if u.netloc == 'penzugy.invalid':
            f = P / ('index.html' if u.path == '/' else u.path[1:]); return r.fulfill(status=200, body=f.read_bytes(), headers={**site_headers(u.path), 'Content-Type': TYPES.get(f.suffix, 'application/octet-stream')})
        if not u.netloc.endswith('.neon.tech'): return r.abort()
        code, b = api.handle(u.path, json.loads(r.request.post_data or '{}')); return r.fulfill(status=code, body=json.dumps(b), headers={'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true', 'Content-Type': 'application/json'})
    ctx.route('**/*', route2); page.goto(ORIGIN + '/', wait_until='domcontentloaded')
    wait(page, "!$('sessionLoading').hidden&&$('startupThought').textContent.length>10", 'startup screen with thought')
    s = page.evaluate("(()=>{const l=document.querySelector('.startup-logo').getBoundingClientRect(),b=getComputedStyle(document.body).backgroundColor;return {thought:$('startupThought').textContent,today:financeModern.dailyThought(),logo:l.width,full:$('sessionLoading').getBoundingClientRect().height,auth:$('authPanel').hidden}})()")
    assert s['thought'] == s['today'] and s['logo'] >= 60 and s['full'] >= 800 and s['auth'], s
    page.locator('#mfaCode').wait_for(); assert log == [], log; ctx.close()
    # 2 MFA on a phone: code field, trusted-device choice and button never overlap.
    ctx, page, api, log = start(login=False, setup=lambda a: setattr(a, 'remember', True))
    wait(page, "!$('mfaRememberWrap').hidden", 'trusted device choice')
    r = page.evaluate("['mfaCode','mfaRememberWrap','mfaSubmit'].map(i=>{const b=$(i).getBoundingClientRect();return [b.left,b.top,b.right,b.bottom]})")
    dlg = page.evaluate("(()=>{const b=$('mfaDialog').getBoundingClientRect();return [b.left,b.right]})()")
    for i in range(3):
        assert r[i][0] >= dlg[0] - 1 and r[i][2] <= dlg[1] + 1, (r, dlg)
        for j in range(i + 1, 3): assert r[i][3] <= r[j][1] + 1, ('overlap', r)
    done(ctx, page, log)
    # 3 The owner sees on the main screen that today's automatic server backup was skipped.
    ctx, page, api, log = start(setup=lambda a: a.backups.update({W: [{'day': day(-1), 'status': 'ready', 'revision': 1}, {'day': day(0), 'status': 'too_large', 'revision': 2}]}))
    wait(page, "$('cloudNotice').textContent.includes('szervermentés kimaradt')", 'oversized backup notice')
    # 3b The monthly summary follows the period on screen (no separate monthly sheet).
    page.evaluate("view='analysis';render()"); wait(page, "!!document.querySelector('.v0332-monthly input[type=month]')", 'monthly summary')
    assert page.evaluate("document.querySelector('.v0332-monthly input[type=month]').value===period().end.slice(0,7)"), 'monthly summary month'; done(ctx, page, log)
    # 4 Unreadable space: the healthy one opens, the owner can download the raw data or restore a backup into a new space.
    def broken(a):
        a.spaces = {X: {'name': 'Hibás', 'mode': 'solo', 'role': 'owner', 'revision': 1, 'state': {'version': 1, 'people': [{'id': 'p', 'name': 7}], 'accounts': [], 'transactions': []}}, **a.spaces}
        a.backups[X] = [{'day': day(-1), 'status': 'ready', 'revision': 1}, {'day': day(-2), 'status': 'too_large', 'revision': 1}]
    ctx, page, api, log = start(setup=broken)
    wait(page, "!!$('spaceRecovery')&&$('spaceRecovery').querySelectorAll('button').length===3", 'recovery panel')
    assert page.evaluate("activeSpace") == W and 'Hibás' in page.evaluate("$('cloudNotice').textContent")
    with page.expect_download() as dl: page.click("#spaceRecovery button:has-text('Nyers adatok')")
    raw = json.loads(Path(dl.value.path()).read_text(encoding='utf-8')); assert raw['id'] == X and raw['state']['people'][0]['name'] == 7, raw
    page.click("#spaceRecovery button:has-text('Szervermentés visszaállítása')"); wait(page, "activeSpace==='66666666-6666-4666-8666-666666666666'&&!$('spaceRecovery')", 'restored copy opened')
    assert api.restored == [{'w': X, 'day': day(-1)}], api.restored
    assert api.spaces[X]['state']['people'][0]['name'] == 7, 'original untouched'; done(ctx, page, log)
    # 5 Charts: Hungarian day labels in day and line mode, value and day labels on the line.
    ctx, page, api, log = start(); page.evaluate("view='analysis';render()")
    page.locator('button:has-text("Napok")').first.click(); txt = page.evaluate("[...document.querySelectorAll('.v23-ring~p')].map(x=>x.textContent).join('|')")
    assert txt and not re.search(r'\d{4}-\d{2}-\d{2}', txt) and re.search(r'[a-zá]+\. \d+\.', txt), txt
    page.locator('button:has-text("Vonal")').first.click(); labels = page.evaluate("[...document.querySelectorAll('svg[aria-label=\"Napi pénzforgalom\"] text')].map(x=>x.textContent)")
    assert len(labels) >= 2 and all(not re.search(r'\d{4}-\d{2}-\d{2}', x) for x in labels), labels
    # 6 Swiping on a chart card switches the mode both ways and never navigates the browser back.
    page.locator('button:has-text("Kategória")').first.click(); page.evaluate("document.querySelector('.v23-chart-card').scrollIntoView({block:'start'})"); page.wait_for_timeout(200)
    box = page.evaluate("(()=>{const r=document.querySelector('.v23-chart-card').getBoundingClientRect();return [r.left,r.top]})()"); cdp = ctx.new_cdp_session(page); y = box[1] + 170
    pressed = lambda: page.evaluate("[...document.querySelector('.v23-chart-card').querySelectorAll('button[aria-pressed=\"true\"]')].map(x=>x.textContent).join()")
    def swipe(x0, x1):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y}]})
        for k in range(1, 6): cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x0 + (x1 - x0) * k / 5, 'y': y}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); page.wait_for_timeout(300); return pressed()
    seen = [swipe(330, 60), swipe(330, 60), swipe(60, 330), swipe(60, 330)]
    assert seen == ['Napok', 'Vonal', 'Napok', 'Kategória'] and page.url.startswith(ORIGIN), (seen, page.url); done(ctx, page, log)
    browser.close()
print('PASS: chart swipe both ways without back navigation; charts with Hungarian dates; startup screen with daily thought, MFA layout on phones, oversized backup notice, owner recovery of an unreadable space')
