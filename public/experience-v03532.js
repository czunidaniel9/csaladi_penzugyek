'use strict';
// Explicit row actions; swiping reveals controls, never modifies financial data.
const financeRowGesture=(dx,dy,opened=false)=>Math.abs(dy)>24||Math.abs(dx)<65||Math.abs(dx)<Math.abs(dy)*2?null:dx<0?'open':opened?'close':null;
if(typeof module!=='undefined'&&module.exports)module.exports=financeRowGesture;
if(typeof document!=='undefined')(()=>{
 const root=$('appMain');if(!root)return;
 let swipe=null,opened=null,suppressClickUntil=0;
 const baseRender=render;render=function(){
  closeRow();baseRender();if(!activeSpace)return;
  const compact=$('v033Compact');
  if(compact){
   let b=$('modernHomePrivacy');if(!b){b=document.createElement('button');b.id='modernHomePrivacy';b.type='button';b.onclick=()=>$('privacyToggle').click();compact.append(b);}
   const hidden=document.documentElement.classList.contains('finance-privacy');b.setAttribute('aria-label',hidden?'Összegek mutatása':'Összegek elrejtése');b.setAttribute('aria-pressed',String(hidden));b.title=b.getAttribute('aria-label');
   b.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'+(hidden?'<path d="M3 3l18 18"/>':'')+'</svg>';
  }
  if(view!=='overview')return;paintRows();const summary=$('v033Summary');if(!summary||$('modernSyncStatus'))return;
  const status=document.createElement('small');status.id='modernSyncStatus';status.setAttribute('role','status');summary.append(status);syncStatus();
 };
 function syncStatus(){const el=$('modernSyncStatus');if(el){const label=syncLabel();el.textContent=label==='Szinkronizálva'?'✓ '+label:label;}}
 const can=()=>!!(session&&activeSpace&&writable()&&!busy&&!dirty&&mfaProof&&Date.now()<mfaExpires&&!localSignedOut()&&navigator.onLine!==false);
 const context=()=>({s:session,w:activeSpace,g:authGeneration});
 const current=c=>can()&&c.s===session&&c.w===activeSpace&&c.g===authGeneration;
 function closeRow(){
  if(opened){opened.classList.remove('is-open');opened.querySelector('.finance-row-menu')?.setAttribute('aria-expanded','false');const actions=opened.querySelector('.finance-row-actions');if(actions)actions.hidden=true;opened=null;}
 }
 function reveal(shell){if(!can()||!shell?.isConnected)return;closeRow();opened=shell;shell.querySelector('.finance-row-actions').hidden=false;shell.classList.add('is-open');shell.querySelector('.finance-row-menu').setAttribute('aria-expanded','true');}
 function control(label,cls){const b=document.createElement('button');b.type='button';b.textContent=label;b.className=cls;return b;}
 function paintRows(){
  for(const row of root.querySelectorAll('.modern-row[data-tx-id]')){
   if(row.closest('.finance-row-shell'))continue;
   const c=context(),id=row.dataset.txId,shell=document.createElement('div'),front=document.createElement('div'),actions=document.createElement('div');
   shell.className='finance-row-shell';front.className='finance-row-front';actions.className='finance-row-actions';actions.hidden=true;
   const menu=control('⋯','finance-row-menu');menu.setAttribute('aria-label','Tételműveletek');menu.setAttribute('aria-expanded','false');
   const edit=control('Szerkesztés','finance-row-edit'),del=control('Törlés','finance-row-delete');del.dataset.act='delete';del.dataset.id=id;
   const valid=()=>current(c)&&!!data.transactions.find(t=>t.id===id)&&!document.querySelector('dialog[open]');
   menu.onclick=()=>{if(valid()){if(opened===shell)closeRow();else reveal(shell);}};
   row.addEventListener('click',e=>{if(Date.now()<suppressClickUntil||opened===shell){e.preventDefault();e.stopImmediatePropagation();closeRow();}},true);
   edit.onclick=()=>{if(!valid())return;closeRow();openTx(data.transactions.find(t=>t.id===id));};
   // Use the existing confirmed delete and undo pathway, with the same per-session guard.
   del.onclick=e=>{if(!valid()){e.preventDefault();e.stopPropagation();return;}closeRow();};
   menu.disabled=edit.disabled=del.disabled=!can();row.before(shell);front.append(row,menu);actions.append(edit,del);shell.append(actions,front);
  }
 }
 const baseControls=updateControls;updateControls=function(){baseControls();syncStatus();const ok=can();for(const el of root.querySelectorAll('.finance-row-menu,.finance-row-edit,.finance-row-delete,.finance-row-front .modern-row'))el.disabled=!ok;if(!ok)closeRow();};
 const rowOf=el=>el instanceof Element?el.closest('.finance-row-shell'):null;
 root.addEventListener('click',e=>{if(opened&&!opened.contains(e.target))closeRow();},true);
 root.addEventListener('touchstart',e=>{
  swipe=null;if(e.touches.length!==1||e.target.closest('input,select,a,textarea,.finance-row-actions,.finance-row-menu'))return;
  const shell=rowOf(e.target);if(!shell||!can())return;const t=e.touches[0];swipe={shell,x:t.clientX,y:t.clientY,id:t.identifier,c:context()};
 },{passive:true});
 root.addEventListener('touchmove',e=>{
  const t=e.touches[0];if(!swipe||e.touches.length!==1||!t||t.identifier!==swipe.id||Math.abs(t.clientY-swipe.y)>24)swipe=null;
 },{passive:true});
 root.addEventListener('touchcancel',()=>{swipe=null;},{passive:true});
 root.addEventListener('touchend',e=>{
  const s=swipe;swipe=null;const t=e.changedTouches[0];
  if(!s||!t||e.changedTouches.length!==1||t.identifier!==s.id||!current(s.c)||!s.shell.isConnected||document.querySelector('dialog[open]'))return;
  const action=financeRowGesture(t.clientX-s.x,t.clientY-s.y,opened===s.shell);if(!action)return;
  if(e.cancelable)e.preventDefault();suppressClickUntil=Date.now()+350;if(action==='open')reveal(s.shell);else closeRow();
 },{passive:false});
 root.addEventListener('keydown',e=>{if(e.key==='Escape'&&opened){const menu=opened.querySelector('.finance-row-menu');closeRow();menu?.focus();}});
 // Open an existing entry at its amount/title, not at the previous scroll position.
 const oldOpen=openTx;openTx=function(t){oldOpen(t);const dlg=$('txDialog');dlg.classList.toggle('finance-editing',!!t);if(t)dlg.scrollTop=0;};
})();

