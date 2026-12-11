'use strict';
(()=>{
 const dlg=$('deviceDialog'),msg=$('deviceMessage'),rows=$('deviceRows');let working=false,epoch=0;
 const can=()=>!!(session&&mfaProof&&mfaRememberSupported&&Date.now()<mfaExpires&&!busy&&!dirty);
 const fmt=x=>new Date(x).toLocaleString('hu-HU');
 function reset(){epoch++;rows.replaceChildren();msg.textContent='';$('deviceLocalStatus').textContent='';}
 async function refresh(){if(working||!can()||!dlg.open)return;working=true;const e=++epoch,s=session,proof=mfaProof;const same=()=>dlg.open&&e===epoch&&session===s&&mfaProof===proof;rows.replaceChildren();msg.textContent='Betöltés…';$('deviceRefresh').disabled=true;
 try{const r=await rawRpc('mfa_sessions',{sid:s.sid,proof});if(!same())return;if(!Array.isArray(r)||r.some(x=>typeof x.id!=='string'||!/^[-a-f0-9]{36}$/i.test(x.id)||typeof x.current!=='boolean'||!Number.isFinite(Date.parse(x.created_at))||!Number.isFinite(Date.parse(x.expires_at)))||new Set(r.map(x=>x.id)).size!==r.length)throw Error('Érvénytelen eszközlista.');
 $('deviceLocalStatus').textContent=mfaRemembered?'Ez a böngésző megjegyezte a még élő munkamenetet.':'Ez a böngésző nincs tartósan megjegyezve.';msg.textContent='';if(!r.length)msg.textContent='Nincs aktív kétlépcsős munkamenet.';
 for(const x of r){const row=document.createElement('div'),detail=document.createElement('div'),head=document.createElement('strong'),sub=document.createElement('p');row.className='directory-row';head.textContent=x.current?'Ez a munkamenet':'Másik munkamenet';sub.className='muted';sub.textContent='Létrejött: '+fmt(x.created_at)+' · Legkésőbbi lejárat: '+fmt(x.expires_at);detail.append(head,sub);row.append(detail);if(!x.current){const b=document.createElement('button');b.type='button';b.textContent='Visszavonás';b.onclick=async()=>{if(working||!can()||!same()||!confirm('Visszavonod ennek a másik munkamenetnek a kétlépcsős hozzáférését?'))return;working=true;b.disabled=true;$('deviceRefresh').disabled=true;try{const result=await rawRpc('mfa_revoke',{sid:s.sid,proof,target:x.id});if(!same())return;if(typeof result?.revoked!=='boolean')throw Error('Érvénytelen szerverválasz.');}catch(err){msg.textContent=err.message;return;}finally{working=false;b.disabled=false;$('deviceRefresh').disabled=false;}if(same())void refresh();};row.append(b);}rows.append(row);}
 }catch(err){if(same())msg.textContent=err.message;}finally{working=false;$('deviceRefresh').disabled=false;}}
 $('deviceOpen').onclick=()=>{if(!can()||working)return;reset();dlg.showModal();void refresh();};$('deviceRefresh').onclick=()=>void refresh();$('deviceClose').onclick=()=>dlg.close();dlg.addEventListener('close',reset);
 const prior=updateControls;updateControls=function(){prior();$('deviceOpen').hidden=!mfaRememberSupported;$('deviceOpen').disabled=!can();};
})();
