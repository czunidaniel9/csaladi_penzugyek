'use strict';
// Local archive inspection and optional server-verified restoration into a new workspace.
function validateMultiArchive(value){
 const v1=value?.format==='csaladi-penzugyek-multi-space-v1'&&value.scope==='active-authorized-spaces',v2=value?.format==='csaladi-penzugyek-multi-space-v2'&&value.scope==='authorized-history';
 if((!v1&&!v2)||!Array.isArray(value.spaces))throw Error('Nem támogatott többteres mentés.');
 const ids=new Set(),roles=['owner','editor','viewer','superadmin'];
 for(const w of value.spaces){
  if(!w||typeof w.id!=='string'||!w.id||ids.has(w.id)||typeof w.name!=='string'||!w.name.trim()||!['solo','couple','family'].includes(w.mode)||!Number.isSafeInteger(w.revision)||w.revision<0)throw Error('Hibás vagy duplikált tér a mentésben.');
  ids.add(w.id);validateCategories(w.state?.categories);validate(w.state);
  if(v2){const privileged=w.role==='owner'||w.role==='superadmin';if(!roles.includes(w.role)||(w.archivedAt!==null&&(typeof w.archivedAt!=='string'||!Number.isFinite(Date.parse(w.archivedAt))||!privileged)))throw Error('Hibás archiválási adat.');
   if(privileged){if(!Array.isArray(w.audit)||!Array.isArray(w.members))throw Error('Hiányos napló vagy tagság.');const events=new Set(),members=new Set();for(const x of w.audit){if(!x||typeof x.id!=='string'||!/^\d+$/.test(x.id)||events.has(x.id)||typeof x.action!=='string'||!x.action||typeof x.at!=='string'||!Number.isFinite(Date.parse(x.at)))throw Error('Hibás vagy duplikált naplóbejegyzés.');events.add(x.id);}for(const x of w.members){if(!x||typeof x.userId!=='string'||!x.userId||members.has(x.userId)||!['viewer','editor'].includes(x.role))throw Error('Hibás vagy duplikált tagság.');members.add(x.userId);}}
   else if(w.audit!==null||w.members!==null)throw Error('Érvénytelen napló-hozzáférés.');
  }
 }
 return value;
}
(()=>{
 const dlg=$('archiveDialog');let archive=null,epoch=0,running=false,restoring=false,owner=null,proof=null;
 const authorized=()=>!!(session&&mfaProof&&Date.now()<mfaExpires&&!busy&&!dirty);
 const current=()=>dlg.open&&authorized()&&session===owner&&mfaProof===proof;
 function reset(){epoch++;archive=null;owner=null;proof=null;running=false;$('archiveForm').reset();$('archiveExtractForm').reset();$('archiveExtractSpace').replaceChildren();$('archiveSummary').textContent='';$('archiveResult').hidden=true;$('archiveStatus').textContent='';$('archiveRead').disabled=false;$('archiveExtract').disabled=false;$('archiveRestoreCopy').disabled=false;}
 $('archiveOpen').onclick=()=>{if(!authorized()||!globalThis.crypto?.subtle||!window.isSecureContext)return;reset();owner=session;proof=mfaProof;dlg.showModal();};
 function closeArchive(force=false){if(restoring&&force!==true)return;reset();if(dlg.open)dlg.close();}
 $('archiveClose').onclick=()=>closeArchive();dlg.addEventListener('cancel',e=>{e.preventDefault();closeArchive();});dlg.addEventListener('close',()=>{if(!dlg.open)reset();});
 function summary(){const w=archive?.spaces[Number($('archiveExtractSpace').value)];$('archiveSummary').textContent=w?`${w.state.transactions.length} tétel · ${w.state.accounts.length} számla · ${w.state.people.length} személy${w.archivedAt?' · Archivált':''}${Array.isArray(w.audit)?' · '+w.audit.length+' naplóbejegyzés':''}`:'';}
 $('archiveExtractSpace').onchange=summary;
 $('archiveForm').onsubmit=async e=>{e.preventDefault();if(!current()||running)return;const my=++epoch;archive=null;$('archiveResult').hidden=true;$('archiveExtractSpace').replaceChildren();$('archiveSummary').textContent='';running=true;$('archiveRead').disabled=true;try{const file=$('archiveFile').files[0],password=$('archivePassword').value;$('archivePassword').value='';if(!file||file.size>30*1024*1024)throw Error('Legfeljebb 30 MB-os mentés választható.');$('archiveStatus').textContent='Ellenőrzés…';const v=validateMultiArchive(await decryptBackupPayload(JSON.parse(await file.text()),password));if(my!==epoch||!current())return;archive=v;for(const [i,w] of v.spaces.entries())$('archiveExtractSpace').add(new Option(w.name+(w.archivedAt?' (archivált)':'')+' · '+w.id.slice(0,8),String(i)));$('archiveResult').hidden=!v.spaces.length;summary();$('archiveStatus').textContent=`${v.spaces.length} tér ellenőrizve. Eredeti adatok változatlanok.`;}catch(err){if(my===epoch&&current())$('archiveStatus').textContent=err.message;}finally{if(my===epoch){running=false;$('archiveRead').disabled=false;}}};
 $('archiveExtractForm').onsubmit=async e=>{e.preventDefault();if(!current()||running||!archive)return;const my=++epoch,w=archive.spaces[Number($('archiveExtractSpace').value)],password=$('archiveNewPassword').value;if(!w||password!==$('archiveNewConfirm').value){$('archiveStatus').textContent='A két jelszó nem egyezik.';return;}running=true;$('archiveExtract').disabled=true;$('archiveExtractForm').reset();try{const record=await encryptBackup(w.state,password);if(my!==epoch||!current())return;download('penzugyek-kinyert-ter-'+localDate()+'.json',JSON.stringify(record),'application/json');$('archiveStatus').textContent='A külön titkosított térmentés elkészült. Visszaállítást csak ellenőrzött teszttérben végezz.';}catch(err){if(my===epoch&&current())$('archiveStatus').textContent=err.message;}finally{if(my===epoch){running=false;$('archiveExtract').disabled=false;}}};
 $('archiveRestoreCopy').onclick=async()=>{
  if(!current()||running||restoring||!archive)return;const w=archive.spaces[Number($('archiveExtractSpace').value)];if(!w)return;
  if(!confirm('A kiválasztott térből új, saját pénzügyi teret hozunk létre. Az eredeti adatokat, tagságokat és naplókat nem írjuk felül. Folytatod?'))return;
  const my=++epoch;running=true;restoring=true;$('archiveRead').disabled=true;$('archiveExtract').disabled=true;$('archiveRestoreCopy').disabled=true;$('archiveClose').disabled=true;
  try{const caps=await rpc('history_capabilities_v025');if(my!==epoch||!current())return;if(caps?.version!==1||caps.restoreCopy!==true)throw Error('A biztonságos szerveroldali visszaállítás nem elérhető.');
   $('archiveStatus').textContent='Új tér létrehozása…';const result=await rpc('restore_copy_v025',{source_id:w.id,source_revision:w.revision,n:w.name,m:w.mode,s:w.state});if(my!==epoch||!current())return;if(!result||!/^[-a-f0-9]{36}$/i.test(result.id)||typeof result.reused!=='boolean')throw Error('A szerverválasz nem igazolható. A művelet biztonságosan újrapróbálható.');
   $('archiveStatus').textContent=result.reused?'Ez a mentés már visszaállt. Nem keletkezett második tér.':'Új saját tér elkészült. Az eredeti tér változatlan.';
   const id=result.id;restoring=false;closeArchive(true);await run(()=>refreshSpaces(id));notice(result.reused?'A korábban visszaállított tér megnyitva.':'A mentés új térbe visszaállítva.');
  }catch(err){if(my===epoch&&current())$('archiveStatus').textContent='Nem igazolt visszaállítás: '+err.message+' Az eredeti tér nincs felülírva.';}finally{restoring=false;if(my===epoch){running=false;$('archiveRead').disabled=false;$('archiveExtract').disabled=false;$('archiveRestoreCopy').disabled=false;}$('archiveClose').disabled=false;}
 };
 const oldUpdate=updateControls;updateControls=function(){oldUpdate();$('archiveOpen').disabled=!authorized();if(dlg.open&&!current())closeArchive(true);};
 const oldEnter=enter;enter=async function(s){if(dlg.open)closeArchive(true);await oldEnter(s);};
})();
