'use strict';
// Only the session-bound MFA capability is stored here, never financial records.
// A non-extractable AES-GCM key and ciphertext stay in this browser's origin-scoped IndexedDB.
// This reduces plain-text exposure at rest, but is not a defence against arbitrary same-origin code.
const financeTrustedDevice=(()=>{
 const DB='finance-trusted-session-v027',STORE='credentials',RECORD='current',MAX=30*24*60*60*1000+60000;
 let queue=Promise.resolve();
 const serial=fn=>{const job=queue.catch(()=>{}).then(fn);queue=job.catch(()=>{});return job;};
 const valid=(p,s)=>!!(p&&s?.user?.id&&s?.sid&&p.uid===s.user.id&&p.sid===s.sid&&typeof p.proof==='string'&&/^[0-9a-f]{64}$/.test(p.proof)&&Number.isFinite(p.exp)&&p.exp>Date.now()&&p.exp<=Date.now()+MAX);
 const open=()=>new Promise((resolve,reject)=>{let r;try{r=indexedDB.open(DB,1);}catch(e){reject(e);return;}r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE);};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error('Az eszköztároló nem elérhető.'));r.onblocked=()=>reject(Error('Az eszköztároló zárolva van.'));});
 async function tx(mode,act){const db=await open();try{return await new Promise((resolve,reject)=>{const t=db.transaction(STORE,mode),r=act(t.objectStore(STORE));let value;t.oncomplete=()=>resolve(value);t.onerror=()=>reject(t.error||Error('Eszköztárolási hiba.'));t.onabort=()=>reject(t.error||Error('Az eszköztárolás megszakadt.'));r.onsuccess=()=>{value=r.result;};r.onerror=()=>reject(r.error||Error('Eszköztárolási hiba.'));});}finally{db.close();}}
 const erase=()=>tx('readwrite',s=>s.delete(RECORD));
 const aad=new TextEncoder().encode('csaladi-penzugyek/trusted-session/v1');
 function save(s,p){return serial(async()=>{if(!valid(p,s)||!crypto.subtle||!window.isSecureContext)return false;try{const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);const iv=crypto.getRandomValues(new Uint8Array(12));const payload=new TextEncoder().encode(JSON.stringify(p));const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,payload);await tx('readwrite',store=>store.put({key,iv,ciphertext},RECORD));return true;}catch{return false;}});}
 function read(s){return serial(async()=>{try{const r=await tx('readonly',store=>store.get(RECORD));if(!r)return null;if(!r.key||r.key.extractable||r.key.algorithm.name!=='AES-GCM')throw Error('Érvénytelen eszköztároló');const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:r.iv,additionalData:aad},r.key,r.ciphertext);const p=JSON.parse(new TextDecoder().decode(raw));if(valid(p,s))return p;await erase();return null;}catch{try{await erase();}catch{}return null;}});}
 function clear(){return serial(async()=>{try{await erase();return true;}catch{return false;}});}
 return {save,read,clear,valid};
})();
