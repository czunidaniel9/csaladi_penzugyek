'use strict';
const test=require('node:test'),a=require('node:assert/strict'),C=require('../public/categories-v03528.js'),A=require('../public/assistant-v03528.js');
const cats={variable:['Bevásárlás','Autó tankolás','Motor tankolás','Étterem','Egyedi'],fixed:['Gáz','Víz','Áram','Konditerem'],income:['Főállás'],saving:['Egyéb megtakarítás']};
const tx=(id,date,type,category,amount,from='c',to=null,status='paid',note='')=>({id,date,type,category,name:category,amount,from,to,status,note,fixed:false});
const state=rows=>({accounts:[{id:'c',owner:'p',kind:'cash',opening:10000},{id:'s',owner:'p',kind:'savings',opening:100000},{id:'x',owner:'q',kind:'cash',opening:99999}],transactions:rows});
test('approved order, cigarette default, separate gym and sport, no utility or fuel duplicates',()=>{const copy=JSON.stringify(cats),r=C.tiles(cats,'expense');a.deepEqual(r.slice(0,5).map(t=>t.category),['Bevásárlás','Cigaretta','Tankolás','Rezsi','Telefon']);for(const k of ['Konditerem','Sport','Tankolás','Rezsi','Egyedi'])a.equal(r.filter(t=>t.category===k).length,1);for(const k of ['Autó tankolás','Motor tankolás','Gáz','Víz','Áram'])a.equal(r.some(t=>t.category===k),false);a.equal(JSON.stringify(cats),copy);});
test('favorites sort in one grid; hidden row retains history, edited label never changes storage key',()=>{const r=C.tiles(cats,'expense',[{category:'Cigaretta',label:'Dohány',hidden:true,favorite:true,icon:'cigarette'},{category:'Sport',label:'Mozgás',hidden:false,favorite:true,icon:'sport'}]);const ranked=C.ranked(r);a.equal(ranked[0].category,'Sport');a.equal(ranked[0].label,'Mozgás');a(!ranked.some(t=>t.category==='Cigaretta'));a(r.some(t=>t.category==='Cigaretta'));});
test('invalid or duplicate preferences are ignored; custom categories survive',()=>{const p={category:'Új',label:'Új',hidden:false,favorite:false,icon:'other'};a.equal(C.clean([p,p,{...p,category:'hiba',icon:'<svg>'}]).length,1);a(C.tiles(cats,'income',[p]).some(t=>t.category==='Új'));});
test('usual fixed flag is historical, not hardcoded or date-ambiguous',()=>{a.equal(C.usual([],'Rezsi','expense'),true);a.equal(C.usual([{...tx('1','2026-11-01','expense','Gáz',100),fixed:true},tx('2','2026-12-01','expense','Víz',120)],'Rezsi','expense'),false);});
test('notes and amounts suggested only for selected account owner and paid entries',()=>{const d=state([tx('1','2026-12-01','expense','Autó tankolás',10),tx('2','2026-12-02','expense','Motor tankolás',20,'x'),tx('3','2026-12-03','expense','Tankolás',30,'c',null,'planned')]);a.deepEqual(C.suggestions(d.transactions,'Tankolás','expense','p',d.accounts).map(t=>t.id),['1']);});
test('daily cash until next income excludes expected money and savings and reserves pending outgoing',()=>{const d=state([tx('1','2026-12-01','expense','Étel',1000),tx('2','2026-12-07','expense','Rezsi',2000,'c',null,'planned'),tx('3','2026-12-10','income','Főállás',100000,null,'c','planned'),tx('4','2026-12-09','save','Félretenni',1000,'c','s','planned')]);a.deepEqual(A.daily(d,'2026-12-05','p'),{nextIncome:'2026-12-10',until:'2026-12-10',days:5,available:6000,daily:1200});});
test('no future income: month end fallback; negative reserve yields zero daily',()=>{const d=state([tx('1','2026-12-08','expense','Rezsi',20000,'c',null,'planned')]);const r=A.daily(d,'2026-12-07','p');a.equal(r.nextIncome,null);a.equal(r.daily,0);a.equal(r.available,-10000);a.equal(r.days,25);});
test('exact cents comparison aggregates historical aliases and excludes planned and transfers',()=>{const r=A.comparison([tx('1','2026-11-01','expense','Gáz',12.34),tx('2','2026-12-01','expense','Áram',20.01),tx('3','2026-12-02','expense','Víz',0.02),tx('4','2026-12-02','expense','Rezsi',99,'c',null,'planned'),tx('5','2026-12-03','transfer','Rezsi',500,'c','x')],'2026-12');a.deepEqual(r,[{category:'Rezsi',previous:12.34,current:20.03,difference:7.69}]);});
test('search canonical category, date and notes without accents',()=>{const rows=[tx('1','2026-12-01','expense','Motor tankolás',100,'c',null,'paid','OMV'),tx('2','2026-11-01','expense','Autó tankolás',200)];a.deepEqual(A.search(rows,'Tankolás 2026-12 omv').map(t=>t.id),['1']);});
test('garancia dates validated, only explicit marker accepted',()=>{const rows=[tx('1','2026-12-01','expense','Elektronika',100,'c',null,'paid','Garancia lejárata: 2028-12-01'),tx('2','2026-12-01','expense','Elektronika',100,'c',null,'paid','Garancia lejárata: 2028-02-31')];a.deepEqual(A.warranties(rows).map(t=>t.id),['1']);});
test('unusual expense transparent threshold, sufficient past data required',()=>{const rows=[tx('1','2026-09-01','expense','Étel',100),tx('2','2026-10-01','expense','Étel',100),tx('3','2026-11-01','expense','Étterem',200),tx('4','2026-12-01','expense','Étel',201),tx('5','2026-12-01','expense','Cigaretta',999)];a.deepEqual(A.unusual(rows,'2026-12').map(t=>t.id),['4']);});
test('annual paid income and expense exact, no transfer counted',()=>{const rows=[tx('1','2026-12-01','expense','Étel',100.25),tx('2','2026-12-01','income','Főállás',500.75,null,'c'),tx('3','2026-12-01','transfer','Átvezetés',100,'c','x')];a.deepEqual(A.annual(rows,'2026')[11],{month:'2026-12',income:500.75,expense:100.25,net:400.5});});
test('canonical budget includes historical aliases, older distinct budgets remain intact',()=>{const G=require('../public/budget-v0354.js');const rows=[tx('1','2026-12-01','expense','Gáz',100),tx('2','2026-12-02','expense','Áram',200)];a.equal(G.estimate([{category:'Rezsi',amount:500}],rows,{category:'Rezsi',date:'2026-12-07'}).spent,300);a.equal(G.estimate([{category:'Gáz',amount:500}],rows,{category:'Gáz',date:'2026-12-07'}).spent,100);});
test('duplicate detection finds historical aliases without treating another date or account as same',()=>{const old=tx('1','2026-12-01','expense','Motor tankolás',100);const current=tx('2','2026-12-01','expense','Tankolás',100);a(A.possibleDuplicate([old],current));a(!A.possibleDuplicate([old],{...current,from:'x'}));a(!A.possibleDuplicate([old],{...current,date:'2026-12-02'}));a(!A.possibleDuplicate([old],{...current,amount:100.01}));});
test('fresh space defaults exact, voice recognizes canonical utility and motor fuel',()=>{const c=C.newDefaults(),rules=require('../public/compact-entry-v0352.js');a(c.variable.includes('Cigaretta'));a.equal(C.tiles(c,'expense').length,C.defaults.expense.length);a.equal(rules.infer('motor tankolás',c,[]).category,'Tankolás');a.equal(rules.infer('gáz',c,[]).category,'Rezsi');});
test('default view hides old online order tile without deleting it; simple Hungarian date phrase works',()=>{const r=C.tiles({...cats,variable:[...cats.variable,'Online rendelés']},'expense');a(r.some(t=>t.category==='Online rendelés'));a(!C.ranked(r).some(t=>t.category==='Online rendelés'));const rows=[tx('1','2026-11-01','expense','Motor tankolás',100),tx('2','2026-12-01','expense','Tankolás',200)];a.deepEqual(A.search(rows,'mennyit költöttem tankolásra múlt hónapban','2026-12-07').map(t=>t.id),['1']);});

