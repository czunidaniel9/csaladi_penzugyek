'use strict';
// Local-only, no dependencies, no production requests. Never deploy this file.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const base=__dirname,assets=new Map([
 ['/',{name:path.join(base,'native-storage-qa.html'),type:'text/html; charset=utf-8'}],
 ['/qa.js',{name:path.join(base,'native-storage-qa.js'),type:'application/javascript; charset=utf-8'}],
 ['/trusted-device.js',{name:path.join(base,'../public/trusted-device-v027.js'),type:'application/javascript; charset=utf-8'}]
]);
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://127.0.0.1');const a=assets.get(u.pathname);if(req.method!=='GET'||!a||!/^127\.0\.0\.1:\d+$/.test(req.headers.host||'')){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':a.type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});res.end(fs.readFileSync(a.name));});
server.on('error',e=>{console.error('A helyi teszt nem indítható: '+e.message);process.exitCode=1;});
server.listen(0,'127.0.0.1',()=>{console.log('HELYI ESZKÖZTESZT – kizárólag mesterséges adatok');console.log('Nyisd meg a saját böngésződben: http://127.0.0.1:'+server.address().port+'/');console.log('Kattints a Teszt indítása gombra. A felugró második lapot engedélyezd. A végén Ctrl+C-vel zárd be ezt az ablakot.');});
