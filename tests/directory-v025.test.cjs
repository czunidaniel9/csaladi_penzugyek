'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../public/admin-v025.js'),'utf8').split('(()=>{')[0]+';globalThis.directory=workspaceDirectory;',ctx);
const d=ctx.directory,a={id:'a',name:'Saját',mode:'solo',role:'owner'},b={id:'b',name:'Másik',mode:'family',role:'superadmin'},c={id:'c',name:'Régi',mode:'couple',revision:4};
test('directory preserves server roles and separates archived owner spaces',()=>{const r=d([a,b],[c]);assert.equal(r.length,3);assert.equal(r[1].role,'superadmin');assert.equal(r[2].role,'owner');assert.equal(r[2].archived,true);assert.equal(r[0].archived,false);assert.equal(a.archived,undefined);});
test('directory rejects duplicate IDs across active and archived',()=>{assert.throws(()=>d([a],[{...c,id:a.id}]),/duplikált/);assert.throws(()=>d([a,a],[]),/duplikált/);});
test('directory rejects malformed lists, roles and mode',()=>{for(const x of [{...a,role:'root'},{...a,mode:'unknown'},{...a,name:''},{...a,id:''}])assert.throws(()=>d([x],[]));assert.throws(()=>d(null,[]));});
