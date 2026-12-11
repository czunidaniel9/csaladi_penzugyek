from fixture_secure import ENTER_FIXTURE
# No network: actual HTML + JS inserted into local Chromium with mocked requests.
import json, base64, time, re
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'public'
space='12345678-1234-1234-1234-123456789012'; user='11111111-1111-1111-1111-111111111111'
def enc(x): return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
token=enc({'alg':'test'})+'.'+enc({'sub':user,'exp':int(time.time())+600})+'.signature'
html=(root/'index.html').read_text()
html=re.sub(r'<script src="/([^"/]+)"></script>',lambda m:'<script>'+ (root/m[1]).read_text().replace('</script','<\\/script')+'</script>',html)
html=html.replace('<script>', '<script>\nwindow.fetch=async (url,opt)=>{const s=String(url);let b;if(s.endsWith("/token"))b='+json.dumps({'token':token})+';else if(s.endsWith("/finance_list_spaces"))b='+json.dumps([{'id':space,'name':'Teszt','mode':'solo','role':'owner'}])+';else if(s.endsWith("/finance_get_space"))b='+json.dumps({'id':space,'name':'Teszt','mode':'solo','role':'owner','revision':0,'state':{'version':1,'people':[{'id':'p','name':'Teszt'}],'accounts':[{'id':'a','name':'Számla','owner':'p','kind':'cash','opening':0}],'transactions':[]}})+';else if(s.endsWith("/finance_pending_invites"))b=[];else if(s.endsWith("/bank-sandbox")){if(opt.headers.Authorization||!opt.headers["X-Finance-Session"])throw Error("Wrong bank auth header");const p=JSON.parse(opt.body);if(p.action!=="status")throw Error("Only status allowed in UI fixture");b={environment:"SANDBOX",banks:[{name:"Mock ASPSP",supported:true},{name:"Oberbank",supported:false}]};}else throw Error("Unexpected request");return new Response(JSON.stringify(b),{status:200});};\n',1)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']); context=browser.new_context(service_workers='block',viewport={'width':390,'height':844});page=context.new_page();errors=[];page.on('pageerror',lambda e: errors.append(str(e)));page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');
    page.evaluate(ENTER_FIXTURE,{'id':user,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function("!!activeSpace");
    page.evaluate("""()=>{data={version:1,people:[{id:'p',name:'Teszt'},{id:'q',name:'Másik'}],accounts:[{id:'a',kind:'cash',owner:'p',name:'Számla',opening:0},{id:'s',kind:'savings',owner:'p',name:'Megtakarítás',opening:100000},{id:'z',kind:'savings',owner:'q',name:'Másik megtakarítás',opening:20000}],transactions:[{id:'t1',type:'save',name:'Félretétel',category:'Megtakarítás',note:'',fixed:false,date:'2026-11-02',status:'paid',from:'a',to:'s',amount:30000},{id:'t2',type:'withdraw',name:'Felvétel',category:'Megtakarítás',note:'',fixed:false,date:'2026-11-03',status:'paid',from:'s',to:'a',amount:10000},{id:'t3',type:'transfer',name:'Átvezetés',category:'',note:'',fixed:false,date:'2026-11-05',status:'paid',from:'s',to:'z',amount:8000}]};personOptions();$('periodMode').value='month';setPeriodDate('2026-11-01');render();}""");
    page.evaluate("""()=>{data.transactions.push({id:'expense1',type:'expense',name:'Bolt',category:'Bevásárlás',note:'',fixed:false,date:'2026-11-10',status:'paid',from:'a',to:null,amount:1000});baseline=snapshot(data);window.persist=()=>true;view='transactions';render()}""")
    page.fill('#v033Search','Bolt');assert page.locator('[data-split-id=expense1]').count()==1;page.fill('#v033Search','');assert page.locator('[data-split-id=expense1]').count()==1
    page.get_by_role('button',name='Felosztás').click()
    assert page.locator('#splitDialog').is_visible()
    page.locator('#splitRows .split-row').nth(0).locator('input').nth(0).fill('Élelmiszer')
    page.locator('#splitRows .split-row').nth(1).locator('input').nth(0).fill('Ruha')
    page.locator('#splitRows .split-row').nth(0).locator('input').nth(1).fill('600')
    assert page.locator('#splitSubmit').is_disabled()
    page.locator('#splitRows .split-row').nth(1).locator('input').nth(1).fill('400')
    assert page.locator('#splitSubmit').is_enabled()
    page.locator('#splitSubmit').click()
    assert not page.locator('#splitDialog').is_visible()
    assert page.evaluate("data.transactions.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0)")==1000
    assert page.evaluate("data.transactions.filter(t=>t.type==='expense').length")==2
    assert page.get_by_role('heading',name='Ellenőrzésre javasolt tételek').is_visible()
    assert not errors,errors
    print('PASS: category split exact amount, disabled invalid sum, review panel; mocked save; no JS errors')
    browser.close()