// Keep the existing validated editor; expose its calculator and category controls together.
if(typeof document!=='undefined'&&typeof $==='function'&&$('txDialog')&&$('txForm'))(()=>{const d=$('txDialog'),f=$('txForm'),note=$('txNote');const old=openTx;openTx=function(t){old(t);d.classList.toggle('finance-single-entry',!t);};d.addEventListener('close',()=>{if(!d.open)d.classList.remove('finance-single-entry');});const b=document.createElement('button');b.type='button';b.textContent='Megjegyzés';b.id='singleNote';b.onclick=()=>{if(!d.open)return;$('txDetails').open=true;d.classList.add('compact-details');note.focus();};f.querySelector('.entry-actions').append(b);})();

// v0.35.42 look: home and charts follow the approved visual references (presentation only; data, totals and writes unchanged).
if(typeof document!=='undefined'&&typeof render==='function'&&typeof period==='function')(()=>{
 const SV=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>',P=()=>window.financeIconPaths||{};
 let chartType='expense';
 const shift=(m,n)=>{const [y,mo]=m.split('-').map(Number),d=new Date(y,mo-1+n,1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');};
 const label=(m,long)=>{const [y,mo]=m.split('-').map(Number);return new Date(y,mo-1,1).toLocaleDateString('hu-HU',{year:'numeric',month:long?'long':'short'});};
 const go=m=>{$('periodMode').value='month';setPeriodDate(m+'-01');if(typeof syncPeriodControls==='function')syncPeriodControls();render();};
 const pct=s=>Number(String(s).replace(/[^\d,]/g,'').replace(',','.'))||0;
 const btn=(html,aria,fn,cls)=>{const b=document.createElement('button');b.type='button';b.innerHTML=html;if(aria)b.setAttribute('aria-label',aria);if(cls)b.className=cls;b.onclick=fn;return b;};
 function charts(){
  const panel=document.querySelector('#content .v23-analysis'),p=period();if(!panel||!p)return;
  const nav0=$('analysisNav');if(nav0&&nav0.parentElement)nav0.parentElement.insertBefore(panel,nav0);else $('content').prepend(panel);panel.classList.add('look-moved');
  const grid=panel.querySelector('.v23-chart-grid');if(grid)grid.dataset.show=chartType;
  const head=document.createElement('div');head.className='look-chart-head';
  const top=document.createElement('div');top.className='look-chart-title';const h=document.createElement('h1');h.textContent='Diagramok';
  top.append(h,btn(SV('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'),'Időszak és családtag szűrése',()=>document.body.classList.toggle('look-open')));
  const seg=document.createElement('div');seg.className='look-seg';seg.setAttribute('role','group');
  for(const [t,l] of [['expense','Kiadás'],['income','Bevétel']]){const b=btn(l,null,()=>{chartType=t;if(grid)grid.dataset.show=t;seg.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));});b.setAttribute('aria-pressed',String(t===chartType));seg.append(b);}
  const cur=localDate().slice(0,7),sel=($('periodMode').value||'month')==='month'?p.start.slice(0,7):null,base=sel||p.start.slice(0,7);
  const pager=document.createElement('div');pager.className='look-pager';
  pager.append(btn('‹','Előző hónap',()=>go(shift(base,-1))),btn((sel?label(base,true):esc(p.label))+' <span aria-hidden="true">⌄</span>','Időszak választása',()=>document.body.classList.toggle('look-open'),'look-pager-label'),btn('›','Következő hónap',()=>go(shift(base,1))));
  const tabs=document.createElement('div');tabs.className='look-tabs';
  for(const [m,l] of [[shift(cur,-2),label(shift(cur,-2))],[shift(cur,-1),'Múlt hónap'],[cur,'E hónapban']]){const b=btn(esc(l),null,()=>go(m));if(sel===m)b.setAttribute('aria-current','true');tabs.append(b);}
  head.append(top,seg,pager,tabs);panel.prepend(head);
  for(const card of panel.querySelectorAll('.v23-chart-card')){
   const ring=card.querySelector('.v23-ring'),rows=[...card.querySelectorAll('.v23-chart-category')];
   if(ring){const row=document.createElement('div');row.className='look-ring-row';const cap=document.createElement('h3');cap.className='look-caption';cap.textContent='Kategóriák szerint';ring.before(row);
    const side=document.createElement('ul');side.className='look-side-legend';const items=rows.map(d=>({name:d.querySelector('.v23-legend-name')?.textContent||'',pct:d.querySelector('.v23-legend-percent')?.textContent||'',color:d.querySelector('.v23-share-line span')?.style.backgroundColor||''}));
    const shown=items.length>6?items.slice(0,5):items;for(const it of shown){const li=document.createElement('li'),dot=document.createElement('i'),n=document.createElement('span'),v=document.createElement('b');dot.style.backgroundColor=it.color;n.textContent=it.name;v.textContent=it.pct;li.append(dot,n,v);side.append(li);}
    if(items.length>6){const rest=items.slice(5).reduce((a,x)=>a+pct(x.pct),0),li=document.createElement('li'),dot=document.createElement('i'),n=document.createElement('span'),v=document.createElement('b');dot.className='look-rest';n.textContent='További';v.textContent=rest.toLocaleString('hu-HU',{maximumFractionDigits:1})+'%';li.append(dot,n,v);side.append(li);}
    row.append(cap,ring,side);}
   for(const s of card.querySelectorAll('.v23-chart-category > summary')){const color=s.querySelector('.v23-share-line span')?.style.backgroundColor||'',name=s.querySelector('.v23-legend-name')?.textContent||'';let k='other';try{k=financeModern.iconKey(name,card.dataset.type)||'other';}catch{}const ic=document.createElement('span');ic.className='look-cat-icon';ic.style.backgroundColor=color;ic.innerHTML=SV(P()[k]||P().other||'');s.prepend(ic);}
  }
 }
 // Text on the coloured header: black or white, whichever contrasts more with the chosen colour (any preset, light or dark theme).
 function onGold(){const c=getComputedStyle(document.documentElement).getPropertyValue('--modern-gold').trim(),m=c.match(/^#([0-9a-f]{6})$/i);if(!m)return;const L=[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4),l=.2126*L[0]+.7152*L[1]+.0722*L[2];document.documentElement.style.setProperty('--look-on-gold',(l+.05)/.0672>1.05/(l+.05)?'#202630':'#ffffff');}
 const base=render;render=function(){document.querySelectorAll('.v23-analysis.look-moved').forEach(x=>x.remove());base();onGold();const on=!!activeSpace;document.body.classList.toggle('look-home',on&&view==='overview');document.body.classList.toggle('look-analysis',on&&view==='analysis');document.body.classList.toggle('look-nosettings',on&&view!=='settings');const bar=$('v033Compact');if(bar)bar.style.display=on&&view!=='settings'?'none':'';if(view!=='analysis')document.body.classList.remove('look-open');if(!on)return;
  const compact=$('v033Compact');if(compact&&!$('lookSettings')){const g=btn(SV('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),'Beállítások',()=>{view='settings';render();});g.id='lookSettings';compact.append(g);}
  if(view==='analysis')charts();};
})();
