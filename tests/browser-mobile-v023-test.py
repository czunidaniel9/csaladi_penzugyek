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
    page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');page.evaluate('()=>{'+fixture+'}');page.wait_for_timeout(100)
    assert page.evaluate('document.documentElement.dataset.financeTheme')=='light'
    assert page.evaluate('getComputedStyle(document.documentElement).colorScheme')=='light'
    page.locator('#authPanel [data-theme-choice=dark]').click();assert page.evaluate('getComputedStyle(document.documentElement).colorScheme')=='dark'
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    page.add_style_tag(content=(P/'layout-v033.css').read_text());page.add_style_tag(content=(P/'modern-v03525.css').read_text());assert page.locator('#quickPanel').is_hidden();page.click('#navAdd');assert page.locator('#modernCategoryGrid button').count()>=32;assert page.locator('#modernCategoryGrid button').filter(has_text='Egyedi tétel').count()==1;page.click('#modernCancel')
    for width in [320,360,390,430,768,1280]:
        page.set_viewport_size({'width':width,'height':844})
        page.click('#navAdd');assert page.evaluate("[...$('modernCategoryGrid').querySelectorAll('button')].every(b=>b.getBoundingClientRect().height>=95&&b.getBoundingClientRect().width>=48)"),width
        assert page.evaluate("parseFloat(getComputedStyle($('modernCategoryGrid')).gap)>=4")
        assert page.evaluate("$('modernPhoto').getBoundingClientRect().height>=44")
        page.click('#modernCancel');assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),(width,page.evaluate('document.documentElement.scrollWidth'))
    print('PASS: default light even on dark OS, dark selection, touch sizes and no page overflow at 320–1280 px')
    page.set_viewport_size({'width':390,'height':844});page.locator('#appMain .tabs [data-view=settings]').click();page.locator('details.v033-group').filter(has_text='Megjelenés ezen az eszközön').locator('summary').click();page.locator('#appMain [data-theme-choice=light]').click();assert page.locator('#financeTheme').input_value()=='light';page.locator('#financeTheme').select_option('dark');assert page.locator('#appMain [data-theme-choice=dark]').get_attribute('aria-pressed')=='true';assert page.evaluate("JSON.parse(localStorage.getItem('finance-ui-v016')).theme")=='dark';page.locator('#appMain .tabs [data-view=overview]').click();page.click('#navAnalysis')
    chart_total=lambda category: page.locator(f'.v23-chart-card[data-type={category}] .v23-ring strong').inner_text().replace('\xa0','').replace('\u202f','').replace(' ','')
    assert chart_total('expense')=='1000Ft' and chart_total('income')=='5000Ft'
    page.locator('#appMain .tabs [data-view=transactions]').click();page.locator('.v23-calendar button.has-items').first.click();assert 'Bevásárlás' in page.locator('.v23-calendar').locator('..').inner_text()
    print('PASS: single theme preference, paid-only category totals, no transfer or planned inflation, calendar drill-down')
    page.locator('#appMain .tabs [data-view=overview]').click();page.click('#navAdd');page.locator('#modernCategoryGrid [data-category=Tankolás]').click();assert page.locator('#txCategory').input_value()=='Tankolás';assert page.locator('#txDate').input_value()==page.evaluate('localDate()');page.fill('#txAmount','1234');page.evaluate("$('txForm').requestSubmit();$('txForm').requestSubmit()")
    page.wait_for_function('!busy && !dirty && __saved.length===1');assert page.evaluate('__saved[0].upserts.length===1&&__saved[0].deletes.length===0');assert page.evaluate('__state.transactions.length===6');assert page.evaluate('__state.transactions.filter(t=>t.amount===1234).length===1');print('PASS: quick category reuses existing alias, double submit saves once, original entries preserved')
    page.locator('#appMain .tabs [data-view=settings]').click();page.click('#quickPrefs');page.locator('#quickPrefsList input[value=fuel]').uncheck();page.locator('#quickPrefsForm button.primary').click();page.locator('#appMain .tabs [data-view=overview]').click();page.click('#navAdd');assert page.locator('#modernCategoryGrid [data-category=Tankolás]').count()==1;assert page.locator('#modernCategoryGrid [data-category=Tankolás] small').count()==0;page.click('#modernCancel');print('PASS: favorite changes no financial writes')
    # about:blank lacks WebCrypto subtle in this runtime. Test orchestration with a mock encryptor; real encryption has separate Node tests.
    page.evaluate("()=>{window.__downloads=[];window.__encrypted=[];download=(name,content,type)=>__downloads.push({name,content,type});encryptBackup=async(v,p)=>{__encrypted.push(JSON.parse(JSON.stringify(v)));return {format:'test-envelope'}}}")
    page.locator('#appMain .tabs [data-view=settings]').click();page.click('#backupAllSpaces');page.fill('#allSpacesPassword','test-long-password');page.fill('#allSpacesConfirm','test-long-password');page.click('#allSpacesSubmit');page.wait_for_function('__downloads.length===1');assert page.evaluate("__encrypted[0].spaces.length===2&&__encrypted[0].spaces[0].state.transactions.length===6&&__encrypted[0].spaces[0].state.transactions.some(t=>t.date==='2024-01-01')&&__encrypted[0].spaces[1].state.transactions.length===0")
    page.wait_for_function("!$('allSpacesDialog').open && !busy");assert page.evaluate('__saved.length===1');print('PASS: multi-space export orchestration, all dates, no extra financial write; crypto tested separately')
    for flag in ['__fail','__dupe']:
        page.evaluate(f'window.{flag}=true');page.click('#backupAllSpaces');page.fill('#allSpacesPassword','test-long-password');page.fill('#allSpacesConfirm','test-long-password');page.click('#allSpacesSubmit');page.wait_for_function("!$('allSpacesSubmit').disabled && !!$('allSpacesStatus').textContent && !busy");assert page.evaluate('__downloads.length===1');page.click('#allSpacesCancel');page.evaluate(f'window.{flag}=false')
    page.evaluate("role='viewer';render();updateControls()");assert page.locator('#quickPanel').is_hidden();assert page.locator('#quick').is_disabled();print('PASS: fail closed on inaccessible or duplicate space; viewer cannot quick-edit')
    assert not errors,errors;browser.close()
