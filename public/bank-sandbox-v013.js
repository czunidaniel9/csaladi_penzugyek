'use strict';
(()=>{
 const KEY='finance-bank-sandbox-v2', OLD_KEY='finance-bank-sandbox-v1';
 const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 const url=new URL(location.href);let pending=null,callbackNotice='',working=false,resultOwner=null,resultSpace=null;
 // Callback code is never persisted. Remove it from the URL before doing network work.
 let bankFlow=false;try{bankFlow=!!sessionStorage.getItem(KEY)}catch{}
 if(bankFlow&&!url.hash.startsWith('#gmail-oauth?')&&(url.searchParams.has('state')||url.searchParams.has('code')||url.searchParams.has('error'))){
  const state=url.searchParams.get('state'),code=url.searchParams.get('code');let saved=null;
  try{saved=JSON.parse(sessionStorage.getItem(KEY)||'null');sessionStorage.removeItem(KEY);sessionStorage.removeItem(OLD_KEY);}catch{}
  if(saved&&saved.state===state&&UUID.test(saved.space||'')&&UUID.test(saved.user||'')&&Number.isFinite(saved.exp)&&saved.exp>Date.now()&&typeof code==='string'&&code.length>0&&code.length<=8192&&!url.searchParams.has('error')){
   pending={state,code,space:saved.space,user:saved.user,exp:saved.exp};
  }else callbackNotice='A jóváhagyás megszakadt, lejárt vagy nem egyezik az indított teszttel. Indíts új olvasási tesztet.';
  for(const k of ['state','code','error','error_description'])url.searchParams.delete(k);
  history.replaceState(null,'',url.pathname+url.search+url.hash);
 }
 const dialog=$('bankSandboxDialog'),status=$('bankSandboxStatus'),select=$('bankSandboxSelect'),start=$('bankSandboxStart'),finish=$('bankSandboxFinish'),check=$('bankSandboxCheck'),out=$('bankSandboxRows'),close=dialog.querySelector('[data-close="bankSandboxDialog"]');
 const show=s=>{status.textContent=s;};
 const canRun=()=>!!(session&&activeSpace&&role==='owner'&&!dirty&&!busy);
 const sameContext=(user,space)=>session?.user?.id===user&&activeSpace===space&&role==='owner';
 function clearRows(){out.replaceChildren();resultOwner=null;resultSpace=null;}
 function controls(){start.disabled=working||!!pending||select.value!=='Mock ASPSP'||!canRun();check.disabled=working||!!pending||!canRun();select.disabled=working||!!pending;finish.hidden=true;finish.disabled=true;close.disabled=working;}
 dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();});
 async function call(action,space,extra={}){if(!canRun()||activeSpace!==space)throw Error('Válaszd ki a saját pénzügyi teredet, és jelentkezz be.');const s=session,g=authGeneration;const token=await authToken();assertAuthContext(s,g);const r=await fetch('/.netlify/functions/bank-sandbox',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json','X-Finance-Session':token,'X-Finance-MFA':mfaProof,'X-Finance-Sid':s.sid,'X-Finance-Binding':s.binding,'Accept':'application/json'},body:JSON.stringify({action,space,...extra}),cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(25000)});assertAuthContext(s,g);let result;try{result=await r.json();}catch{throw Error('Banki átjáróhiba (HTTP '+r.status+'). A szerver nem JSON-választ adott.');}if(!r.ok)throw Error(typeof result?.message==='string'?result.message:'Banki szerverhiba (HTTP '+r.status+').');return result;}
 async function task(fn){if(working)return;working=true;controls();try{await fn();}catch(e){show(e.message||'Sikertelen teszt.');}finally{working=false;controls();}}
 function open(){if(!dialog.open)dialog.showModal();}
 async function complete(p){
  if(working||pending!==p||!canRun()||!sameContext(p.user,p.space))return;
  pending=null;clearRows();open();$('bankTechnical').open=true;
  if(p.exp<=Date.now()){show('A jóváhagyás lejárt. Indíts új olvasási tesztet.');controls();return;}
  // Single attempt: the bank authorization code is one-use. No silent retries.
  await task(async()=>{show('Jóváhagyva. Teszttranzakciók automatikus visszaolvasása…');const r=await call('finish',p.space,{state:p.state,code:p.code});if(!sameContext(p.user,p.space))throw Error('A pénzügyi tér megváltozott.');if(r.environment!=='SANDBOX'||r.saved!==false||!Array.isArray(r.rows))throw Error('Váratlan tesztválasz.');for(const t of r.rows){const line=document.createElement('p');line.textContent=t.category+' · '+fmt(t.signed);out.append(line);}resultOwner=p.user;resultSpace=p.space;show('Első import: '+r.first+' · Második import új tételei: '+r.second+' · Nettó: '+fmt(r.net)+'. A tesztadatok nem kerültek a pénzügyi nyilvántartásba.');});
 }
 function afterLoad(){
  if(resultOwner&&!sameContext(resultOwner,resultSpace)){clearRows();show('');}
  $('bankSandboxOpen').hidden=!session||!activeSpace||role!=='owner';
  controls();if(!session||busy||dirty||working)return;
  if(pending){
   if(session.user.id!==pending.user){pending=null;callbackNotice='A jóváhagyás másik bejelentkezéshez tartozik. Indíts új tesztet.';}
   else if(activeSpace!==pending.space||role!=='owner'){pending=null;callbackNotice='Az eredeti pénzügyi tér már nem elérhető tulajdonosként. Indíts új tesztet.';}
   else{void complete(pending);return;}
  }
  if(callbackNotice&&canRun()&&dialog.open){show(callbackNotice);callbackNotice='';controls();}
 }
 // Restore the exact originating space, not the first similarly named space.
 // refreshSpaces() is called after authentication, and loadSpace() uses server authorization.
 const oldRefresh=refreshSpaces;
 refreshSpaces=async function(preferred){
  if(pending&&session?.user?.id===pending.user)preferred=pending.space;
  else if(pending&&session){pending=null;callbackNotice='A jóváhagyás másik bejelentkezéshez tartozik. Indíts új tesztet.';}
  return oldRefresh(preferred);
 };
 $('bankSandboxOpen').onclick=()=>{if(!canRun())return;open();$('bankGuide').open=true;if(!resultOwner&&!working&&!pending)show(callbackNotice||'A virtuális bank kiválasztásához ellenőrizd a kapcsolatot.');callbackNotice='';afterLoad();};
 check.onclick=()=>task(async()=>{clearRows();show('Kapcsolat ellenőrzése…');const r=await call('status',activeSpace);if(r.environment!=='SANDBOX')throw Error('Váratlan környezet.');select.replaceChildren(new Option('Válassz tesztbankot',''));for(const b of r.banks){const o=new Option(b.name+(b.supported?' – tesztelhető':' – jelenleg nem tesztelt'),b.name);o.disabled=!b.supported;select.add(o);}if(r.banks.some(b=>b.supported))select.value='Mock ASPSP';show('Sandbox API-kapcsolat sikeres.');});
 select.onchange=controls;
 start.onclick=()=>task(async()=>{clearRows();show('Jóváhagyás előkészítése…');const space=activeSpace,user=session.user.id;const r=await call('start',space,{bank:select.value});const u=new URL(r.url);if(u.origin!=='https://tilisy-sandbox.enablebanking.com'||u.username||u.password||typeof r.state!=='string'||!Number.isFinite(r.expiresAt)||r.expiresAt<=Date.now()||r.expiresAt>Date.now()+660000||!sameContext(user,space))throw Error('Érvénytelen jóváhagyási válasz.');sessionStorage.setItem(KEY,JSON.stringify({state:r.state,space,user,exp:r.expiresAt}));location.assign(u.href);});
 const oldControls=updateControls;updateControls=function(){oldControls();afterLoad();};
 const oldRender=render;render=function(){oldRender();afterLoad();};
})();
