const test=require('node:test'),assert=require('node:assert/strict');
const {createProviderBroker,MAX_TEXT_BYTES,MAX_OUTPUT_BYTES}=require('../launcher/electron/ai-provider-broker.cjs');
const request={provider:'openai',model:'fixture-model',purpose:'rewrite',text:'A private manuscript excerpt.'};
function fixture(overrides={}){
 const calls=[],seen=[],removed=[],reads=[];let approved=true;
 const adapter={name:'Fixture provider',models:['fixture-model'],costNotice:'External requests may incur charges.',privacyUrl:'https://example.invalid/privacy',send:async(r,ctx)=>{calls.push([r,ctx]);return 'fictional answer';},...overrides.adapter};
 const broker=createProviderBroker({adapters:{openai:adapter},approve:async p=>{seen.push(p);return approved;},vault:{read:async id=>{reads.push(id);return 'fixture-secret';},remove:async id=>removed.push(id)},...overrides.broker});
 return {broker,calls,seen,removed,reads,approve:x=>{approved=x;}};
}
test('disabled by default; unregistered provider and model cannot execute',async()=>{
 await assert.rejects(createProviderBroker().request(request),/unavailable/);
 const f=fixture();await assert.rejects(f.broker.request({...request,model:'unlisted'}));assert.equal(f.calls.length,0);
});
test('decline prevents vault read and dispatch; renderer-supplied consent or endpoints are rejected',async()=>{
 const f=fixture();f.approve(false);await assert.rejects(f.broker.request(request));assert.equal(f.reads.length,0);assert.equal(f.calls.length,0);
 await assert.rejects(f.broker.request({...request,approved:true}));await assert.rejects(f.broker.request({...request,url:'https://evil.invalid'}));assert.equal(f.seen.length,1);
});
test('native approval is exact, per request and never contains credential; immutable snapshot',async()=>{
 const f=fixture(),r={...request};const promise=f.broker.request(r);r.text='Changed after approval';
 assert.equal(await promise,'fictional answer');assert.equal(f.seen[0].text,request.text);assert.equal(f.calls[0][0].text,request.text);assert.equal(f.seen[0].credential,undefined);assert.equal(f.calls[0][1].credential,'fixture-secret');assert.ok(Object.isFrozen(f.seen[0]));
 await f.broker.request(request);assert.equal(f.seen.length,2);assert.equal(f.reads.length,2);
});
test('rejects oversized UTF-8, extra fields, unknown purpose, accessor and prototype inputs',async()=>{
 const f=fixture();for(const invalid of [{...request,text:'é'.repeat(MAX_TEXT_BYTES)},{...request,purpose:'upload-library'},{...request,credential:'secret'},{...request,text:'   '},Object.assign(Object.create({}),request),Object.defineProperty({...request},'text',{get(){throw Error('getter should not execute');},enumerable:true})])await assert.rejects(f.broker.request(invalid));assert.equal(f.seen.length,0);
});
test('disconnect while approval pending prevents transmission, revokes and removes credential',async()=>{
 let resolve;const f=fixture({broker:{approve:()=>new Promise(r=>{resolve=r;})}});
 const p=f.broker.request(request);await f.broker.disconnect('openai');resolve(true);
 await assert.rejects(p);await assert.rejects(f.broker.request(request),/unavailable/);assert.deepEqual(f.removed,['openai']);assert.equal(f.calls.length,0);assert.equal(f.reads.length,0);
});
test('concurrent request blocked; cancellation discards result even if adapter ignores abort',async()=>{
 let finish,started;const ready=new Promise(r=>{started=r;});
 const f=fixture({adapter:{send:(_r,c)=>{started(c.signal);return new Promise(r=>{finish=r;});}}});
 const p=f.broker.request(request),signal=await ready;await assert.rejects(f.broker.request(request),/in progress/);
 f.broker.cancel('openai');assert.equal(signal.aborted,true);finish('late');await assert.rejects(p);
});
test('vault removal failure leaves provider disabled and does not leak raw error',async()=>{
 const f=fixture({broker:{vault:{read:async()=> 'secret',remove:async()=>{throw Error('private token');}}}});
 await assert.rejects(f.broker.disconnect('openai'),/credential removal failed/);await assert.rejects(f.broker.request(request),/unavailable/);
});
test('adapter exceptions and oversized outputs are not exposed',async()=>{
 const f=fixture({adapter:{send:async()=>{throw Error('fixture-secret');}}});await assert.rejects(f.broker.request(request),e=>!e.message.includes('fixture-secret'));
 const g=fixture({adapter:{send:async()=> 'x'.repeat(MAX_OUTPUT_BYTES+1)}});await assert.rejects(g.broker.request(request));
});
test('external adapter cannot be configured without native approval, vault and disclosures',()=>{
 const a={models:['fixture-model'],send:async()=>''};
 assert.throws(()=>createProviderBroker({adapters:{openai:a}}),/native consent/);
});
test('local test adapter never accesses credentials or requires external consent',async()=>{
 const b=createProviderBroker({adapters:{local:{models:['fixture-model'],send:async(r,c)=>{assert.equal(c.credential,undefined);return r.text;}}}});
 assert.equal(await b.request({...request,provider:'local'}),request.text);
});
