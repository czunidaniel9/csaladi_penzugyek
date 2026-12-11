'use strict';
// Generates states and judges them with the app's own validators (the same code the browser runs before opening a space).
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const pub=f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8');
function cut(src,start){const i=src.indexOf(start);if(i<0)throw Error('missing '+start);let d=0,j=src.indexOf('{',i);for(let k=j;k<src.length;k++){if(src[k]==='{')d++;else if(src[k]==='}'&&--d===0)return src.slice(i,k+1);}throw Error('unbalanced '+start);}
function clientValidator(){
 const c=vm.createContext({console,Date,Math,Number,String,Error,BigInt,JSON,Object,Array,Set,Map,isNaN});vm.runInContext(pub('money-v03522.js'),c);
 const a1=pub('app-1.js'),dateOk=a1.match(/dateOk=(s=>typeof s==='string'[^;]*;)/)[1];
 vm.runInContext(`const types={income:1,expense:1,save:1,withdraw:1,transfer:1};const dateOk=${dateOk}
 ${cut(a1,'function validate(d)')}\n${cut(pub('app-2.js'),'function validateCategories(c)')}
 const baseValidate=validate,validMoney=n=>financeMoney.storable(n,{positive:true}),planText=(s,max=100)=>typeof s==='string'&&s.trim().length>0&&s.length<=max,insightMoney=financeMoney;
 ${cut(pub('planning-v09.js'),'function planValidate(d)')}\n${cut(pub('insights-v016.js'),'function insightValidate(d)')}
 globalThis.accepts=s=>{try{const d=JSON.parse(JSON.stringify({...s,transactions:[]}));insightValidate(planValidate(validate(d)));validateCategories(d.categories);return true;}catch{return false;}};`,c);
 return c.accepts;
}
function states(n,seed=1){
 let x=seed>>>0;const r=()=>(x=(x*1664525+1013904223)>>>0)/4294967296,any=a=>a[Math.floor(r()*a.length)],pick=a=>r()<.8?a[0]:any(a);
 const cat=()=>pick([['Fizetés','Bónusz'],['Fizetés'],['Élelmiszer','Rezsi'],[],['\t'],[' '],[7],['a'.repeat(100)],['a'.repeat(101)],'x',['😀'.repeat(50)],['😀'.repeat(51)],null,[' '],[''],Array(101).fill('k')]);
 const out=[];
 for(let i=0;i<n;i++){
  const people=Array.from({length:1+Math.floor(r()*2)},(_,k)=>({id:pick(['p','q','p'+k,1,'',null,'x'.repeat(101)]),name:pick(['Anna','Béla',' ','',7,null,'\tB','É'.repeat(80),'a'.repeat(81),true])}));
  const pid=people[0].id;
  const accounts=Array.from({length:Math.floor(r()*3)},(_,k)=>({id:pick(['c'+k,'s'+k,2,'']),owner:pick([pid,pid,'z',1]),name:pick(['Kassza','Megtakarítás',5,' ',null]),kind:pick(['cash','savings','x']),opening:pick([0,100,-5,1.5,'3',1e13,0.001])}));
  const s={version:pick([1,2]),people,accounts};
  const c=r()<.5?'obj':any([undefined,null,{},'obj']);if(c==='obj'){s.categories={};for(const k of ['income','fixed','variable','saving'])if(r()<.95)s.categories[k]=cat();}else if(c!==undefined)s.categories=c;
  const p=r()<.5?any(['ok','budget']):any([undefined,null,0,{},'ok','budget','big','bad']);
  if(p==='ok')s.planning={budgets:[],goals:[],rules:[]};else if(p==='budget')s.planning={budgets:[{category:pick(['Élelmiszer',' ',7]),amount:pick([1000,0,-1,1.5])}],goals:[],rules:[]};else if(p==='big')s.planning={budgets:Array.from({length:101},(_,k)=>({category:'k'+k,amount:1})),goals:[],rules:[]};else if(p==='bad')s.planning={budgets:'x',goals:[],rules:[]};else if(p!==undefined)s.planning=p;
  const a=r()<.5?any([[],'one']):any([undefined,null,[],{},'one',[7],'big']);
  if(a==='one')s.assets=[{id:'h',name:'Lakás',kind:pick(['asset','debt','x']),owner:pid,amount:pick([1000,-1,1.5]),asOf:pick(['2026-12-01','2026-13-01'])}];else if(a==='big')s.assets=Array.from({length:101},(_,k)=>({id:'a'+k,name:'x',kind:'asset',owner:pid,amount:1,asOf:'2026-12-01'}));else if(a!==undefined)s.assets=a;
  if(r()<.03)s.organizerV1={debts:[]};
  out.push(JSON.parse(JSON.stringify(s)));
 }
 return out;
}
module.exports={clientValidator,states};
