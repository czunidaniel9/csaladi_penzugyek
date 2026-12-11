'use strict';
// Voice/quick capture: an income keyword ("jutalék") decides the type even when the space has no matching category.
const {test}=require('node:test'),a=require('node:assert/strict'),c=require('../public/capture-v028.js'),r=require('../public/compact-entry-v0352.js');
const base={income:['Főállás','Mellékállás','Bónusz','Eladás','Fundamenta','Egyéb bevétel'],variable:['Bevásárlás','Egyéb kiadás'],fixed:['Lakbér']};
const query=s=>c.voice(s).query;
test('jutalék without a "Jutalék" category is income in the default income category',()=>{for(const spoken of ['jutalék ötvenezer forint','Jutalék 12 000 forint','kaptam jutalékot 5000 forint']){const found=r.candidates(query(spoken),base,[]);a.equal(found.length,1,spoken);a.equal(found[0].type,'income');a.equal(found[0].category,'Egyéb bevétel');a.equal(r.infer(query(spoken),base,[]).type,'income');}});
test('an existing matching income category still wins',()=>{const found=r.candidates('jutalék',{...base,income:[...base.income,'Jutalék']},[]);a.equal(found.length,1);a.equal(found[0].category,'Jutalék');a.equal(found[0].type,'income');a.equal(found[0].fallback,undefined);});
test('without "Egyéb bevétel" the existing income categories are offered, never an expense',()=>{const found=r.candidates('jutalék',{income:['Fizu','Albérlet'],variable:['Egyéb kiadás']},[]);a.deepEqual(found.map(x=>[x.type,x.category]),[['income','Fizu'],['income','Albérlet']]);});
test('with no income category at all the default income category is proposed',()=>{const found=r.candidates('jutalék',{income:[],variable:['Egyéb kiadás']},[]);a.deepEqual(found.map(x=>[x.type,x.category]),[['income','Egyéb bevétel']]);});
test('expense keywords and unknown words are unchanged',()=>{a.equal(r.infer('Lidl',base,[]).category,'Bevásárlás');a.equal(r.infer('valami ismeretlen',base,[]),null);a.equal(r.infer('fizetés',base,[]).category,'Főállás');});
