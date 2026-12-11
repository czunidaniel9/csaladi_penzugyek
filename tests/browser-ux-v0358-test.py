'''Real Chromium, inline test document and fully mocked secure Neon API. No network or production data.'''
import json,base64,time
from pathlib import Path
from playwright.sync_api import sync_playwright
from fixture_secure import ENTER_FIXTURE
P=Path(__file__).resolve().parents[1]/'public'
U='11111111-1111-1111-1111-111111111111'; W='33333333-3333-3333-3333-333333333333'; W2='44444444-4444-4444-4444-444444444444'
enc=lambda x:base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
tok=enc({'alg':'test'})+'.'+enc({'sub':U,'exp':int(time.time())+600})+'.signature'
fixture=r'''
window.__calls=[];window.__saved=[];window.__fail=false;window.__dupe=false;window.confirm=()=>true;
const tx=(id,type,amount,date,category,from,to,status='paid')=>({id,type,amount,date,category,from,to,status,name:category||'Átvezetés',fixed:false,note:''});
const d=localDate();window.__state={version:1,people:[{id:'p',name:'Teszt'}],accounts:[{id:'a',name:'Számla',kind:'cash',owner:'p',opening:0},{id:'b',name:'Másik',kind:'cash',owner:'p',opening:0}],transactions:[tx('t1','expense',1000,d,'Bevásárlás','a',null),tx('t2','income',5000,d,'Főállás',null,'a'),tx('t3','transfer',9000,d,'Átvezetés','a','b'),tx('t4','expense',12000,d,'Bevásárlás','a',null,'planned'),tx('t5','expense',77,'2024-01-01','Bevásárlás','a',null)]};
window.fetch=async (url,opt)=>{const s=String(url),p=JSON.parse(opt?.body||'{}');let b,code=200;window.__calls.push({path:s.split('/').pop(),args:p});if(s.endsWith('/get-session'))b=null;else if(s.endsWith('/token'))b={token:TOKEN};else if(s.endsWith('/finance_list_spaces'))b=[{id:SPACE,name:'Otthon',mode:'solo',role:'owner'},{id:window.__dupe?SPACE:SPACE2,name:'Másik tér',mode:'solo',role:'superadmin'}];else if(s.endsWith('/finance_get_space')){if(window.__fail&&p.w===SPACE2){code=403;b={message:'Nincs hozzáférés'};}else if(p.w===SPACE)b={name:'Otthon',mode:'solo',role:'owner',revision:window.__saved.length,state:window.__state};else if(p.w===SPACE2)b={name:'Másik tér',mode:'solo',role:'superadmin',revision:0,state:{...window.__state,transactions:[]}};else throw Error('Unlisted space');}else if(s.endsWith('/finance_pending_invites'))b=[];else if(s.endsWith('/finance_save_delta')){window.__saved.push(p);window.__state={...window.__state,...p.meta,transactions:[...window.__state.transactions.filter(t=>!p.deletes.includes(t.id)&&!p.upserts.some(x=>x.id===t.id)),...p.upserts]};b=window.__saved.length;}else throw Error('Unexpected '+s);return new Response(JSON.stringify(b),{status:code});};
'''.replace('TOKEN',json.dumps(tok)).replace('SPACE2',json.dumps(W2)).replace('SPACE',json.dumps(W))
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']); context=browser.new_context(service_workers='block',viewport={'width':390,'height':844},color_scheme='dark',accept_downloads=True,is_mobile=True,has_touch=True,device_scale_factor=3); page=context.new_page(); errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    import re
    html=(P/'index.html').read_text();html=re.sub(r'<script src="/([^"/]+)"></script>',lambda m:'<script>'+ (P/m[1]).read_text().replace('</script','<\\/script')+'</script>',html)
    # about:blank is not an HTTPS context: stub only browser preference storage.
    html=html.replace('<script>', '<script>const prefStorage=new Map();Object.defineProperty(window,"localStorage",{value:{getItem:k=>prefStorage.get(k)||null,setItem:(k,v)=>prefStorage.set(k,String(v)),removeItem:k=>prefStorage.delete(k)}});</script><script>',1)
    html=html.replace('function paint(){syncOwner();', 'window.__scanMail=async(more=false)=>{await scan(more);return pending.map(x=>({sourceKey:x.sourceKey,amount:x.amount,subject:x.subject}))};window.__mockMailGrant=()=>{localStorage.setItem(storageKey(session.user.id),"fixture-grant")};function paint(){syncOwner();',1)
    html=html.replace("async function tokenAction(action,extra={}){","async function tokenAction(action,extra={}){if(window.__tokenMock)return window.__tokenMock(action,extra);")
    html=html.replace("async function google(path,params={}){", "async function google(path,params={}){if(window.__gmailMock)return window.__gmailMock(path,params);")
    html=html.replace("hash=async x=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))))", "hash=async x=>{let h=2166136261;for(const c of x)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16).padStart(8,'0').repeat(8)}")
    html=html.replace('function paint(){syncOwner();','window.__mailToken=token;window.__showMail=(items)=>{syncOwner();pending=items;paint();dlg.showModal()};function paint(){syncOwner();',1);page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');page.evaluate('()=>{'+fixture+'}');page.wait_for_timeout(100)
    assert page.evaluate('document.documentElement.dataset.financeTheme')=='light'
    assert page.evaluate('getComputedStyle(document.documentElement).colorScheme')=='light'
    page.locator('#authPanel [data-theme-choice=dark]').click();assert page.evaluate('getComputedStyle(document.documentElement).colorScheme')=='dark'
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    page.set_default_timeout(3000);page.add_style_tag(content=(P/'layout-v033.css').read_text());page.add_style_tag(content=(P/'touch-v0353.css').read_text());page.add_style_tag(content=(P/'mobile-v0354.css').read_text())
    page.evaluate("""()=>{localStorage.setItem('finance-gmail-one-share-v0356:'+session.user.id+':'+activeSpace,'10000');const r=financeGmailInvoice.parseInvoice({subject:'One | Új számlája készült',sender:'One <noreply@one.hu>',text:'Fizetendő összeg: 35 000 Ft'});window.__showMail([{...r,sourceKey:'a'.repeat(64),messageId:'abcdef',account:'test@example.invalid'}])}""")
    assert '35 000 Ft' in page.locator('#gmailRows').inner_text()
    assert '25 000 Ft' in page.locator('#gmailRows').inner_text()
    assert page.get_by_role('button',name='Saját rész 10 000 Ft',exact=True).is_visible()
    page.get_by_role('button',name='Saját rész 10 000 Ft',exact=True).click()
    assert page.locator('#txAmount').input_value().replace(' ','')=='10000'
    assert page.locator('#txStatus').input_value()=='planned'
    assert '35 000 Ft' in page.locator('#txNote').input_value()
    assert page.evaluate('__saved.length===0')
    page.locator('#compactClose').click()
    print('PASS: One separate share, full amount preserved, planned invoice, cancel saves nothing')
    page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({subject:'Fehérje vásárlás számla',sender:'Shop <info@example.invalid>',text:'Termék: Whey protein\nVégösszeg: 20 000 Ft'});window.__showMail([{...r,sourceKey:'b'.repeat(64),messageId:'abcde2',account:'test@example.invalid'}])}""")
    assert 'Edzés' in page.locator('#gmailRows').inner_text()
    assert 'Whey protein' in page.locator('#gmailRows').inner_text()
    page.locator('#gmailClose').click()
    print('PASS: product details and Edzés category')
    # v0.35.8: clear, reversible review queue and actionable reconnect UI.
    page.evaluate("""()=>{localStorage.setItem('finance-gmail-grant-v035:'+session.user.id,'mock-grant');const r=financeGmailInvoice.parseInvoice({subject:'Számla',sender:'Shop <info@example.invalid>',text:'Végösszeg: 6 860 Ft'});window.__showMail([{...r,sourceKey:'c'.repeat(64),messageId:'abcdef3',account:'test@example.invalid'},{...r,sourceKey:'d'.repeat(64),messageId:'abcdef4',account:'test@example.invalid'}])}""")
    assert page.locator('#gmailRows .mail-total').count()==2
    page.get_by_role('button',name='Később',exact=True).first.click();assert page.locator('#gmailRows .mail-total').count()==1
    assert '1 félretéve' in page.locator('#gmailSummary').inner_text()
    page.locator('#gmailDeferred').click();assert page.locator('#gmailRows .mail-total').count()==1
    page.get_by_role('button',name='Vissza a listába',exact=True).click();assert page.locator('#gmailRows .mail-total').count()==2
    page.get_by_role('button',name='Másé',exact=True).first.click();assert page.locator('#gmailRows .mail-total').count()==1
    page.locator('#gmailUndo').click();assert page.locator('#gmailRows .mail-total').count()==2
    assert page.evaluate('__saved.length===0')
    print('PASS: defer, restore, skip, undo, no ledger mutation')
    page.evaluate("""()=>{window.__tokenMock=async()=>{const e=Error('A Gmail-engedély lejárt');e.status=409;throw e;};window.__gmailMock=async()=>await window.__mailToken()}""")
    page.locator('#gmailScan').click();page.wait_for_function("!$('gmailReconnect').hidden")
    assert page.locator('#gmailReconnect').is_visible();assert page.locator('#gmailScan').is_disabled();assert page.locator('#gmailRows .mail-total').count()==2
    print('PASS: actionable reconnect, existing review cards preserved')
    page.locator('#gmailClose').click()
    assert not errors,errors
    browser.close()
