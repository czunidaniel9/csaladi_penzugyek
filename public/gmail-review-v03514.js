'use strict';
// QA-only: exact minor-unit arithmetic for extracted HUF, not a ledger migration.
const financeGmailReview=(()=>{
 function minor(n){if(typeof n!=='number'||!Number.isFinite(n)||Math.abs(n)>1e12)return null;const c=Math.round(n*100);return Number.isSafeInteger(c)&&n===c/100?c:null;}
 function sum(values){let total=0;for(const value of values){const c=minor(value);if(c===null||!Number.isSafeInteger(total+c))return null;total+=c;}return total;}
 const norm=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
 function blocked(r){return !r||r.invoiceIdentityConflict||r.creditDocument||r.paymentConflict||r.amountAmbiguous||r.merchantConflict||r.itemConflict||r.incompleteSource||!!r.warning||r.statusAmbiguous;}
 function allocation(r){if(!r||!Array.isArray(r.items)||!r.items.length)return null;const groups=new Map();for(const i of r.items){const n=minor(i.amount);if(n===null)return null;const cat=String(i.category||r.category||'Ellenőrizendő').trim()||'Ellenőrizendő';const g=groups.get(cat)||{category:cat,minor:0,count:0};if(!Number.isSafeInteger(g.minor+n))return null;g.minor+=n;g.count++;groups.set(cat,g);}
 const total=sum(r.items.map(i=>i.amount)),expected=minor(r.amountExact??r.amount);return {groups:[...groups.values()],total,expected,matched:total!==null&&total===expected,reviewOnly:true};}
 function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;try{return new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}catch{return false;}}
 function paymentReview(r,t,asOf){if(blocked(r)||r.currency&&r.currency!=='HUF'||r.partialPayment||r.status!=='paid'||typeof r.invoiceKey!=='string'||!(/^[a-f0-9]{64}$/).test(r.invoiceKey)||!t||t.type!=='expense'||t.status!=='planned'||!validDate(r.paidDate)||!validDate(asOf)||r.paidDate>asOf)return null;const h=r.invoiceKey,expected=h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);if(t.id!==expected)return null;const total=minor(r.amountExact??r.amount),booked=minor(t.amount);if(total===null||total<=0||total!==booked||r.paidAmount!=null&&minor(r.paidAmount)!==total||r.dueAmount!=null&&minor(r.dueAmount)!==0)return null;return {id:t.id,date:r.paidDate,amount:t.amount,reviewOnly:true};}
 // Only an unchanged ledger entry with the explicitly approved date/status may
 // carry this payment event. Other edits require a separate manual save.
 function paymentEvent(r,prior,proposed,asOf){const review=paymentReview(r,prior,asOf);if(!review||!proposed||!/^([a-f0-9]{64})$/.test(r.sourceKey||''))return null;
 const expected={...prior,status:'paid',date:review.date};const keys=new Set([...Object.keys(expected),...Object.keys(proposed)]);if([...keys].some(k=>expected[k]!==proposed[k]))return null;
 return {version:1,transactionId:prior.id,sourceKey:r.sourceKey,record:{invoiceKey:r.invoiceKey,status:'paid',paidDate:review.date,amountExact:review.amount,sourceKey:r.sourceKey}};
 }
 // Fractional groups require verified server capability. No rounding, unknown
 // category, discount allocation, partial payment, or uncertain invoice is split.
 function splitPlan(r,categories,asOf,allowFractional=false){if(blocked(r)||r.currency&&r.currency!=='HUF'||r.partialPayment||r.status!=='paid'||!validDate(r.paidDate)||!validDate(asOf)||r.paidDate>asOf||!Array.isArray(r.items)||!r.items.length||!Array.isArray(categories)||minor(r.amountExact??r.amount)===null||(!allowFractional&&!Number.isSafeInteger(r.amountExact??r.amount))||(r.amountExact??r.amount)<=0||r.paidAmount!=null&&minor(r.paidAmount)!==minor(r.amountExact??r.amount)||r.dueAmount!=null&&minor(r.dueAmount)!==0||r.items.some(i=>!i.category||minor(i.amount)===null||i.amount<=0))return null;
 const a=allocation(r);if(!a?.matched||a.groups.length<2||a.groups.length>100)return null;const groups=[];for(const g of a.groups){const matches=categories.filter(c=>c.category===g.category&&typeof c.fixed==='boolean');if(matches.length!==1||g.minor<=0||(!allowFractional&&g.minor%100!==0))return null;groups.push({category:g.category,fixed:matches[0].fixed,amount:g.minor/100});}
 return {groups:groups.sort((a,b)=>a.category<b.category?-1:a.category>b.category?1:0),amount:a.expected/100,date:r.paidDate};}
 return {minor,sum,norm,allocation,paymentReview,paymentEvent,splitPlan};
})();
