'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const src=fs.readFileSync(require.resolve('../public/app-2.js'),'utf8');
function startup(answers,enterError){
 const els=Object.fromEntries(['sessionLoading','startupRetry','startupMessage','authPanel','authForm'].map(k=>[k,{hidden:false,classList:{add(){},remove(){}},textContent:''}]));
 let calls=0,entered=0;
 const ctx=vm.createContext({$:id=>els[id],location:{protocol:'https:'},navigator:{onLine:true},session:null,localSignedOut:()=>false,authMessage:()=>{},setTimeout:f=>f(),authSession:async()=>{const v=answers[calls++];if(v instanceof Error)throw v;return v;},enter:async s=>{entered++;if(enterError&&entered===1)throw enterError;ctx.session=s;}});
 vm.runInContext(src.slice(src.indexOf('let startupBusy=false;'),src.indexOf("$('startupRetry').onclick")),ctx);
 return {els,ctx,run:()=>vm.runInContext('startSession()',ctx),calls:()=>calls,entered:()=>entered};
}
test('startup automatically retries only transient failure, then hides the loader and login',async()=>{
 const s=startup([Error('network unavailable'),{user:{id:'u'}}]);await s.run();a.equal(s.calls(),2);a.equal(s.entered(),1);a.equal(s.els.sessionLoading.hidden,true);a.equal(s.els.authPanel.hidden,true);
});
test('second transient failure offers manual retry without flashing credentials',async()=>{
 const s=startup([Error('network unavailable'),Error('network unavailable')]);await s.run();a.equal(s.calls(),2);a.equal(s.els.startupRetry.hidden,false);a.equal(s.els.authPanel.hidden,true);
});
test('no remembered session displays sign-in and no authorization bypass',async()=>{
 const s=startup([null]);await s.run();a.equal(s.entered(),0);a.equal(s.els.authPanel.hidden,false);a.equal(s.els.sessionLoading.hidden,true);
});
test('401 does not retry; expired credentials are not reused',async()=>{
 const e=Object.assign(Error('Unauthorized'),{status:401}),s=startup([e]);await s.run();a.equal(s.calls(),1);a.equal(s.entered(),0);a.equal(s.els.authPanel.hidden,false);
});
test('initial authorized workspace read can be retried without accepting stale data',async()=>{
 const s=startup([{user:{id:'u'}},{user:{id:'u'}}],Error('network unavailable'));await s.run();a.equal(s.calls(),2);a.equal(s.entered(),2);a.equal(s.els.authPanel.hidden,true);
});
test('MFA and authorization errors are not treated as transient',()=>{
 const s=startup([]);a.equal(vm.runInContext("startupTransient(Error('MFA_REQUIRED'))",s.ctx),false);a.equal(vm.runInContext("startupTransient(Object.assign(Error('denied'),{status:403}))",s.ctx),false);
});
test('save feedback requires a real accepted change, not an empty or failed save',async()=>{
 for(const [mode,expected] of [['accepted',1],['empty',0],['rejected',0]]){
  let vibrated=0;
  const ctx=vm.createContext({busy:false,dirty:true,syncFreshness:'fresh',data:{},baseline:{},revision:1,activeSpace:'w',lock:()=>{},updateControls:()=>{},notice:()=>{},window:{},financeFeedback:{saved:()=>{vibrated++;}},delta:()=>({current:{},meta:mode==='empty'?null:{},upserts:[],deletes:[]}),rpc:async()=>{if(mode==='rejected')throw Error('fail');return 2;}});
  vm.runInContext(src.slice(src.indexOf('async function saveCloud()'),src.indexOf('function validateCategories')),ctx);await vm.runInContext('saveCloud()',ctx);a.equal(vibrated,expected);a.equal(ctx.dirty,mode==='rejected');
 }
});
test('horizontal swipes reveal controls, right swipe closes; vertical scrolling never reveals',()=>{
 const gesture=require('../public/experience-v03532.js');
 a.equal(gesture(-90,3),'open');a.equal(gesture(90,3,true),'close');a.equal(gesture(90,3,false),null);a.equal(gesture(-90,32),null);a.equal(gesture(-30,1),null);
});
test('sync indicator distinguishes fresh, offline, stale, refreshing and unsaved',()=>{const ctx=vm.createContext({activeSpace:'w',dirty:false,busy:false,syncFreshness:'fresh',navigator:{onLine:true}});vm.runInContext(src.slice(src.indexOf('function syncLabel()'),src.indexOf('const modeLabels')),ctx);const label=()=>vm.runInContext('syncLabel()',ctx);a.equal(label(),'Szinkronizálva');ctx.navigator.onLine=false;a.match(label(),/Kapcsolat nélkül/);ctx.navigator.onLine=true;ctx.syncFreshness='stale';a.match(label(),/nem sikerült/);ctx.syncFreshness='refreshing';a.equal(label(),'Frissítés…');ctx.dirty=true;a.equal(label(),'Nincs szinkronizálva');});