test('v35.32 charts aggregate paid exact cents separately and canonicalize expense aliases',()=>{
 const rows=[
  tx('1','2026-12-01','expense','Motor tankolás',12.34),
  tx('2','2026-12-02','expense','Autó tankolás',6.66),
  tx('3','2026-12-03','expense','Gáz',0.25),
  tx('4','2026-12-04','expense','Villany',0.75),
  tx('5','2026-12-05','expense','Tankolás',500,'c',null,'planned'),
  tx('6','2026-12-06','income','Főállás',100.25,null,'c'),
  tx('7','2026-12-06','income','főállás',99.75,null,'c'),
  tx('8','2026-12-07','transfer','Tankolás',999,'c','x'),
  tx('9','2026-12-07','save','Tankolás',20,'c','s'),
  tx('10','2026-12-07','withdraw','Tankolás',200,'s','c'),
 ];
 const original=JSON.stringify(rows),expense=C.distribution(rows,'expense'),income=C.distribution(rows,'income');
 a.deepEqual(expense.groups.map(g=>[g.name,g.sum,g.items.map(t=>t.id)]),[['Tankolás',1900n,['1','2']],['Rezsi',100n,['3','4']]]);
 a.equal(expense.total,2000n);
 a.deepEqual(income.groups.map(g=>[g.name,g.sum]),[['Főállás',20000n]]);
 a.equal(income.total,20000n);
 a.deepEqual(C.distribution([],'income'),{total:0n,groups:[]});
 a.equal(JSON.stringify(rows),original);
});
test('v35.32 chart percentage exact rounding avoids fake 0% and 100%',()=>{
 for(const [part,whole,expected] of [[0n,100n,'0%'],[100n,100n,'100%'],[1n,3n,'33,3%'],[2n,3n,'66,7%'],[1n,10000n,'<0,1%'],[9999n,10000n,'>99,9%'],[1900n,2000n,'95%']])a.equal(C.shareLabel(part,whole),expected);
});
test('v35.32 chart DOM construction uses two rings, matching color, filled only, escaped text nodes, and no stale rows',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.dataset={};this.style={};this.className='';this.textContent='';}
  append(...children){this.children.push(...children);}
  setAttribute(key,value){this.attributes[key]=value;}
  replaceChildren(...children){this.children=children;}
  addEventListener(){}
  querySelector(){return null;}
 }
 const source=fs.readFileSync(require.resolve('../public/mobile-v023.js'),'utf8');
 const content=new Element('div');let rows=[tx('1','2026-12-01','expense','Autó tankolás',20.01),tx('2','2026-12-01','expense','Gáz',5),tx('3','2026-12-01','income','Főállás',100),tx('4','2026-12-01','income','<img onerror=x>',100),tx('5','2026-12-01','transfer','Gáz',999)];
 const ctx=vm.createContext({financeCategories:C,financeMoney:require('../public/money-v03522.js'),document:{createElement:tag=>new Element(tag)},period:()=>({}),periodRows:()=>rows,fmt:x=>String(x),$:()=>content});
 vm.runInContext(source.slice(source.indexOf(' const chartAmount='),source.indexOf(' function calendarPanel()'))+'\nanalysisPanel();',ctx);
 const find=(root,cl)=>[...(root.className===cl?[root]:[]),...root.children.flatMap(n=>find(n,cl))];
 const cards=find(content,'v23-chart-card');a.equal(cards.length,2);a.equal(cards[0].dataset.type,'expense');a.equal(cards[1].dataset.type,'income');
 let category=find(cards[0],'v23-chart-category')[0],line=find(category,'v23-share-line')[0],ring=find(cards[0],'v23-ring')[0];
 a.equal(line.style.background,undefined);a.equal(line.children.length,1);a(ring.style.background.includes(line.children[0].style.backgroundColor));a.equal(find(category,'v23-legend-name')[0].textContent,'Tankolás');
 a.equal(find(category,'v23-legend-percent')[0].textContent,'80%');
 a(find(cards[1],'v23-legend-name').some(n=>n.textContent==='<img onerror=x>'));
 const css=fs.readFileSync(require.resolve('../public/mobile-v0354.css'),'utf8');a(/\.v23-share-line,\.bar\.v23-share-line\{[^}]*background:transparent/.test(css));
 rows=[];vm.runInContext('analysisPanel()',ctx);a.equal(find(content.children.at(-1),'v23-ring').length,0);
});
