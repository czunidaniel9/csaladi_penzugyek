# Adapter for earlier regression fixtures. It emulates an MFA-enabled backend;
# only used by test pages, never included in public assets.
ENTER_FIXTURE = r'''async u=>{
 const old=window.fetch,proof='a'.repeat(64),sid='55555555-5555-4555-8555-555555555555';let verified=false;
 window.fetch=async (url,opt)=>{let s=String(url),p=JSON.parse(opt?.body||'{}');if(s.endsWith('/finance_bound')){if(!/^[0-9a-f]{64}$/.test(p.binding)||p.sid!==sid)throw Error('missing bound session');s=s.replace('/finance_bound','/finance_'+p.op);p=p.args;}const response=b=>new Response(JSON.stringify(b),{status:200});
 if(s.endsWith('/finance_release_status'))return response('0.31-bound');
 if(s.endsWith('/finance_mfa_status'))return response({enabled:true,authorized:false});
 if(s.endsWith('/finance_mfa_verify')){if(p.sid!==sid||p.code!=='123456')throw Error('wrong MFA fixture');verified=true;return response({ok:true,proof,expires_at:new Date(Date.now()+3600000).toISOString(),recovery_codes:[]});}
 if(s.endsWith('/finance_secure')){if(!verified||p.proof!==proof)throw Error('missing MFA proof');return old(s.replace('/finance_secure','/finance_'+p.op),{...opt,body:JSON.stringify(p.args)});}
 if(s.endsWith('/bank-sandbox')&&opt.headers['X-Finance-MFA']!==proof)throw Error('missing bank MFA proof');return old(url,opt);};
 const promise=enter({user:u,sid,binding:'b'.repeat(64)});for(let i=0;i<100&&!document.getElementById('mfaDialog').open;i++)await new Promise(r=>setTimeout(r,10));
 document.getElementById('mfaCode').value='123456';document.getElementById('mfaForm').requestSubmit();await promise;
}'''
