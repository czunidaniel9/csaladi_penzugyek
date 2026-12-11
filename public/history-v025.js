'use strict';
(()=>{
 const dlg=$('fullHistoryDialog'),status=$('fullHistoryStatus');let running=false,epoch=0;
 const can=()=>!!(session&&mfaProof&&Date.now()<mfaExpires&&!busy&&!dirty);
 const reset=()=>{epoch++;$('fullHistoryForm').reset();status.textContent='';$('fullHistorySubmit').disabled=false;$('fullHistoryCancel').disabled=false;};
 $('backupFullHistory').onclick=()=>{if(!can()||running)return;if(!window.isSecureContext||!crypto.subtle){notice('A titkosított mentéshez HTTPS szükséges.');return;}reset();dlg.showModal();};
 $('fullHistoryForm').onsubmit=async e=>{e.preventDefault();if(!can()||running)return;const password=$('fullHistoryPassword').value;if(password!==$('fullHistoryConfirm').value){status.textContent='A két jelszó nem egyezik.';return;}const my=++epoch,s=session,proof=mfaProof;running=true;$('fullHistorySubmit').disabled=true;$('fullHistoryCancel').disabled=true;lock(true);
 const check=()=>{if(my!==epoch||session!==s||mfaProof!==proof||Date.now()>=mfaExpires||!dlg.open||dirty)throw Error('A mentés megszakadt.');};
 try{status.textContent='Szerverképesség ellenőrzése…';const caps=await rpc('history_capabilities_v025');check();if(caps?.version!==1||caps.fullArchive!==true)throw Error('A teljes előzményexport szerveroldali bővítése még nem elérhető.');status.textContent='Teljes pillanatkép lekérése…';const raw=await rpc('full_archive_v025');check();let skipped=0;if(Array.isArray(raw?.spaces))raw.spaces=raw.spaces.filter(w=>{try{spaceState(w);return true;}catch(e){if(w?.role==='owner')throw e;skipped++;return false;}});const archive=validateMultiArchive(raw);if(archive.format!=='csaladi-penzugyek-multi-space-v2')throw Error('A szerver nem teljes előzménymentést adott.');status.textContent='Titkosítás…';const record=await encryptBackup(archive,password);check();download('penzugyek-teljes-elozmeny-'+localDate()+'.json',JSON.stringify(record),'application/json');dlg.close();if(skipped||raw.foreignOmitted===true)notice('A mentés elkészült, de '+(raw.foreignOmitted===true?'a méretkorlát miatt a más felhasználók terei kimaradtak.':skipped+' más tulajdonában lévő, hibás adatú tér kimaradt belőle.'));}
 catch(err){if(my===epoch)status.textContent='Nem készült mentés: '+err.message+' A régi aktívtér-mentés külön elérhető.';}
 finally{running=false;lock(false);if(my===epoch){$('fullHistorySubmit').disabled=false;$('fullHistoryCancel').disabled=false;}updateControls();}};
 $('fullHistoryCancel').onclick=()=>{if(!running)dlg.close();};dlg.addEventListener('cancel',e=>{if(running)e.preventDefault();});dlg.addEventListener('close',reset);
 const oldUpdate=updateControls;updateControls=function(){oldUpdate();$('backupFullHistory').disabled=!can()||running;};
 const oldEnter=enter;enter=async function(s){if(dlg.open)dlg.close();reset();await oldEnter(s);};
})();
