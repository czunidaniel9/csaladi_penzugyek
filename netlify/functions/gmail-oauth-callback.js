'use strict';
// OAuth code is returned to the initiating browser via a fragment, never a token.
exports.handler=async event=>{
 const p=event.queryStringParameters||{};
 const state=String(p.state||'');
 const code=String(p.code||'');
 const result=new URLSearchParams();
 if(/^[a-f0-9]{64}$/.test(state)) result.set('state',state);
 if(code&&code.length<=2048&&!p.error)result.set('code',code);else result.set('error','denied');
 return {statusCode:303,headers:{Location:'/#gmail-oauth?'+result.toString(),'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'},body:''};
};
