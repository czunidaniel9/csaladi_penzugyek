from fixture_secure import ENTER_FIXTURE
# Actual UI scripts, with simulated navigation/sessionStorage on about:blank.
# Network disabled. No real bank or user data.
import json,base64,time,re
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'public'
origin='https://comfy-speculoos-eea1ac.netlify.app/'
a='12345678-1234-1234-1234-123456789012'; b='98765432-4321-4321-4321-210987654321'; user='11111111-1111-1111-1111-111111111111'; other='22222222-2222-2222-2222-222222222222'
state='fixture-state'; exp=int(time.time()*1000)+600000
session_user={'id':user,'name':'Teszt','email':'test@example.invalid','emailVerified':True}
enc=lambda x:base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=')
token=enc({'alg':'test'})+'.'+enc({'sub':user,'exp':int(time.time())+600})+'.signature'
spaces=[{'id':a,'name':'Otthon','mode':'solo','role':'owner'},{'id':b,'name':'Otthon','mode':'solo','role':'owner'}]
fixture={'version':1,'people':[{'id':'p','name':'Teszt'}],'accounts':[{'id':'a','name':'Számla','owner':'p','kind':'cash','opening':0}],'transactions':[]}
html=(root/'index.html').read_text()
def script(m):
 s=(root/m[1]).read_text()
 if m[1]=='bank-sandbox-v013.js':
  s=s.replace('new URL(location.href)','new URL(window.__callbackURL)').replace('sessionStorage','window.__storage').replace("history.replaceState(null,'',url.pathname+url.search+url.hash)","window.__cleanURL=url.pathname+url.search+url.hash").replace('location.assign(u.href)','window.__navigation=u.href')
 return '<script>'+s.replace('</script','<\\/script')+'</script>'
html=re.sub(r'<script src="/([^"/]+)"></script>',script,html)
def prepare(page,callback,stored=None,who=session_user):
 fixturejs='''window.__callbackURL=CALLBACK;window.__stored=STORED;window.__storage={getItem:k=>window.__stored,setItem:(k,v)=>window.__stored=v,removeItem:k=>window.__stored=null};window.__calls=[];window.fetch=async (url,opt)=>{const s=String(url);let b;if(s.endsWith('/token'))b={token:TOKEN};else if(s.endsWith('/finance_list_spaces'))b=SPACES;else if(s.endsWith('/finance_get_space')){const p=JSON.parse(opt.body);b={id:p.w,name:'Otthon',mode:'solo',role:'owner',revision:0,state:FIXTURE};}else if(s.endsWith('/finance_pending_invites'))b=[];else if(s.endsWith('/bank-sandbox')){const p=JSON.parse(opt.body);window.__calls.push(p.action);if(opt.headers.Authorization||!opt.headers['X-Finance-Session'])throw Error('wrong auth');if(p.action==='status')b={environment:'SANDBOX',banks:[{name:'Mock ASPSP',supported:true}]};else if(p.action==='start')b={state:STATE,expiresAt:EXP,url:'https://tilisy-sandbox.enablebanking.com/test'};else if(p.action==='finish'){if(p.space!==B||p.state!==STATE||p.code!=='fixture-code')throw Error('wrong callback');b={environment:'SANDBOX',saved:false,first:3,second:0,net:517550,rows:[{signed:550000,category:'Munkabér'},{signed:-12450,category:'Bevásárlás'},{signed:-20000,category:'Tankolás'}]};}else throw Error('unexpected action');}else throw Error('unexpected request');return new Response(JSON.stringify(b),{status:200});};'''
 for k,v in {'CALLBACK':callback,'STORED':stored,'TOKEN':token,'SPACES':spaces,'FIXTURE':fixture,'STATE':state,'EXP':exp,'B':b}.items():
  # Replace standalone fixture tokens only, not letters within code.
  fixturejs=re.sub(r'\b'+k+r'\b',lambda _:json.dumps(v,ensure_ascii=False),fixturejs)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.route('**/*',lambda r:r.abort());page.set_content(html.replace('<script>','<script>'+fixturejs+'\n',1),wait_until='domcontentloaded');page.evaluate(ENTER_FIXTURE,who);return errors
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);ctx=browser.new_context(service_workers='block');p=ctx.new_page();err=prepare(p,origin);assert p.locator('#spacePicker').input_value()==a;p.locator('#appMain .tabs [data-view=settings]').click();p.locator('#spacePicker').select_option(b);p.wait_for_function("!document.getElementById('spacePicker').disabled");p.locator('#appMain .tabs [data-view=settings]').click();p.locator('#bankSandboxOpen').click();p.locator('#bankTechnical summary').click();p.locator('#bankSandboxCheck').click();p.wait_for_function("!document.getElementById('bankSandboxStart').disabled");p.locator('#bankSandboxStart').click();p.wait_for_function('!!window.__navigation');saved=p.evaluate('window.__stored');assert json.loads(saved)['space']==b;assert json.loads(saved)['user']==user;assert p.evaluate('window.__calls')==['status','start'];assert not err,err
 callback=origin+'?state='+state+'&code=fixture-code';p=ctx.new_page();err=prepare(p,callback,saved);p.wait_for_function("document.getElementById('bankSandboxStatus').textContent.includes('Második import új tételei: 0')");assert p.locator('#spacePicker').input_value()==b;assert p.locator('#bankSandboxRows p').count()==3;assert p.evaluate('window.__calls')==['finish'];assert p.evaluate('window.__stored') is None;assert p.evaluate('window.__cleanURL')=='/';assert not err,err;print('PASS: two identically named spaces; original space restored; automatic single finish; callback removed; 3/0 result')
 for mode in ['expired','wrong-state','other-user']:
  x=json.loads(saved);u=session_user.copy();cb=callback
  if mode=='expired':x['exp']=int(time.time()*1000)-1
  if mode=='wrong-state':cb=origin+'?state=wrong&code=fixture-code'
  if mode=='other-user':u['id']=other
  p=ctx.new_page();err=prepare(p,cb,json.dumps(x),u);assert p.evaluate('window.__calls')==[],mode;assert p.evaluate('window.__stored') is None;assert p.evaluate('window.__cleanURL')=='/';assert not err,err;print('PASS: rejected '+mode+' without bank call')
 browser.close()
