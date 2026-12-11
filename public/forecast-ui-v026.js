'use strict';
(()=>{
 const previous=render;
 render=function(){
  previous();if(!activeSpace||!['planning','insights'].includes(view))return;
  const owner=view==='insights'?(selected()||'all'):'all',today=localDate();
  const r=financeForecast.forecast(data,today,owner,3);
  const panel=document.createElement('section');panel.className='panel forecast-v026';
  panel.innerHTML=`<h2>Háromhavi pénzforgalmi előrejelzés</h2><p class="muted">A mai állapottól számolva. Csak a rögzített és ismétlődő tételek szerepelnek. A még fel nem vett kiadások és bevételek nem részei a becslésnek.</p><div class="forecast-months">${r.periods.map((p,i)=>`<article class="forecast-month"><h3>${esc(new Intl.DateTimeFormat('hu-HU',{year:'numeric',month:'long',timeZone:'UTC'}).format(new Date(p.month+'-01T00:00:00Z')))}</h3><div class="labelrow"><span>${i===0?'Mai':'Becsült nyitó'} egyenleg</span><strong>${fmt(p.opening)}</strong></div><div class="labelrow"><span>Várható beáramlás</span><strong>${fmt(p.incoming)}</strong></div><div class="labelrow"><span>Várható kiáramlás</span><strong>${fmt(p.outgoing)}</strong></div>${p.overdue?`<small> Ebből lejárt: ${fmt(p.overdue)}</small>`:''}<div class="labelrow"><span>Hó végi becslés</span><strong class="${p.projected<0?'negative':'positive'}">${fmt(p.projected)}</strong></div>${p.lowest<0?`<p class="error">Becsült napi záróegyenleg minimuma: ${fmt(p.lowest)}</p>`:''}${i===0?`<p>Fennmaradó keret a rögzített kötelezettségek után, új bevétel nélkül: <strong>${fmt(p.withoutIncome)}</strong></p>`:''}</article>`).join('')}</div>${r.estimatedMatches?`<small>${r.estimatedMatches} ismétlődés azonos dátumú, összegű, megnevezésű és számlájú meglévő tétellel egyeztetve a becsléshez. Ez nem töröl és nem módosít tételt.</small>`:''}`;
  const content=$('content'),first=content.querySelector('.cards,.insight-panel');if(first)first.after(panel);else content.append(panel);
 };
})();
