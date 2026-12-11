'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public/experience-v03532.js'),'utf8');
function fixture(){
 const elements=[],handlers={};let edits=[],deletes=[];
 class Element{
  constructor(){this.children=[];this.dataset={};this.attrs={};this.events={};this.hidden=false;this.disabled=false;this.isConnected=true;this.className='';this.classList={add:x=>this.className+=' '+x,remove:x=>this.className=this.className.split(' ').filter(c=>c!==x).join(' ')};elements.push(this);}
  has(c){return this.className.split(' ').includes(c);}
  contains(t){return t===this||this.children.some(c=>c.contains(t));}
  querySelector(sel){return this.children.find(x=>x.has(sel.slice(1)))||this.children.map(x=>x.querySelector(sel)).find(Boolean)||null;}
  closest(sel){if(sel.startsWith('input,'))return null;return this.has(sel.slice(1))?this:this.parent?.closest(sel)||null;}
  append(...nodes){for(const n of nodes){if(n.parent)n.parent.children=n.parent.children.filter(x=>x!==n);n.parent=this;this.children.push(n);}}
  before(n){const p=this.parent,i=p.children.indexOf(this);n.parent=p;p.children.splice(i,0,n);}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,f){this.events[k]=f;}
 }
 const root=new Element();root.addEventListener=(k,f)=>handlers[k]=f;
 const row=new Element();row.className='modern-row';row.dataset.txId='t1';root.append(row);
 root.querySelectorAll=sel=>sel.startsWith('.modern-row')?[row]:elements.filter(e=>e.has('finance-row-menu')||e.has('finance-row-edit')||e.has('finance-row-delete')||e===row);
 const doc={createElement:()=>new Element(),querySelector:()=>null};
 const ctx=vm.createContext({Element,document:doc,$:id=>id==='appMain'?root:null,view:'overview',activeSpace:'a',session:{user:{id:'u'}},authGeneration:1,data:{transactions:[{id:'t1',name:'Minta'}]},mfaProof:'x',mfaExpires:Date.now()+60000,localSignedOut:()=>false,writable:()=>true,navigator:{onLine:true},busy:false,dirty:false,render:()=>{},updateControls:()=>{},openTx:t=>edits.push(t.id)});
 vm.runInContext(source.replace("const oldOpen=openTx;openTx=function(t){oldOpen(t);const dlg=$('txDialog');dlg.classList.toggle('finance-editing',!!t);if(t)dlg.scrollTop=0;};",'') /* isolate the row feature */,ctx);
 ctx.render();const shell=row.closest('.finance-row-shell'),menu=shell.querySelector('.finance-row-menu'),actions=shell.querySelector('.finance-row-actions'),edit=shell.querySelector('.finance-row-edit'),del=shell.querySelector('.finance-row-delete');
 const clickDel=()=>{let stopped=false;del.onclick({preventDefault(){},stopPropagation(){stopped=true;}});if(!stopped)deletes.push(del.dataset.id);};
 const touch=(dx,dy)=>{const t=(x,y)=>({identifier:9,clientX:x,clientY:y});handlers.touchstart({target:row,touches:[t(100,0)]});handlers.touchmove({touches:[t(100+dx,dy)]});handlers.touchend({changedTouches:[t(100+dx,dy)],cancelable:true,preventDefault(){}});};
 return {ctx,root,row,shell,menu,actions,edit,del,touch,clickDel,edits,deletes};
}
test('left swipe only discloses actions, not edit or delete; vertical motion does not open',()=>{const h=fixture();h.touch(-90,35);assert.equal(h.actions.hidden,true);h.touch(-90,2);assert.equal(h.actions.hidden,false);assert.deepEqual(h.edits,[]);assert.deepEqual(h.deletes,[]);h.touch(90,2);assert.equal(h.actions.hidden,true);});
test('explicit row edit resolves the current ID, explicit delete delegates only that ID',()=>{const h=fixture();h.menu.onclick();assert.equal(h.actions.hidden,false);h.edit.onclick();assert.deepEqual(h.edits,['t1']);h.menu.onclick();h.clickDel();assert.deepEqual(h.deletes,['t1']);});
test('stale context and lost permission block both row actions',()=>{for(const change of [h=>h.ctx.activeSpace='b',h=>h.ctx.authGeneration++,h=>h.ctx.session={},h=>h.ctx.dirty=true,h=>h.ctx.navigator.onLine=false,h=>h.ctx.writable=()=>false]){const h=fixture();h.menu.onclick();change(h);h.edit.onclick();h.clickDel();assert.deepEqual(h.edits,[]);assert.deepEqual(h.deletes,[]);}});
