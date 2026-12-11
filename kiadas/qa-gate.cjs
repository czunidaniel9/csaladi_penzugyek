'use strict';
// Shared by the QA runner and the release gate: one source digest, one definition of "QA passed".
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'..');
const TREES=['public','netlify','tests','kiadas','database','api','server'],ROOT_FILES=['netlify.toml','vercel.json','00-INDITAS.cmd','01-MENTES.cmd','02-ELESITES.cmd','03-ADATBAZIS.cmd'];
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const f=path.join(dir,e.name);if(e.isSymbolicLink())throw Error('Nem ellenorzott szimbolikus link: '+f);return e.isDirectory()?(e.name==='__pycache__'?[]:files(f)):e.isFile()?[f]:[];});}
function digest(root=ROOT){
 const names=TREES.flatMap(x=>files(path.join(root,x))).concat(ROOT_FILES.map(f=>path.join(root,f))).map(f=>[path.relative(root,f).split(path.sep).join('/'),f]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 const hash=crypto.createHash('sha256');for(const [rel,f] of names){const b=fs.readFileSync(f);hash.update(JSON.stringify([rel,b.length]));hash.update(b);}return hash.digest('hex');
}
const version=(root=ROOT)=>JSON.parse(fs.readFileSync(path.join(root,'public/release.json'),'utf8')).version;
const browserTests=(root=ROOT)=>fs.readdirSync(path.join(root,'tests')).filter(x=>/^browser-.*-test\.py$/.test(x)).sort();
const CORE=['Node regresszio + forrasellenorzes','PostgreSQL mesterseges migracio + mentes/visszaallitas','PDF.js helyi telepites es PDF felismeres','OCR helyi telepites, napi offline proba es felismeres'];
// Returns null when the receipt proves a complete, passing run of exactly this tree; otherwise the reason.
function qaProblem(root=ROOT){
 let q;try{q=JSON.parse(fs.readFileSync(path.join(root,'TELJES-ELLENORZES.json'),'utf8'));}catch{return 'Nincs QA-eredmeny. Elobb: 00-INDITAS.cmd';}
 if(q.version!==version(root))return 'A QA-eredmeny masik verziohoz tartozik ('+q.version+').';
 if(q.status!=='LOCAL_QA_PASS'||!Array.isArray(q.steps))return 'A helyi QA nem sikeres (allapot: '+q.status+').';
 const bad=q.steps.filter(s=>s.status!=='PASS');if(bad.length)return 'Sikertelen QA-lepes: '+bad.map(s=>s.label).join(', ');
 const missing=[...CORE,...browserTests(root)].filter(l=>!q.steps.some(s=>s.label===l));if(missing.length)return 'Kihagyott QA-lepes: '+missing.join(', ');
 if(q.sourceSha256!==digest(root))return 'A fajlok a QA ota megvaltoztak. Futtasd ujra: 00-INDITAS.cmd';
 return null;
}
module.exports={ROOT,CORE,files,digest,version,browserTests,qaProblem};
if(require.main===module){const p=qaProblem();if(p){console.error('STOP: '+p);process.exitCode=1;}else console.log('PASS: teljes helyi QA, v'+version()+', valtozatlan forras.');}
