'use strict';
(()=>{
 const menu=$('spaceMenu'),archive=$('archiveSpace'),trash=$('trashSpaces'),dialog=$('trashDialog'),rows=$('trashRows'),status=$('trashStatus');
 // The picker is populated by the already authorized active-space list.
 const ownedSpaces=()=>[...$('spacePicker').options].filter(o=>o.value&&(o.value===activeSpace?role==='owner':o.dataset.role==='owner')).map(o=>({id:o.value,name:o.dataset.name||(o.value===activeSpace?spaceMeta.name:o.textContent),mode:o.dataset.mode||spaceMeta.mode}));
 const authorized=()=>!!(session&&mfaProof&&Date.now()<mfaExpires&&!busy&&!dirty);
 const picker=document.createElement('dialog'),form=document.createElement('form'),heading=document.createElement('h2'),help=document.createElement('p'),list=document.createElement('div'),actions=document.createElement('div'),cancel=document.createElement('button'),submit=document.createElement('button'),pickerStatus=document.createElement('p');
 picker.id='archiveSpaceDialog';heading.textContent='Pénzügyi tér törlése';help.textContent='Jelöld be azokat a saját pénzügyi tereket, amelyeket törölni szeretnél. Az adatok a Lomtárba kerülnek, és visszaállíthatók.';help.className='muted';list.id='archiveSpacePicker';list.className='archive-space-list';list.setAttribute('role','group');list.setAttribute('aria-label','Törlendő pénzügyi terek');actions.className='actions right';cancel.type='button';cancel.textContent='Mégse';submit.type='submit';submit.className='danger';submit.id='archiveSpaceConfirm';submit.textContent='Lomtárba helyezés';submit.disabled=true;pickerStatus.setAttribute('role','status');actions.append(cancel,submit);form.append(heading,help,list,pickerStatus,actions);picker.append(form);document.body.append(picker);
 let archiveContext=null,archiveItems=[],archiveChecks=[];
 const selectedIds=()=>archiveChecks.filter(x=>x.checked).map(x=>x.value);
 const updateSelection=()=>{const n=selectedIds().length;submit.disabled=!n;submit.textContent=n?"Lomtárba helyezés ("+n+")":"Lomtárba helyezés";pickerStatus.textContent=n?n+" tér kijelölve":"";};
 const capture=()=>({s:session,g:authGeneration,w:activeSpace,rev:revision});
 const same=c=>!!(c&&session===c.s&&authGeneration===c.g&&activeSpace===c.w&&revision===c.rev);
 const display=(item,items)=>item.name+(item.mode?' · '+(modeLabels[item.mode]||''):'')+(items.some(x=>x.id!==item.id&&x.name===item.name&&x.mode===item.mode)?' · '+item.id.slice(-8):'');
 const update=()=>{archive.hidden=!session||!ownedSpaces().length;archive.disabled=busy||dirty;trash.disabled=busy||dirty||!session;$('spaceMenuLabel').textContent=activeSpace?spaceMeta.name+' · '+(modeLabels[spaceMeta.mode]||''):'Pénzügyi terek';if(!activeSpace)$('activeRole').textContent='';};
 const oldUpdate=updateControls;updateControls=function(){oldUpdate();update();};
 const oldRender=render;render=function(){oldRender();update();};
 const oldEnter=enter;enter=async function(s){menu.open=false;if(picker.open)picker.close();archiveContext=null;archiveItems=[];await oldEnter(s);update();};
 const oldRefresh=refreshSpaces;refreshSpaces=async function(preferred){await oldRefresh(preferred);if(session&&!activeSpace)menu.open=true;update();};
 // Without an open space this menu is the only screen: creating, inviting and restoring start here.
 $('spacePicker').addEventListener('change',()=>{if(!$('spacePicker').value)menu.open=true;});
 function archiveOne(item,context,items){
  if(!authorized()||!same(context)||!ownedSpaces().some(x=>x.id===item.id))return;
  const name=display(item,items);
  if(!confirm('A(z) „'+name+'” pénzügyi teret a Lomtárba helyezed? Az adatok megmaradnak, a tagok hozzáférése szünetel. A művelet visszavonható.'))return;
  if(!authorized()||!same(context))return;
  if(picker.open)picker.close();menu.open=false;
  void run(async()=>{
   if(!same(context))throw Error('A kiválasztott tér vagy munkamenet megváltozott.');
   const w=item.id;let rev;
   if(w===activeSpace){if(role!=='owner'||spaceMeta.name!==item.name)throw Error('A kiválasztott tér megváltozott.');rev=revision;}
   else{
    // Get the selected space's current revision without changing the open ledger.
    const info=await rpc('get_space',{w,known_rev:null});
    if(!same(context)||info?.role!=='owner'||info?.name!==item.name||!Number.isSafeInteger(info.revision)||info.revision<0)throw Error('A kiválasztott tér vagy jogosultság megváltozott. Frissítsd a terek listáját.');
    rev=info.revision;
   }
   if(!same(context)||!Number.isSafeInteger(rev)||rev<0)throw Error('A kiválasztott tér megváltozott.');
   await rpc('set_space_archived',{w,rev,archive:true});
   if(!same(context))return;
   if(w===activeSpace){activeSpace=null;role=null;spaceMeta={};baseline=null;data=initial();showApp(false);}
   await refreshSpaces();menu.open=!activeSpace;
   notice('A pénzügyi tér a Lomtárba került.');
  });
 }
 function archiveMany(items,c){
  if(!authorized()||!same(c)||items.some(i=>!ownedSpaces().some(x=>x.id===i.id)))return;
  if(!confirm(items.length+' pénzügyi tér Lomtárba helyezése? A művelet visszavonható.'))return;
  if(!authorized()||!same(c))return;
  picker.close();menu.open=false;
  void run(async()=>{
   const checked=[];let count=0;let failure=null;
   try{
    for(const i of items){const info=await rpc('get_space',{w:i.id,known_rev:null});if(!same(c)||info?.role!=='owner'||info.name!==i.name||!Number.isSafeInteger(info.revision)||info.revision<0)throw Error('A tér vagy jogosultság megváltozott.');checked.push({id:i.id,rev:info.revision});}
    checked.sort((a,b)=>Number(a.id===c.w)-Number(b.id===c.w));
    for(const i of checked){if(!same(c))throw Error('A munkamenet megváltozott.');await rpc('set_space_archived',{w:i.id,rev:i.rev,archive:true});count++;}
   }catch(e){failure=e;}
   if(same(c)){await refreshSpaces();menu.open=!activeSpace;notice(count+' tér a Lomtárba került.'+(failure?' A többi nem módosult: '+failure.message:''));}
  });
 }
 archive.onclick=()=>{
  if(!authorized())return;
  const items=ownedSpaces(),context=capture();if(!items.length)return;
  // A single available owned space requires only confirmation.
  if(items.length===1){archiveOne(items[0],context,items);return;}
  archiveContext=context;archiveItems=items;archiveChecks=[];list.replaceChildren();
  for(const item of items){const row=document.createElement('label'),check=document.createElement('input'),name=document.createElement('span');check.type='checkbox';check.value=item.id;check.checked=false;check.onchange=updateSelection;name.textContent=display(item,items);row.append(check,name);list.append(row);archiveChecks.push(check);}
  updateSelection();picker.showModal();
 };
 cancel.onclick=()=>picker.close();
 form.onsubmit=e=>{e.preventDefault();const ids=selectedIds();const items=archiveItems.filter(x=>ids.includes(x.id));if(!items.length||!authorized()||!same(archiveContext)){pickerStatus.textContent='A tér vagy munkamenet megváltozott. Nyisd meg újra a választót.';return;}if(items.length===1)archiveOne(items[0],archiveContext,archiveItems);else archiveMany(items,archiveContext);};
 picker.addEventListener('close',()=>{if(picker.open)return;archiveContext=null;archiveItems=[];archiveChecks=[];list.replaceChildren();updateSelection();});
 let trashBusy=false;
 async function loadTrash(){rows.replaceChildren();status.textContent='Betöltés…';try{const list=await rpc('archived_spaces');if(!Array.isArray(list))throw Error('Váratlan szerverválasz.');if(!list.length){status.textContent='A Lomtár üres.';return;}status.textContent='';for(const item of list){const row=document.createElement('div'),label=document.createElement('span'),sub=document.createElement('small'),b=document.createElement('button');label.textContent=item.name;sub.textContent=(modeLabels[item.mode]||'')+' · '+new Date(item.archived_at).toLocaleString('hu-HU');label.append(sub);b.textContent='Visszaállítás';b.onclick=async()=>{if(trashBusy||dirty||busy||!session)return;if(!confirm('Visszaállítod a(z) „'+item.name+'” teret? A korábbi tagok hozzáférése is visszaáll.'))return;trashBusy=true;rows.querySelectorAll('button').forEach(x=>x.disabled=true);status.textContent='Visszaállítás…';try{await rpc('set_space_archived',{w:item.id,rev:item.revision,archive:false});dialog.close();await run(()=>refreshSpaces(item.id));notice('A pénzügyi tér visszaállt.');}catch(e){status.textContent=e.message;rows.querySelectorAll('button').forEach(x=>x.disabled=false);}finally{trashBusy=false;}};row.append(label,b);rows.append(row);}}catch(e){status.textContent='A Lomtár nem elérhető: '+e.message;}}
 trash.onclick=()=>{if(!session||busy||dirty||trashBusy)return;dialog.showModal();void loadTrash();};dialog.addEventListener('cancel',e=>{if(trashBusy)e.preventDefault();});update();
})();
