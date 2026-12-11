'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {webcrypto}=require('node:crypto');
// Execute the original crypto helpers unchanged, with the real Node WebCrypto implementation.
const source=fs.readFileSync(path.join(__dirname,'../public/backup-v09.js'),'utf8').split('function openSecureBackup(')[0];
const ctx=vm.createContext({crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,btoa,atob,validate:x=>x,validateCategories:()=>{}});
vm.runInContext(source+'\n globalThis.cryptoApi={encryptBackup,decryptBackup,deriveBackupKey,fromBase64,backupAAD};',ctx);
const api=ctx.cryptoApi,pw='biztonsagos-teszt-jelszo',state={version:1,people:[{id:'p',name:'Teszt'}],accounts:[],transactions:[{id:'old',date:'2024-01-01',amount:1000}]};
async function unpack(r,password){const k=await api.deriveBackupKey(password,api.fromBase64(r.salt,16));const b=await webcrypto.subtle.decrypt({name:'AES-GCM',iv:api.fromBase64(r.iv,12),additionalData:api.backupAAD},k,api.fromBase64(r.data,21*1024*1024));return JSON.parse(new TextDecoder().decode(b));}
test('original single-space encrypted file can be decrypted without changing contents',async()=>{const r=await api.encryptBackup(state,pw);assert.equal(r.cipher,'AES-256-GCM');assert.deepEqual(JSON.parse(JSON.stringify(await api.decryptBackup(r,pw))),state);});
test('multi-space archive round-trips all dates and separate workspace IDs',async()=>{const v={format:'csaladi-penzugyek-multi-space-v1',scope:'active-authorized-spaces',spaces:[{id:'one',state},{id:'two',state:{...state,transactions:[]}}]};const r=await api.encryptBackup(v,pw);assert.deepEqual(await unpack(r,pw),v);assert(!JSON.stringify(r).includes('Teszt'));assert(!JSON.stringify(r).includes('2024-01-01'));});
test('wrong password or tampered ciphertext fails authenticated decryption',async()=>{const r=await api.encryptBackup(state,pw);await assert.rejects(api.decryptBackup(r,'wrong-password-123'),/Hibás jelszó/);const b=Buffer.from(r.data,'base64');b[0]^=1;await assert.rejects(api.decryptBackup({...r,data:b.toString('base64')},pw),/Hibás jelszó/);});
test('salt and IV differ between repeat exports; short passwords rejected',async()=>{const a=await api.encryptBackup(state,pw),b=await api.encryptBackup(state,pw);assert.notEqual(a.salt,b.salt);assert.notEqual(a.iv,b.iv);await assert.rejects(api.encryptBackup(state,'short'),/Legalább 12/);});
