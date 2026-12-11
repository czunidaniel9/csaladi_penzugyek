'use strict';
(()=>{
 const select=$('bankGuideSelect'), steps=$('bankGuideSteps'), heading=$('bankGuideHeading'), btn=$('bankGuideImport'), dialog=$('bankSandboxDialog');
 const banks=Object.freeze({KH:'K&H Bank',OTP:'OTP Bank',OTHER:'Másik bank'});
 const canImport=()=>!!(session&&activeSpace&&writable()&&!busy&&!dirty);
 const update=()=>{const name=Object.hasOwn(banks,select.value)?banks[select.value]:null;steps.hidden=!name;heading.textContent=name?name+' – csatlakoztatási lépések (tervezet)':'';btn.disabled=!name||!canImport();};
 select.addEventListener('change',update);
 btn.addEventListener('click',()=>{if(!canImport()||!Object.hasOwn(banks,select.value)||!dialog.open)return;dialog.close();openImport();});
 dialog.addEventListener('close',()=>{select.value='';$('bankGuide').open=false;update();});
 const previous=updateControls;updateControls=function(){previous();update();};
 update();
})();
