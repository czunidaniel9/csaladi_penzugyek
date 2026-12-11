'use strict';
// Exact decimal arithmetic. Fractional writes require an explicit server release capability.
const financeMoney=(()=>{
 function cents(n){if(typeof n!=='number'||!Number.isFinite(n))throw Error('Érvénytelen pénzösszeg.');const c=Math.round(n*100);if(!Number.isSafeInteger(c)||c/100!==n)throw Error('Pontatlan pénzösszeg.');return BigInt(c);}
 function huf(c){if(typeof c!=='bigint')throw Error('Érvénytelen fillér.');if(c%100n===0n&&Number.isSafeInteger(Number(c/100n)))return Number(c/100n);const n=Number(c);if(!Number.isSafeInteger(n)||cents(n/100)!==c)throw Error('A pénzösszeg meghaladja a pontos számítás tartományát.');return n/100;}
 const sum=(values)=>huf(values.reduce((s,n)=>s+cents(n),0n));
 let decimalEnabled=false;
 function setRelease(release){decimalEnabled=release==='0.35.22-minor';return decimalEnabled;}
 const fractional=()=>decimalEnabled;
 function storable(n,{positive=false,allowFractional=decimalEnabled}={}){try{const c=cents(n);return (allowFractional||c%100n===0n)&&c<=100000000000000n&&c>=-100000000000000n&&(!positive||c>0n);}catch{return false;}}
 return {cents,huf,sum,setRelease,fractional,storable};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=financeMoney;
