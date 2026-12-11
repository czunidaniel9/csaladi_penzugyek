"""Native Chromium storage on a synthetic HTTPS origin, routed locally (no network)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
P=Path(__file__).resolve().parents[1]
origin='https://finance-qa.invalid'
assets={'/money.js':(P/'public/money-v03522.js','application/javascript'),'/':(P/'tests/native-storage-qa.html','text/html'),'/qa.js':(P/'tests/native-storage-qa.js','application/javascript'),'/trusted-device.js':(P/'public/trusted-device-v027.js','application/javascript'),'/offline-device.js':(P/'public/offline-device-v0333.js','application/javascript')}
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    context=browser.new_context(service_workers='block')
    def route(r):
        from urllib.parse import urlparse
        u=urlparse(r.request.url)
        asset=assets.get(u.path) if u.scheme=='https' and u.netloc=='finance-qa.invalid' else None
        if asset:r.fulfill(status=200,content_type=asset[1],body=asset[0].read_bytes())
        else:r.abort()
    context.route('**/*',route)
    page=context.new_page();page.goto(origin+'/',wait_until='domcontentloaded',timeout=10000)
    assert page.evaluate('isSecureContext && !!crypto.subtle && !!indexedDB && !!navigator.locks')
    page.locator('#start').click();page.wait_for_function("document.querySelector('#result').textContent.includes('SIKERES:') || document.querySelector('#result').textContent.includes('HIBA:')",timeout=22000)
    result=page.locator('#result').inner_text();assert 'SIKERES: 5/5' in result,result
    print(result)
    page.add_script_tag(url=origin+'/offline-device.js')
    result=page.evaluate('''async()=>{const p=financeOfflineDevice,k='finance-offline-drafts-v0333:qa-user:qa-space',payload={rows:[{t:{id:'qa-row',type:'expense',amount:1234},attempted:false}],context:{name:'QA',accounts:[],categories:{}}};await p.lock(async()=>{await p.write(k,payload);await p.activate(k);});return {active:await p.active(),amount:(await p.read(k)).rows[0].t.amount};}''')
    assert result=={'active':'finance-offline-drafts-v0333:qa-user:qa-space','amount':1234},result
    page.reload(wait_until='domcontentloaded');page.add_script_tag(url=origin+'/offline-device.js')
    assert page.evaluate('''async()=>{const k=await financeOfflineDevice.active();return (await financeOfflineDevice.read(k)).rows[0].t.amount===1234;}''')
    page.evaluate('''async()=>{localStorage.setItem('finance-explicit-signout-v027','1');await financeOfflineDevice.clear();}''')
    assert page.evaluate('''async()=>await financeOfflineDevice.active()===null&&(await financeOfflineDevice.read('finance-offline-drafts-v0333:qa-user:qa-space')).rows.length===1''')
    print('PASS: native IndexedDB, WebCrypto and Web Locks; reload, signout, draft retention (synthetic origin; not physical iPhone or real server)')
    browser.close()
