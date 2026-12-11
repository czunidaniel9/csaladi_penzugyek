"""Separate charts in the real UI. Mocked authentication/storage; no live financial data."""
import json, base64, time, re
from pathlib import Path
from playwright.sync_api import sync_playwright
from fixture_secure import ENTER_FIXTURE
P=Path(__file__).resolve().parents[1]/'public'
U='11111111-1111-1111-1111-111111111111'
W='33333333-3333-3333-3333-333333333333'
def enc(x): return base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
token=enc({'alg':'test'})+'.'+enc({'sub':U,'exp':int(time.time())+600})+'.signature'
fixture=r'''
window.__calls=[];
const tx=(id,type,category,amount,from,to,status='paid',date='2026-12-05')=>({id,type,category,amount,from,to,status,date,name:category,fixed:false,note:''});
window.__state={version:1,people:[{id:'p',name:'Teszt'},{id:'q',name:'Másik'}],accounts:[{id:'a',name:'Saját',kind:'cash',owner:'p',opening:0},{id:'b',name:'Másik',kind:'cash',owner:'q',opening:0}],transactions:[
tx('1','expense','Motor tankolás',700,'a',null),tx('2','expense','Autó tankolás',300,'a',null),tx('3','expense','Gáz',250,'a',null),tx('4','expense','Villany',750,'b',null),tx('5','income','Főállás',3000,null,'a'),tx('6','income','Mellékállás',1000,null,'b'),tx('7','expense','Tankolás',99999,'a',null,'planned'),tx('8','transfer','Átvezetés',99999,'a','b'),tx('9','income','Főállás',12345,null,'a','paid','2026-11-05')
]};
window.fetch=async (url,opt)=>{const s=String(url);let b;window.__calls.push(s);if(s.endsWith('/get-session'))b=null;else if(s.endsWith('/token'))b={token:TOKEN};else if(s.endsWith('/finance_list_spaces'))b=[{id:SPACE,name:'Otthon',mode:'solo',role:'owner'}];else if(s.endsWith('/finance_get_space'))b={id:SPACE,name:'Otthon',mode:'solo',role:'owner',revision:0,state:window.__state};else if(s.endsWith('/finance_pending_invites'))b=[];else throw Error('Unexpected '+s);return new Response(JSON.stringify(b),{status:200});};
'''.replace('TOKEN',json.dumps(token)).replace('SPACE',json.dumps(W))
html=(P/'index.html').read_text()
html=re.sub(r'<script src="/([^"/]+)"></script>',lambda m:'<script>'+(P/m[1]).read_text().replace('</script','<\\/script')+'</script>',html)
# Embed all local CSS as well: this explicitly tests the rendered appearance and no gray track.
html=re.sub(r'<link[^>]*href="/([^"/]+\.css)"[^>]*>',lambda m:'<style>'+(P/m[1]).read_text()+'</style>',html)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    context=browser.new_context(service_workers='block',viewport={'width':390,'height':844})
    page=context.new_page();errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    page.route('**/*',lambda r:r.abort())
    page.set_content(html,wait_until='domcontentloaded');page.evaluate('()=>{'+fixture+'}')
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    page.evaluate("setPeriodDate('2026-12-01');$('periodMode').value='month';view='analysis';render()")
    def card(kind):return page.locator('.v23-chart-card[data-type='+kind+']')
    def total(kind):return card(kind).locator('.v23-ring strong').inner_text().replace(' ','')
    def category(kind,name):return card(kind).locator('.v23-chart-category').filter(has=page.get_by_text(name,exact=True))
    assert total('expense')=='2000Ft' and total('income')=='4000Ft'
    assert card('expense').locator('.v23-chart-category').count()==2
    for name in ['Tankolás','Rezsi']:
        assert category('expense',name).locator('.v23-legend-percent').inner_text()=='50%'
        line=category('expense',name).locator('.v23-share-line')
        assert line.evaluate("(el)=>getComputedStyle(el).backgroundColor")=='rgba(0, 0, 0, 0)'
        assert line.evaluate("(el)=>Math.abs(el.firstElementChild.offsetWidth/el.offsetWidth-.5)<.01")
        assert line.locator('span').evaluate("(el)=>getComputedStyle(el).backgroundColor")!='rgba(0, 0, 0, 0)'
    assert category('income','Főállás').locator('.v23-legend-percent').inner_text()=='75%'
    assert category('income','Mellékállás').locator('.v23-legend-percent').inner_text()=='25%'
    category('expense','Tankolás').locator('summary').click()
    assert category('expense','Tankolás').get_by_text('Motor tankolás',exact=False).is_visible()
    for theme in ['light','dark']:
        page.evaluate("document.documentElement.dataset.financeTheme="+json.dumps(theme))
        for width in [320,390,768,1280]:
            page.set_viewport_size({'width':width,'height':844})
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),width
            assert page.evaluate("[...document.querySelectorAll('.v23-chart-card')].every(x=>x.scrollWidth<=x.clientWidth+1)"),width
            # v0.35.42: one chart at a time (Kiadás | Bevétel switch, as in the approved reference); the visible donut and, after switching, the other one are full size.
            assert page.evaluate("[...document.querySelectorAll('.v23-ring')].filter(x=>x.offsetParent).length>=1&&[...document.querySelectorAll('.v23-ring')].filter(x=>x.offsetParent).every(x=>x.getBoundingClientRect().width>100)"),width
            page.locator('.look-seg button:has-text("Bevétel")').click()
            assert page.evaluate("(()=>{const r=document.querySelector('.v23-chart-card[data-type=income] .v23-ring');return !!r&&r.getBoundingClientRect().width>100&&!document.querySelector('.v23-chart-card[data-type=expense]').offsetParent})()"),width
            page.locator('.look-seg button:has-text("Kiadás")').click()
    page.evaluate("$('personFilter').value='p';render()")
    assert total('expense')=='1250Ft' and total('income')=='3000Ft'
    assert category('expense','Tankolás').locator('.v23-legend-percent').inner_text()=='80%'
    assert category('income','Főállás').locator('.v23-legend-percent').inner_text()=='100%'
    card('expense').get_by_role('button',name='Napok',exact=True).click()
    assert card('expense').locator('.v23-ring').last.is_visible()
    card('expense').get_by_role('button',name='Vonal',exact=True).click()
    assert card('expense').locator('svg[aria-label="Napi pénzforgalom"]').is_visible()
    card('expense').get_by_role('button',name='Kategória',exact=True).click()
    page.evaluate("$('privacyToggle').click()")
    assert page.locator('.v23-analysis').is_visible()
    assert '••••' in page.locator('.v23-ring-center strong').first.inner_text()
    page.evaluate("$('privacyToggle').click()")
    assert page.locator('.v23-analysis').is_visible()
    page.evaluate("setPeriodDate('2027-01-01');render()")
    assert page.locator('.v23-ring').count()==0
    assert card('expense').get_by_text('Nincs teljesített kiadás.').is_visible()
    page.locator('.look-seg button:has-text("Bevétel")').click()  # v0.35.42: one chart at a time
    assert card('income').get_by_text('Nincs teljesített bevétel.').is_visible()
    page.locator('.look-seg button:has-text("Kiadás")').click()
    assert not errors,errors
    assert not page.evaluate("__calls.some(x=>/save_delta/.test(x))")
    print('PASS: independent paid-only donuts, exact canonical totals/percent, no empty track, drill-down, both themes 320–1280px, owner/period filtering, zero state, privacy; no writes')
    browser.close()
