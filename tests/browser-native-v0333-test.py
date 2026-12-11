'''Real Chromium secure-context WebCrypto + IndexedDB + Web Locks, synthetic origin/API.
All HTTP requests are intercepted and served from this test directory. No external traffic.
This test does not verify a service worker or physical phone.
'''
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, mimetypes
root=Path(__file__).resolve().parents[1]; pub=root/'public'; fixture=root/'tests/daily-fixture'
ORIGIN='https://finance-test.invalid'
html=(pub/'index.html').read_text().replace('<script src="/daily-v0332.js"></script>','<script src="/qa-fixture.js"></script><script src="/daily-v0332.js"></script>').replace('</body>','<script src="/qa-test.js"></script></body>')
assets={'/qa-fixture.js':fixture/'fixture.js','/qa-test.js':fixture/'test.js'}
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']); context=browser.new_context(viewport={'width':390,'height':844},service_workers='block');page=context.new_page();errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    def route(r):
        url=r.request.url
        if not url.startswith(ORIGIN+'/'):r.abort();return
        path=url[len(ORIGIN):].split('?')[0]
        if path=='/':r.fulfill(status=200,body=html,content_type='text/html; charset=utf-8');return
        f=assets.get(path) or pub/path[1:]
        if not f.is_file() or '..' in path:r.fulfill(status=404,body='not found');return
        r.fulfill(status=200,body=f.read_bytes(),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
    context.route('**/*',route)
    page.goto(ORIGIN+'/',wait_until='domcontentloaded');print('native context',page.evaluate('({secure:isSecureContext,crypto:!!crypto.subtle,idb:!!indexedDB,locks:!!navigator.locks})'),flush=True)
    result=page.evaluate('runDailyQA()');print(json.dumps(result,ensure_ascii=False),flush=True);assert result['ok'],result;assert set(result['checks'])=={'favorite_order','compact_daily_entry','amount_and_voice_format','monthly_summary','system_theme','encrypted_offline_drafts','reconnect_sync','lost_response_no_duplicate','password_free_reopen','conflict_preserved','read_only_gate'};assert not errors,errors
    print('PASS: native secure-context browser encryption + IndexedDB + locks, 11 UI checks',flush=True)
    browser.close()
