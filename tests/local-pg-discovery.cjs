'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
function isFile(p){try{return fs.statSync(p).isFile();}catch{return false;}}
function discoverPG(env=process.env,platform=process.platform){
 const windows=platform==='win32',ext=windows?'.exe':'',roots=[env.ProgramFiles,env['ProgramFiles(x86)']].filter(Boolean);
 // 00-INDITAS.cmd unpacks its own PostgreSQL 17 here; without this only that one CMD could find it.
 const own=path.join(env.LOCALAPPDATA||'','Penzugyek_QA');let local=[];if(windows&&env.LOCALAPPDATA)try{local=fs.readdirSync(own).filter(d=>/^postgresql-17/.test(d)).sort().reverse().map(d=>path.join(own,d,'pgsql','bin'));}catch{}
 const candidates=[env.PG_BIN,...local,...(windows?roots.flatMap(p=>[17,18,16,15,14].map(v=>path.join(p,'PostgreSQL',String(v),'bin'))):platform==='linux'?[17,18,16,15,14].map(v=>'/usr/lib/postgresql/'+v+'/bin'):[]), ...(env.PATH||env.Path||'').split(path.delimiter)].filter(Boolean);
 const rejected=[];for(const dir of [...new Set(candidates)]){const bin=path.resolve(dir);if(!isFile(path.join(bin,'initdb'+ext)))continue;
 const missing=['initdb','pg_ctl','psql','pg_dump','pg_restore','createdb','postgres'].filter(n=>!isFile(path.join(bin,n+ext)));if(missing.length){rejected.push(bin+': missing '+missing.join(', '));continue;}
 const config=path.join(bin,'pg_config'+ext);const r=isFile(config)?cp.spawnSync(config,['--sharedir'],{encoding:'utf8',timeout:3000,windowsHide:true}):null;
 const shares=[env.PG_SHARE, path.resolve(bin,'..','share'),path.resolve(bin,'..','share','postgresql'),...(platform==='linux'&&/^\d+$/.test(path.basename(path.dirname(bin)))?['/usr/share/postgresql/'+path.basename(path.dirname(bin))]:[]),r?.status===0?r.stdout.trim():null].filter(Boolean);
 const share=shares.find(p=>path.isAbsolute(p)&&isFile(path.join(p,'postgres.bki'))&&isFile(path.join(p,'postgresql.conf.sample'))&&isFile(path.join(p,'pg_hba.conf.sample'))&&isFile(path.join(p,'extension','pgcrypto.control')));
 if(share)return {bin,share,rejected};rejected.push(bin+': missing required PostgreSQL share files (postgres.bki, config samples or pgcrypto.control).');
 }return {bin:null,share:null,rejected};
}
module.exports={discoverPG};
