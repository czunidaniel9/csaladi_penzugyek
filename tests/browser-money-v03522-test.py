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
    page.evaluate(ENTER_FIXTURE.replace('0.31-bound','0.35.22-minor'),{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    assert page.evaluate('financeMoney.fractional()')
    page.set_default_timeout(5000)
    page.click('#fullAddChooser');page.locator('#modernCategoryGrid button').filter(has_text='Egyedi tétel').click();page.fill('#txName','Fillérteszt');page.fill('#txAmount','1234,56');page.evaluate("$('txForm').requestSubmit()");page.wait_for_function('!busy && !dirty && __saved.length===1');assert page.evaluate('__saved[0].upserts[0].amount===1234.56')
    page.click('#fullAddChooser');page.locator('#modernCategoryGrid button').filter(has_text='Egyedi tétel').click();page.fill('#txName','Pontatlan');page.fill('#txAmount','1,001');page.evaluate("$('txForm').requestSubmit()");page.wait_for_timeout(100);assert page.evaluate('__saved.length===1');page.evaluate("$('txDialog').close()")
    assert page.evaluate("financeCapture.voice('kávé 12,34 forint',financeMoney.fractional()).amount===12.34")
    assert page.evaluate("financeCapture.receipt('Fizetendő: 12,34 Ft',financeMoney.fractional()).amount===12.34")
    assert page.evaluate("financeDaily.wholeHuf('1 234,56',true)===1234.56")
    assert page.evaluate("splitExpense({id:'s',type:'expense',amount:0.03},[{category:'A',amount:0.01,fixed:false},{category:'B',amount:0.02,fixed:false}],()=> 's2',true).length===2")
    page.evaluate('financeMoney.setRelease(null)');assert page.evaluate("!Number.isFinite(parseAmount('1,23'))")
    assert not errors,errors
    print('PASS: authenticated synthetic minor-unit capability, exact save, invalid sub-cent rejected, voice, receipt, split, legacy guard')
    browser.close()
