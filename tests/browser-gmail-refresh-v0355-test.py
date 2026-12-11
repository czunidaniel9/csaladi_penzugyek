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
    html=html.replace("async function google(path,params={}){", "async function google(path,params={}){if(window.__gmailMock)return window.__gmailMock(path,params);")
    html=html.replace("hash=async x=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))))", "hash=async x=>{let h=2166136261;for(const c of x)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16).padStart(8,'0').repeat(8)}")
    html=html.replace('function paint(){syncOwner();','window.__showMail=(items)=>{syncOwner();pending=items;paint();dlg.showModal()};function paint(){syncOwner();',1);page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');page.evaluate('()=>{'+fixture+'}');page.wait_for_timeout(100)
    assert page.evaluate('document.documentElement.dataset.financeTheme')=='light'
    assert page.evaluate('getComputedStyle(document.documentElement).colorScheme')=='light'
    page.locator('#authPanel [data-theme-choice=dark]').click();assert page.evaluate('getComputedStyle(document.documentElement).colorScheme')=='dark'
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    page.set_default_timeout(3000);page.add_style_tag(content=(P/'layout-v033.css').read_text());page.add_style_tag(content=(P/'touch-v0353.css').read_text());page.add_style_tag(content=(P/'mobile-v0354.css').read_text())
    page.click('#navAdd');page.locator('#modernCategoryGrid [data-category=Tankolás]').click()
    assert page.locator('#txDialog').evaluate("el=>el.classList.contains('compact-chosen')")
    for id in ['catChoices','txType','txSearch','receiptButton','voiceButton','txDetails','calcTools']:
        assert page.locator('#'+id).is_hidden(),id
    assert page.locator('#txAmount').is_visible() and page.locator('#txForm button[type=submit]').is_visible()
    for size in [(320,568),(390,664),(430,844),(1280,800)]:
        page.set_viewport_size(dict(width=size[0],height=size[1]))
        metrics=page.locator('#txDialog').evaluate("d=>({scroll:d.scrollHeight,height:d.clientHeight,bottom:d.querySelector('button[type=submit]').getBoundingClientRect().bottom,vh:innerHeight})")
        print(size,metrics)
        assert metrics['bottom']<=metrics['vh'],metrics
    page.set_viewport_size(dict(width=390,height=844))
    assert page.locator('[data-entry-key="0"]').evaluate("el=>getComputedStyle(el).touchAction")=='none'
    assert page.locator('body').evaluate("el=>getComputedStyle(el).touchAction")=='auto'
    cdp=context.new_cdp_session(page)
    def touch_key(k):
        b=page.locator('[data-entry-key="'+k+'"]').bounding_box();x=b['x']+b['width']/2;y=b['y']+b['height']/2
        cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':1}]})
        cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    for value in ['120000','55000','20000']:
        touch_key('clear')
        for k in value:touch_key(k)
        assert page.locator('#txAmount').input_value().replace(' ','').replace('\xa0','')==value,(value,page.locator('#txAmount').input_value())
        assert abs(page.evaluate('visualViewport.scale')-1)<0.001
        print('PASS: fast touch sequence',value,'zoom',page.evaluate('visualViewport.scale'))
    # Native keyboard / mouse button activation still works; a cancelled gesture must not add a digit.
    b=page.locator('[data-entry-key="0"]').bounding_box();x=b['x']+b['width']/2;y=b['y']+b['height']/2
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y,'id':1}]})
    cdp.send('Input.dispatchTouchEvent',{'type':'touchCancel','touchPoints':[]})
    assert page.locator('#txAmount').input_value().replace(' ','')=='20000'
    touch_key('0');touch_key('back');assert page.locator('#txAmount').input_value().replace(' ','')=='20000'
    page.locator('[data-entry-key="0"]').click();page.locator('[data-entry-key="back"]').click();assert page.locator('#txAmount').input_value().replace(' ','')=='20000'
    page.locator('#txForm button[type=submit]').click();page.wait_for_function('!busy && !dirty && __saved.length===1')
    assert page.evaluate('__saved[0].upserts[0].amount===20000 && __saved[0].upserts[0].type==="expense"')
    page.click('#navAdd');page.click('[data-modern-type=income]');page.locator('#modernCategoryGrid [data-category=Főállás]').click();assert page.locator('#txType').input_value()=='income';assert page.locator('#compactEntryInfo').inner_text().startswith('Bevétel')
    page.locator('#compactChange').click();assert page.locator('#txCategory').is_visible();assert page.locator('#txDetails').is_hidden();page.evaluate("$('txDialog').close()")
    page.click('#navAdd');page.locator('#modernCategoryGrid button').filter(has_text='Egyedi tétel').click();assert page.locator('#txName').is_visible();assert page.locator('#txType').is_visible();page.fill('#txName','Fodrász');page.fill('#txAmount','4500');page.locator('#txForm button[type=submit]').click();page.wait_for_function('!busy && !dirty && __saved.length===2');assert page.evaluate('__saved[1].upserts[0].name==="Fodrász"')
    # All cancel paths discard the draft, including a recognized category and an entered amount.
    for exit_kind in ('x','cancel','escape'):
        page.click('#navAdd');page.locator('#modernCategoryGrid [data-category=Tankolás]').click()
        page.locator('[data-entry-key="9"]').click()
        if exit_kind=='x': page.locator('#compactClose').click()
        elif exit_kind=='cancel': page.locator('#txForm [data-close="txDialog"]').click()
        else: page.keyboard.press('Escape')
        page.wait_for_function("!$('txDialog').open")
        assert page.evaluate('__saved.length===2'),exit_kind
        page.click('#navAdd');page.click('[data-modern-type=income]');page.locator('#modernCategoryGrid [data-category=Főállás]').click()
        assert page.locator('#txAmount').input_value()==''
        assert page.locator('#txType').input_value()=='income'
        page.locator('#compactClose').click()
    page.click('#navAdd');page.locator('#modernCategoryGrid button').filter(has_text='Egyedi tétel').click();page.fill('#txName','Nem mentendő');page.locator('#compactClose').click()
    assert page.evaluate('__saved.length===2')
    page.click('#navAdd');page.locator('#modernCategoryGrid button').filter(has_text='Egyedi tétel').click();assert page.locator('#txName').input_value()=='';assert page.locator('#txType').is_visible();page.locator('#compactClose').click()
    assert not errors,errors
    print('PASS: compact layout, amount, income, quick expense save, other, category change')
    # Blank name is allowed; native focus must not land on a text field.
    page.click('#navAdd');page.locator('#modernCategoryGrid button').filter(has_text='Egyedi tétel').click();assert page.evaluate("document.activeElement.id!=='txName' && document.activeElement.id!=='txAmount'")
    page.locator('[data-entry-key="5"]').click();page.locator('[data-entry-key="0"]').click();page.locator('[data-entry-key="0"]').click();page.locator('#txForm button[type=submit]').click();page.wait_for_function('!busy && !dirty && __saved.length===3');assert page.evaluate('__saved[2].upserts[0].name==="Egyéb" && __saved[2].upserts[0].category==="Egyéb" && __saved[2].upserts[0].amount===500')
    print('PASS: optional name, no auto input focus, 500 entered with 5-0-0')
    # Single physical tap switches to requested view and back.
    for id,expected in [('navAnalysis','analysis')]:
        page.locator('#'+id).tap();page.wait_for_function('view==="'+expected+'"')
    page.locator('#appMain .tabs [data-view="overview"]').tap();page.wait_for_function('view==="overview"')
    print('PASS: one tap navigation')
    # Open planning from overview and create a real category budget via the existing save path.
    page.get_by_role('button',name='Havi keret beállítása',exact=True).click();page.wait_for_function('view==="planning"');page.locator('#budgetCategory').select_option('Tankolás');page.locator('#budgetAmount').fill('25000');page.locator('#budgetForm button').click();page.wait_for_function('!busy && !dirty && __saved.length===4');assert page.evaluate('planState().budgets.some(x=>x.category==="Tankolás" && x.amount===25000)')
    page.locator('#appMain .tabs [data-view="overview"]').tap();page.click('#navAdd');page.locator('#modernCategoryGrid [data-category=Tankolás]').click();page.fill('#txAmount','5000');page.wait_for_function("!$('entryBudgetAlert').hidden");assert 'eléred' in page.locator('#entryBudgetAlert').inner_text();page.fill('#txAmount','6000');assert '1 000 Ft' in page.locator('#entryBudgetAlert').inner_text();page.locator('#compactClose').click();print('PASS: budget creation and threshold warning')
    assert page.evaluate('fmt(123456789)')=='123 456 789 Ft'
    # Long merchant/filename must wrap; header close visible even after scrolling.
    page.evaluate("""()=>{window.__showMail(Array.from({length:5},(_,i)=>({sourceKey:'a'.repeat(63)+i,title:'One – Telefonszámla',subject:'Számla',filename:'X'.repeat(180)+'.pdf',sender:'szamla@example.invalid',messageId:'abcdef'+i,account:'test@example.invalid',excerpt:'Fizetendő összeg: 15 630 Ft',amount:15630,status:'due'})))}""")
    for w in [320,390,430]:
        page.set_viewport_size({'width':w,'height':650});assert page.locator('#gmailReview').evaluate('d=>d.scrollWidth<=d.clientWidth+1');page.locator('#gmailReview').evaluate('d=>d.scrollTop=d.scrollHeight');assert page.locator('#gmailClose').evaluate('e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<innerHeight}');assert page.locator('#gmailRows a').first.get_attribute('href').startswith('https://mail.google.com/')
    page.locator('#gmailClose').click();assert not page.locator('#gmailReview').is_visible();print('PASS: Gmail long strings fit 320/390/430px, original source, sticky close')
    # New entry from a historical filter must default to today, not the selected historic date.
    page.evaluate("setPeriodDate('2024-01-01');render()")
    page.click('#navAdd');page.locator('#modernCategoryGrid button').filter(has_text='Egyedi tétel').click();assert page.locator('#txDate').input_value()==page.evaluate('localDate()')
    page.fill('#txAmount','1234');page.evaluate("$('txForm').requestSubmit();$('txForm').requestSubmit()")
    page.wait_for_function('!busy && !dirty && __saved.length===5');assert page.evaluate('__saved[4].upserts.length===1 && __saved[4].upserts[0].amount===1234')
    print('PASS: new entry uses today, repeated submit writes one record')
    # Block writes even when a stale editor remains open after an authorization change.
    page.click('#navAdd');page.locator('#modernCategoryGrid button').filter(has_text='Egyedi tétel').click();page.fill('#txAmount','5678');page.evaluate("role='viewer';$('txForm').requestSubmit()")
    assert page.evaluate('__saved.length===5');assert page.locator('#txError').inner_text();page.evaluate("role='owner';$('txDialog').close()")
    print('PASS: stale editor cannot write as viewer')
    # A duplicate invoice is shown once, conflicting amounts must not be prefilled.
    page.evaluate("""()=>{window.__showMail([{sourceKey:'a'.repeat(64),invoiceKey:'b'.repeat(64),title:'Teszt számla',subject:'Számla',messageId:'abcdef',account:'test@example.invalid',amount:100,status:'due'},{sourceKey:'c'.repeat(64),invoiceKey:'b'.repeat(64),title:'Teszt számla',subject:'Számla',messageId:'abcdef2',account:'test@example.invalid',amount:200,status:'paid'}])}""")
    assert page.locator('#gmailRows .panel').count()==1;assert 'Összeg nem olvasható' in page.locator('#gmailRows').inner_text();assert 'Eltérő' in page.locator('#gmailRows').inner_text();page.locator('#gmailClose').click()
    print('PASS: invoice conflict is not silently assigned an amount')
    page.evaluate(r"""()=>{window.__mockMailGrant();window.__mailFailure=false;window.__mailPage=0;window.__gmailMock=async(path,params)=>{if(path==='profile')return {emailAddress:'test@example.invalid'};if(path==='messages'){if(__mailFailure)throw Error('Synthetic network error');const index=params.pageToken?Number(params.pageToken.slice(4)):0;return {messages:[{id:['first','second','third','fourth'][index]}],nextPageToken:index<3?'page'+(index+1):null}};if(path.startsWith('messages/')){const id=path.split('/')[1];const text='Szállító: Minta Kft.\nFizetendő összeg: '+(id==='first'?'5 000':'7 000')+' Ft';return {id,payload:{mimeType:'text/plain',headers:[{name:'Subject',value:'Számla '+id},{name:'From',value:'billing@example.invalid'}],body:{data:btoa(unescape(encodeURIComponent(text))).replace(/\+/g,'-').replace(/\//g,'_')}}}};throw Error('Unexpected mocked Gmail request')}}""")
    # Reset display from previous injected rows to exercise real scan() with synthetic messages.
    page.evaluate("window.__showMail([]);$('gmailReview').close()")
    r=page.evaluate('window.__scanMail()');assert sorted(x['amount'] for x in r)==[5000,7000,7000],r
    page.evaluate('__mailPage=1');r=page.evaluate('window.__scanMail(true)');assert sorted(x['amount'] for x in r)==[5000,7000,7000,7000],r
    page.evaluate('__mailFailure=true');r=page.evaluate('window.__scanMail()');assert len(r)==4,r;assert 'Synthetic network error' in page.locator('#gmailStatus').inner_text()
    print('PASS: actual scan flow retains earlier pages and preserves list on refresh failure')
    # Bank UI only opens by explicit user action; Gmail scanning never invokes it.
    assert not page.locator('#bankSandboxDialog').is_visible()
    page.evaluate("""()=>{const prior=window.fetch;window.__bankCalls=[];window.fetch=async(url,opt)=>{if(String(url).endsWith('/bank-sandbox')){const p=JSON.parse(opt.body);__bankCalls.push(p.action);if(p.action!=='status'||!opt.headers['X-Finance-MFA']||!opt.headers['X-Finance-Session'])throw Error('Incorrect bank request');return new Response(JSON.stringify({environment:'SANDBOX',banks:[{name:'Mock ASPSP',supported:true},{name:'Other bank',supported:false}]}),{status:200})}return prior(url,opt)}}""")
    page.locator('#appMain .tabs [data-view="settings"]').tap();page.locator('#bankSandboxOpen').click();assert page.locator('#bankSandboxDialog').is_visible();assert page.evaluate('__bankCalls.length===0');page.locator('#bankTechnical summary').click();page.locator('#bankSandboxCheck').click();page.wait_for_function("!$('bankSandboxStart').disabled");assert page.locator('#bankSandboxSelect').input_value()=='Mock ASPSP';assert page.evaluate('__bankCalls.length===1 && __bankCalls[0]==="status"');page.locator('#bankSandboxDialog [data-close="bankSandboxDialog"]').click();assert not page.locator('#bankSandboxDialog').is_visible()
    print('PASS: Gmail scan does not open bank; explicit bank status mock and close')
    assert not errors,errors
    browser.close()
