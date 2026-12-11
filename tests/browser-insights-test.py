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
    page.evaluate("$('personFilter').value='p';render()")
    assert page.locator('.insight-panel').count()==1
    page.locator('#navAnalysis').click();page.locator('#analysisNav [data-view=insights]').click()
    assert page.get_by_role('heading',name='Pénzügyi naptár').is_visible()
    assert page.get_by_role('heading',name='Háromhavi pénzforgalmi előrejelzés').is_visible()
    assert page.locator('.forecast-month').count()==3
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    page.locator('#analysisNav [data-view=planning]').click()
    assert page.locator('.forecast-month').count()==3
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    page.locator('#navAnalysis').click();page.locator('#analysisNav [data-view=insights]').click()
    page.evaluate("$('privacyToggle').click()")
    assert page.locator('.forecast-v026').is_visible()
    assert '••• Ft' in page.locator('.forecast-v026').inner_text()
    page.evaluate("$('privacyToggle').click()")
    assert page.locator('.forecast-v026').is_visible()
    page.locator('#scenarioAmount').fill('1000')
    assert 'Új napi keret' in page.locator('#scenarioResult').inner_text()
    page.locator('#reconcileValue').fill('1000')
    assert 'Eltérés' in page.locator('#reconcileResult').inner_text()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    page.locator('[data-view="settings"]').click()
    page.locator('details.v033-group').filter(has_text='Megjelenés ezen az eszközön').locator('summary').click();page.locator('#financeTheme').select_option('dark')
    assert page.evaluate("document.documentElement.dataset.financeTheme")=='dark'
    page.locator('#financeSavings').uncheck()
    page.locator('[data-view="overview"]').click()
    assert page.locator('.savings-panel').count()==0
    page.locator('details.v033-overview-extra[data-extra=insight] summary').click();assert page.locator('.insight-panel').is_visible()
    page.evaluate("$('privacyToggle').click()")
    assert page.locator('.insight-panel').is_visible()
    assert '••• Ft' in page.locator('.insight-panel').inner_text()
    page.evaluate("$('privacyToggle').click()")
    assert page.locator('.insight-panel').is_visible()
    assert not errors,errors
    print('PASS: assistant, three-month forecast in both views, scenario, reconciliation, mobile, theme, dashboard preferences, privacy display; no JS errors')
    browser.close()
