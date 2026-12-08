'use strict';
// Stage 1: native-only security boundary. Not exposed to IPC, not packaged, no live adapters.
// Dependencies are trusted native composition inputs, never renderer-supplied.
const IDS=new Set(['openai','anthropic','google','local']);
const PURPOSES=new Set(['brainstorm','rewrite','summarize','feedback','character','worldbuilding']);
const MAX_TEXT_BYTES=64*1024, MAX_OUTPUT_BYTES=128*1024;
function exact(value,keys){
 if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)||!Object.getOwnPropertyDescriptor(value,k)?.hasOwnProperty('value')))throw Error('Invalid assistant request.');
}
function normalize(request){
 exact(request,['provider','model','purpose','text']);
 const {provider,model,purpose,text}=request;
 if(!IDS.has(provider)||typeof model!=='string'||!/^[A-Za-z0-9._:/-]{1,100}$/.test(model)||!PURPOSES.has(purpose)||typeof text!=='string'||!text.trim()||Buffer.byteLength(text,'utf8')>MAX_TEXT_BYTES||text.includes('\0'))throw Error('Invalid assistant request.');
 return Object.freeze({provider,model,purpose,text});
}
function createProviderBroker({adapters={},approve,vault}={}){
 // Only a reviewed, native adapter may become reachable. No default cloud or local engine.
 const registry=new Map();
 for(const [id,a] of Object.entries(adapters)){
  if(!IDS.has(id)||!a||typeof a.send!=='function'||!Array.isArray(a.models)||!a.models.length||a.models.some(m=>typeof m!=='string'||!/^[A-Za-z0-9._:/-]{1,100}$/.test(m)))throw Error('Invalid native adapter.');
  const external=id!=='local';
  if(external){
   if(typeof a.costNotice!=='string'||!a.costNotice.trim()||typeof a.privacyUrl!=='string'||!a.privacyUrl.startsWith('https://')||typeof a.name!=='string'||!a.name.trim()||typeof approve!=='function'||!vault||typeof vault.read!=='function'||typeof vault.remove!=='function')throw Error('External adapter requires native consent and credential vault.');
   const url=new URL(a.privacyUrl);if(url.username||url.password||url.protocol!=='https:')throw Error('Invalid provider disclosure.');
  }
  registry.set(id,Object.freeze({name:String(a.name||id),models:Object.freeze([...a.models]),external,costNotice:a.costNotice||'',privacyUrl:a.privacyUrl||'',send:a.send}));
 }
 const active=new Map(),revoked=new Set();
 async function request(raw){
  const r=normalize(raw),a=registry.get(r.provider);
  if(!a||revoked.has(r.provider)||!a.models.includes(r.model))throw Error('Provider unavailable.');
  if(active.has(r.provider))throw Error('Assistant request already in progress.');
  const controller=new AbortController();active.set(r.provider,controller);
  const ensure=()=>{if(controller.signal.aborted||revoked.has(r.provider))throw Error('Assistant request cancelled.');};
  try{
   if(a.external){
    // The native approval surface must display the complete exact text, destination, purpose, model and costs.
    // A renderer boolean, old grant or connection alone is never approval.
    const grant=await approve(Object.freeze({...r,providerName:a.name,costNotice:a.costNotice,privacyUrl:a.privacyUrl}));
    ensure();if(grant!==true)throw Error('External processing not approved.');
   }
   let credential;
   if(a.external){credential=await vault.read(r.provider);ensure();if(typeof credential!=='string'||!credential.length)throw Error('Provider credentials unavailable.');}
   ensure();
   const result=await a.send(r,{credential,signal:controller.signal});
   ensure();
   if(typeof result!=='string'||Buffer.byteLength(result,'utf8')>MAX_OUTPUT_BYTES)throw Error('Invalid assistant response.');
   return result;
  }catch{
   // Never return adapter errors, request bodies, API responses or credentials in diagnostics.
   throw Error('Assistant request was not completed.');
  }finally{if(active.get(r.provider)===controller)active.delete(r.provider);}
 }
 async function disconnect(id){
  if(!IDS.has(id))throw Error('Unknown provider.');
  // Revoke first, even if native credential deletion fails. New requests need a new native connection.
  revoked.add(id);active.get(id)?.abort();
  if(id!=='local'&&vault){
   try{await vault.remove(id);}catch{throw Error('Provider disabled; credential removal failed.');}
  }
 }
 function cancel(id){if(!IDS.has(id))throw Error('Unknown provider.');active.get(id)?.abort();}
 return Object.freeze({request,disconnect,cancel});
}
module.exports={createProviderBroker,MAX_TEXT_BYTES,MAX_OUTPUT_BYTES};
