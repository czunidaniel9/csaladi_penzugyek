'use strict';
// Local calculations only. No external API or chart library.
const savingsMoney=typeof module!=='undefined'&&module.exports?require('./money-v03522.js'):financeMoney;
const savingsDayMs=86400000;
function savingsSeries(d,p,owner='all'){
 const accounts=d.accounts.filter(a=>a.kind==='savings'&&(owner==='all'||a.owner===owner));
 const ids=new Set(accounts.map(a=>a.id));
 let opening=accounts.reduce((s,a)=>s+savingsMoney.cents(a.opening),0n);
 const start=Date.parse(p.start+'T00:00:00Z'),end=Date.parse(p.end+'T00:00:00Z');
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>end)throw Error('Érvénytelen időszak.');
 const days=Math.round((end-start)/savingsDayMs)+1;
 // Cap bucket count even for very long custom periods. Calendar months when useful.
 const buckets=[];const iso=n=>new Date(n).toISOString().slice(0,10);
 const nMonths=(+p.end.slice(0,4)-+p.start.slice(0,4))*12+ +p.end.slice(5,7)- +p.start.slice(5,7)+1;
 if(days<=45){for(let n=start;n<=end;n+=savingsDayMs)buckets.push({start:iso(n),end:iso(n),label:iso(n).slice(5),incoming:0n,outgoing:0n});}
 else if(nMonths<=36){let y=+p.start.slice(0,4),m=+p.start.slice(5,7);for(let i=0;i<nMonths;i++){let ym=String(y).padStart(4,'0')+'-'+String(m).padStart(2,'0');let next=new Date(0);next.setUTCFullYear(y,m,1);next.setUTCHours(0,0,0,0);buckets.push({start:i===0?p.start:ym+'-01',end:i===nMonths-1?p.end:iso(next.getTime()-savingsDayMs),label:ym,incoming:0n,outgoing:0n});if(++m===13){m=1;y++;}}}
 else {const step=Math.ceil(days/36);for(let n=start;n<=end;n+=step*savingsDayMs){const a=iso(n),b=iso(Math.min(end,n+(step-1)*savingsDayMs));buckets.push({start:a,end:b,label:b,incoming:0n,outgoing:0n});}}
 // Transfers inside the selected savings accounts cancel out. Paid entries only.
 // Binary search for the bucket; the entire ledger is scanned only once.
 for(const t of d.transactions){if(t.status!=='paid'||t.date>p.end)continue;const delta=(ids.has(t.to)?savingsMoney.cents(t.amount):0n)-(ids.has(t.from)?savingsMoney.cents(t.amount):0n);if(!delta)continue;if(t.date<p.start){opening+=delta;continue;}let lo=0,hi=buckets.length-1;while(lo<hi){const mid=(lo+hi)>>1;if(buckets[mid].end<t.date)lo=mid+1;else hi=mid;}const b=buckets[lo];if(delta>0)b.incoming+=delta;else b.outgoing-=delta;}
 let closing=opening,incoming=0n,outgoing=0n;for(const b of buckets){incoming+=b.incoming;outgoing+=b.outgoing;closing+=b.incoming-b.outgoing;b.balance=closing;}
 return {accountCount:accounts.length,...Object.fromEntries(Object.entries({opening,closing,incoming,outgoing,net:incoming-outgoing}).map(([k,v])=>[k,savingsMoney.huf(v)])),buckets:buckets.map(b=>({...b,incoming:savingsMoney.huf(b.incoming),outgoing:savingsMoney.huf(b.outgoing),balance:savingsMoney.huf(b.balance)}))};
}
function savingsPanel(p){
 const s=savingsSeries(data,p,selected());if(!s.accountCount)return '<section class="panel savings-panel" aria-label="Megtakarítási diagram"><h2>Megtakarítások alakulása</h2><div class="empty">Nincs megtakarítási számla a kiválasztott személyhez.</div></section>';
 const points=[{balance:s.opening,label:'Nyitó'},...s.buckets], W=700,H=208,L=112,R=18,T=12,B=32;
 const low=Math.min(0,...points.map(b=>b.balance)),high=Math.max(0,...points.map(b=>b.balance));const span=high-low||1;
 const x=i=>L+(W-L-R)*i/(points.length-1),y=v=>T+(H-T-B)*(1-(v-low)/span);
 const n=v=>Number(v.toFixed(2)); const coords=points.map((b,i)=>`${n(x(i))},${n(y(b.balance))}`).join(' ');
 const ticks=high===low?[0]:[high,(high+low)/2,low].map(Math.round);const labelIdx=[...new Set([0,Math.floor((points.length-1)/2),points.length-1])];
 const line=`<svg class="savings-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Megtakarítási egyenleg: ${esc(fmt(s.opening))} nyitó, ${esc(fmt(s.closing))} záró."><title>Megtakarítási egyenleg időszakonként</title>${ticks.map(v=>`<line x1="${L}" x2="${W-R}" y1="${n(y(v))}" y2="${n(y(v))}" stroke="var(--line)"/><text x="${L-8}" y="${n(y(v)+4)}" text-anchor="end">${esc(fmt(v))}</text>`).join('')}<polyline points="${coords}" fill="none" stroke="var(--green)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${points.map((b,i)=>`<circle cx="${n(x(i))}" cy="${n(y(b.balance))}" r="${i===points.length-1?4:2}" fill="var(--green)"><title>${esc(i===0?'Nyitó':b.start+' – '+b.end)}: ${esc(fmt(b.balance))}</title></circle>`).join('')}${labelIdx.map(i=>`<text x="${n(x(i))}" y="${H-8}" text-anchor="${i===0?'start':i===points.length-1?'end':'middle'}">${esc(points[i].label)}</text>`).join('')}</svg>`;
 const max=Math.max(1,...s.buckets.map(b=>Math.max(b.incoming,b.outgoing)));const bw=(W-L-R)/s.buckets.length,base=H-B,scale=(base-T)/max;
 const bars=`<svg class="savings-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Megtakarítási beáramlás ${esc(fmt(s.incoming))}, kiáramlás ${esc(fmt(s.outgoing))}."><title>Megtakarítási beáramlás és kiáramlás</title>${[max,0].map(v=>`<line x1="${L}" x2="${W-R}" y1="${n(base-v*scale)}" y2="${n(base-v*scale)}" stroke="var(--line)"/><text x="${L-8}" y="${n(base-v*scale+4)}" text-anchor="end">${esc(fmt(v===1&&s.incoming===0&&s.outgoing===0?0:v))}</text>`).join('')}${s.buckets.map((b,i)=>{const xx=L+i*bw;return [[b.incoming,'var(--green)','Beáramlás',0],[b.outgoing,'var(--red)','Kiáramlás',1]].map(([v,c,label,j])=>v?`<rect x="${n(xx+bw*(.1+j*.4))}" y="${n(base-v*scale)}" width="${n(bw*.36)}" height="${n(v*scale)}" fill="${c}" rx="1"><title>${esc(b.start+' – '+b.end)} · ${label}: ${esc(fmt(v))}</title></rect>`:'').join('');}).join('')}${[...new Set([0,Math.floor((s.buckets.length-1)/2),s.buckets.length-1])].map(i=>`<text x="${n(L+(i+.5)*bw)}" y="${H-8}" text-anchor="middle">${esc(s.buckets[i].label)}</text>`).join('')}</svg>`;
 const metric=(label,v)=>`<div><small>${label}</small><strong>${money(v)}</strong></div>`;
 return `<section class="panel savings-panel" aria-label="Megtakarítási diagram"><h2>Megtakarítások alakulása</h2><div class="savings-metrics">${metric('Nyitó megtakarítás',s.opening)}${metric('Záró megtakarítás',s.closing)}${metric('Időszaki változás',s.net)}</div><h3>Egyenleg alakulása</h3>${line}<h3>Beáramlás és kiáramlás</h3><div class="savings-metrics savings-flows">${metric('Beérkezett',s.incoming)}${metric('Kivett / átadott',s.outgoing)}</div><div class="savings-legend"><span><i style="background:var(--green)"></i> Beáramlás</span><span><i style="background:var(--red)"></i> Kiáramlás</span></div>${s.incoming||s.outgoing?bars:'<div class="empty">Az időszakban nincs teljesített megtakarítási pénzmozgás.</div>'}<small>Csak teljesített tételek. A kiválasztott megtakarítási számlák közötti átvezetés nem növeli a megtakarítást. Személyszűréskor a másik személy számlájára átadott összeg kiáramlásként jelenik meg.</small><details class="savings-details"><summary>Részletes értékek</summary><div class="scroll"><table><thead><tr><th>Időszak</th><th class="money">Beérkezett</th><th class="money">Kivett / átadott</th><th class="money">Záró egyenleg</th></tr></thead><tbody>${s.buckets.map(b=>`<tr><td>${esc(b.start===b.end?b.start:b.start+' – '+b.end)}</td><td class="money">${fmt(b.incoming)}</td><td class="money">${fmt(b.outgoing)}</td><td class="money">${money(b.balance)}</td></tr>`).join('')}</tbody></table></div></details></section>`;
}
if(typeof module!=='undefined'&&module.exports)module.exports={savingsSeries};
if(typeof document!=='undefined'){
 const preSavingsRender=render;
 render=function(){preSavingsRender();if(!activeSpace||!['overview','year'].includes(view))return;const p=period();if(!p)return;const content=$('content');if(content.querySelector('.savings-panel'))return;const range=view==='year'?{start:p.start.slice(0,4)+'-01-01',end:p.start.slice(0,4)+'-12-31'}:p;const cards=content.querySelector('.cards');if(cards)cards.insertAdjacentHTML('afterend',savingsPanel(range));};
}
