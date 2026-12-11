'use strict';
const fs=require('node:fs'),vm=require('node:vm'),test=require('node:test'),assert=require('node:assert/strict');
const src=fs.readFileSync(require.resolve('../public/offline-drafts-v0332.js'),'utf8');
const prepare=src.slice(src.indexOf(' function prepare(){'),src.indexOf('\n const panel='));
const open=src.slice(src.indexOf(' async function open(){'),src.indexOf("\n $('offlineDraftOpen').onclick"));
function harness({fail=false,pending=false}={}){
 let release,started=0,shown=0,activated=0,synced=0,allowed=true,scope='original',readFail=fail;
 const gate=new Promise(resolve=>release=resolve),messages=[],dialog={open:false,showModal(){this.open=true;shown++;}};
 const sandbox={dialog,busy:false,working:false,preparing:false,preparation:null,opening:false,vault:null,feedback:'',navigator:{onLine:true},eligible:()=>allowed,supported:()=>true,context:()=>({scope}),current:ctx=>allowed&&ctx.scope===scope,check(ctx){if(!allowed||ctx.scope!==scope)throw Error('revoked');},store:{lock:fn=>fn(),read:async()=>{started++;await gate;if(readFail)throw Error('read failed');return {rows:pending?[{}]:[],context:{}};},write:async()=>{},activate:async(k,guard)=>{guard();activated++;}},metadata:()=>({}),paint:()=>{},sync:()=>{synced++;},notice:s=>messages.push(s),dialogState:()=>{},$:()=>({textContent:''}),job:()=>{}};
 const state=vm.createContext(sandbox);vm.runInContext(prepare+'\n'+open,state);
 return {state,release,revoke:()=>{allowed=false},changeScope:()=>{scope='other'},recover:()=>{readFail=false},get shown(){return shown},get started(){return started},get activated(){return activated},get synced(){return synced},messages};
}
test('one click during asynchronous vault preparation opens once; concurrent clicks share it',async()=>{const h=harness();const p=h.state.prepare();const o=h.state.open();await h.state.open();assert.equal(h.started,1);assert.equal(h.shown,0);h.release();await Promise.all([p,o]);assert.equal(h.shown,1);assert.equal(h.activated,1);});
test('opening in a fresh session starts preparation and opens on completion',async()=>{const h=harness();const p=h.state.open();h.release();await p;assert.equal(h.shown,1);assert.equal(h.started,1);});
test('role loss during delayed vault initialization never opens or activates',async()=>{const h=harness();const p=h.state.open();await Promise.resolve();h.revoke();h.release();await p;assert.equal(h.shown,0);assert.equal(h.activated,0);});
test('workspace change during delayed initialization never opens old vault',async()=>{const h=harness();const p=h.state.open();await Promise.resolve();h.changeScope();h.release();await p;assert.equal(h.shown,0);assert.equal(h.activated,0);});
test('failed vault initialization gives useful error and next tap may retry',async()=>{const h=harness({fail:true});const p=h.state.open();h.release();await p;assert.equal(h.shown,0);assert.ok(h.messages.some(s=>s.includes('read failed')));h.recover();await h.state.open();assert.equal(h.shown,1);assert.equal(h.started,2);});
test('pending drafts auto-sync without an opening request but user open can inspect them',async()=>{const a=harness({pending:true});const p=a.state.prepare();a.release();await p;assert.equal(a.synced,1);const h=harness({pending:true});const o=h.state.open();h.release();await o;assert.equal(h.shown,1);assert.equal(h.synced,0);});
