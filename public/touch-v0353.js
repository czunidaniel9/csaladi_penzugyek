'use strict';
// Safari fallback: dispatch one existing button click for each deliberate single-finger tap.
// Cancelling the native touchend prevents a second synthetic click and double-tap zoom.
// Do not consume scrolling, multi-finger gestures, mouse clicks or keyboard activation.
(()=>{
 for(const pad of document.querySelectorAll('#txDialog .entry-keypad, #appMain .tabs')){
 let tap=null;
 const keyOf=e=>e.target instanceof Element?e.target.closest('button[data-entry-key], #appMain .tabs button'):null;
 const within=(t,s)=>Math.hypot(t.clientX-s.x,t.clientY-s.y)<=12;
 pad.addEventListener('touchstart',e=>{
  tap=null;const b=keyOf(e);
  if(!b||b.disabled||e.touches.length!==1)return;
  const t=e.touches[0];tap={b,id:t.identifier,x:t.clientX,y:t.clientY};
 },{passive:true});
 pad.addEventListener('touchmove',e=>{
  if(!tap)return;
  const t=e.touches[0];if(e.touches.length!==1||!t||t.identifier!==tap.id||!within(t,tap))tap=null;
 },{passive:true});
 pad.addEventListener('touchcancel',()=>{tap=null;},{passive:true});
 pad.addEventListener('touchend',e=>{
  const s=tap;tap=null;
  if(!s||e.defaultPrevented||!e.cancelable||e.touches.length!==0||e.changedTouches.length!==1||s.b.disabled||!s.b.isConnected)return;
  const t=e.changedTouches[0];if(t.identifier!==s.id||!within(t,s)||keyOf(e)!==s.b)return;
  const hit=document.elementFromPoint(t.clientX,t.clientY);
  if(!hit||!s.b.contains(hit))return;
  e.preventDefault();s.b.click();
 },{passive:false});
 }
})();
