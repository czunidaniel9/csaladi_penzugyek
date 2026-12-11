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
    page.evaluate(r"""()=>{window.__mockMailGrant();window.__pageCalls=[];window.__gmailMock=async(path,params)=>{if(path==='profile')return {emailAddress:'test@example.invalid'};if(path==='messages'){__pageCalls.push(params);const i=Number(params.pageToken||0);return {messages:[{id:'m'+i}],nextPageToken:i<3?String(i+1):null}};const id=path.split('/')[1];return {id,payload:{mimeType:'text/plain',headers:[{name:'Subject',value:'Számla '+id}],body:{data:btoa(unescape(encodeURIComponent('Végösszeg: 1000 Ft'))).replace(/\+/g,'-').replace(/\//g,'_')}}}}}""")
    result=page.evaluate('window.__scanMail()');assert len(result)==3,result
    assert page.evaluate('__pageCalls.length')==3
    assert page.evaluate('__pageCalls.every(p=>!p.q.includes("90d")&&!p.q.includes("category:promotions"))')
    result=page.evaluate('window.__scanMail(true)');assert len(result)==4,result
    assert page.evaluate('__pageCalls.length')==4
    print('PASS: three-page bounded scan, continuation, no date or promotion exclusion')
    page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({text:'Végösszeg: 12 345,67 Ft'});window.__showMail([{...r,sourceKey:'a'.repeat(64),messageId:'abcdef',account:'test@example.invalid'}])}""")
    assert '12 345,67' in page.locator('#gmailRows').inner_text().replace('\u00a0',' ')
    page.get_by_role('button',name='Saját',exact=True).click();assert page.locator('#txAmount').input_value()=='';assert '12345.67' in page.locator('#txNote').input_value();page.locator('#compactClose').click()
    # With a synthetic upgraded server capability, preserve the original exact amount.
    page.evaluate("financeMoney.setRelease('0.35.22-minor')");page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({text:'Végösszeg: 12 345,67 Ft'});window.__showMail([{...r,sourceKey:'a'.repeat(64),messageId:'abcdef',account:'test@example.invalid'}])}""")
    page.get_by_role('button',name='Saját',exact=True).click();assert page.evaluate("parseAmount($('txAmount').value)===12345.67");page.locator('#compactClose').click();page.evaluate('financeMoney.setRelease(null)')
    page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({text:'Végösszeg: 5000 Ft'});r.items=Array.from({length:75},(_,i)=>({name:'Termék megnevezése '+i+' '+ 'X'.repeat(30),quantity:'1',unit:'db',amount:66}));window.__showMail([{...r,sourceKey:'b'.repeat(64),messageId:'abcdef2',account:'test@example.invalid'}]);window.__exported=null;window.download=(name,content,type)=>{window.__exported=JSON.parse(content)};}""")
    assert page.locator('#gmailRows li').count()==75
    page.get_by_role('button',name='Saját',exact=True).click();assert page.evaluate('__exported.items.length')==75;assert 'Rövidített megjegyzés' in page.locator('#txNote').input_value();assert len(page.locator('#txNote').input_value())<=2000;page.locator('#compactClose').click()
    assert page.evaluate('__saved.length===0');assert not errors,errors
    print('PASS: exact decimal amount preserved on upgraded server; old server refuses automatic rounding; full 75-item export before note shortening; no ledger writes')
    page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({text:'Végösszeg: 20000 Ft\nKifizetett összeg: 5000 Ft\nHátralék: 15000 Ft'});window.__showMail([{...r,sourceKey:'c'.repeat(64),messageId:'part',account:'test@example.invalid'}])}""")
    page.get_by_role('button',name='Saját',exact=True).click();assert page.locator('#txAmount').input_value().replace(' ','')=='15000';assert page.locator('#txStatus').input_value()=='planned';assert 'Teljes számla: 20000 Ft' in page.locator('#txNote').input_value();page.locator('#compactClose').click()
    page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({text:'Végösszeg: 20000 Ft\nKifizetett összeg: 5000 Ft\nHátralék: 16000 Ft'});window.__showMail([{...r,sourceKey:'d'.repeat(64),messageId:'conflict',account:'test@example.invalid'}])}""")
    page.get_by_role('button',name='Saját',exact=True).click();assert page.locator('#txAmount').input_value()=='';page.locator('#compactClose').click()
    page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({text:'Jóváíró számla\nVégösszeg: -5000 Ft'});window.__showMail([{...r,sourceKey:'e'.repeat(64),messageId:'credit',account:'test@example.invalid'}])}""")
    assert page.get_by_role('button',name='Saját',exact=True).is_disabled();assert 'Jóváíró' in page.locator('#gmailRows').inner_text();page.locator('#gmailClose').click()
    page.evaluate(r"""()=>{const r=financeGmailInvoice.parseInvoice({text:'Végösszeg: 9000 Ft'});window.__scoped={...r,sourceKey:'f'.repeat(64),messageId:'scope',account:'test@example.invalid'};window.__showMail([__scoped])}""")
    page.get_by_role('button',name='Másé',exact=True).click();assert page.locator('#gmailRows section').count()==0;page.locator('#gmailClose').click()
    # Compare real storage keys in separate contexts; no production API.
    page.evaluate('()=>{activeSpace='+json.dumps(W2)+';window.__showMail([__scoped])}');assert page.locator('#gmailRows section').count()==1;page.locator('#gmailClose').click()
    page.evaluate('()=>{activeSpace='+json.dumps(W)+';window.__showMail([__scoped])}');assert page.locator('#gmailRows section').count()==0;page.locator('#gmailClose').click()
    assert page.evaluate('__saved.length===0');assert not errors,errors
    print('PASS: partial balance proposal, payment conflict blank, credit blocked, space-scoped skip')
    result=page.evaluate(r"""async()=>{window.__pdfFixture=async b=>'Számlaszám: '+b+'\nVégösszeg: 1000 Ft';const parts=Array.from({length:6},(_,i)=>({partId:String(i),mimeType:'application/pdf',filename:'invoice'+i+'.pdf',body:{data:'cGRm'+i}}));return (await __records({id:'sixpdfs',payload:{headers:[{name:'Subject',value:'Számla'}],parts}})).map(r=>r.sourceKey)}""")
    assert len(result)==6 and len(set(result))==6,result
    print('PASS: all six PDF attachments enumerated, unique IDs; PDF decoder mocked')
    browser.close()
