'use strict';
// The server decides all access. This dashboard never grants roles or changes financial records.
function workspaceDirectory(active,archived){
 if(!Array.isArray(active)||!Array.isArray(archived))throw Error('Érvénytelen térlista.');
 const seen=new Set(),roles=['owner','editor','viewer','superadmin'],modes=['solo','couple','family'];
 return [...active.map(x=>({ ...x,archived:false })),...archived.map(x=>({...x,role:'owner',archived:true}))].map(x=>{
  if(typeof x.id!=='string'||!x.id||seen.has(x.id)||typeof x.name!=='string'||!x.name.trim()||!roles.includes(x.role)||!modes.includes(x.mode))throw Error('Hibás vagy duplikált térlista.');
  seen.add(x.id);return {id:x.id,name:x.name,mode:x.mode,role:x.role,archived:x.archived};
 });
}
(()=>{
 const dlg=$('directoryDialog'),status=$('directoryStatus'),rows=$('directoryRows');let epoch=0,items=[],context=null,proof=null;
 const can=()=>!!(session&&mfaProof&&Date.now()<mfaExpires&&!busy&&!dirty);
 const current=()=>dlg.open&&can()&&session===context&&mfaProof===proof;
 function reset(){epoch++;items=[];context=null;proof=null;rows.replaceChildren();$('directorySearch').value='';$('directorySummary').textContent='';status.textContent='';$('directoryRefresh').disabled=false;}
 function paint(){rows.replaceChildren();const active=items.filter(x=>!x.archived);const counts={active:active.length,archived:items.length-active.length,owner:active.filter(x=>x.role==='owner').length,admin:active.filter(x=>x.role==='superadmin').length};$('directorySummary').textContent=`${counts.active} aktív tér · ${counts.owner} saját · ${counts.admin} rendszerszintű olvasás · ${counts.archived} saját archivált`;
 const q=$('directorySearch').value.trim().toLocaleLowerCase('hu');for(const x of items.filter(x=>[x.name,modeLabels[x.mode],roleLabels[x.role],x.archived?'archivált lomtár':'aktív'].join(' ').toLocaleLowerCase('hu').includes(q))){const row=document.createElement('div'),label=document.createElement('div'),title=document.createElement('strong'),sub=document.createElement('small'),b=document.createElement('button');row.className='directory-row';title.textContent=x.name;sub.textContent=modeLabels[x.mode]+' · '+roleLabels[x.role]+(x.archived?' · Lomtár':'');label.append(title,sub);b.type='button';b.textContent=x.archived?'Lomtár':'Megnyitás';b.onclick=async()=>{if(!current())return;dlg.close();if(x.archived){$('trashSpaces').click();return;}await run(()=>loadSpace(x.id));};row.append(label,b);rows.append(row);}if(!rows.children.length)rows.textContent='Nincs megjeleníthető tér.';}
 async function load(){if(!current())return;const my=++epoch;items=[];rows.replaceChildren();$('directorySummary').textContent='';$('directoryRefresh').disabled=true;status.textContent='Betöltés…';try{const [a,b]=await Promise.all([rpc('list_spaces'),rpc('archived_spaces')]);if(my!==epoch||!current())return;items=workspaceDirectory(a,b);paint();status.textContent='Csak a szerver által engedélyezett terek. Mások archivált terei nem részei a jelenlegi listának.';}catch(e){if(my===epoch&&current())status.textContent=e.message;}finally{if(my===epoch)$('directoryRefresh').disabled=false;}}
 $('directoryOpen').onclick=()=>{if(!can())return;reset();context=session;proof=mfaProof;dlg.showModal();void load();};$('directoryRefresh').onclick=()=>void load();$('directorySearch').oninput=()=>{if(current())paint();};$('directoryClose').onclick=()=>dlg.close();dlg.addEventListener('close',reset);
 const oldUpdate=updateControls;updateControls=function(){oldUpdate();$('directoryOpen').disabled=!can();if(dlg.open&&!current())dlg.close();};
 const oldEnter=enter;enter=async function(s){if(dlg.open)dlg.close();reset();await oldEnter(s);};
})();
