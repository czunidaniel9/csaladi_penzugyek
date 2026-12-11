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
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']); context=browser.new_context(service_workers='block',viewport={'width':390,'height':844},color_scheme='dark',accept_downloads=True); page=context.new_page(); errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    import re
    html=(P/'index.html').read_text();html=re.sub(r'<script src="/([^"/]+)"></script>',lambda m:'<script>'+ (P/m[1]).read_text().replace('</script','<\\/script')+'</script>',html)
    # about:blank is not an HTTPS context: stub only browser preference storage.
    html=html.replace('<script>', '<script>const prefStorage=new Map();Object.defineProperty(window,"localStorage",{value:{getItem:k=>prefStorage.get(k)||null,setItem:(k,v)=>prefStorage.set(k,String(v)),removeItem:k=>prefStorage.delete(k)}});</script><script>',1)
    html=html.replace('function paint(){syncOwner();','window.__fakeHomeMail=(items)=>{syncOwner();pending=items;paint()};function paint(){syncOwner();',1)
    page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');
    for sheet in ['layout-v033.css','touch-v0353.css','mobile-v0354.css','modern-v03525.css','experience-v03532.css']: page.add_style_tag(content=(P/sheet).read_text());
    page.evaluate('()=>{'+fixture+'}');page.wait_for_timeout(100)
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    page.set_default_timeout(4000)
    assert page.locator('#v033Summary .modern-metrics').inner_text().count('Ft')==3
    assert '5 000 Ft' in page.locator('#v033Summary .modern-metrics').inner_text()
    assert '1 000 Ft' in page.locator('#v033Summary .modern-metrics').inner_text()
    assert '3 923 Ft' in page.locator('#v033Summary .modern-metrics').inner_text()
    # Savings transfer reduces available balance but not total assets or spending.
    page.evaluate("""()=>{data.accounts.push({id:'saving-test',name:'Megtakarítás',kind:'savings',owner:'p',opening:0});data.transactions.push({id:'save-test',type:'save',amount:1000,date:localDate(),category:'Megtakarítás',from:'b',to:'saving-test',status:'paid',name:'Teszt',fixed:false,note:''});render()}""")
    assert '2 923 Ft' in page.locator('#v033Summary .modern-metrics > div').nth(2).inner_text()
    page.evaluate("document.documentElement.dataset.financeTheme='light'")
    assert page.locator('.look-hero').evaluate('(e)=>getComputedStyle(e).color')=='rgb(72, 122, 100)'
    page.evaluate("document.documentElement.style.setProperty('--user-accent','#123456')")
    assert page.locator('.look-hero').evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(255, 228, 138)'
    assert page.locator('#navAdd').evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(18, 52, 86)'
    page.evaluate("document.documentElement.style.setProperty('--user-accent','#FFE48A')")
    page.screenshot(path='/mnt/data/szin-final-home.png')
    page.evaluate("document.getElementById('content').insertAdjacentHTML('beforeend',savingsPanel(period()))")
    panel=page.locator('.savings-panel').last
    assert panel.locator('.savings-metrics>div').first.evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(255, 228, 138)'
    assert panel.locator('polyline').evaluate('(e)=>getComputedStyle(e).stroke')=='rgb(72, 122, 100)'
    assert panel.locator('rect[fill=\"var(--green)\"]').first.evaluate('(e)=>getComputedStyle(e).fill')=='rgb(128, 182, 155)'
    panel.screenshot(path='/mnt/data/szin-final-savings.png')
    page.evaluate("document.documentElement.dataset.financeTheme='dark'")
    assert panel.locator('polyline').evaluate('(e)=>getComputedStyle(e).stroke')=='rgb(128, 182, 155)'
    panel.screenshot(path='/mnt/data/szin-final-savings-dark.png')
    page.evaluate("document.documentElement.dataset.financeTheme='light';document.querySelectorAll('.savings-panel').forEach(e=>e.remove())")
    print('PASS: summary, scoped accent, savings palette light/dark')

    assert '3 923 Ft' in page.locator('#modernHomeExtras .modern-balance').inner_text()
    page.evaluate("()=>{data.transactions.push({id:'withdraw-test',type:'withdraw',amount:250,date:localDate(),category:'Megtakarítás',from:'saving-test',to:'b',status:'paid',name:'Teszt',fixed:false,note:''});render()}")
    assert '3 173 Ft' in page.locator('#v033Summary .modern-metrics > div').nth(2).inner_text()
    page.evaluate("()=>{data.transactions.find(t=>t.id==='save-test').amount=500;render()}")
    assert '3 673 Ft' in page.locator('#v033Summary .modern-metrics > div').nth(2).inner_text()
    page.evaluate("()=>{data.transactions=data.transactions.filter(t=>!['save-test','withdraw-test'].includes(t.id));data.accounts=data.accounts.filter(a=>a.id!=='saving-test');render()}")
    assert '3 923 Ft' in page.locator('#v033Summary .modern-metrics > div').nth(2).inner_text()

    assert page.locator('#v033Recent .modern-row').count()==4
    assert page.locator('#v033Recent .modern-row').filter(has_text='Tervezett').count()==1
    assert page.locator('#v033Recent .modern-day-head').count()==1
    assert '12 000 Ft' not in page.locator('#v033Recent .modern-day-head').inner_text()
    assert page.locator('#v033Recent').is_visible()
    # Compact summary is immediately followed by the ledger; every row is an actual
    # edit button with unique transaction identity, not a nested control.
    assert sorted(page.locator('#v033Recent .modern-row').evaluate_all('(bs)=>bs.map(b=>b.dataset.txId)'))==['t1','t2','t3','t4']
    assert page.locator('#v033Recent .modern-row button').count()==0
    summary_box=page.locator('#v033Summary').bounding_box();ledger_box=page.locator('#v033Recent').bounding_box()
    assert 0<=ledger_box['y']-(summary_box['y']+summary_box['height'])<=24
    assert summary_box['height']<=250  # v0.35.42: larger header island at the owner's request
    assert page.evaluate("new Set([...document.querySelectorAll('#v033Recent .modern-row .modern-icon')].map(e=>getComputedStyle(e).backgroundColor)).size>=3")
    # v0.35.42: the eye button sits inside the yellow header card, as in the approved reference.
    assert page.locator('#lookPrivacy').is_visible()
    page.click('#lookPrivacy');assert page.locator('#lookPrivacy').is_visible() and page.locator('#lookPrivacy').get_attribute('aria-pressed')=='true';assert page.locator('#v033Summary').is_visible();assert '••• Ft' in page.locator('#v033Summary').inner_text();page.click('#lookPrivacy');assert page.locator('#v033Summary').is_visible()
    assert 'Szinkronizálva' in page.locator('#modernSyncStatus').inner_text()
    assert page.locator('#quickPanel').is_hidden()
    assert page.locator('#modernDailyThought').inner_text()==page.evaluate('financeModern.dailyThought()')
    assert page.locator('#modernHomeInvoices').is_visible()
    assert page.locator('#modernHomeInvoices').bounding_box()['y']>=page.locator('#v033Recent').bounding_box()['y']+page.locator('#v033Recent').bounding_box()['height']-1
    extras=page.locator('#modernHomeExtras').bounding_box();invoices=page.locator('#modernHomeInvoices').bounding_box()
    assert extras['y']>=invoices['y']+invoices['height']-1
    assert page.locator('#financeFinalPanel').bounding_box()['y']>=extras['y']+extras['height']-1
    assert page.locator('.budget-summary').bounding_box()['y']>=extras['y']+extras['height']-1
    assert page.locator('#gmailNotice').is_hidden()
    page.evaluate("""__fakeHomeMail([{sourceKey:'z'.repeat(64),title:'Fiktív számla',subject:'Titkos levéltörzs',messageId:'fixture',account:'example@example.invalid',amount:56.78,amountExact:56.78,status:'due',dueDate:'2026-12-07'}])""")
    assert page.locator('#modernHomeInvoices .modern-invoice-row').count()==1
    assert 'Fiktív számla' in page.locator('#modernHomeInvoices').inner_text()
    assert 'Titkos levéltörzs' not in page.locator('#modernHomeInvoices').inner_text()
    assert '56,78' in page.locator('#modernHomeInvoices .modern-invoice-amount').inner_text()
    page.evaluate("$('privacyToggle').click()")
    assert page.locator('#v033Recent').is_visible()
    assert page.locator('#modernHomeInvoices').is_visible()
    assert 'Fiktív számla' in page.locator('#modernHomeInvoices').inner_text()
    assert '56,78' not in page.locator('#modernHomeInvoices').inner_text()
    assert '1 000 Ft' not in page.locator('#v033Summary').inner_text()
    assert 'Bevásárlás' in page.locator('#v033Recent').inner_text()
    assert '••• Ft' in page.locator('#v033Recent').inner_text()
    assert page.locator('#financeFinalPanel').is_visible()
    assert 'Nettó vagyon: ••• Ft' in page.locator('#financeFinalPanel').inner_text()
    assert page.locator('#modernHomeExtras').is_visible()
    assert page.evaluate('fmt(1234.56)')=='••• Ft'
    assert page.evaluate('formatLedgerMoney(1234.56)')=='1 234,56 Ft'
    page.evaluate("$('privacyToggle').click()")
    assert '1 000 Ft' in page.locator('#v033Summary').inner_text()
    assert page.evaluate("weekRange('2026-W53').end")=='2027-01-03'
    assert page.evaluate("weekRange('2027-W53')") is None
    page.evaluate("$('periodMode').value='week';$('weekInput').value='2026-W53';render()")
    assert page.evaluate('period().start')=='2026-12-28'
    page.evaluate('monthMove(1)')
    assert page.evaluate("$('weekInput').value")=='2027-W01'
    page.evaluate("$('periodMode').value='month';setPeriodDate(localDate());render()")
    page.evaluate("()=>{const old=activeSpace;try{activeSpace='scope-qa';window.financeGmailHomePaint()}finally{activeSpace=old;window.financeGmailHomePaint()}}")
    assert page.locator('#modernHomeInvoices .modern-invoice-row').count()==0
    assert page.evaluate('__saved.length===0')

    assert page.get_by_role('heading',name='Saját vagyon',exact=True).is_visible()
    assert page.get_by_text('Nettó vagyon: 3 923 Ft',exact=True).is_visible()
    # Primary navigation positions, not merely labels.
    for width in [320,360,390,430,768,1280]:
        page.set_viewport_size({'width':width,'height':844})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),width
        assert page.evaluate("getComputedStyle(document.querySelector('.modern-metrics')).gridTemplateColumns.split(' ').length===3"),width
        assert page.evaluate("[...document.querySelectorAll('.modern-metrics > div,.modern-row')].every(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})"),width
        # Hero: title must not run under the buttons; amounts must not touch each other (v0.35.42 regression).
        assert page.evaluate("(()=>{const h=document.querySelector('.look-hero h2'),a=document.querySelector('.look-hero .modern-month-actions');if(!h||!a)return true;const rg=document.createRange();rg.selectNodeContents(h);const t=rg.getBoundingClientRect();if(t.right>a.getBoundingClientRect().left+1)return false;const s=[...document.querySelectorAll('.look-hero .modern-metrics strong')].map(e=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect()});const H=document.querySelector('.look-hero').getBoundingClientRect();return s.every((r,i)=>r.right<=H.right-4&&(i==0||r.left>=s[i-1].right+2))})()"),(width,page.evaluate("JSON.stringify([...document.querySelectorAll('.look-hero h2,.look-hero .modern-month-actions,.look-hero .modern-metrics strong')].map(e=>{const r=document.createRange();r.selectNodeContents(e);const b=r.getBoundingClientRect();return [e.className||e.tagName,Math.round(b.left),Math.round(b.right)]}))"))
        assert page.evaluate("$('navAdd').getBoundingClientRect().height >= (innerWidth<=350?64:innerWidth<=600?72:80)"),width
        assert page.evaluate("(()=>{const b=$('navAdd').getBoundingClientRect();return [...document.querySelectorAll('#appMain .tabs button:not(#navAdd)')].filter(e=>e.getBoundingClientRect().width>0).every(e=>{const r=e.getBoundingClientRect();return b.right<=r.left+1||b.left>=r.right-1})})()"),width
        assert page.evaluate("Math.abs($('navAdd').getBoundingClientRect().x+$('navAdd').getBoundingClientRect().width/2-innerWidth/2)<3"),(width,page.evaluate("JSON.stringify([...document.querySelectorAll('#appMain .tabs button')].map(b=>[b.textContent,getComputedStyle(b).order,getComputedStyle(b).display,b.getBoundingClientRect().x,b.getBoundingClientRect().width]))"))
        # The raised circle must project above the actual navigation surface and remain clickable there.
        assert page.evaluate("(()=>{const b=$('navAdd').getBoundingClientRect(),n=$('navAdd').closest('nav').getBoundingClientRect();const lift=n.top-b.top;return lift>=10&&lift<=18&&b.bottom<=n.bottom&&$('navAdd').contains(document.elementFromPoint(b.x+b.width/2,b.y+lift/2))})()"), (width,page.evaluate("JSON.stringify([$ ('navAdd').getBoundingClientRect(),$('navAdd').closest('nav').getBoundingClientRect()])"))
    page.set_viewport_size({'width':390,'height':844})
    import os
    if os.environ.get('MODERN_SCREENSHOTS'): page.screenshot(path='/tmp/modern-home.png')
    page.click('#modernPeriod');assert page.locator('#appMain .toolbar').is_visible();page.click('#modernPeriod');assert page.locator('#appMain .toolbar').is_hidden()
    b=page.locator('#navAdd').bounding_box(); page.mouse.click(b['x']+b['width']/2,b['y']+7);assert page.locator('#txDialog').is_visible();page.click('#compactClose');page.evaluate("view='transactions';render()");page.click('#fullAddChooser');assert page.locator('#modernAdd').is_visible()
    assert page.locator('#modernFavoriteGrid,#modernFavorites').count()==0
    assert page.locator('#modernCategoryGrid button').first.get_attribute('data-category')=='Bevásárlás'
    assert page.evaluate("(()=>{const a=[...document.querySelectorAll('#modernCategoryGrid [data-category]')];return new Set(a.map(b=>JSON.stringify([b.dataset.category,b.dataset.fixed]))).size===a.length;})()")
    assert page.locator('#modernCategoryGrid [data-category]').count()==len(page.evaluate("financeCategories.ranked(financeCategories.tiles(baseCategories(),'expense'))"))
    assert page.locator('#modernSuggestedGrid button').count()==0
    assert page.locator('#modernCategoryGrid [data-category]').nth(1).get_attribute('data-category')=='Cigaretta'
    assert page.locator('#modernCategoryGrid [data-category=Tankolás]').count()==1
    assert page.locator('#modernCategoryGrid [data-category=Rezsi]').count()==1
    assert page.evaluate('__saved.length===0')
    if os.environ.get('MODERN_SCREENSHOTS'): page.screenshot(path='/tmp/modern-expense.png')
    for width in [320,360,390,430,768,1280]:
        page.set_viewport_size({'width':width,'height':844})
        assert page.evaluate("$('modernAdd').scrollWidth <= $('modernAdd').clientWidth+1"),width
        assert page.evaluate("$('modernTextNext').getBoundingClientRect().right<=innerWidth && $('modernPhoto').getBoundingClientRect().right<=innerWidth"),width
    page.set_viewport_size({'width':390,'height':844})
    # Real long-press dragging on the category grid, not only the edit dialog.
    def tile_center(name):
        r=page.locator('#modernCategoryGrid [data-category="'+name+'"]').bounding_box()
        return r['x']+r['width']/2,r['y']+r['height']/2
    def category_order(): return page.locator('#modernCategoryGrid [data-category]').evaluate_all('(bs)=>bs.map(b=>b.dataset.category)')
    before=category_order(); first,second=before[:2]
    assert page.evaluate("getComputedStyle(document.querySelector('#modernCategoryGrid [data-category] span')).userSelect==='none'")
    assert page.evaluate("!document.querySelector('#modernCategoryGrid [data-category]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))")
    a,b=tile_center(first),tile_center(second)
    page.mouse.move(*a);page.mouse.down();page.wait_for_timeout(520)
    assert page.locator('.modern-drag-ghost').count()==1
    page.mouse.move(*b,steps=6);assert category_order()==before
    assert page.locator('.modern-drag-target').get_attribute('data-category')==second
    page.mouse.up();assert page.locator('#txDialog').is_hidden();assert page.locator('#modernAdd').is_visible()
    assert category_order()==[second,first]+before[2:]
    assert page.evaluate("prefStorage.has('finance-categories-v03528:'+JSON.stringify([session.user.id,activeSpace,'expense']))")
    page.click('#modernCancel');page.evaluate("view='transactions';render()");page.click('#fullAddChooser');assert category_order()==[second,first]+before[2:]
    page.click('[data-modern-type=income]');assert category_order()[0]=='Főállás';page.click('[data-modern-type=expense]')
    # Long press then release without dragging must never open an entry.
    a=tile_center(second);page.mouse.move(*a);page.mouse.down();page.wait_for_timeout(520);page.mouse.up()
    assert page.locator('#modernAdd').is_visible() and page.locator('#txDialog').is_hidden()
    # Chromium touchscreen protocol; native vertical scroll stays possible before holding.
    cdp=context.new_cdp_session(page);cdp.send('Emulation.setTouchEmulationEnabled',{'enabled':True,'maxTouchPoints':1})
    def touch(kind,point=None): cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if point is None else [{'x':point[0],'y':point[1],'id':0}]})
    a,b=tile_center(second),tile_center(first)
    touch('touchStart',a);page.wait_for_timeout(520);assert page.locator('.modern-drag-ghost').count()==1
    touch('touchMove',b);assert page.locator('.modern-drag-target').get_attribute('data-category')==first
    touch('touchEnd');assert category_order()==before and page.locator('#txDialog').is_hidden()
    # A scroll gesture must not promote into a drag, even if the finger remains down.
    a=tile_center(first);touch('touchStart',a);touch('touchMove',(a[0],a[1]-60));touch('touchMove',(a[0],a[1]-120));page.wait_for_timeout(520)
    assert page.locator('.modern-drag-ghost').count()==0
    touch('touchEnd');assert category_order()==before and page.locator('#txDialog').is_hidden()
    cdp.send('Emulation.setTouchEmulationEnabled',{'enabled':False});cdp.detach()
    page.evaluate("$('modernAddBody').scrollTop=0")
    assert page.evaluate('__saved.length===0')
    page.fill('#modernCategorySearch','Bevásárlás');assert page.locator('#modernCategoryGrid button').count()==1;page.locator('#modernCategoryGrid button').click();assert page.locator('#txDialog').is_visible();assert page.locator('#txCategory').input_value()=='Bevásárlás';page.fill('#txAmount','1234');page.evaluate("$('txForm').requestSubmit()");page.wait_for_function('!busy && !dirty && __saved.length===1');assert page.evaluate("__saved[0].upserts[0].amount===1234 && __saved[0].upserts[0].type==='expense'")
    # Category creation must not persist on cancel.
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');page.fill('#modernCategorySearch','Háziállatok');page.locator('#modernCategoryGrid button').click();assert page.locator('#txCategory').input_value()=='Háziállatok';page.click('#compactClose');assert page.evaluate("__saved.length===1 && !(data.categories||baseCategories()).variable.includes('Háziállatok')")
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');page.fill('#modernCategorySearch','Háziállatok');page.locator('#modernCategoryGrid button').click();page.fill('#txAmount','900');page.evaluate("$('txForm').requestSubmit()");page.wait_for_function('!busy && !dirty && __saved.length===2');assert page.evaluate("data.categories.variable.includes('Háziállatok') && __saved[1].upserts[0].category==='Háziállatok'")
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');page.click('[data-modern-type=income]');assert page.locator('#modernCategoryGrid button').filter(has_text='Főállás').count()==1
    assert page.locator('#modernCategoryGrid [data-category="Egyéb bevétel"] .tone-money').count()==1
    assert page.locator('#modernCategoryGrid button').first.get_attribute('data-category')=='Főállás'
    assert page.locator('#modernCategoryGrid .tone-food').count()==0
    assert page.locator('.modern-segments [aria-pressed=true]').count()==1
    assert page.evaluate("getComputedStyle(document.querySelector('[data-modern-type=expense]')).backgroundColor!==getComputedStyle(document.querySelector('[data-modern-type=income]')).backgroundColor")
    assert page.locator('#modernTextNext').bounding_box()['height']>page.locator('#modernVoice').bounding_box()['height']
    if os.environ.get('MODERN_SCREENSHOTS'): page.screenshot(path='/tmp/modern-income.png')
    page.fill('#modernText','Főállás 2500');page.click('#modernTextNext');assert page.locator('#txType').input_value()=='income';assert page.locator('#txCategory').input_value()=='Főállás';assert page.evaluate('__saved.length===2');page.evaluate("$('txForm').requestSubmit()");page.wait_for_function('!busy && !dirty && __saved.length===3');assert page.evaluate("__saved[2].upserts[0].type==='income' && __saved[2].upserts[0].amount===2500")
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');page.fill('#modernText','Lidl 500 és 600');page.click('#modernTextNext');assert page.locator('#modernInputStatus').inner_text();assert page.locator('#txDialog').is_hidden();assert page.evaluate('__saved.length===3');page.click('[data-modern-type=transfer]');assert page.locator('#modernTransferNext').is_disabled();page.select_option('#modernFrom','a');assert page.locator('#modernTo option[value=a]').count()==0;page.select_option('#modernTo','b');assert page.locator('#modernTransferNext').is_enabled()
    if os.environ.get('MODERN_SCREENSHOTS'): page.screenshot(path='/tmp/modern-transfer.png')
    page.click('#modernTransferNext');assert page.locator('#txType').input_value()=='transfer';assert page.locator('#txFrom').input_value()=='a';assert page.locator('#txTo').input_value()=='b';page.fill('#txAmount','500');page.evaluate("$('txForm').requestSubmit()");page.wait_for_function('!busy && !dirty && __saved.length===4');assert page.evaluate("__saved[3].upserts[0].type==='transfer' && __saved[3].upserts[0].from==='a' && __saved[3].upserts[0].to==='b'")
    # Existing savings account type and category selection; use only synthetic data.
    page.evaluate("data.accounts.push({id:'s',name:'Megtakarítás',owner:'p',kind:'savings',opening:0});__state.accounts=data.accounts;render()")
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');page.click('[data-modern-type=transfer]');page.select_option('#modernFrom','a');page.select_option('#modernTo','s');assert page.locator('#modernSavingWrap').is_visible();assert page.locator('#modernTransferNext').is_disabled();page.select_option('#modernSavingCategory',index=1);page.click('#modernTransferNext');assert page.locator('#txType').input_value()=='save';assert page.locator('#txFrom').input_value()=='a';assert page.locator('#txTo').input_value()=='s';page.click('#compactClose');assert page.evaluate('__saved.length===4')
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');page.click('[data-modern-type=transfer]');page.select_option('#modernFrom','s');page.select_option('#modernTo','a');page.select_option('#modernSavingCategory',index=1);page.click('#modernTransferNext');assert page.locator('#txType').input_value()=='withdraw';assert page.locator('#txFrom').input_value()=='s';assert page.locator('#txTo').input_value()=='a';page.click('#compactClose')
    # New input path preserves fractional amounts after server capability was verified.
    page.evaluate("financeMoney.setRelease('0.35.22-minor')")
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');page.fill('#modernText','Bevásárlás 1234,56');page.click('#modernTextNext');assert page.locator('#txCategory').input_value()=='Bevásárlás';assert page.evaluate("parseAmount($('txAmount').value)===1234.56");page.evaluate("$('txForm').requestSubmit()");page.wait_for_function('!busy && !dirty && __saved.length===5');assert page.evaluate('__saved[4].upserts[0].amount===1234.56')
    # Existing Gmail entry route, no actual Gmail/network traffic in this fixture.
    page.evaluate("view='overview';render()");page.click('#modernHomeGmail');assert page.locator('#gmailReview').is_visible();page.click('#gmailClose');assert page.evaluate('__saved.length===5')
    page.locator('nav.tabs [data-view=settings]').click();page.locator('details.v033-group').filter(has_text='Megjelenés ezen az eszközön').locator('summary').click();page.locator('#financeTheme').select_option('dark');page.locator('nav.tabs [data-view=overview]').click();assert page.evaluate("document.documentElement.dataset.financeTheme==='dark' && getComputedStyle(document.documentElement).getPropertyValue('--modern-gold').trim()==='#FFE48A'")
    if os.environ.get('MODERN_SCREENSHOTS'): page.screenshot(path='/tmp/modern-dark.png')
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');assert page.locator('#modernAdd').is_visible();page.click('#modernCancel');assert page.locator('#modernAdd').is_hidden()
    # v0.35.28: preferences never alter the ledger; cancellation discards fixed toggle and note.
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');page.click('#modernFavoriteEdit')
    editor=page.locator('dialog.category-editor');assert editor.is_visible()
    editor.get_by_role('button',name='Cigaretta elrejtése').click()
    editor.get_by_role('button',name='Sport kedvenc').click()
    editor.get_by_role('button',name='Mentés',exact=True).click()
    assert page.locator('#modernCategoryGrid [data-category=Cigaretta]').count()==0
    assert page.locator('#modernCategoryGrid [data-category]').first.get_attribute('data-category')=='Sport'
    favorites_order=category_order();a,b=tile_center('Sport'),tile_center(favorites_order[1])
    page.mouse.move(*a);page.mouse.down();page.wait_for_timeout(520);page.mouse.move(*b,steps=4);assert page.locator('.modern-drag-target').count()==0;page.mouse.up()
    assert category_order()==favorites_order and page.locator('#txDialog').is_hidden()
    page.locator('#modernCategoryGrid [data-category=Tankolás]').click()
    assert page.locator('#txNote').is_visible()
    flag=page.locator('#tileEntryExtras input[type=checkbox]');assert flag.is_visible()
    flag.check();assert page.evaluate("txCategoryFixed()")
    page.fill('#txNote','Motor teszt');page.click('#compactClose')
    assert page.evaluate('__saved.length===5')
    page.click('#financeAssistantOpen')
    assert page.locator('#financeAssistantDialog').is_visible()
    page.get_by_role('button',name='Keresés',exact=True).click()
    page.get_by_role('searchbox',name='Tételkeresés').fill('Bevásárlás')
    assert page.locator('#financeAssistantDialog').get_by_role('button').filter(has_text='Bevásárlás').count()>0
    page.locator('#financeAssistantDialog').get_by_role('button',name='Bezárás',exact=True).click()
    # Permission revocation closes chooser; no writes possible.
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');a=tile_center('Sport');page.mouse.move(*a);page.mouse.down();page.wait_for_timeout(520);assert page.locator('.modern-drag-ghost').count()==1
    page.evaluate("role='viewer';render();updateControls()");page.mouse.up();assert page.locator('#modernAdd').is_hidden();assert page.locator('#navAdd').is_disabled();assert page.evaluate('__saved.length===5');page.wait_for_function("!document.querySelector('.modern-drag-ghost')")
    # v0.35.29: new tracking data are metadata-only; no ledger mutation.
    page.evaluate("role='owner';view='overview';render();updateControls()")
    page.click('#financeOrganizerAlerts')
    org=page.locator('#financeOrganizerDialog')
    assert org.is_visible()
    org.get_by_role('button',name='Hitelek és részletfizetések',exact=True).click()
    org.get_by_role('button',name='+ Hozzáadás',exact=True).click()
    org.locator('[name=name]').fill('Teszt hitel')
    org.locator('[name=original]').fill('300000')
    org.locator('[name=remaining]').fill('200000.55')
    org.locator('[name=payment]').fill('15000')
    org.locator('[name=next]').fill('2027-01-01')
    org.locator('[name=end]').fill('2028-01-01')
    org.get_by_role('button',name='Mentés',exact=True).click()
    page.wait_for_function('!busy && !dirty && __saved.length===6')
    assert page.evaluate("__saved[5].upserts.length===0 && __saved[5].deletes.length===0 && __state.organizerV1.debts[0].remaining===200000.55")
    page.click('#financeOrganizerAlerts')
    org.get_by_role('button',name='Autó és motor',exact=True).click()
    org.get_by_role('button',name='+ Hozzáadás',exact=True).click()
    org.locator('[name=name]').fill('Teszt autó')
    org.locator('[name=inspection]').fill('2027-05-01')
    org.get_by_role('button',name='Mentés',exact=True).click()
    page.wait_for_function('!busy && !dirty && __saved.length===7')
    assert page.evaluate("__saved[6].upserts.length===0 && __state.organizerV1.vehicles.length===1")
    page.click('#financeOrganizerAlerts')
    org.get_by_role('button',name='Tervezett kiadások',exact=True).click()
    org.get_by_role('button',name='+ Hozzáadás',exact=True).click()
    org.locator('[name=name]').fill('Nyaralás')
    org.locator('[name=amount]').fill('120000')
    org.locator('[name=saved]').fill('30000')
    org.locator('[name=due]').fill('2027-07-01')
    org.get_by_role('button',name='Mentés',exact=True).click()
    page.wait_for_function('!busy && !dirty && __saved.length===8')
    assert page.evaluate("__saved[7].upserts.length===0 && __state.organizerV1.targets.length===1")
    page.click('#financeOrganizerAlerts')
    org.get_by_role('button',name='Emlékeztetők',exact=True).click()
    org.locator('[name=days]').select_option('7')
    org.get_by_role('button',name='Beállítások mentése',exact=True).click()
    assert page.evaluate('__saved.length===8')
    org.get_by_role('button',name='iPhone gyorselérés',exact=True).click()
    assert org.locator('a[href$="quick=receipt"]').count()==1
    org.get_by_role('button',name='Bezárás',exact=True).click()
    # Read-only users can consult but never edit tracking metadata.
    page.evaluate("role='viewer';render();updateControls()")
    page.click('#financeOrganizerAlerts')
    org.get_by_role('button',name='Hitelek és részletfizetések',exact=True).click()
    assert org.get_by_role('button',name='+ Hozzáadás',exact=True).count()==0
    assert org.get_by_role('button',name='Módosítás',exact=True).count()==0
    assert page.evaluate('__saved.length===8')
    org.get_by_role('button',name='Bezárás',exact=True).click()
    # Direct row tap, horizontal disclosure and confirmed deletion use the existing ledger.
    page.evaluate("role='owner';view='overview';render();updateControls()")
    row=page.locator('.modern-row[data-tx-id="t1"]')
    assert row.count()==1
    row.click();detail=page.locator('#modernTxDetail');assert detail.is_visible();assert 'Bevásárlás' in detail.inner_text();assert '1 000 Ft' in detail.inner_text();detail.get_by_role('button',name='Szerkesztés').click();assert page.locator('#txDialog').is_visible();page.click('#compactClose')
    page.evaluate("$('privacyToggle').click()");row.click();assert '••• Ft' in detail.inner_text() and '1 000 Ft' not in detail.inner_text();detail.get_by_role('button',name='Vissza').click();page.evaluate("$('privacyToggle').click()")
    shell=page.locator('.finance-row-shell').filter(has=row)
    page.evaluate("""()=>{const row=document.querySelector('.modern-row[data-tx-id=t1]');const t=(x,y)=>({identifier:2,clientX:x,clientY:y});for(const [n,ts,cs] of [['touchstart',[t(150,10)],[]],['touchmove',[t(60,45)],[]],['touchend',[],[t(60,45)]]]){const e=new Event(n,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:ts},changedTouches:{value:cs}});row.dispatchEvent(e);}}""")
    assert shell.locator('.finance-row-actions').is_hidden()
    page.evaluate("""()=>{const row=document.querySelector('.modern-row[data-tx-id=t1]');const t=(x,y)=>({identifier:2,clientX:x,clientY:y});for(const [n,ts,cs] of [['touchstart',[t(170,10)],[]],['touchmove',[t(65,11)],[]],['touchend',[],[t(65,11)]]]){const e=new Event(n,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:ts},changedTouches:{value:cs}});row.dispatchEvent(e);}}""")
    assert shell.locator('.finance-row-actions').is_visible()
    assert page.locator('#txDialog').is_hidden() and page.evaluate('__saved.length')==8
    shell.locator('.finance-row-edit').click()
    assert page.locator('#txDialog').is_visible() and page.evaluate("editing==='t1'")
    page.click('#compactClose')
    page.evaluate('window.confirm=()=>false')
    shell.locator('.finance-row-menu').focus();page.keyboard.press('Enter');shell.locator('.finance-row-delete').click()
    assert page.evaluate("__saved.length===8 && data.transactions.some(t=>t.id==='t1')")
    page.evaluate('window.confirm=()=>true')
    row.click();detail.get_by_role('button',name='Törlés').click()
    page.wait_for_function("!busy&&!dirty&&__saved.length===9")
    assert page.evaluate("__saved[8].deletes.length===1 && __saved[8].deletes[0]==='t1' && __saved[8].upserts.length===0")
    assert row.count()==0
    page.evaluate("role='viewer';render();updateControls()")
    assert page.locator('.finance-row-menu').first.is_disabled()
    assert not errors,errors
    print('PASS: new responsive dashboard, period totals and daily list, central plus, category and text entry, optional category lifecycle, transfer/savings directions, exact existing save, read-only gate, no network.')
    browser.close()
