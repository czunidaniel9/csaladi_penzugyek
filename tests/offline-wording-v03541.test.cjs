'use strict';
// The offline vault key is stored beside the drafts: no UI text may promise that unsynced drafts stay secret after sign-out.
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pub=path.join(__dirname,'../public'),read=f=>fs.readFileSync(path.join(pub,f),'utf8');
test('no public text claims unsynced drafts stay encrypted after sign-out',()=>{
 const files=fs.readdirSync(pub).filter(f=>/\.(?:js|mjs|html)$/.test(f));
 for(const f of files){const s=read(f);for(const claim of [/titkosítva megmarad/i,/remain encrypted/i,/titkosítva tárolt/i,/Titkosított piszkozat/])a.doesNotMatch(s,claim,f);}
});
test('the drafts dialog, both sign-out confirmations and the privacy notice say what really happens',()=>{
 const drafts=read('offline-drafts-v0332.js'),page=read('offline-page-v0333.js'),privacy=read('privacy.html');
 a.match(drafts,/A szinkronizálásig itt maradnak, kilépés után is\. Külön jelszó nem védi őket: aki hozzáfér ehhez a böngészőprofilhoz, megnyithatja őket\. Közös vagy kölcsönkapott eszközön csak szinkronizálás után lépj ki\./);
 a.match(drafts,/n\+' offline tétel még nincs szinkronizálva\. Kilépés után is ezen a készüléken maradnak a szinkronizálásig/);
 a.match(page,/n\+' tétel még nincs szinkronizálva\. Kilépés után is ezen a készüléken maradnak a szinkronizálásig[^']*előbb szinkronizálj\. Mégis kilépsz\?'/);
 a.match(privacy,/a szinkronizálatlan tételek a szinkronizálásig ezen a készüléken maradnak\. A kulcsuk is ezen a készüléken van/);
 a.match(privacy,/unsynchronised drafts stay on this device until they are synchronised\. Their key is stored on the same device/);
});
