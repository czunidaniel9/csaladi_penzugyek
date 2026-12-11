'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),q=require('../public/quick-prefs-v0351.js');
const presets=[['cart','Bevásárlás'],['fuel','Tankolás'],['food','Étkezés'],['home','Rezsi'],['sport','Sport'],['money','Munkabér'],['car','Autó']];
const custom={id:'custom-1',icon:'money',name:'Jutalék',enabled:true,target:{type:'income',fixed:false,category:'Jutalék'}};
test('quick tile configuration preserves user choices, removal and ordering',()=>{let rows=q.defaults(presets,['money','cart','cart','unknown']);assert.deepEqual(rows.filter(r=>r.enabled).map(r=>r.id),['money','cart']);rows=[custom,...rows.filter(r=>r.id!=='cart')];assert.deepEqual(q.clean(rows,presets),rows);assert.deepEqual(q.clean([],presets),[]);});
test('explicit category distinguishes income, fixed and variable expenses',()=>{const c=q.choices({variable:['Egyéb'],fixed:['Egyéb'],income:['Egyéb'],saving:['Cél']});assert.equal(new Set(c.map(q.targetKey)).size,6);assert(c.some(x=>x.type==='income'&&x.category==='Egyéb'));assert(c.some(x=>x.fixed&&x.type==='expense'));});
test('invalid or ambiguous tile data rejected',()=>{for(const r of [{...custom,icon:'<script>'},{...custom,name:' '},{...custom,target:null},{...custom,target:{...custom.target,fixed:true}},{...custom,target:{...custom.target,type:'transfer'}}])assert.equal(q.clean([r],presets),null);assert.equal(q.clean([custom,custom],presets),null);});
test('custom preferences isolated per account and workspace',()=>{assert.notEqual(q.key('a','1'),q.key('a','2'));assert.notEqual(q.key('a','1'),q.key('b','1'));});
