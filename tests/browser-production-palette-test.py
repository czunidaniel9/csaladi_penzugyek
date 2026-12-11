'''Real Chromium, inline test document and fully mocked secure Neon API. No network or production data.'''
import json,base64,time,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from fixture_secure import ENTER_FIXTURE
def capture(page,name):
    if os.environ.get("FINANCE_PREVIEW_DIR"):
        dest=Path(os.environ["FINANCE_PREVIEW_DIR"]);dest.mkdir(parents=True,exist_ok=True);page.screenshot(path=str(dest/name))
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
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']); context=browser.new_context(service_workers='block',viewport={'width':390,'height':844},color_scheme='light',accept_downloads=True); page=context.new_page(); errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    import re
    html=(P/'index.html').read_text();html=re.sub(r'<script src="/([^"/]+)"></script>',lambda m:'<script>'+ (P/m[1]).read_text().replace('</script','<\\/script')+'</script>',html)
    # about:blank is not an HTTPS context: stub only browser preference storage.
    html=html.replace('<script>', '<script>const prefStorage=new Map();Object.defineProperty(window,"localStorage",{value:{getItem:k=>prefStorage.get(k)||null,setItem:(k,v)=>prefStorage.set(k,String(v)),removeItem:k=>prefStorage.delete(k)}});</script><script>',1)
    page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');page.evaluate('()=>{'+fixture+'}');page.wait_for_timeout(100)
    assert page.evaluate('document.documentElement.dataset.financeTheme')=='light'
    assert page.evaluate('getComputedStyle(document.documentElement).colorScheme')=='light'
    page.locator('#authPanel [data-theme-choice=dark]').click();assert page.evaluate('getComputedStyle(document.documentElement).colorScheme')=='dark'
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    page.set_default_timeout(3000);
    for css in re.findall(r'<link[^>]*href="/([^"/]+\.css)"',html): page.add_style_tag(content=(P/css).read_text())
    page.locator('#authPanel [data-theme-choice=light]').count();page.evaluate("document.querySelector('[data-theme-choice=light]').click()");page.wait_for_timeout(200);assert page.evaluate("getComputedStyle(document.querySelector('.finance-row-front')).backgroundColor")=='rgb(255, 255, 255)';print(page.evaluate("({root:document.documentElement.className,theme:document.documentElement.dataset.financeTheme,paper:getComputedStyle(document.documentElement).getPropertyValue('--paper'),row:getComputedStyle(document.querySelector('.finance-row-front')).backgroundColor,scheme:getComputedStyle(document.documentElement).colorScheme})"));capture(page,'preview-home.png')
    for theme,expected in [('light','rgb(255, 249, 236)'),('dark','rgb(32, 39, 49)')]:
        page.evaluate("t=>document.documentElement.dataset.financeTheme=t",theme)
        print(theme,page.evaluate("getComputedStyle(document.querySelector('.look-hero')).backgroundColor"))
        assert page.evaluate("getComputedStyle(document.querySelector('.look-hero')).backgroundColor")==expected
    page.evaluate("document.documentElement.dataset.financeTheme='light'")
    page.evaluate("view='settings';render()")
    page.locator('#feedbackColor').fill('#123456')
    page.evaluate("view='overview';render()")
    page.wait_for_function("getComputedStyle($('navAdd')).backgroundColor==='rgb(18, 52, 86)'")
    print('custom',page.evaluate("getComputedStyle($('navAdd')).backgroundColor"))
    print(page.evaluate("({user:document.documentElement.style.getPropertyValue('--user-accent'),computed:getComputedStyle($('navAdd')).getPropertyValue('--user-accent'),inline:$('navAdd').getAttribute('style')})"))
    assert page.evaluate("getComputedStyle($('navAdd')).backgroundColor")=='rgb(18, 52, 86)'
    page.evaluate("view='settings';render()")
    page.locator('#feedbackResetColor').click()
    page.evaluate("view='overview';render()")
    page.wait_for_function("getComputedStyle($('navAdd')).backgroundColor==='rgb(255, 228, 138)'")
    assert page.evaluate("getComputedStyle($('navAdd')).backgroundColor")=='rgb(255, 228, 138)'
    page.click('#navAdd')
    print(page.evaluate("({open:$('txDialog').open, chooser:$('modernAdd').open, cats:[...$('txCategory').options].map(o=>o.value), handler:$('navAdd').onclick.toString().slice(0,200)})"),errors)
    assert page.locator('#txDialog').is_visible()
    assert page.locator('#txNote').is_visible()
    assert page.locator('#txAmount').is_visible()
    for id in ['txType','txSearch','receiptButton','voiceButton','txDetails','entryAccounts','compactChange']:
        assert page.locator('#'+id).is_hidden(),id
    page.locator('[data-entry-key="2"]').click()
    page.locator('[data-entry-key="0"]').click()
    page.fill('#txNote','Teszt jegyzet')
    capture(page,'preview-plus.png')
    page.locator('#txForm button[type=submit]').click()
    page.wait_for_function('!busy && !dirty && __saved.length===1')
    assert page.evaluate('__saved[0].upserts[0].amount===20 && __saved[0].upserts[0].note==="Teszt jegyzet"')
    page.evaluate("view='transactions';render()");page.click('#fullAddChooser');assert page.locator('#modernAdd').is_visible();page.click('#modernCancel');page.evaluate("view='overview';render()");page.click('#navAdd');assert page.locator('#txNote').is_visible();page.locator('#txDialog').evaluate('(d)=>d.close()');page.wait_for_timeout(100);page.evaluate("view='analysis';render()");capture(page,'preview-diagrams.png');page.evaluate("view='settings';render()");capture(page,'preview-settings.png');page.evaluate("view='overview';render();$('privacyToggle').click()");capture(page,'preview-hidden.png');assert not errors,errors
    print('PASS direct plus, note, keypad, save')
    browser.close()
