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
window.__cloud={revision:0,skipped:{},deferred:{}};window.__docFail=false;window.__calls=[];window.__saved=[];window.__fail=false;window.__dupe=false;window.confirm=()=>true;
const tx=(id,type,amount,date,category,from,to,status='paid')=>({id,type,amount,date,category,from,to,status,name:category||'Átvezetés',fixed:false,note:''});
const d=localDate();window.__state={version:1,people:[{id:'p',name:'Teszt'}],accounts:[{id:'a',name:'Számla',kind:'cash',owner:'p',opening:0},{id:'b',name:'Másik',kind:'cash',owner:'p',opening:0}],transactions:[tx('t1','expense',1000,d,'Bevásárlás','a',null),tx('t2','income',5000,d,'Főállás',null,'a'),tx('t3','transfer',9000,d,'Átvezetés','a','b'),tx('t4','expense',12000,d,'Bevásárlás','a',null,'planned'),tx('t5','expense',77,'2024-01-01','Bevásárlás','a',null)]};
window.fetch=async (url,opt)=>{const s=String(url),p=JSON.parse(opt?.body||'{}');let b,code=200;window.__calls.push({path:s.split('/').pop(),args:p});if(s.endsWith('/get-session'))b=null;else if(s.endsWith('/token'))b={token:TOKEN};else if(s.endsWith('/finance_list_spaces'))b=[{id:SPACE,name:'Otthon',mode:'solo',role:'owner'},{id:window.__dupe?SPACE:SPACE2,name:'Másik tér',mode:'solo',role:'superadmin'}];else if(s.endsWith('/finance_get_space')){if(window.__fail&&p.w===SPACE2){code=403;b={message:'Nincs hozzáférés'};}else if(p.w===SPACE)b={name:'Otthon',mode:'solo',role:'owner',revision:window.__saved.length,state:window.__state};else if(p.w===SPACE2)b={name:'Másik tér',mode:'solo',role:'superadmin',revision:0,state:{...window.__state,transactions:[]}};else throw Error('Unlisted space');}else if(s.endsWith('/finance_pending_invites'))b=[];else if(s.endsWith('/finance_gmail_backup_daily_list'))b=[{day:'2026-12-01',at:'2026-12-01T10:00:00Z'}];else if(s.endsWith('/finance_gmail_backup_restore_preview'))b={day:p.day,documentsMissing:1,documentsConflict:0,paymentEventsMissing:2,paymentEventsConflict:0,decisionsUnchanged:true,ledgerUnchanged:true};else if(s.endsWith('/finance_gmail_store_get'))b=window.__cloud;else if(s.endsWith('/finance_gmail_store_save')){if(p.revision!==__cloud.revision){code=409;b={message:'Gmail-döntés ütközés; frissíts'};}else{__cloud={revision:p.revision+1,skipped:p.skipped,deferred:p.deferred};b=__cloud;}}else if(s.endsWith('/finance_save_delta')&&window.__docFail){code=409;b={message:'Teszt archívumhiba'};}else if(s.endsWith('/finance_save_delta')){window.__saved.push(p);window.__state={...window.__state,...p.meta,transactions:[...window.__state.transactions.filter(t=>!p.deletes.includes(t.id)&&!p.upserts.some(x=>x.id===t.id)),...p.upserts]};b=window.__saved.length;}else throw Error('Unexpected '+s);return new Response(JSON.stringify(b),{status:code});};
'''.replace('TOKEN',json.dumps(tok)).replace('SPACE2',json.dumps(W2)).replace('SPACE',json.dumps(W))
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']); context=browser.new_context(service_workers='block',viewport={'width':390,'height':844},color_scheme='dark',accept_downloads=True,is_mobile=True,has_touch=True,device_scale_factor=3); page=context.new_page(); errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    import re
    html=(P/'index.html').read_text();html=re.sub(r'<script src="/([^"/]+)"></script>',lambda m:'<script>'+ (P/m[1]).read_text().replace('</script','<\\/script')+'</script>',html)
    html=html.replace('if(!window.isSecureContext||!crypto.subtle){msg.textContent=', 'if(false){msg.textContent=',1)
    html=html.replace('async function pdfText(b){', 'async function pdfText(b){if(window.__pdfFixture)return window.__pdfFixture(b);',1)
    # about:blank is not an HTTPS context: stub only browser preference storage.
    html=html.replace('<script>', '<script>const prefStorage=new Map();Object.defineProperty(window,"localStorage",{value:{getItem:k=>prefStorage.get(k)||null,setItem:(k,v)=>prefStorage.set(k,String(v)),removeItem:k=>prefStorage.delete(k)}});</script><script>',1)
    html=html.replace('function paint(){syncOwner();', 'window.__scanMail=async(more=false)=>{await scan(more);return pending.map(x=>({sourceKey:x.sourceKey,amount:x.amount,subject:x.subject}))};window.__mockMailGrant=()=>{localStorage.setItem(storageKey(session.user.id),"fixture-grant")};function paint(){syncOwner();',1)
    html=html.replace("async function tokenAction(action,extra={}){","async function tokenAction(action,extra={}){if(window.__tokenMock)return window.__tokenMock(action,extra);")
    html=html.replace("async function google(path,params={}){", "async function google(path,params={}){if(window.__gmailMock)return window.__gmailMock(path,params);")
    html=html.replace("hash=async x=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))))", "hash=async x=>{let h=2166136261;for(const c of x)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16).padStart(8,'0').repeat(8)}")
    html=html.replace('function paint(){syncOwner();','window.__records=(m)=>records(m,()=>{},\"test@example.invalid\");function paint(){syncOwner();',1)
    html=html.replace('function paint(){syncOwner();','window.__mailToken=token;window.__showMail=(items)=>{syncOwner();pending=items;paint();dlg.showModal()};function paint(){syncOwner();',1);page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');page.evaluate('()=>{'+fixture+'}');page.wait_for_timeout(100)
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    page.set_default_timeout(4000)
    page.evaluate(r"""()=>{window.__mockMailGrant();window.__pageCalls=[];window.__gmailMock=async(path,params)=>{if(path==='profile')return {emailAddress:'test@example.invalid'};if(path==='messages'){__pageCalls.push(params);return {messages:[]}};throw Error('unexpected');}}""")
    page.locator('#gmailOpen').evaluate('(e)=>e.click()');page.wait_for_function('!document.querySelector("#gmailScan").disabled')
    page.locator('#gmailCloudRefresh').click();page.wait_for_function('document.querySelector("#gmailStatus").textContent.includes("felhőszinkron ellenőrizve")')
    page.locator('#gmailClose').click()
    page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({text:'Végösszeg: 1000 Ft'});window.__showMail([{...r,sourceKey:'a'.repeat(64),messageId:'skip',account:'test@example.invalid'}])}""")
    page.get_by_role('button',name='Másé',exact=True).click();page.wait_for_function("__cloud.skipped['a'.repeat(64)]>0")
    page.locator('#gmailUndo').click();page.wait_for_function("!__cloud.skipped['a'.repeat(64)]")
    page.evaluate("__cloud.revision++")
    page.get_by_role('button',name='Másé',exact=True).click();page.wait_for_function('document.querySelector("#gmailStatus").textContent.includes("nem igazolt")');assert page.evaluate("!__cloud.skipped['a'.repeat(64)]")
    page.locator('#gmailCloudRefresh').click();page.wait_for_function('document.querySelector("#gmailStatus").textContent.includes("felhőszinkron ellenőrizve")')
    page.get_by_role('button',name='Másé',exact=True).click();page.wait_for_function("__cloud.skipped['a'.repeat(64)]>0")
    print('PASS: synchronized skip/undo, stale revision rejected, explicit refresh required')
    page.locator('#gmailClose').click()
    page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({text:'Végösszeg: 15000 Ft'});r.items=Array.from({length:150},(_,i)=>({name:'Termék '+i+' '+ 'hosszú megnevezés '.repeat(5),amount:100}));r.excerpt='private body';window.__showMail([{...r,sourceKey:'b'.repeat(64),messageId:'archive',account:'private@example.invalid'}]);}""")
    page.get_by_role('button',name='Saját',exact=True).click();assert 'Teljes tételes számlaadat a felhőben' in page.locator('#txNote').input_value()
    page.evaluate("()=>{window.__docFail=true;document.querySelector('#txFrom').value='a';document.querySelector('#txForm').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}")
    page.wait_for_function('!busy && dirty');assert page.evaluate('__saved.length===0');assert page.evaluate('data.transactions.length===6');
    page.evaluate('()=>{window.__docFail=false;void saveCloud()}');page.wait_for_function('!busy && !dirty && __saved.length===1');page.wait_for_function("__cloud.skipped['b'.repeat(64)]>0")
    saved=page.evaluate('__saved[0]');doc=saved['gmail_document'];assert doc['transactionId']==saved['upserts'][0]['id'];assert len(doc['record']['items'])==150;assert 'excerpt' not in doc['record'] and 'account' not in doc['record'];assert len(saved['upserts'][0]['note'])<=2000
    assert not errors,errors
    print('PASS: archive and ledger sent in one request; failed save remains dirty; retry preserves all 150 items; no raw mail body')
    page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({text:'Végösszeg: 1000,01 Ft'});r.items=[{name:'Fehérje',amount:500.01,category:'Edzés'},{name:'Kenyér',amount:500,category:'Bevásárlás'}];window.__showMail([{...r,sourceKey:'c'.repeat(64),messageId:'mixed',account:'test@example.invalid'}])}""")
    assert page.get_by_text('Kategóriabontási javaslat (nem könyvelés)',exact=True).is_visible()
    assert page.get_by_text('A tételösszegek fillérre egyeznek a számlával.',exact=False).is_visible()
    assert page.evaluate('__saved.length===1')
    page.locator('#gmailClose').click()
    page.evaluate(r"""async()=>{const row={id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',name:'Teszt számla',type:'expense',amount:1000,date:'2026-12-01',category:'Bevásárlás',from:'a',to:null,status:'planned',fixed:false,note:''};__state={...__state,transactions:[...__state.transactions,row]};await loadSpace(activeSpace);window.__showMail([{title:'Teszt számla',sourceKey:'e'.repeat(64),invoiceKey:'d'.repeat(64),status:'paid',paidDate:'2026-12-01',amount:1000,amountExact:1000,paidAmount:1000,dueAmount:0,items:[],messageId:'paid',account:'test@example.invalid'}]);}""")
    page.get_by_role('button',name='Meglévő fizetendő tétel ellenőrzése').click()
    assert page.locator('#txStatus').input_value()=='paid'
    assert page.locator('#txAmount').input_value()=='1000'
    assert page.evaluate("editing==='dddddddd-dddd-4ddd-8ddd-dddddddddddd' && __saved.length===1")
    page.locator('#txAmount').fill('999')
    page.evaluate("()=>document.querySelector('#txForm').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}))")
    assert page.evaluate("__saved.length===1 && !dirty && $('txDialog').open")
    assert 'csak a jóváhagyott' in page.locator('#txError').inner_text()
    page.locator('#txAmount').fill('1000')
    page.evaluate('window.__docFail=true')
    page.evaluate("()=>document.querySelector('#txForm').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}))")
    page.wait_for_function('!busy && dirty && __saved.length===1')
    assert page.evaluate("!__cloud.skipped['e'.repeat(64)]")
    page.evaluate('()=>{window.__docFail=false;void saveCloud()}')
    page.wait_for_function('!busy && !dirty && __saved.length===2')
    page.wait_for_function("__cloud.skipped['e'.repeat(64)]>0")
    assert page.evaluate("__saved[1].gmail_payment_event.sourceKey==='e'.repeat(64) && __saved[1].gmail_payment_event.record.amountExact===1000 && __saved[1].gmail_payment_event.transactionId===__saved[1].upserts[0].id")
    assert page.evaluate("__saved[1].upserts.length===1 && __saved[1].upserts[0].id==='dddddddd-dddd-4ddd-8ddd-dddddddddddd' && __saved[1].upserts[0].status==='paid'")
    page.evaluate(r'''()=>window.__showMail([{title:'Vegyes teszt',sourceKey:'f'.repeat(64),invoiceKey:'f'.repeat(64),status:'paid',paidDate:localDate(),amount:1250,amountExact:1250,paidAmount:1250,dueAmount:0,items:[{name:'Termék A',category:'Bevásárlás',amount:750},{name:'Termék B',category:'Online rendelés',amount:500}],messageId:'split',account:'test@example.invalid'}])''')
    page.get_by_role('button',name='Kategóriánkénti rögzítés').click()
    page.get_by_label('Terhelt számla').select_option('a')
    page.get_by_role('button',name='Bontás jóváhagyása és mentése').click()
    page.wait_for_function('!busy && !dirty && __saved.length===3')
    page.wait_for_function("__cloud.skipped['f'.repeat(64)]>0")
    assert page.evaluate("__saved[2].upserts.length===2 && __saved[2].upserts.reduce((a,t)=>a+t.amount,0)===1250 && __saved[2].gmail_document.transactionIds.length===2 && __saved[2].upserts.every(t=>__saved[2].gmail_document.transactionIds.includes(t.id))")
    assert page.evaluate("__saved[2].upserts.every(t=>t.status==='paid' && t.from==='a')")
    page.evaluate("financeMoney.setRelease('0.35.22-minor')")
    page.evaluate(r'''()=>window.__showMail([{title:'Fillérbontás',sourceKey:'1'.repeat(64),invoiceKey:'1'.repeat(64),status:'paid',paidDate:localDate(),amount:null,amountExact:1250.57,paidAmount:1250.57,dueAmount:0,items:[{name:'Termék A',category:'Bevásárlás',amount:750.23},{name:'Termék B',category:'Online rendelés',amount:500.34}],messageId:'fractional-split',account:'test@example.invalid'}])''')
    page.get_by_role('button',name='Kategóriánkénti rögzítés').click()
    page.get_by_label('Terhelt számla').select_option('a')
    page.get_by_role('button',name='Bontás jóváhagyása és mentése').click()
    page.wait_for_function('!busy && !dirty && __saved.length===4')
    page.wait_for_function("__cloud.skipped['1'.repeat(64)]>0")
    assert page.evaluate("financeMoney.sum(__saved[3].upserts.map(t=>t.amount))===1250.57 && __saved[3].gmail_document.record.amountExact===1250.57 && __saved[3].gmail_document.transactionIds.length===2")
    page.evaluate(r'''()=>{localStorage.setItem('finance-gmail-one-share-v0356:'+session.user.id+':'+activeSpace,'10000.23');window.__showMail([{title:'One',merchant:'One',category:'Telefonszámla',sourceKey:'2'.repeat(64),invoiceKey:'2'.repeat(64),status:'due',dueDate:localDate(),amount:null,amountExact:39547.56,items:[],messageId:'one-fractional',account:'test@example.invalid'}]);}''')
    page.get_by_role('button',name='Saját rész',exact=False).click()
    assert page.locator('#txAmount').input_value()=='10000.23'
    page.evaluate("()=>{document.querySelector('#txFrom').value='a';document.querySelector('#txForm').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}));}")
    page.wait_for_function('!busy && !dirty && __saved.length===5')
    page.wait_for_function("__cloud.skipped['2'.repeat(64)]>0")
    assert page.evaluate("__saved[4].upserts[0].amount===10000.23 && __saved[4].gmail_document.record.amountExact===39547.56")
    print('PASS: fractional split and One own share saved exactly, original invoice retained (mocked API)')
    page.evaluate("()=>window.__showMail([])")
    page.get_by_role('button',name='Gmail-archívum titkosított mentése / ellenőrzése').click()
    page.get_by_role('button',name='Napi mentések listázása').click()
    page.get_by_label('Gmail mentési nap').select_option('2026-12-01')
    page.get_by_role('button',name='Hiányzó archívum visszaállítási előnézete').click()
    page.get_by_text('1 hiányzó számla, 2 hiányzó fizetési esemény',exact=False).wait_for()
    assert page.evaluate("__saved.length===5 && !__calls.some(x=>x.path.endsWith('gmail_backup_restore_missing'))")
    assert not errors,errors
    print('PASS: daily backup list and read-only restore preview, no writes (mocked API)')
    print('PASS: approved split saves both categories with one archived invoice; exact total and linked IDs')
    print('PASS: exact category proposal, existing planned payment edited without new expense, explicit submit required')
    browser.close()
