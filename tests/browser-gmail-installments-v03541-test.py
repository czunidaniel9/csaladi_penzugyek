'''Real Chromium, inline test document and fully mocked secure API and Gmail. No network or production data.
A second installment of one invoice must be offered for review (own ledger id); the same payment must never be bookable twice.'''
import json,base64,time,re
from pathlib import Path
from playwright.sync_api import sync_playwright
from fixture_secure import ENTER_FIXTURE
P=Path(__file__).resolve().parents[1]/'public'
U='11111111-1111-1111-1111-111111111111'; W='33333333-3333-3333-3333-333333333333'
enc=lambda x:base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
tok=enc({'alg':'test'})+'.'+enc({'sub':U,'exp':int(time.time())+600})+'.signature'
fixture=r'''
window.__saved=[];window.__confirms=[];window.confirm=m=>{__confirms.push(m);return true};
const d=localDate();window.__state={version:1,people:[{id:'p',name:'Teszt'}],accounts:[{id:'a',name:'Számla',kind:'cash',owner:'p',opening:0}],transactions:[{id:'t1',type:'expense',amount:1000,date:d,category:'Bevásárlás',from:'a',to:null,status:'paid',name:'Bevásárlás',fixed:false,note:''}]};
window.fetch=async (url,opt)=>{const s=String(url),p=JSON.parse(opt?.body||'{}');let b;if(s.endsWith('/get-session'))b=null;else if(s.endsWith('/token'))b={token:TOKEN};else if(s.endsWith('/finance_list_spaces'))b=[{id:SPACE,name:'Otthon',mode:'solo',role:'owner'}];else if(s.endsWith('/finance_get_space'))b={name:'Otthon',mode:'solo',role:'owner',revision:window.__saved.length,state:window.__state};else if(s.endsWith('/finance_pending_invites'))b=[];else if(s.endsWith('/finance_save_delta')){window.__saved.push(p);window.__state={...window.__state,...p.meta,transactions:[...window.__state.transactions.filter(t=>!p.deletes.includes(t.id)&&!p.upserts.some(x=>x.id===t.id)),...p.upserts]};b=window.__saved.length;}else throw Error('Unexpected '+s);return new Response(JSON.stringify(b),{status:200});};
'''.replace('TOKEN',json.dumps(tok)).replace('SPACE',json.dumps(W))
mails=r'''const head='Részletfizetési értesítő\nSzállító: Bútorház Kft.\nSzámlaszám: BH-2026-0042\nBruttó végösszeg: 90 000 Ft\n';
window.__mails={A:head+'Kifizetett összeg: 30 000 Ft\nFizetés dátuma: 2026.11.05.\nHátralék: 60 000 Ft',B:head+'Kifizetett összeg: 60 000 Ft\nFizetés dátuma: 2026.12.05.\nHátralék: 30 000 Ft'};window.__inbox=[];
window.__gmailMock=async(path)=>{const enc=s=>btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_');if(path==='profile')return {emailAddress:'test@example.invalid'};if(path==='messages')return {messages:__inbox.map(id=>({id}))};const id=decodeURIComponent(path.split('/')[1]);return {id,payload:{headers:[{name:'Subject',value:'Részletfizetés – számla'},{name:'From',value:'Bútorház <szamla@butorhaz.example>'}],mimeType:'text/plain',body:{data:enc(__mails[id[0]])}}};};window.__mockMailGrant();'''
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--proxy-server=http://127.0.0.1:1']); page=browser.new_context(service_workers='block',viewport={'width':390,'height':844}).new_page(); errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    html=(P/'index.html').read_text();html=re.sub(r'<script src="/([^"/]+)"></script>',lambda m:'<script>'+ (P/m[1]).read_text().replace('</script','<\\/script')+'</script>',html)
    html=html.replace('<script>', '<script>const prefStorage=new Map();Object.defineProperty(window,"localStorage",{value:{getItem:k=>prefStorage.get(k)||null,setItem:(k,v)=>prefStorage.set(k,String(v)),removeItem:k=>prefStorage.delete(k)}});</script><script>',1)
    html=html.replace('function paint(){syncOwner();', 'window.__mockMailGrant=()=>{localStorage.setItem(storageKey(session.user.id),"fixture-grant")};window.__scan=()=>scan(false);function paint(){syncOwner();',1)
    html=html.replace("async function google(path,params={}){", "async function google(path,params={}){if(window.__gmailMock)return window.__gmailMock(path,params);")
    html=html.replace("hash=async x=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))))", "hash=async x=>{let h=2166136261;for(const c of x)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16).padStart(8,'0').repeat(8)}")
    page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');page.evaluate('()=>{'+fixture+'}');page.wait_for_timeout(100)
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    page.set_default_timeout(5000);page.evaluate('()=>{'+mails+'}')
    def scan(inbox):
        page.evaluate('ids=>{__inbox=ids}',inbox);page.locator('#gmailOpen').evaluate('e=>e.click()');page.evaluate('__scan()');page.wait_for_function('!document.querySelector("#gmailScan").disabled')
        return page.evaluate("[...document.querySelectorAll('#gmailRows section')].map(s=>({text:s.innerText,own:[...s.querySelectorAll('button')].find(b=>b.textContent==='Saját')?.disabled}))")
    def book(index,amount):
        page.locator('#gmailRows section').nth(index).get_by_role('button',name='Saját',exact=True).click()
        assert page.locator('#txAmount').input_value().replace(' ','')==amount,page.locator('#txAmount').input_value()
        n=page.evaluate('__saved.length');page.evaluate("()=>{document.querySelector('#txFrom').value='a';document.querySelector('#txForm').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}))}")
        page.wait_for_function('n=>!busy && !dirty && __saved.length===n+1',arg=n);return page.evaluate('__saved.at(-1).upserts[0]')
    rows=scan(['A1','B1'])
    assert len(rows)==2 and all(r['own'] is False for r in rows),rows
    assert '2026-11-05' in rows[0]['text'] and '2026-12-05' in rows[1]['text'] and 'több, eltérő fizetési értesítő' in rows[0]['text']
    first=book(0,'60000')
    print('PASS: two installments of one invoice in one scan are two review rows')
    rows=scan(['A1','B1'])
    assert len(rows)==1 and rows[0]['own'] is False and '2026-12-05' in rows[0]['text'] and 'eltérő összegű vagy dátumú fizetést' in rows[0]['text'],rows
    second=book(0,'30000')
    assert second['id']!=first['id'] and page.evaluate("__confirms.some(m=>m.includes('Külön tételként rögzíted'))")
    assert page.evaluate("data.transactions.filter(t=>t.id!=='t1').length")==2
    print('PASS: second installment offered after the first was booked, booked under its own id after explicit confirmation')
    assert scan(['A1','B1'])==[]
    rows=scan(['A1','B1','A2','B2'])
    assert len(rows)==2 and all(r['own'] is True and 'már szerepel a naplóban' in r['text'] for r in rows),rows
    page.evaluate("()=>localStorage.removeItem('finance-gmail-decisions-v03511:'+session.user.id+':'+activeSpace)")
    rows=scan(['A1','B1'])
    assert len(rows)==2 and all(r['own'] is True and 'már szerepel a naplóban' in r['text'] for r in rows),rows
    assert page.evaluate('__saved.length')==2 and page.evaluate("data.transactions.filter(t=>t.id!=='t1').length")==2
    assert not errors,errors
    print('PASS: the same mail, copies of the same payment and a device without local decisions cannot book a payment twice')
    browser.close()
