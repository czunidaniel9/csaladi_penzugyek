'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public/spaces-v014.js'),'utf8');
function fixture(){
 const nodes=new Map();
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.listeners={};this.hidden=false;this.disabled=false;this.open=false;this.textContent='';this.value='';}
  set id(x){nodes.set(x,this);this._id=x} get id(){return this._id;}
  get options(){return this.children}
  append(...els){this.children.push(...els)}
  replaceChildren(...els){this.children=[...els]}
  setAttribute(){}
  addEventListener(name,fn){this.listeners[name]=fn}
  showModal(){this.open=true}
  close(){this.open=false;this.listeners.close?.()}
 }
 class Option extends Element{constructor(text,value){super('option');this.textContent=text;this.value=value}}
 const $=id=>nodes.get(id)??(()=>{const e=new Element('div');e.id=id;return e})();
 const spaces=[{id:'a',name:'Otthon',mode:'solo',role:'owner',revision:2},{id:'b',name:'Közös',mode:'family',role:'owner',revision:7},{id:'v',name:'Vendég',mode:'solo',role:'viewer',revision:0}];
 const calls=[];const confirms=[];let ctx,pending;
 const updateOptions=()=>$('spacePicker').replaceChildren(new Option('Válassz',''),...spaces.filter(x=>!x.archived).map(x=>{let o=new Option(x.name,x.id);o.dataset={role:x.role,name:x.name,mode:x.mode};return o}));
 const rpc=async(op,args)=>{calls.push({op,args:{...args}});const item=spaces.find(x=>x.id===args.w);if(op==='get_space'){if(!item||item.archived)throw Error('Nincs');return {...item};}if(op==='set_space_archived'){if(item.role!=='owner'||item.revision!==args.rev)throw Error('Tiltott');item.archived=args.archive;item.revision++;return;}throw Error('Unexpected '+op);};
 const state={transactions:[{amount:123}]};
 ctx=vm.createContext({$,document:{createElement:tag=>new Element(tag),body:new Element('body')},Option,modeLabels:{solo:'Egyéni',family:'Családi'},session:{user:{id:'u'}},authGeneration:1,activeSpace:'a',revision:2,role:'owner',spaceMeta:{name:'Otthon',mode:'solo'},busy:false,dirty:false,mfaProof:'proof',mfaExpires:Date.now()+600000,baseline:{},data:state,
  updateControls(){},render(){},enter:async()=>{},refreshSpaces:async()=>{updateOptions();},showApp(){},initial:()=>({transactions:[]}),notice(){},confirm:(text)=>{confirms.push(text);return ctx.confirmed;},confirmed:true,rpc,
  run(task){ctx.busy=true;pending=task().catch(e=>{ctx.lastError=e.message}).finally(()=>{ctx.busy=false;ctx.updateControls()});return pending;}
 });
 updateOptions();vm.runInContext(source,ctx);return {ctx,$,calls,confirms,spaces,state,done:()=>pending,refresh:updateOptions};
}
const choose=(picker,ids)=>{for(const row of picker.children){const input=row.children[0];input.checked=ids.includes(input.value);input.onchange();}};
test('archive picker only lists owned spaces and archives a non-active exact ID/revision without switching or clearing current data',async()=>{
 const f=fixture();const {ctx,$,calls,spaces,state}=f;
 $('archiveSpace').onclick();const picker=$('archiveSpacePicker');
 a.equal($('archiveSpaceDialog').open,true);a.deepEqual(picker.children.map(row=>row.children[0].value),['a','b']);a.equal($('archiveSpaceConfirm').disabled,true);
 // Find form created inside the dialog (submit button itself cannot bypass scope).
 const form=$('archiveSpaceDialog').children[0];choose(picker,['b']);a.equal($('archiveSpaceConfirm').disabled,false);choose(picker,[]);a.equal($('archiveSpaceConfirm').disabled,true);choose(picker,['b']);$('spaceMenu').open=true;form.onsubmit({preventDefault(){}});await f.done();
 a.equal($('spaceMenu').open,false);a.equal($('archiveSpaceDialog').open,false);a.equal(ctx.activeSpace,'a');a.equal(ctx.data,state);a.equal(spaces[1].archived,true);a.equal(spaces[0].archived,undefined);a.deepEqual(calls,[{op:'get_space',args:{w:'b',known_rev:null}},{op:'set_space_archived',args:{w:'b',rev:7,archive:true}}]);
});
test('archive picker rejects forged viewer, changed session, cancellation and stale owner authorization',async()=>{
 const f=fixture();const {ctx,$,calls,spaces}=f;
 $('archiveSpace').onclick();const picker=$('archiveSpacePicker'),form=$('archiveSpaceDialog').children[0];
 choose(picker,['v']);form.onsubmit({preventDefault(){}});a.equal(calls.length,0);
 choose(picker,['b']);ctx.authGeneration++;form.onsubmit({preventDefault(){}});a.equal(calls.length,0);
 $('archiveSpaceDialog').close();$('archiveSpace').onclick();choose(picker,['b']);ctx.confirmed=false;form.onsubmit({preventDefault(){}});a.equal(calls.length,0);
 ctx.confirmed=true;spaces[1].role='viewer';form.onsubmit({preventDefault(){}});await f.done();a.equal(calls.length,1);a.equal(calls[0].op,'get_space');a.equal(spaces[1].archived,undefined);a.match(ctx.lastError,/jogosultság/);
});
test('bulk archive preflights all selected owned spaces and archives active last',async()=>{const f=fixture();f.$('archiveSpace').onclick();const picker=f.$('archiveSpacePicker');choose(picker,['a','b']);f.$('spaceMenu').open=true;f.$('archiveSpaceDialog').children[0].onsubmit({preventDefault(){}});await f.done();a.equal(f.$('spaceMenu').open,false);a.equal(f.$('archiveSpaceDialog').open,false);a.equal(f.spaces[0].archived,true);a.equal(f.spaces[1].archived,true);a.equal(f.spaces[2].archived,undefined);a.deepEqual(f.calls.filter(x=>x.op==='set_space_archived').map(x=>x.args.w),['b','a']);});
