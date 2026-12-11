"""Read synthetic XLSX files in Chromium without network or production data."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import io,zipfile,base64,struct
P=Path(__file__).resolve().parents[1]
source=(P/'public/import-v09.js').read_text().split('function drawImport')[0]
workbook='<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="QA" r:id="rId1"/></sheets></workbook>'
rels='<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'
def archive(cells, badcrc=False):
    b=io.BytesIO()
    sheet='<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Dátum</t></is></c><c r="B1" t="inlineStr"><is><t>Megnevezés</t></is></c><c r="C1" t="inlineStr"><is><t>Összeg</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>2026-12-01</t></is></c><c r="B2" t="inlineStr"><is><t>Teszt</t></is></c>'+cells+'</row></sheetData></worksheet>'
    with zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED) as z:
        for path,body in [('xl/workbook.xml',workbook),('xl/_rels/workbook.xml.rels',rels),('xl/worksheets/sheet1.xml',sheet)]:z.writestr(path,body)
    raw=bytearray(b.getvalue())
    if badcrc:
        i=raw.index(b'PK\x01\x02');raw[i+16]^=1
    return base64.b64encode(raw).decode()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=browser.new_page();page.route('**/*',lambda r:r.abort());page.set_content('<script>'+source+'</script>')
    run=lambda b:page.evaluate('''async b=>{try{return {ok:true,value:await readXlsx(new Blob([Uint8Array.from(atob(b),x=>x.charCodeAt(0))]))}}catch(e){return {ok:false,error:e.message}}}''',b)
    good=run(archive('<c r="C2"><v>1234</v></c>'));assert good['ok'] and good['value']['rows'][1][2]=='1234',good
    errors=[]
    for label,b in [('crc',archive('<c r="C2"><v>1234</v></c>',True)),('duplicate',archive('<c r="C2"><v>1234</v></c><c r="C2"><v>9999</v></c>')),('formula',archive('<c r="C2"><f>1+2</f><v>9999</v></c>'))]:
        r=run(b)
        if r['ok']:errors.append(label)
        else: print('PASS: rejected '+label+' — '+r['error'])
    assert not errors,errors
    print('PASS: valid compressed workbook retained, corrupted/ambiguous Excel input rejected')
    browser.close()

# Full import dialog with an authenticated synthetic backend. No external data or network.
import json,re,time
from fixture_secure import ENTER_FIXTURE
U='11111111-1111-1111-1111-111111111111'
W='33333333-3333-3333-3333-333333333333'
encode=lambda x:base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
token=encode({'alg':'test'})+'.'+encode({'sub':U,'exp':int(time.time())+600})+'.signature'
fixture=r"""
window.__saved=[];window.confirm=()=>true;
const account={id:'a',name:'Számla',kind:'cash',owner:'p',opening:0};
window.__state={version:1,people:[{id:'p',name:'Teszt'}],accounts:[account],transactions:[{id:'old',date:'2026-12-01',name:'Régi',type:'income',amount:100,from:null,to:'a',category:'Munkabér',fixed:false,status:'paid',note:''}]};
window.fetch=async(url,opt)=>{const s=String(url),p=JSON.parse(opt?.body||'{}');let body;
 if(s.endsWith('/get-session'))body=null;
 else if(s.endsWith('/token'))body={token:TOKEN};
 else if(s.endsWith('/finance_list_spaces'))body=[{id:SPACE,name:'QA',role:'owner',mode:'solo'}];
 else if(s.endsWith('/finance_get_space'))body={name:'QA',role:'owner',mode:'solo',revision:2+window.__saved.length,state:window.__state};
 else if(s.endsWith('/finance_pending_invites'))body=[];
 else if(s.endsWith('/finance_save_delta')){window.__saved.push(p);window.__state={...window.__state,...(p.meta||{}),transactions:[...window.__state.transactions,...p.upserts]};body=2+window.__saved.length;}
 else throw Error('Unexpected '+s);return new Response(JSON.stringify(body),{status:200});
};
""".replace('TOKEN',json.dumps(token)).replace('SPACE',json.dumps(W))
html=(P/'public/index.html').read_text()
html=re.sub(r'<script src="/([^"/]+)"></script>',lambda m:'<script>'+ (P/'public'/m[1]).read_text().replace('</script','<\\/script')+'</script>',html)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    ctx=browser.new_context(service_workers='block',viewport={'width':390,'height':844})
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.route('**/*',lambda r:r.abort())
    page.set_content(html.replace('<script>','<script>'+fixture+'\n',1),wait_until='domcontentloaded')
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True})
    page.wait_for_function('!!activeSpace && !busy')
    page.locator('nav.tabs [data-view=settings]').click()
    page.locator('details.v033-group').filter(has_text='Tételek importálása').locator('summary').click()
    page.get_by_role('button',name='CSV / Excel / JSON import',exact=True).click()
    assert '.json' in page.locator('#importFile').get_attribute('accept')
    sample=[
      {'date':'2026-12-01','name':'Duplicate','type':'income','amount':100,'to':'a'},
      {'date':'2026-12-02','name':'New expense','type':'expense','amount':200,'from':'a','category':'Bevásárlás','fixed':True,'note':'QA'},
      {'date':'2026-12-03','name':'Wrong account','type':'expense','amount':200,'from':'unknown'}]
    file={'name':'qa.json','mimeType':'application/json','buffer':json.dumps(sample).encode()}
    page.locator('#importFile').set_input_files(file);page.click('#importRead')
    page.wait_for_function("document.getElementById('importStatus').textContent.includes('2 érvényes sor')")
    assert page.locator('#importPreview input:checked').count()==1
    assert page.locator('#importPreview input').count()==2
    assert '1 lehetséges ismétlés' in page.locator('#importStatus').inner_text() and '1 hibás sor' in page.locator('#importStatus').inner_text()
    # A change between preview and approval must not be saved.
    page.evaluate('revision++');page.click('#importCommit')
    assert page.evaluate('__saved.length')==0
    page.evaluate("document.getElementById('importDialog').close(); revision--;")
    page.get_by_role('button',name='CSV / Excel / JSON import',exact=True).click()
    page.locator('#importFile').set_input_files(file);page.click('#importRead');page.wait_for_function("!document.getElementById('importCommit').disabled")
    page.click('#importCommit');page.wait_for_function('__saved.length===1 && !busy')
    saved=page.evaluate('__saved[0]')
    assert not saved['deletes'] and len(saved['upserts'])==1 and saved['upserts'][0]['name']=='New expense'
    assert saved['upserts'][0]['amount']==200 and saved['upserts'][0]['fixed'] is True
    assert page.evaluate('data.accounts[0].id')=='a' and page.evaluate('data.transactions.length')==2
    assert not errors,errors
    print('PASS: JSON UI import, duplicate/error preview, stale revision blocked, explicit one-row save, existing accounts preserved')
    browser.close()
