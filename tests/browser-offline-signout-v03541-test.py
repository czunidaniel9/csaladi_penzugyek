'''Real Chromium secure context (routed synthetic origin) with real WebCrypto, IndexedDB and Web Locks; mocked secure API.
No external traffic. Signing out with unsynced offline drafts asks first, names the count and keeps the drafts.'''
import json,base64,time,mimetypes
from pathlib import Path
from playwright.sync_api import sync_playwright
from fixture_secure import ENTER_FIXTURE
root=Path(__file__).resolve().parents[1];pub=root/'public'
ORIGIN='https://finance-test.invalid'
U='11111111-1111-1111-1111-111111111111'; W='33333333-3333-3333-3333-333333333333'
enc=lambda x:base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
tok=enc({'alg':'test'})+'.'+enc({'sub':U,'exp':int(time.time())+600})+'.signature'
fixture=r'''
window.__saved=[];window.__confirms=[];window.__answer=false;window.confirm=m=>{__confirms.push(m);return __answer};
window.__state={version:1,people:[{id:'p',name:'Teszt'}],accounts:[{id:'a',name:'Számla',kind:'cash',owner:'p',opening:0}],transactions:[]};
window.fetch=async (url,opt)=>{const s=String(url),p=JSON.parse(opt?.body||'{}');let b;if(s.endsWith('/get-session'))b=null;else if(s.endsWith('/token'))b={token:TOKEN};else if(s.endsWith('/finance_list_spaces'))b=[{id:SPACE,name:'Otthon',mode:'solo',role:'owner'}];else if(s.endsWith('/finance_get_space'))b={name:'Otthon',mode:'solo',role:'owner',revision:window.__saved.length,state:window.__state};else if(s.endsWith('/finance_pending_invites'))b=[];else if(s.endsWith('/finance_mfa_signout'))b={ok:true};else if(s.endsWith('/sign-out'))b={ok:true};else if(s.endsWith('/finance_save_delta')){window.__saved.push(p);b=window.__saved.length;}else throw Error('Unexpected '+s);return new Response(JSON.stringify(b),{status:200});};
'''.replace('TOKEN',json.dumps(tok)).replace('SPACE',json.dumps(W))
seed=r'''async()=>{const k='finance-offline-drafts-v0333:'+session.user.id+':'+activeSpace,t=(id,amount)=>({id,type:'expense',date:'2026-12-01',name:'Piszkozat '+id,amount,status:'paid',fixed:false,category:'Bevásárlás',note:'',from:'a',to:null});
 await financeOfflineDevice.lock(async()=>{await financeOfflineDevice.write(k,{rows:[{t:t('d1',1200),attempted:false},{t:t('d2',800),attempted:false}],context:{name:'Otthon',fractional:false,accounts:[{id:'a',name:'Számla'}],categories:{income:['Egyéb bevétel'],variable:['Bevásárlás'],fixed:[]}}});await financeOfflineDevice.activate(k);});return k;}'''
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--proxy-server=http://127.0.0.1:1']);context=browser.new_context(viewport={'width':390,'height':844},service_workers='block');page=context.new_page();errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    def route(r):
        url=r.request.url
        if not url.startswith(ORIGIN+'/'):r.abort();return
        path=url[len(ORIGIN):].split('?')[0];f=pub/('index.html' if path=='/' else path[1:])
        if '..' in path or not f.is_file():r.fulfill(status=404,body='not found');return
        r.fulfill(status=200,body=f.read_bytes(),content_type=mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
    context.route('**/*',route)
    page.goto(ORIGIN+'/',wait_until='domcontentloaded');page.evaluate('()=>{'+fixture+'}');page.wait_for_timeout(100)
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    page.set_default_timeout(5000)
    assert page.evaluate('financeOfflineDevice.supported()'),'secure context with IndexedDB, WebCrypto and locks required'
    text=page.locator('#offlineDraftDialog p.muted').first.text_content()
    assert 'titkos' not in text.lower() and 'A szinkronizálásig itt maradnak, kilépés után is' in text and 'csak szinkronizálás után lépj ki' in text,text
    k=page.evaluate(seed)
    page.evaluate("$('logout').click()");page.wait_for_function('__confirms.length===1')
    m=page.evaluate('__confirms[0]')
    assert m.startswith('2 offline tétel még nincs szinkronizálva') and 'ezen a készüléken maradnak a szinkronizálásig' in m and 'előbb szinkronizálj' in m and 'titkos' not in m.lower(),m
    page.wait_for_timeout(200)
    assert page.evaluate('!!session && !!activeSpace && !localSignedOut()') and 'Nem léptél ki' in page.evaluate("document.body.innerText")
    print('PASS: sign-out with 2 unsynced drafts asks first, names the count and the shared-device risk; cancel keeps the session')
    page.evaluate("()=>{__answer=true;$('logout').click()}");page.wait_for_function('__confirms.length===2 && !session && !$("authPanel").hidden')
    rows=page.evaluate('async k=>(await financeOfflineDevice.read(k)).rows.map(r=>r.t.id)',k)
    assert rows==['d1','d2'] and page.evaluate('localSignedOut()'),rows
    assert not errors,errors
    print('PASS: confirmed sign-out keeps the 2 drafts on the device (as the text now says), no secrecy claim')
    browser.close()
