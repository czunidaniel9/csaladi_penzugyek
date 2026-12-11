'use strict';
const importLimit=2000, importFileLimit=5*1024*1024;
let importRows=[],importEpoch=0,importContext=null,importPreviewContext=null;
function parseCSV(input){let s=input.replace(/^\uFEFF/,''),counts={';':0,',':0,'\t':0},inQuote=false;for(let i=0;i<s.length;i++){const ch=s[i];if(ch==='"'){if(inQuote&&s[i+1]==='"'){i++;continue;}inQuote=!inQuote;continue;}if(!inQuote){if(ch==='\n'||ch==='\r')break;if(Object.hasOwn(counts,ch))counts[ch]++;}}let sep=Object.keys(counts).reduce((a,b)=>counts[b]>counts[a]?b:a,';');let rows=[],row=[],cell='',quoted=false,closed=false;function pushCell(){if(cell.length>10000||row.length>=100)throw Error('Túl hosszú CSV mező vagy túl sok oszlop.');row.push(cell);cell='';closed=false;}function pushRow(){pushCell();if(row.some(x=>x.trim()))rows.push(row);row=[];if(rows.length>importLimit+1)throw Error('Legfeljebb 2000 adat sor importálható egyszerre.');}for(let i=0;i<s.length;i++){let c=s[i];if(quoted){if(c==='"'){if(s[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}if(c===sep){pushCell();continue;}if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;pushRow();continue;}if(closed){if(c===' '||c==='\t')continue;throw Error('Hibás CSV idézőjel.');}if(c==='"'){if(cell.length)throw Error('Hibás CSV idézőjel.');quoted=true;}else cell+=c;if(cell.length>10000||row.length>100)throw Error('Túl hosszú CSV mező vagy túl sok oszlop.');}if(quoted)throw Error('Lezáratlan CSV idézőjel.');if(row.length||cell)pushRow();return rows;}
function xmlDocument(text){if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Nem támogatott XML-formátum.');let d=new DOMParser().parseFromString(text,'application/xml');if(d.querySelector('parsererror'))throw Error('Hibás Excel-fájl.');return d;}
function elements(d,name){return [...d.getElementsByTagNameNS('*',name)];}
const xlsxCrcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function xlsxCrc(bytes){let crc=0xffffffff;for(const b of bytes)crc=xlsxCrcTable[(crc^b)&255]^(crc>>>8);return (crc^0xffffffff)>>>0;}
async function readXlsx(file){if(!('DecompressionStream' in window))throw Error('Ez a böngésző nem tud Excel-fájlt helyben olvasni. Mentsd CSV-ként.');let buf=await file.arrayBuffer(),dv=new DataView(buf),u8=new Uint8Array(buf);let u16=o=>dv.getUint16(o,true),u32=o=>dv.getUint32(o,true);let e=-1;for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===buf.byteLength){e=i;break;}if(e<0||u16(e+4)||u16(e+6)||u16(e+8)!==u16(e+10))throw Error('Nem támogatott Excel ZIP-fájl.');let count=u16(e+10),offset=u32(e+16),cdSize=u32(e+12),files=new Map(),dec=new TextDecoder('utf-8',{fatal:true});if(count>1000||offset+cdSize>e)throw Error('Túl nagy vagy hibás Excel-fájl.');for(let i=0;i<count;i++){if(offset+46>e||u32(offset)!==0x02014b50)throw Error('Hibás Excel ZIP könyvtár.');let flags=u16(offset+8),method=u16(offset+10),crc=u32(offset+16),size=u32(offset+24),compressed=u32(offset+20),n=u16(offset+28),x=u16(offset+30),c=u16(offset+32),local=u32(offset+42);if(offset+46+n+x+c>e)throw Error('Sérült Excel-fájl.');let name=dec.decode(u8.slice(offset+46,offset+46+n));if(files.has(name))throw Error('Duplikált Excel-fájlbejegyzés.');files.set(name,{flags,method,crc,size,compressed,local});offset+=46+n+x+c;}let total=0;
 async function read(name){let f=files.get(name);if(!f)return null;if((f.flags&1)||f.size>8*1024*1024||total+f.size>16*1024*1024||![0,8].includes(f.method)||f.local+30>buf.byteLength||u32(f.local)!==0x04034b50)throw Error('Túl nagy vagy nem támogatott Excel-összetevő.');let start=f.local+30+u16(f.local+26)+u16(f.local+28);if(start+f.compressed>buf.byteLength)throw Error('Sérült Excel-összetevő.');let bytes=u8.slice(start,start+f.compressed);if(f.method===8){let reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(),chunks=[],len=0;try{for(;;){let x=await reader.read();if(x.done)break;len+=x.value.length;if(len>f.size||len>8*1024*1024){await reader.cancel();throw Error('Túl nagy Excel-összetevő.');}chunks.push(x.value);}bytes=new Uint8Array(len);let pos=0;for(let chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}}finally{reader.releaseLock();}}if(bytes.length!==f.size||xlsxCrc(bytes)!==f.crc)throw Error('Sérült Excel-összetevő (ellenőrzőösszeg).');total+=bytes.length;return dec.decode(bytes);}
 let workbook=await read('xl/workbook.xml'),rels=await read('xl/_rels/workbook.xml.rels');if(!workbook||!rels)throw Error('A munkafüzet nem olvasható.');let w=xmlDocument(workbook),r=xmlDocument(rels),sheet=elements(w,'sheet')[0];if(!sheet)throw Error('Nincs munkalap.');let id=sheet.getAttribute('r:id')||sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id'),rel=elements(r,'Relationship').find(x=>x.getAttribute('Id')===id);if(!rel||rel.getAttribute('TargetMode')==='External')throw Error('Nem támogatott munkalap.');let target=rel.getAttribute('Target')||'',path=target.startsWith('/')?target.slice(1):'xl/'+target;if(!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(path))throw Error('Nem támogatott munkalap elérési út.');let text=await read(path);if(!text)throw Error('Hiányzó munkalap.');let ss=await read('xl/sharedStrings.xml'),strings=ss?elements(xmlDocument(ss),'si').map(x=>elements(x,'t').map(t=>t.textContent).join('')):[];let date1904=['1','true'].includes(elements(w,'workbookPr')[0]?.getAttribute('date1904'));let rows=[];for(let rowEl of elements(xmlDocument(text),'row')){if(rows.length>importLimit)throw Error('Legfeljebb 2000 adatsor importálható.');let row=[],usedCols=new Set();for(let cell of elements(rowEl,'c')){let m=/^([A-Z]+)\d+$/.exec(cell.getAttribute('r')||'');if(!m)continue;let col=0;for(let ch of m[1])col=col*26+ch.charCodeAt(0)-64;col--;if(col>99)continue;if(usedCols.has(col))throw Error('Ismétlődő Excel-cella.');usedCols.add(col);if(elements(cell,'f').length)throw Error('A képletet tartalmazó munkalapot előbb mentsd értékekként vagy CSV-ként.');let v=elements(cell,'v')[0]?.textContent??'',t=cell.getAttribute('t');if(t==='s'){let ix=Number(v);if(!/^\d+$/.test(v)||!Number.isInteger(ix)||ix<0||ix>=strings.length)throw Error('Hibás Excel szövegindex.');v=strings[ix];}else if(t==='inlineStr')v=elements(cell,'t').map(x=>x.textContent).join('');else if(t==='e')v='';else if((t===null||t==='n')&&v.trim()&&Number.isFinite(Number(v)))v=String(Number(v));row[col]=v;}if(row.some(x=>String(x??'').trim())){rows.push(row);if(rows.length>importLimit+1)throw Error('Legfeljebb 2000 adatsor importálható.');}}return {rows,date1904};}
const cleanHeader=s=>normalized(s).replace(/[^a-z0-9]/g,'');
function importDate(v,date1904=null){let s=String(v??'').trim(),m=/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})\.?$/.exec(s);if(m){let d=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');return dateOk(d)?d:null;}if(date1904!==null&&/^\d{1,6}(?:\.0+)?$/.test(s)){let n=Number(s);if(!Number.isInteger(n)||n<0||(!date1904&&n===60))return null;let date=new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:31)+(n-(!date1904&&n>60?1:0))*86400000).toISOString().slice(0,10);return dateOk(date)?date:null;}return null;}
function importAmount(v,fractional=typeof financeMoney!=='undefined'&&financeMoney.fractional()){let s=String(v??'').trim().replace(/[\u00a0\u202f\u2009]/g,' ').replace(/(?:Ft|HUF)$/i,'').trim();const pattern=fractional?/^[+-]?(?:\d{1,13}|\d{1,3}(?: \d{3}){1,4})(?:[.,]\d{1,2})?$/:/^[+-]?(?:\d{1,13}|\d{1,3}(?: \d{3}){1,4})(?:[.,]0{1,2})?$/;if(!pattern.test(s))return NaN;let n=Number(s.replace(/ /g,'').replace(',','.')),c=Math.round(n*100);return Number.isSafeInteger(c)&&c/100===n&&n!==0&&Math.abs(n)<=1e12?n:NaN;}
// JSON import is transaction-only, never a restore or account replacement.
function parseImportJson(text,targetAccounts){
 const value=JSON.parse(text.replace(/^\uFEFF/,''));
 // JSON.parse silently overwrites duplicate keys. Reject them before using any values.
 const tokens=/"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}\[\]:,]/g,stack=[];
 for(const match of text.matchAll(tokens)){
  const t=match[0],frame=stack[stack.length-1];
  if(t==='{')stack.push({keys:new Set(),key:true});
  else if(t==='[')stack.push(null);
  else if(t==='}'||t===']')stack.pop();
  else if(t===','&&frame)frame.key=true;
  else if(t[0]==='"'&&frame?.key){
   const key=JSON.parse(t);if(frame.keys.has(key))throw Error('Ismétlődő JSON mező: '+key);frame.keys.add(key);frame.key=false;frame.currentKey=cleanHeader(key);
  }else if(frame&&/^-?\d/.test(t)&&['amount','osszegft','osszeg','huf'].includes(frame.currentKey)&&!/^[-]?\d{1,13}(?:\.\d{1,2})?$/.test(t))throw Error('Pontatlan vagy nem támogatott JSON pénzösszeg.');
 }
 const isObject=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
 const input=Array.isArray(value)?value:isObject(value)&&Array.isArray(value.transactions)?value.transactions:null;
 if(!input)throw Error('JSON tétellista vagy saját pénzügyi export szükséges. Titkosított vagy teljes archivált mentéshez használd a mentés visszaállítását.');
 if(input.length>importLimit)throw Error('Legfeljebb 2000 adatsor importálható.');
 const sourceAccounts=!Array.isArray(value)&&Object.hasOwn(value,'accounts')?value.accounts:undefined,sourceMap=new Map();
 if(sourceAccounts!==undefined){
  if(!Array.isArray(sourceAccounts)||sourceAccounts.length>2000)throw Error('Hibás JSON számlalista.');
  for(const a of sourceAccounts){if(!isObject(a)||typeof a.id!=='string'||!a.id||sourceMap.has(a.id)||typeof a.name!=='string'||!a.name.trim()||!['cash','savings'].includes(a.kind))throw Error('Hibás vagy ismétlődő JSON számla.');sourceMap.set(a.id,a);}
 }
 function accountName(raw){
  if(raw===''||raw===null||raw===undefined)return '';
  if(typeof raw!=='string')throw Error('A számlahivatkozás szöveg legyen.');
  if(sourceAccounts!==undefined){
   const source=sourceMap.get(raw);if(!source)throw Error('Ismeretlen számlaazonosító az exportban: '+raw);
   const matches=targetAccounts.filter(a=>normalized(a.name)===normalized(source.name));
   if(matches.length!==1||matches[0].kind!==source.kind)throw Error('Nincs egyértelmű megfelelő számla ebben a térben: '+source.name);
   return matches[0].name;
  }
  const matches=targetAccounts.filter(a=>a.id===raw||normalized(a.name)===normalized(raw));
  if(matches.length!==1)throw Error('Nem egyértelmű számla: '+raw);
  return matches[0].name;
 }
 const fields=[['date','Dátum','könyvelési dátum','tranzakció dátuma'],['name','Megnevezés','description','közlemény','partner'],['amount','Összeg (Ft)','Összeg','HUF'],['type','Típus'],['category','Kategória'],['fixed','Fix'],['from','Forrás'],['to','Cél'],['status','Állapot'],['note','Megjegyzés'],['currency','Pénznem','deviza']];
 const aliases=fields.map(f=>new Set(f.map(cleanHeader)));
 const rows=[fields.map(f=>f[0])],sourceIds=new Set();
 // MoneyManager has category/remark rather than a transaction name, and one
 // account field. Detect this export without changing normal JSON imports.
 const hasOrdinaryName=item=>isObject(item)&&Object.keys(item).some(k=>aliases[1].has(cleanHeader(k)));
 const moneyManagerMarker=item=>isObject(item)&&Object.hasOwn(item,'remark')&&Object.hasOwn(item,'account')&&(Object.hasOwn(item,'pictures')||!hasOrdinaryName(item));
 const moneyManagerSource=Array.isArray(value)&&input.some(moneyManagerMarker);
 if(moneyManagerSource&&input.some(item=>hasOrdinaryName(item)&&!moneyManagerMarker(item)))throw Error('A MoneyManager és az általános JSON tételeket külön fájlban importáld.');
 function moneyManagerRow(item){
  const keys=Object.keys(item),required=['date','type','category','remark','currency','account','amount'];
  if(required.some(k=>!Object.hasOwn(item,k)))throw Error('Hiányos MoneyManager tétel.');
  for(const field of ['date','type','category','remark','currency','account'])if(typeof item[field]!=='string')throw Error('Hibás MoneyManager mezőtípus: '+field);
  if(typeof item.amount!=='string'&&!(typeof item.amount==='number'&&Number.isFinite(item.amount)))throw Error('Hibás MoneyManager összeg.');
  for(let i=0;i<fields.length;i++){
   const matches=keys.filter(k=>aliases[i].has(cleanHeader(k)));
   if(matches.length>1||(['name','from','to','note','fixed','status'].includes(fields[i][0])&&matches.length))throw Error('Nem egyértelmű MoneyManager mező: '+fields[i][0]);
  }
  const type=normalized(item.type);
  if(!['kiadas','expense','bevetel','income'].includes(type))throw Error('A MoneyManager tétel típusa nem támogatott (kiadás vagy bevétel szükséges).');
  if(!/^HUF$/i.test(item.currency.trim()))throw Error('A MoneyManager devizás tétel nem importálható automatikus átváltás nélkül.');
  if(!item.category.trim())throw Error('Hiányzó MoneyManager kategória.');
  if(Object.hasOwn(item,'pictures')&&!Array.isArray(item.pictures))throw Error('Hibás MoneyManager képlista.');
  const account=item.account.trim()?accountName(item.account.trim()):'';
  const expense=['kiadas','expense'].includes(type),note=item.remark,name=note.trim()&&note.trim().length<=200?note.trim():item.category.trim();
  const row=[item.date,name,String(item.amount),expense?'expense':'income',item.category,'',expense?account:'',expense?'':account,'paid',note,item.currency];
  row.jsonFields=new Set(['date','name','amount','type','category','from','to','status','note','currency']);
  row.moneyManager=true;row.attachmentNotice=Array.isArray(item.pictures)&&item.pictures.length>0;return row;
 }
 if(sourceAccounts!==undefined)for(const item of input){
  if(!isObject(item))continue;
  if(Object.hasOwn(item,'id')){if(typeof item.id!=='string'||!item.id||sourceIds.has(item.id))throw Error('Hibás vagy ismétlődő JSON tételazonosító.');sourceIds.add(item.id);}
 }
 for(const item of input){
  try{
   if(!isObject(item))throw Error('A JSON tétel objektum legyen.');
   if(moneyManagerSource){rows.push(moneyManagerRow(item));continue;}
   const keys=Object.keys(item),provided=new Set();
   const row=fields.map(([field],i)=>{
    const matches=keys.filter(k=>aliases[i].has(cleanHeader(k)));
    if(matches.length>1)throw Error('Nem egyértelmű JSON mező: '+field);
    if(matches.length)provided.add(field);
    let v=matches.length?item[matches[0]]:undefined;
    if(field==='from'||field==='to')return accountName(v);
    if(v===null||v===undefined){if(matches.length&&['date','name','amount','type','fixed','status','currency'].includes(field))throw Error('Hiányos JSON mező: '+field);return '';}
    if(typeof v==='string'){if(!v.trim()&&['date','name','amount','type','fixed','status'].includes(field))throw Error('Hiányos JSON mező: '+field);return v;}
    if(field==='amount'&&typeof v==='number'&&Number.isFinite(v))return String(v);
    if(field==='fixed'&&(typeof v==='boolean'||v===0||v===1))return String(v);
    throw Error('Hibás JSON mezőtípus: '+field);
   });
   if(sourceAccounts!==undefined&&!provided.has('type'))throw Error('A saját export tételének típusa kötelező.');
   row.jsonFields=provided;row.jsonExport=sourceAccounts!==undefined;row.distinctSource=row.jsonExport&&Object.hasOwn(item,'id');rows.push(row);
  }catch(e){rows.push({error:e.message});}
 }
 return rows;
}
// Exact projected ledger identity; unlike the generic broad key, category and
// remark distinguish independent MoneyManager entries on the same day/amount.
function moneyManagerKey(t){return JSON.stringify([t.date,t.type,t.amount,t.from??null,t.to??null,t.category,t.name,t.note,t.status]);}
function moneyManagerBroadKey(t){return JSON.stringify([t.date,t.type,t.amount,t.from??null,t.to??null]);}
function importBuild(rows,accountId,defaultCategory,date1904=null){if(rows.length<2)throw Error('Nincs adat a fájlban.');let h=rows[0].map(cleanHeader),index=(...names)=>{const aliases=new Set(names.map(cleanHeader)),matches=[];h.forEach((value,i)=>{if(aliases.has(value))matches.push(i);});if(matches.length>1)throw Error('Nem egyértelmű importoszlop: '+names[0]);return matches[0]??-1;};let cols={date:index('Dátum','date','könyvelési dátum','tranzakció dátuma'),name:index('Megnevezés','name','description','közlemény','partner'),amount:index('Összeg (Ft)','Összeg','amount','HUF'),type:index('Típus','type'),cat:index('Kategória','category'),fixed:index('Fix','fixed'),from:index('Forrás','from'),to:index('Cél','to'),status:index('Állapot','status'),note:index('Megjegyzés','note'),currency:index('Pénznem','currency','deviza')};if([cols.date,cols.name,cols.amount].some(i=>i<0))throw Error('Hiányzó oszlop: Dátum, Megnevezés vagy Összeg.');let fallback=acc(accountId);if(!fallback||fallback.kind!=='cash')throw Error('Válassz elkölthető számlát.');let named=v=>{if(!v)return null;let match=data.accounts.filter(a=>normalized(a.name)===normalized(v));if(match.length!==1)throw Error('Nem egyértelmű számla: '+v);return match[0].id;};let seen=new Set(),existing=new Set(data.transactions.map(t=>[t.date,t.type,t.amount,t.from,t.to].join('|'))),out=[],mmExisting=new Map(),mmMatched=new Map(),mmFile=new Map(),mmBroad=new Map();
 if(rows.some(r=>r.moneyManager))for(const t of data.transactions){const k=moneyManagerKey(t),b=moneyManagerBroadKey(t);mmExisting.set(k,(mmExisting.get(k)||0)+1);mmBroad.set(b,(mmBroad.get(b)||0)+1);}let typeMap=Object.fromEntries(Object.entries(types).flatMap(([k,v])=>[[normalized(k),k],[normalized(v),k]]));for(let i=1;i<rows.length;i++){let row=rows[i],get=k=>{const v=String(row[cols[k]]??'').trim();return row?.jsonFields?v:v.replace(/^'(?=[=+\-@])/,'');};try{if(row?.error)throw Error(row.error);let date=importDate(get('date'),date1904),name=get('name'),amount=importAmount(get('amount')),type=get('type')?typeMap[normalized(get('type'))]:amount<0?'expense':'income';if(!date||!name||name.length>200||!type||!Number.isFinite(amount)||(get('currency')&&!/^HUF$|^FT$/i.test(get('currency'))))throw Error('Hibás dátum, név, összeg, típus vagy pénznem.');if(type==='income'&&amount<0)throw Error('Negatív bevétel: ellenőrizd a típus és az előjel egyezését.');if(row.jsonFields&&type!=='expense'&&amount<0)throw Error('Az átvezetés összege pozitív legyen, irányát a számlák adják meg.');if(get('fixed')&&!['igen','true','1','nem','false','0'].includes(normalized(get('fixed'))))throw Error('Érvénytelen Fix érték.');let from=named(get('from')),to=named(get('to'));if(row.jsonExport&&((type==='expense'&&!from)||(type==='income'&&!to)))throw Error('A saját export tételének számlája hiányzik.');if(type==='expense')from=from||fallback.id;if(type==='income')to=to||fallback.id;let category=row.jsonFields?.has('category')?String(row[cols.cat]??''):get('cat')||(type==='expense'?defaultCategory:type==='income'?'Egyéb bevétel':type==='transfer'?'Saját számlák közötti átvezetés':'Egyéb megtakarítás'),status=get('status')?(['tervezett','planned','fizetendo'].includes(normalized(get('status')))?'planned':['teljesitve','paid'].includes(normalized(get('status')))?'paid':null):'paid';let fixed=type==='expense'&&(get('fixed')?['igen','true','1'].includes(normalized(get('fixed'))):(data.categories?.fixed||fixedCats).includes(category));if(row.jsonFields&&type!=='expense'&&['igen','true','1'].includes(normalized(get('fixed'))))throw Error('Csak kiadás lehet fix.');let t={id:uid(),date,name,type,amount:Math.abs(amount),category,status,fixed,note:row.jsonFields?String(row[cols.note]??''):get('note'),from,to};baseValidate({...data,transactions:[t]});let key=[t.date,t.type,t.amount,t.from,t.to].join('|'),fileKey=JSON.stringify([key,normalized(t.name),t.category]),duplicate;
 if(row.moneyManager){
  // A source file may contain several genuinely identical purchases. Retain
  // every occurrence unless a matching occurrence already exists in the ledger.
  const mm=moneyManagerKey(t),matched=mmMatched.get(mm)||0;duplicate=matched<(mmExisting.get(mm)||0);
  if(duplicate)mmMatched.set(mm,matched+1);
  mmFile.set(mm,(mmFile.get(mm)||0)+1);
  out.push({line:i+1,t,duplicate,exactDuplicate:duplicate,include:!duplicate,moneyManager:true,attachmentNotice:row.attachmentNotice});
 }else{
  duplicate=existing.has(key)||!row.distinctSource&&seen.has(fileKey);out.push({line:i+1,t,duplicate,include:!duplicate});
 }
 seen.add(fileKey);}catch(e){out.push({line:i+1,error:e.message});}}// Reserve exact existing multiplicities first, independent of source order.
 // Only still-unmatched ledger occurrences can warn about edited or similar rows.
 for(const r of out)if(r.moneyManager&&r.exactDuplicate){const k=moneyManagerBroadKey(r.t);mmBroad.set(k,Math.max(0,(mmBroad.get(k)||0)-1));}
 for(const r of out)if(r.moneyManager){
  r.sameFile=(mmFile.get(moneyManagerKey(r.t))||0)>1;
  if(!r.exactDuplicate){const k=moneyManagerBroadKey(r.t),left=mmBroad.get(k)||0;if(left>0){r.ambiguousDuplicate=true;r.duplicate=true;r.include=false;mmBroad.set(k,left-1);}}
 }
 return out;}
// Existing transaction editing can always select a historical category. Add
// selected MoneyManager category names to the current chooser where space
// remains; never replace the current category lists or historical names.
function planImportCategories(state,rows){
 const selected=rows.filter(r=>r.moneyManager&&r.t&&r.include);
 if(!selected.length)return {categories:state.categories,added:0,overflow:0};
 const source=state.categories||baseCategories(),categories={...source};
 const keys=['income','fixed','variable','saving'];
 for(const key of keys)if(!Array.isArray(source[key])||!source[key].length||source[key].length>100||source[key].some(x=>typeof x!=='string'||!x.trim()||x.length>100))throw Error('A meglévő kategóriabeállítások érvénytelenek.');
 const sets=Object.fromEntries(keys.map(k=>[k,new Set(source[k].map(normalized))])),overflow=new Set();
 let added=0;
 for(const {t} of selected){
  const key=t.type==='income'?'income':t.fixed?'fixed':'variable',name=normalized(t.category);
  if(!name||sets[key].has(name)||(t.type==='expense'&&(sets.fixed.has(name)||sets.variable.has(name))))continue;
  if(categories[key].length>=100){overflow.add(key+'|'+name);continue;}
  categories[key]=[...categories[key],t.category];sets[key].add(name);added++;
 }
 return {categories:added?categories:state.categories,added,overflow:overflow.size};
}
function updateImportStatus(valid,bad){
 $('importStatus').textContent=`${valid.length} érvényes sor, ${valid.filter(x=>x.duplicate).length} lehetséges ismétlés, ${bad.length} hibás sor. A gyanús tételeket alapból kihagyjuk.`;
 if(valid.some(x=>x.moneyManager)){
  $('importStatus').textContent+=' MoneyManager: a fájlban szereplő azonos sorok külön tételek maradnak; a naplóban már megtalált egyező, valamint még fel nem használt hasonló előfordulásokat alapból kihagyjuk. A hasonló tétel külön tranzakcióként kézzel kijelölhető.';
  const plan=planImportCategories(data,valid);
  if(plan.added)$('importStatus').textContent+=' '+plan.added+' új kategória is bekerül a választható listába.';
  if(plan.overflow)$('importStatus').textContent+=' '+plan.overflow+' kategória csak a történeti tételeken marad meg: a kategóriacsoport megtelt.';
 }
 if(valid.some(x=>x.attachmentNotice))$('importStatus').textContent+=' A fájl képhivatkozásai nem kerülnek importálásra.';
 $('importCommit').disabled=!valid.some(x=>x.include);
}
function drawImport(){let root=$('importPreview');root.replaceChildren();let valid=importRows.filter(r=>r.t),bad=importRows.filter(r=>!r.t);updateImportStatus(valid,bad);for(let r of importRows){let row=document.createElement('label');row.className='import-row';let span=document.createElement('span');if(r.t){let check=document.createElement('input');check.type='checkbox';check.checked=r.include;check.onchange=()=>{r.include=check.checked;updateImportStatus(valid,bad)};row.append(check);span.textContent=`${r.t.date} · ${r.t.name} · ${fmt(r.t.amount)}`;let small=document.createElement('small');small.textContent=types[r.t.type]+' · '+r.t.category+(r.moneyManager?' · Számla: '+(acc(r.t.from||r.t.to)?.name||'—'):'')+(r.duplicate?(r.moneyManager?(r.ambiguousDuplicate?' · Hasonló tétel a naplóban (ellenőrizd)':' · Egyező előfordulás a naplóban'):' · Lehetséges duplikáció'):'')+(r.sameFile?' · Azonos sor a fájlban':'')+(r.attachmentNotice?' · Képhivatkozás nem importálható':'');span.append(small);}else span.textContent=`${r.line}. sor: ${r.error}`;row.append(span);root.append(row);}}
function importScope(){return {s:session,g:authGeneration,w:activeSpace,rev:revision,state:data};}
function importScopeCurrent(c){return !!(c&&session&&c.s===session&&c.g===authGeneration&&c.w===activeSpace&&c.rev===revision&&c.state===data&&writable()&&!busy&&!dirty&&mfaProof&&Date.now()<mfaExpires&&$('importDialog').open);}
function clearImportPreview(){importRows=[];importPreviewContext=null;$('importPreview').replaceChildren();$('importCommit').disabled=true;}
function openImport(){if(!session||!activeSpace||!writable()||busy||dirty||!mfaProof||Date.now()>=mfaExpires)return;importEpoch++;importContext=importScope();$('importForm').reset();clearImportPreview();$('importAccount').innerHTML=options(data.accounts.filter(a=>a.kind==='cash'));let cats=[...new Set([...(data.categories?.variable||variableCats),...(data.categories?.fixed||fixedCats)])];$('importCategory').innerHTML=cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');if(cats.includes('Egyéb kiadás'))$('importCategory').value='Egyéb kiadás';$('importStatus').textContent='';$('importDialog').showModal();}
$('importTemplate').onclick=()=>download('penzugyek-import-minta.csv','\ufeffDátum;Megnevezés;Összeg;Típus;Kategória\r\n2026-12-01;Minta kiadás;-1500;Kiadás;Bevásárlás','text/csv;charset=utf-8');
$('importRead').onclick=async()=>{
 let epoch=++importEpoch,f=$('importFile').files[0],scope=importContext;clearImportPreview();
 try{
  if(!importScopeCurrent(scope))throw Error('A tér vagy a munkamenet megváltozott. Nyisd meg újra az importálást.');
  if(!f||f.size>importFileLimit)throw Error('Válassz legfeljebb 5 MB-os CSV, XLSX vagy JSON fájlt.');
  $('importStatus').textContent='Feldolgozás…';let result;
  if(/\.xlsx$/i.test(f.name))result=await readXlsx(f);
  else if(/\.csv$/i.test(f.name)){let buf=await f.arrayBuffer(),text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch{text=new TextDecoder('windows-1250').decode(buf)}result={rows:parseCSV(text),date1904:null};}
  else if(/\.json$/i.test(f.name)){const buf=await f.arrayBuffer();if(epoch!==importEpoch)return;if(!importScopeCurrent(scope))throw Error('A tér vagy a munkamenet megváltozott. Nyisd meg újra az importálást.');result={rows:parseImportJson(new TextDecoder('utf-8',{fatal:true}).decode(buf),data.accounts),date1904:null};}
  else throw Error('Csak CSV, XLSX és JSON támogatott.');
  if(epoch!==importEpoch)return;if(!importScopeCurrent(scope))throw Error('A tér vagy a munkamenet megváltozott. Nyisd meg újra az importálást.');
  importRows=importBuild(result.rows,$('importAccount').value,$('importCategory').value,result.date1904);importPreviewContext=scope;drawImport();
 }catch(e){if(epoch===importEpoch&&$('importDialog').open){clearImportPreview();$('importStatus').textContent=e.message;}}
};
for(let id of ['importFile','importAccount','importCategory'])$(id).onchange=()=>{importEpoch++;clearImportPreview();$('importStatus').textContent='Készíts új előnézetet.';};
$('importForm').onsubmit=e=>{e.preventDefault();try{
 const scope=importPreviewContext;if(!importScopeCurrent(scope))throw Error('A tér, az előnézet vagy a munkamenet megváltozott. Nyisd meg újra az importálást.');
 let selectedRows=importRows.filter(r=>r.t&&r.include),selected=selectedRows.map(r=>r.t);if(!selected.length)return;
 if(selected.length>importLimit)throw Error('Legfeljebb 2000 tétel menthető egy importban.');
 const categoryPlan=planImportCategories(data,selectedRows);
 const categoryNotice=(categoryPlan.added?' '+categoryPlan.added+' új kategória is megjelenik a választható listán.':'')+(categoryPlan.overflow?' '+categoryPlan.overflow+' kategória csak a történeti tételeken lesz elérhető, mert a csoport megtelt.':'');
 if(!confirm(`${selected.length} tételt mentünk a(z) „${spaceMeta.name}” térbe.${categoryNotice} Folytatod?`))return;
 if(!importScopeCurrent(scope))throw Error('A tér vagy a munkamenet megváltozott.');
 let before=data,next=validate({...data,...(categoryPlan.added?{categories:categoryPlan.categories}:{}),transactions:[...data.transactions,...selected]});data=next;try{persist();}catch(e){data=before;throw e;}$('importDialog').close();render();
 }catch(err){$('importStatus').textContent=err.message;}};
$('importDialog').addEventListener('close',()=>{if($('importDialog').open)return;importEpoch++;importContext=null;$('importFile').value='';clearImportPreview();});
const preImportRender=render;render=function(){preImportRender();if(!activeSpace||!writable())return;if(view==='settings'){let p=document.createElement('div');p.className='panel';let title=document.createElement('h2');title.textContent='Tételek importálása';let b=document.createElement('button');b.textContent='CSV / Excel / JSON import';b.onclick=openImport;p.append(title,b);$('content').prepend(p);}};
