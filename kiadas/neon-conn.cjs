'use strict';
// Same rules as Parse-NeonConnection in backup-main.cmd: only the known main-branch endpoint, port 5432, no query options used.
const EXPECTED_HOST='ep-morning-shape-bhta5t7n.c-10.eu-central-1.aws.neon.tech';
function parseNeonConnection(value,expectedHost=EXPECTED_HOST){
 let v=String(value??'').trim().replace(/^(?:psql(?:\.exe)?\s+|(?:export\s+)?DATABASE_URL\s*=\s*)/i,'');
 if(v.length>=2&&((v[0]==="'"&&v.at(-1)==="'")||(v[0]==='"'&&v.at(-1)==='"')))v=v.slice(1,-1);
 const m=v.match(/^postgres(?:ql)?:\/\/([^:@/\s]+):([^@/\s]+)@([A-Za-z0-9.-]+)(?::([0-9]+))?\/([^/?#\s]+)(?:\?[^#\s]*)?$/i);
 if(!m)throw Error('Nem felismerheto a kapcsolati formatum. A Neon Connect ablak masolas gombjat hasznald.');
 const pooled=expectedHost.replace(/^([^.]+)\./,'$1-pooler.'),[,u0,p0,host,port,d0]=m;
 if(host!==expectedHost&&host!==pooled)throw Error('Masik Neon vegpont. A csaladi-penzugyek projekt main agat valaszd.');
 if(port&&port!=='5432')throw Error('Nem engedelyezett PostgreSQL port.');
 if(/%(?![0-9a-fA-F]{2})/.test(u0+p0+d0))throw Error('Hibas URL-kodolas.');
 let user,password,database;try{user=decodeURIComponent(u0);password=decodeURIComponent(p0);database=decodeURIComponent(d0);}catch{throw Error('Hibas URL-kodolas.');}
 if(!/^[A-Za-z0-9_.-]+$/.test(user)||!/^[A-Za-z0-9_.-]+$/.test(database)||!password||/[\x00\r\n]/.test(password))throw Error('Hibas vagy nem tamogatott kapcsolati adat.');
 return {user,password,database,host:expectedHost,pooled:host===pooled};
}
module.exports={EXPECTED_HOST,parseNeonConnection};
