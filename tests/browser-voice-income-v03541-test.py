'''Real Chromium, inline test document, mocked secure API and mocked speech recognizer. No network or production data.
Spoken "jutalék … forint" is booked as income although the space has no "Jutalék" category.'''
import json,base64,time,re
from pathlib import Path
from playwright.sync_api import sync_playwright
from fixture_secure import ENTER_FIXTURE
P=Path(__file__).resolve().parents[1]/'public'
U='11111111-1111-1111-1111-111111111111'; W='33333333-3333-3333-3333-333333333333'
enc=lambda x:base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
tok=enc({'alg':'test'})+'.'+enc({'sub':U,'exp':int(time.time())+600})+'.signature'
fixture=r'''
window.__saved=[];window.confirm=()=>true;
window.__state={version:1,people:[{id:'p',name:'Teszt'}],accounts:[{id:'a',name:'Számla',kind:'cash',owner:'p',opening:0}],transactions:[]};
window.fetch=async (url,opt)=>{const s=String(url),p=JSON.parse(opt?.body||'{}');let b;if(s.endsWith('/get-session'))b=null;else if(s.endsWith('/token'))b={token:TOKEN};else if(s.endsWith('/finance_list_spaces'))b=[{id:SPACE,name:'Otthon',mode:'solo',role:'owner'}];else if(s.endsWith('/finance_get_space'))b={name:'Otthon',mode:'solo',role:'owner',revision:window.__saved.length,state:window.__state};else if(s.endsWith('/finance_pending_invites'))b=[];else if(s.endsWith('/finance_save_delta')){window.__saved.push(p);window.__state={...window.__state,...p.meta,transactions:[...window.__state.transactions.filter(t=>!p.deletes.includes(t.id)&&!p.upserts.some(x=>x.id===t.id)),...p.upserts]};b=window.__saved.length;}else throw Error('Unexpected '+s);return new Response(JSON.stringify(b),{status:200});};
'''.replace('TOKEN',json.dumps(tok)).replace('SPACE',json.dumps(W))
speech="window.__spoken='';window.SpeechRecognition=class{start(){setTimeout(()=>this.onresult({results:[[{transcript:window.__spoken}]]}),10)}abort(){}};"
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--proxy-server=http://127.0.0.1:1']); page=browser.new_context(service_workers='block',viewport={'width':390,'height':844}).new_page(); errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
    html=(P/'index.html').read_text();html=re.sub(r'<script src="/([^"/]+)"></script>',lambda m:'<script>'+ (P/m[1]).read_text().replace('</script','<\\/script')+'</script>',html)
    html=html.replace('<script>','<script>'+speech+'</script><script>',1)
    html=html.replace('<script>', '<script>const prefStorage=new Map();Object.defineProperty(window,"localStorage",{value:{getItem:k=>prefStorage.get(k)||null,setItem:(k,v)=>prefStorage.set(k,String(v)),removeItem:k=>prefStorage.delete(k)}});</script><script>',1)
    page.route('**/*',lambda r:r.abort());page.set_content(html,wait_until='domcontentloaded');page.evaluate('()=>{'+fixture+'}');page.wait_for_timeout(100)
    page.evaluate(ENTER_FIXTURE,{'id':U,'name':'Teszt','email':'test@example.invalid','emailVerified':True});page.wait_for_function('!!activeSpace && !busy')
    page.set_default_timeout(5000)
    def speak(text):
        page.evaluate('s=>{window.__spoken=s;$("quickVoice").click()}',text);page.wait_for_function("document.querySelector('#voiceMessage').textContent.includes('Hallottam')")
        return page.evaluate("({type:$('txType').value,category:$('txCategory').value,name:$('txName').value,amount:$('txAmount').value.replace(/\\s/g,''),choices:[...document.querySelectorAll('#compactSuggestions button')].map(b=>b.textContent)})")
    assert 'Jutalék' not in page.evaluate('(data.categories||baseCategories()).income')
    r=speak('jutalék ötvenezer forint')
    assert r=={'type':'income','category':'Egyéb bevétel','name':'jutalék','amount':'50000','choices':[]},r
    page.evaluate("()=>{document.querySelector('#txTo').value='a';document.querySelector('#txForm').dispatchEvent(new Event('submit',{cancelable:true,bubbles:true}))}")
    page.wait_for_function('!busy && !dirty && __saved.length===1')
    saved=page.evaluate('__saved[0].upserts[0]');assert saved['type']=='income' and saved['amount']==50000 and saved['category']=='Egyéb bevétel' and saved['to']=='a',saved
    print('PASS: spoken commission without a "Jutalék" category is saved as income (Egyéb bevétel)')
    page.evaluate("()=>{data.categories={...(data.categories||baseCategories()),income:['Fizu','Albérlet']}}")
    r=speak('kaptam jutalékot 7000 forint');assert r['type']=='income' and r['choices']==['Fizu','Albérlet'] and r['amount']=='7000',r
    page.locator('#compactClose').click()
    page.evaluate("()=>{data.categories={...data.categories,income:['Fizu','Jutalék']}}")
    r=speak('jutalék 3000 forint');assert r['type']=='income' and r['category']=='Jutalék',r
    page.locator('#compactClose').click()
    r=speak('Lidl 2500 forint');assert r['type']=='expense' and r['category']=='Bevásárlás',r
    page.locator('#compactClose').click()
    assert page.evaluate('__saved.length')==1 and not errors,errors
    print('PASS: without "Egyéb bevétel" income categories are offered; existing Jutalék and expense keywords unchanged')
    browser.close()
