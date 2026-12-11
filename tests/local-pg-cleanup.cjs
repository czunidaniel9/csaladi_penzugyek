'use strict';
// Cleanup only the private, synthetic cluster created by this QA process.
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function cleanupPrivateCluster({mayHaveStarted,status,stop,portClosed,remove,sleep=delay}){
 if(mayHaveStarted){
  let lastError;
  for(let i=0;i<3;i++){
   const state=status();
   if(state===3)break; // pg_ctl: server is not running
   if(state!==0)throw Error('Cannot verify private cluster status: '+state);
   try{stop();}catch(e){lastError=e;}
   if(status()===3)break;
   if(i===2)throw Error('Private cluster did not stop: '+(lastError?.message||'pg_ctl still reports running'));
   await sleep(500);
  }
  if(status()!==3)throw Error('Private cluster shutdown not verified');
  // No directory removal while any server still listens on the reserved port.
  let closed=false;
  for(let i=0;i<20;i++){if(await portClosed()){closed=true;break;}await sleep(250);}
  if(!closed)throw Error('Private loopback port is still listening; directory retained');
 }
 let lastError;
 for(let i=0;i<30;i++){
  try{remove();return;}catch(e){lastError=e;if(!['EBUSY','EPERM','EACCES','ENOTEMPTY','EMFILE','ENFILE'].includes(e.code))throw e;}
  await sleep(1000);
 }
 throw Error('Private directory removal failed after retries: '+lastError?.message);
}
module.exports={cleanupPrivateCluster};
