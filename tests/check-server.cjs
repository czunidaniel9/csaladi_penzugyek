'use strict';
const AUTH='https://ep-morning-shape-bhta5t7n.neonauth.c-10.eu-central-1.aws.neon.tech/neondb/auth';
const DATA='https://ep-morning-shape-bhta5t7n.apirest.c-10.eu-central-1.aws.neon.tech/neondb/rest/v1';
const ORIGIN='https://comfy-speculoos-eea1ac.netlify.app';
async function checkServer(fetcher=globalThis.fetch){
  // The Data API requires a JWT even for the anonymous database role.
  // Obtain the official short-lived anonymous token; no login or secrets needed.
  const a=await fetcher(AUTH+'/token/anonymous',{method:'GET',headers:{Accept:'application/json',Origin:ORIGIN},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!a.ok)throw Error('Neon anonymous token: HTTP '+a.status);
  const j=await a.json();
  const token=j?.token;
  if(typeof token!=='string'||token.length>16384||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token))throw Error('Neon anonymous token: invalid response');
  const r=await fetcher(DATA+'/rpc/finance_release_status',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json',Origin:ORIGIN,Authorization:'Bearer '+token},body:'{}',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('Neon release status: HTTP '+r.status);
  const s=await r.json();
  if(!['0.21-staged','0.21-secure','0.31-bound','0.35.22-minor'].includes(s))throw Error('Unexpected release status');
  return s;
}
module.exports={checkServer};
if(require.main===module)checkServer().then(s=>console.log('Adatbazis elokeszitve: '+s)).catch(e=>{console.error('A szerver elokeszitese nem igazolhato. NEM telepitunk. '+(e instanceof SyntaxError?'Invalid JSON response':e.message));process.exitCode=1;});
