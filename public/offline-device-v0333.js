'use strict';
// A remembered private browser can keep append-only drafts. They are AES-GCM sealed with a non-extractable key that is
// stored beside them on this device: that binds them to the scope, it does not hide them from anyone using this browser
// profile. The key is not an authentication credential; offline never grants server access. UI text must not promise secrecy.
const financeOfflineDevice=(()=>{
 const DB='finance-offline-device-v0333',STORE='vaults',ACTIVE='active',LOCK='finance-offline-device-v0333',te=new TextEncoder(),td=new TextDecoder();
 const signedOut=()=>localStorage.getItem('finance-explicit-signout-v027')==='1';
 const supported=()=>!!(globalThis.isSecureContext&&globalThis.crypto?.subtle&&globalThis.indexedDB&&navigator.locks?.request);
 const validScope=k=>typeof k==='string'&&/^finance-offline-drafts-v0333:[a-zA-Z0-9-]{1,80}:[a-zA-Z0-9-]{1,80}$/.test(k);
 function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('A helyi tároló zárolva van.'));});}
 async function tx(mode,act){const db=await open();try{return await new Promise((resolve,reject)=>{const t=db.transaction(STORE,mode),r=act(t.objectStore(STORE));let v;r.onsuccess=()=>{v=r.result};t.oncomplete=()=>resolve(v);t.onabort=t.onerror=()=>reject(t.error||Error('Helyi tárolási hiba.'));});}finally{db.close();}}
 const get=k=>tx('readonly',s=>s.get(k)),put=(k,v)=>tx('readwrite',s=>s.put(v,k)),del=k=>tx('readwrite',s=>s.delete(k));
 const lock=fn=>navigator.locks.request(LOCK,fn);
 function validatePayload(p){if(!p||!Array.isArray(p.rows)||p.rows.length>100||new Set(p.rows.map(r=>r?.t?.id)).size!==p.rows.length||p.rows.some(r=>!r?.t?.id||typeof r.attempted!=='boolean'||!['income','expense'].includes(r.t.type)||!financeMoney.storable(r.t.amount,{positive:true,allowFractional:true})))throw Error('Érvénytelen helyi lista.');if(!p.context||typeof p.context.name!=='string'||!Array.isArray(p.context.accounts)||!p.context.categories)throw Error('Érvénytelen helyi beállítás.');return p;}
 async function read(k){if(!validScope(k))throw Error('Érvénytelen helyi tér.');const r=await get(k);if(!r)return null;if(r.key?.extractable!==false||r.key?.algorithm?.name!=='AES-GCM'||r.iv?.length!==12||!r.ct||r.ct.byteLength>2000000)throw Error('Sérült helyi tároló.');const bytes=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:r.iv,additionalData:te.encode(k)},r.key,r.ct));try{return validatePayload(JSON.parse(td.decode(bytes)));}finally{bytes.fill(0)}}
 async function write(k,p,guard=()=>{}){if(!validScope(k))throw Error('Érvénytelen helyi tér.');validatePayload(p);const old=await get(k),key=old?.key||await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);if(key.extractable||key.algorithm.name!=='AES-GCM')throw Error('Hibás helyi kulcs.');const iv=crypto.getRandomValues(new Uint8Array(12)),bytes=te.encode(JSON.stringify(p));try{if(bytes.length>1000000)throw Error('Túl nagy helyi tároló.');const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(k)},key,bytes);guard();await put(k,{key,iv,ct});}finally{bytes.fill(0)}}
 async function active(){if(signedOut())return null;const k=await get(ACTIVE);return validScope(k)&&!signedOut()?k:null;}
 async function activate(k,guard=()=>{}){if(!validScope(k)||signedOut())throw Error('A készülék nincs hitelesítve.');guard();await put(ACTIVE,k);}
 // Nothing pending: drop the vault too. Its key lies beside it, so it is readable by anyone holding the signed-out device.
 async function clear(){if(supported())await lock(async()=>{const k=await get(ACTIVE);await del(ACTIVE);if(signedOut()&&validScope(k)){let p=null;try{p=await read(k);}catch{}if(p&&!p.rows.length)await del(k);}});}
 // Unsynced rows of one account on this device, in all of its spaces (sign-out stays visible about what remains).
 async function pending(user){const p='finance-offline-drafts-v0333:'+user+':';const keys=((await tx('readonly',s=>s.getAllKeys()))||[]).filter(k=>validScope(k)&&k.startsWith(p));let n=0;for(const k of keys){try{n+=(await read(k))?.rows.length||0;}catch{}}return n;}
 return {supported,lock,read,write,active,activate,clear,signedOut,pending};
})();
