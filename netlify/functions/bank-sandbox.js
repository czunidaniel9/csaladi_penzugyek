'use strict';
// Sandbox-only: no real bank, no payment initiation, no financial data writes.
const crypto=require('node:crypto');
const APP='20850f36-9e97-454f-9564-5180cd77c575';
const LEGACY_ORIGIN='https://comfy-speculoos-eea1ac.netlify.app';

const DATA='https://ep-morning-shape-bhta5t7n.apirest.c-10.eu-central-1.aws.neon.tech/neondb/rest/v1';
const BANK={name:'Mock ASPSP',country:'HU'};
// The only allowed test user is the verified owner of the developer account.
const TEST_USER='9a1f6cf9-ab44-4771-b542-063f8ce7d47c';
const STATE_TTL=600; // 10 minutes; state stays signed and bound to the exact user and space.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const EXPECTED=new Map([['TEST-001',550000],['TEST-002',-12450],['TEST-003',-20000]]);
class SafeError extends Error{constructor(status,message){super(message);this.status=status;}}
const need=(ok,status,message)=>{if(!ok)throw new SafeError(status,message);};
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const response=(statusCode,data)=>({statusCode,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'},body:JSON.stringify(data)});
function decodePrivateKey(value){
 // The canonical wire format is a single-line base64 PKCS#8 DER value.
 // Legacy PEMs remain supported, including literal escapes and flattened whitespace.
 let raw=typeof value==='string'?value.trim().replace(/^\uFEFF/,''):'';
 need(raw.length>0,503,'BANK-KEY-01: A Sandbox kulcs hiányzik a szerver környezetéből.');
 need(!/^(?:[*•●xX]+|\[?redacted\]?|\[?masked\]?)$/i.test(raw),503,'BANK-KEY-02: A szerver csak maszkolt kulcsértéket kapott.');
 need(raw.length<=8192,503,'BANK-KEY-03: A Sandbox kulcs mérete érvénytelen.');
 if((raw.startsWith('"')&&raw.endsWith('"'))||(raw.startsWith("'")&&raw.endsWith("'")))raw=raw.slice(1,-1).trim();
 raw=raw.replace(/\\r\\n|\\n|\\r/g,'\n').trim();
 let der,type;
 if(raw.startsWith('PKCS8:')){der=raw.slice(6).trim();type='pkcs8';}
 else {const m=raw.match(/^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----([\s\S]+?)-----END \1-----$/);need(m,503,'BANK-KEY-03: A Sandbox kulcs formátuma érvénytelen.');type=m[1]==='RSA PRIVATE KEY'?'pkcs1':'pkcs8';der=m[2].replace(/\s/g,'');}
 need(der.length>0&&der.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(der),503,'BANK-KEY-03: A Sandbox kulcs Base64 formátuma hibás.');
 let key;try{const bytes=Buffer.from(der,'base64');need(bytes.toString('base64')===der,503,'BANK-KEY-03: A Sandbox kulcs Base64 formátuma hibás.');key=crypto.createPrivateKey({key:bytes,format:'der',type});}catch{throw new SafeError(503,'BANK-KEY-04: A Sandbox kulcs nem érvényes privát kulcs.');}
 need(key.asymmetricKeyType==='rsa'&&key.asymmetricKeyDetails.modulusLength>=2048,503,'BANK-KEY-05: Legalább 2048 bites RSA-kulcs szükséges.');return key;
}
function privateKey(env){
 need(env.ENABLE_BANKING_APP_ID===APP,503,'BANK-APP-01: A Sandbox alkalmazásazonosító hiányzik vagy eltér.');
 return decodePrivateKey(env.ENABLE_BANKING_PRIVATE_KEY);
}
function jwt(key,now){const p=enc({typ:'JWT',alg:'RS256',kid:APP})+'.'+enc({iss:'enablebanking.com',aud:'api.enablebanking.com',iat:now,exp:now+300});return p+'.'+crypto.sign('sha256',Buffer.from(p),{key,padding:crypto.constants.RSA_PKCS1_PADDING}).toString('base64url');}
function stateKey(key){return crypto.hkdfSync('sha256',key.export({format:'der',type:'pkcs8'}),Buffer.from('csaladi-penzugyek-sandbox-v1'),Buffer.from('bank-oauth-state'),32);}
function mac(key,base,sub,space){return crypto.createHmac('sha256',stateKey(key)).update(JSON.stringify([base,sub,space])).digest();}
function makeState(key,sub,space,now){const base=crypto.randomBytes(24).toString('base64url')+'.'+(now+STATE_TTL);return base+'.'+mac(key,base,sub,space).toString('base64url');}
function checkState(key,state,sub,space,now){
 if(typeof state!=='string'||!/^[-_A-Za-z0-9]{32}\.\d{10}\.([-_A-Za-z0-9]{43})$/.test(state))return false;
 const [n,e,s]=state.split('.');const expires=Number(e);if(expires<=now||expires>now+STATE_TTL)return false;
 return crypto.timingSafeEqual(Buffer.from(s,'base64url'),mac(key,n+'.'+e,sub,space));
}
function approvalUrl(value){let u;try{u=new URL(value);}catch{throw new SafeError(502,'Érvénytelen tesztbanki jóváhagyási cím.');}need(u.origin==='https://tilisy-sandbox.enablebanking.com'&&!u.username&&!u.password,502,'Váratlan jóváhagyási cím.');return u.href;}
function makeHandler({fetcher=globalThis.fetch,env=process.env,allowedUser=TEST_USER,clock=()=>Math.floor(Date.now()/1000)}={}){
 const ORIGIN=env.FINANCE_APP_ORIGIN||(env.VERCEL?'':LEGACY_ORIGIN),REDIRECT=ORIGIN+'/';
 async function owner(event,space){
  const h=Object.fromEntries(Object.entries(event.headers||{}).map(([k,v])=>[k.toLowerCase(),v]));
  need(!!ORIGIN&&h.origin===ORIGIN,403,'Nem engedélyezett webcím.');
  // Netlify may interpret Authorization as a Netlify Identity token. Use an
  // application-specific header on this hop; still verify the exact JWT with Neon.
  const token=h['x-finance-session'];
  const sid=h['x-finance-sid'],binding=h['x-finance-binding'];need(UUID.test(sid||'')&&/^[0-9a-f]{64}$/.test(binding||''),401,'Érvénytelen munkamenet.');const proof=h['x-finance-mfa'];need(typeof proof==='string'&&/^[0-9a-f]{64}$/.test(proof),401,'Kétfaktoros hitelesítés szükséges.');
  need(typeof token==='string'&&token.length>=30&&token.length<=8192&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token),401,'Jelentkezz be újra.');let claims;try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'));}catch{throw new SafeError(401,'Érvénytelen munkamenet.');}
  need(typeof claims.sub==='string'&&UUID.test(claims.sub)&&Number.isFinite(claims.exp)&&claims.exp>clock(),401,'Lejárt munkamenet.');
  need(claims.sub===allowedUser,403,'A Sandbox próba csak a kijelölt tesztfiók számára érhető el.');
  // Data API verifies JWT and the database actor() checks verified, non-banned account.
  // Never rely on decoded claims before the API verifies the token.
  const r=await fetcher(DATA+'/rpc/finance_bound',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({op:'secure',args:{op:'list_spaces',args:{},proof},sid,binding}),redirect:'error',signal:AbortSignal.timeout(6000)});
  need(r.ok,r.status===401||r.status===403?401:503,'A pénzügyi jogosultság nem ellenőrizhető.');const list=await r.json();
  need(Array.isArray(list)&&list.some(x=>x.id===space&&x.role==='owner'),403,'A banki tesztet csak a pénzügyi tér tulajdonosa indíthatja.');return claims.sub;
 }
 function api(key){return async(method,path,body)=>{
  const allowed=method==='GET'&&(path==='/application'||path==='/aspsps?country=HU&service=AIS&psu_type=personal'||/^\/accounts\/[0-9a-f-]{36}\/transactions\?/.test(path))||method==='POST'&&['/auth','/sessions'].includes(path);
  need(allowed,500,'Tiltott művelet.');
  const r=await fetcher('https://api.enablebanking.com'+path,{method,headers:{Authorization:'Bearer '+jwt(key,clock()),Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(6000)});
  if(path==='/application'&&(r.status===401||r.status===403))throw new SafeError(502,'BANK-KEY-06: Az Enable Banking elutasította az RSA-hitelesítést.');need(r.ok,502,'A tesztbanki API nem válaszolt megfelelően ('+r.status+').');return r.json();
 };}
 async function ensureSandbox(call){const a=await call('GET','/application');need(a.kid===APP&&a.active===true&&a.environment==='SANDBOX'&&a.services?.includes('AIS')&&a.redirect_urls?.includes(REDIRECT),503,'Csak az aktív Sandbox és a regisztrált visszairányítás engedélyezett.');}
 async function bankList(call){const b=await call('GET','/aspsps?country=HU&service=AIS&psu_type=personal');need(Array.isArray(b.aspsps),502,'Érvénytelen banklista.');return b.aspsps.filter(x=>x.country==='HU'&&typeof x.name==='string');}
 async function rows(call,uid){need(UUID.test(uid),502,'Érvénytelen tesztszámla.');const result=[];const seen=new Set();let next;for(let i=0;i<5;i++){const q=new URLSearchParams({date_from:'2026-11-30',date_to:'2026-12-01'});if(next)q.set('continuation_key',next);const d=await call('GET','/accounts/'+uid+'/transactions?'+q);need(Array.isArray(d.transactions)&&d.transactions.length<=1000,502,'Érvénytelen tranzakciólista.');result.push(...d.transactions);next=d.continuation_key;if(!next)return result;need(typeof next==='string'&&next.length<=4096&&!seen.has(next),502,'Érvénytelen lapozás.');seen.add(next);}throw new SafeError(502,'A tesztbank lapozási korlátja elérkezett.');}
 function normalize(row){const ref=row.entry_reference;if(!EXPECTED.has(ref))return null;const a=Number(row.transaction_amount?.amount);need(row.status==='BOOK'&&row.transaction_amount?.currency==='HUF'&&Number.isSafeInteger(a)&&a>0&&['CRDT','DBIT'].includes(row.credit_debit_indicator),502,'Érvénytelen teszttétel.');const signed=row.credit_debit_indicator==='CRDT'?a:-a;need(signed===EXPECTED.get(ref),502,'A tesztösszeg nem egyezik.');const memo=(Array.isArray(row.remittance_information)?row.remittance_information:[]).join(' ');const name=(signed>0?row.debtor?.name:row.creditor?.name)||'';const text=(name+' '+memo).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();const cat=signed>0&&text.includes('munkaber')?'Munkabér':text.includes('lidl')?'Bevásárlás':/\bmol\b/.test(text)?'Tankolás':'Egyéb';return{ref,signed,category:cat};}
 function importRows(map,list){let added=0;for(const row of list){const t=normalize(row);if(!t)continue;const prev=map.get(t.ref);need(!prev||prev.signed===t.signed,502,'Ütköző teszttranzakció.');if(!prev){map.set(t.ref,t);added++;}}return added;}
 return async event=>{try{
  need(event.httpMethod==='POST',405,'Csak POST kérés engedélyezett.');need(!event.isBase64Encoded&&typeof event.body==='string'&&event.body.length<=12000,400,'Érvénytelen kérés.');let p;try{p=JSON.parse(event.body);}catch{throw new SafeError(400,'Érvénytelen JSON.');}need(p&&UUID.test(p.space||'')&&['status','start','finish'].includes(p.action),400,'Érvénytelen művelet.');
  const sub=await owner(event,p.space);const key=privateKey(env);const call=api(key);
  if(p.action==='finish'){need(checkState(key,p.state,sub,p.space,clock())&&typeof p.code==='string'&&p.code.length>0&&p.code.length<=8192,400,'BANK-AUTH-01: Érvénytelen vagy lejárt jóváhagyás. Indíts új olvasási tesztet.');}
  await ensureSandbox(call);
  if(p.action==='status'){const banks=await bankList(call);return response(200,{environment:'SANDBOX',banks:banks.map(b=>({name:b.name.slice(0,120),country:'HU',supported:b.name===BANK.name}))});}
  if(p.action==='start'){need(p.bank===BANK.name,400,'Csak a virtuális tesztbank választható.');const b=(await bankList(call)).find(x=>x.name===BANK.name);const ttl=Number(b?.maximum_consent_validity);need(Number.isFinite(ttl)&&ttl>120,502,'A tesztbank nem elérhető.');const state=makeState(key,sub,p.space,clock());const out=await call('POST','/auth',{access:{valid_until:new Date((clock()+Math.min(ttl-60,86400))*1000).toISOString(),transactions:true,balances:false},aspsp:BANK,state,redirect_url:REDIRECT,psu_type:'personal',language:'hu'});return response(200,{state,expiresAt:Number(state.split('.')[1])*1000,url:approvalUrl(out.url)});}
  const s=await call('POST','/sessions',{code:p.code});need(s.aspsp?.name===BANK.name&&s.aspsp?.country===BANK.country&&s.psu_type==='personal',502,'Nem a magyar virtuális tesztbank válaszolt.');const accounts=s.accounts?.filter(x=>x.currency==='HUF');need(accounts?.length===1,502,'Pontosan egy HUF tesztszámlát válassz.');
  const map=new Map();const n=importRows(map,await rows(call,accounts[0].uid));need(n===3,502,'Nem érkezett meg mindhárom teszttétel.');const again=await rows(call,accounts[0].uid);need(new Set(again.map(normalize).filter(Boolean).map(t=>t.ref)).size===3,502,'A második lekérdezés hiányos.');const dup=importRows(map,again);return response(200,{environment:'SANDBOX',first:n,second:dup,net:[...map.values()].reduce((a,t)=>a+t.signed,0),rows:[...map.values()],saved:false});
 }catch(e){return response(e instanceof SafeError?e.status:502,{message:e instanceof SafeError?e.message:'A tesztkapcsolat nem ellenőrizhető. Próbáld újra.'});}};
}
exports.handler=makeHandler();
exports.makeHandler=makeHandler;
exports.makeState=makeState;
exports.checkState=checkState;
exports.approvalUrl=approvalUrl;

exports.decodePrivateKey=decodePrivateKey;
exports.jwt=jwt;
