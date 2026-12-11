'use strict';const {test}=require('node:test'),a=require('node:assert/strict'),c=require('../public/capture-v028.js'),r=require('../public/compact-entry-v0352.js');const cats={income:['Főállás','Jutalék'],variable:['Autó tankolás','Motor tankolás','Bevásárlás','Étterem'],fixed:[]};
test('Hungarian spoken forintért and Ft-ért',()=>{a.deepEqual(c.voice('Most tankoltam 20.000 Ft-ért'),{amount:20000,query:'Most tankoltam'});a.equal(c.voice('Tankoltam húszezer forintért').amount,20000)});
test('Ambiguous refueling is not guessed',()=>a.equal(r.infer('Most tankoltam',cats,[]),null));
test('Explicit car or motorcycle selects distinct category',()=>{a.equal(r.infer('Autóba tankoltam',cats,[]).category,'Autó tankolás');a.equal(r.infer('Motorba tankoltam',cats,[]).category,'Motor tankolás')});
test('Only one fuel category is selected automatically',()=>a.equal(r.infer('most tankoltam',{...cats,variable:['Autó tankolás']},[]).category,'Autó tankolás'));
test('Income and merchant are recognized',()=>{a.equal(r.infer('Megjött a munkabér',cats,[]).type,'income');a.equal(r.infer('Lidl',cats,[]).category,'Bevásárlás')});
test('Unknown stays unknown; prior exact name recognized',()=>{a.equal(r.infer('valami ismeretlen',cats,[]),null);a.equal(r.infer('MOL benzinkút',cats,[{name:'MOL benzinkút',type:'expense',category:'Motor tankolás',fixed:false}]).category,'Motor tankolás')});
