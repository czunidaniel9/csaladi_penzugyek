'use strict';
// Import only the plain-text body of a user-selected .eml. No HTML rendering, no attachments,
// no automatic submission, no network requests and no mailbox credentials.
const financeMailLocal=(()=>{
 const LIMIT=2*1024*1024,MAX_TEXT=20000;
 function headerMap(raw){if(raw.length>64000)throw Error('Túl hosszú levélfejléc.');const h=new Map();for(const line of raw.replace(/\n[ \t]+/g,' ').split('\n')){const i=line.indexOf(':');if(i<=0)throw Error('Hibás levélfejléc.');const k=line.slice(0,i).toLowerCase(),v=line.slice(i+1).trim();if(['content-type','content-transfer-encoding','content-disposition'].includes(k)&&h.has(k))throw Error('Ellentmondó levélfejléc.');if(!h.has(k))h.set(k,v);}return h;}
 const param=(v,k)=>{const m=new RegExp('(?:^|;)\\s*'+k+'\\s*=\\s*(?:"([^"\\r\\n]*)"|([^;\\s]+))','i').exec(v);return m?(m[1]??m[2]):'';};
 const bytes=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
 function decodeBody(body,encoding,charset){let b;switch(encoding.toLowerCase()){
  case 'base64':{const clean=body.replace(/\s/g,'');if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(clean))throw Error('Hibás Base64 levéltartalom.');b=bytes(atob(clean));break;}
  case 'quoted-printable':{const q=body.replace(/=\n/g,'');if(/=(?![0-9a-f]{2})/i.test(q))throw Error('Hibás kódolt levéltartalom.');b=bytes(q.replace(/=([0-9a-f]{2})/gi,(_,x)=>String.fromCharCode(parseInt(x,16))));break;}
  case '7bit':case '8bit':case 'binary':case '':b=bytes(body);break;
  default:throw Error('Nem támogatott levélkódolás.');
 }if(!/^(utf-8|utf8|us-ascii|ascii|iso-8859-[12]|windows-125[02])$/i.test(charset))throw Error('Nem támogatott karakterkódolás.');let text;try{text=new TextDecoder(charset,{fatal:true}).decode(b);}catch{throw Error('A levél szövege nem dekódolható.');}if(text.length>MAX_TEXT)throw Error('A levélszöveg túl hosszú. Másold be a számla releváns részét.');return text.trim();}
 function read(input){const a=input instanceof Uint8Array?input:new Uint8Array(input);if(!a.length||a.length>LIMIT)throw Error('Legfeljebb 2 MB-os .eml fájl választható.');let raw='';for(let i=0;i<a.length;i+=8192)raw+=String.fromCharCode(...a.subarray(i,i+8192));raw=raw.replace(/\r\n?/g,'\n');let count=0;
 function visit(part,depth=0){if(++count>64||depth>5)throw Error('Túl összetett levélszerkezet.');const i=part.indexOf('\n\n');if(i<0)throw Error('Nem olvasható .eml fájl.');const h=headerMap(part.slice(0,i)),body=part.slice(i+2),type=h.get('content-type')||'text/plain',mime=type.split(';')[0].trim().toLowerCase(),disposition=(h.get('content-disposition')||'').split(';')[0].trim().toLowerCase();if(disposition==='attachment'||param(type,'name')||param(h.get('content-disposition')||'','filename'))return [];
  if(mime.startsWith('multipart/')){const boundary=param(type,'boundary');if(!boundary||boundary.length>70||/[\r\n]/.test(boundary))throw Error('Hibás multipart határ.');const parts=[];let active=false,closed=false,lines=[];for(const line of body.split('\n')){const mark=line.replace(/[ \t]+$/,'');if(mark==='--'+boundary||mark==='--'+boundary+'--'){if(active)parts.push(lines.join('\n'));lines=[];if(mark.endsWith('--')&&mark==='--'+boundary+'--'){closed=true;break;}active=true;}else if(active)lines.push(line);}if(!closed)throw Error('Hiányos multipart levél.');return parts.flatMap(p=>visit(p,depth+1));}
  if(mime!=='text/plain')return [];return [decodeBody(body,h.get('content-transfer-encoding')||'',param(type,'charset')||'utf-8')];
 }
 const texts=visit(raw).filter(Boolean);if(texts.length!==1)throw Error('Nem található egyetlen egyértelmű szöveges levéltörzs. Másold be kézzel a számla szövegét.');return texts[0];}
 return {read,LIMIT};
})();
if(typeof module!=='undefined')module.exports=financeMailLocal;
else (()=>{const input=$('mailFile'),message=$('mailFileMessage');let generation=0;function clear(){generation++;input.value='';message.textContent='';}
 $('txDialog').addEventListener('close',()=>{if(!$('txDialog').open)clear();});
 const previousOpen=openTx;openTx=function(...args){clear();return previousOpen(...args);};
 input.onchange=async()=>{const f=input.files[0];input.value='';if(!f)return;const g=++generation,c=captureContext(),existing=$('receiptText').value;const current=()=>g===generation&&captureCurrent(c)&&$('receiptText').value===existing;
  if(!captureCurrent(c)||busy||dirty)return;
  try{if(!/\.eml$/i.test(f.name)||f.size>financeMailLocal.LIMIT)throw Error('Legfeljebb 2 MB-os .eml fájl választható.');if(existing&&!confirm('Felülírod a még nem feldolgozott számlaszöveget?'))return;message.textContent='Helyi beolvasás…';const text=financeMailLocal.read(await f.arrayBuffer());if(!current())return;$('receiptText').value=text;message.textContent='A levél szövege beolvasva. Ellenőrizd, majd válaszd a Végösszeg keresése gombot.';}catch(e){if(current())message.textContent=e.message;}
 };
})();
