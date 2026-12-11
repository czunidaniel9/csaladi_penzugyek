'''Browser UI flow with test-only storage/lock adapters and real AES-GCM in Python.
Native browser navigation is policy-blocked here. Windows native test is separate.
No external network, no production data, no security-policy bypass.'''
from pathlib import Path
import re, hashlib
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]; pub=root/'public'; fixture=root/'tests/daily-fixture'
def derive(p,s,n):return list(hashlib.pbkdf2_hmac('sha256',bytes(p),bytes(s),n,32))
def crypt(op,k,iv,ad,b):
    cipher=AESGCM(bytes(k));return list(cipher.encrypt(bytes(iv),bytes(b),bytes(ad)) if op=='encrypt' else cipher.decrypt(bytes(iv),bytes(b),bytes(ad)))
bootstrap='''
const mockStorage={};for(const [k,v] of Object.entries({getItem:k=>Object.hasOwn(mockStorage,k)?mockStorage[k]:null,setItem:(k,v)=>{mockStorage[k]=String(v)},removeItem:k=>{delete mockStorage[k]}}))Object.defineProperty(mockStorage,k,{value:v});Object.defineProperty(window,'localStorage',{value:mockStorage});
Object.defineProperty(window,'sessionStorage',{value:{getItem:k=>null,setItem(){},removeItem(){}}});
// Test-only adapter for an opaque page; not shipped to the app.
Object.defineProperty(window,'isSecureContext',{value:true});
Object.defineProperty(crypto,'subtle',{value:{generateKey:async()=>({extractable:false,algorithm:{name:'AES-GCM'},raw:Array.from(crypto.getRandomValues(new Uint8Array(32)))}),encrypt:async(p,k,b)=>Uint8Array.from(await window.qaCrypt('encrypt',k.raw,Array.from(p.iv),Array.from(p.additionalData),Array.from(b))).buffer,decrypt:async(p,k,b)=>Uint8Array.from(await window.qaCrypt('decrypt',k.raw,Array.from(p.iv),Array.from(p.additionalData),Array.from(new Uint8Array(b)))).buffer}});
const dbs=new Map();const idb={open(name){if(!dbs.has(name))dbs.set(name,new Map());const map=dbs.get(name);const r={result:{objectStoreNames:{contains:()=>true},createObjectStore(){},close(){},transaction(){const t={objectStore(){const req=fn=>{let q={};queueMicrotask(()=>{try{q.result=fn();q.onsuccess?.();t.oncomplete?.();}catch(e){q.error=e;q.onerror?.();t.onerror?.();}});return q;};return{get:k=>req(()=>structuredClone(map.get(k))),put:(v,k)=>req(()=>{map.set(k,structuredClone(v));return k;}),delete:k=>req(()=>map.delete(k))};}};return t;}}};queueMicrotask(()=>r.onsuccess?.());return r;}};Object.defineProperty(window,'indexedDB',{value:idb});
let locks=Promise.resolve();Object.defineProperty(navigator,'locks',{value:{request:(k,fn)=>{const job=locks.catch(()=>{}).then(fn);locks=job.catch(()=>{});return job;}}});
'''
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=browser.new_page(viewport={'width':390,'height':844});errors=[];page.on('pageerror',lambda e: errors.append(str(e)));page.expose_function('qaDerive',derive);page.expose_function('qaCrypt',crypt);page.route('**/*',lambda r:r.abort())
    html=(pub/'index.html').read_text();html=html.replace('<script src="/daily-v0332.js"></script>','<script>'+bootstrap+'\n'+(fixture/'fixture.js').read_text()+'</script><script src="/daily-v0332.js"></script>');html=re.sub(r'<script src="/([^"/]+)"></script>',lambda m:'<script>'+ (pub/m[1]).read_text().replace('</script','<\\/script')+'</script>',html);html=html.replace('</body>','<script>'+(fixture/'test.js').read_text()+'</script></body>');page.set_content(html,wait_until='domcontentloaded');page.add_style_tag(content=(pub/'layout-v033.css').read_text());result=page.evaluate('runDailyQA()');print(result);assert result['ok'],result;assert len(result['checks'])==11;assert not errors,errors;print('PASS: 11 browser-flow checks (test adapters, native browser storage not verified)');browser.close()
