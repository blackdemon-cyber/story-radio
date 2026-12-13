const test=require('node:test'),assert=require('node:assert/strict');
const {createAccountSession,accountErrorMessage}=require('../reader/account.js');
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const verified=id=>({id,email:id+'@example.test',email_confirmed_at:'2026-12-01T00:00:00Z',is_anonymous:false});
function fixture({identity=verified('a'),loginGate,readGate,profileRow=null}={}){
 const calls=[];let n=0;
 const session=createAccountSession(()=>{
  const idx=++n,id=idx===1?'a':'b';
  return {auth:{
   async signInWithPassword(){calls.push(['login',id]);if(idx===1&&loginGate)await loginGate.promise;return {data:{session:{expires_at:Math.floor(Date.now()/1000)+3600}}};},
   async getUser(){return {data:{user:idx===1?identity:verified(id)}};},
   async signOut(){calls.push(['logout',id]);return {};}
  },from(){return {select(){return {eq(_key,who){return {async maybeSingle(){calls.push(['read',who]);if(idx===1&&readGate)await readGate.promise;return {data:profileRow};}};}};},async insert(row){calls.push(['insert',row.user_id]);return {};},update(){return {async eq(_key,who){calls.push(['update',who]);return {};}};}};}};
 },{url:'https://example.test',publishableKey:'fixture'});
 return {session,calls};
}
test('sign-out during password login invalidates late result and cleans temporary session',async()=>{
 const gate=deferred(),f=fixture({loginGate:gate});
 const pending=f.session.signIn('a@example.test','fixture');
 await f.session.signOut();gate.resolve();
 await assert.rejects(pending);assert.equal(f.session.active(),null);assert.ok(f.calls.some(c=>c[0]==='logout'));
});
test('concurrent password attempts are rejected before creating a second client',async()=>{
 const gate=deferred(),f=fixture({loginGate:gate});
 const pending=f.session.signIn('a@example.test','fixture');
 await assert.rejects(f.session.signIn('b@example.test','fixture'));
 gate.resolve();await pending;assert.equal(f.session.active().id,'a');assert.equal(f.calls.filter(c=>c[0]==='login').length,1);
});
test('stale username save never mutates a different account after sign-out and login',async()=>{
 const gate=deferred(),f=fixture({readGate:gate});
 await f.session.signIn('a@example.test','fixture');const pending=f.session.saveUsername('valid_name');
 await f.session.signOut();await f.session.signIn('b@example.test','fixture');gate.resolve();
 await assert.rejects(pending);assert.equal(f.session.active().id,'b');assert.equal(f.calls.some(c=>c[0]==='insert'||c[0]==='update'),false);
});
test('unconfirmed or anonymous identities are refused even if SDK returns a session',async()=>{
 for(const identity of [{...verified('a'),email_confirmed_at:null},{...verified('a'),is_anonymous:true},{...verified('a'),email:''}]){
  const f=fixture({identity});await assert.rejects(f.session.signIn('a@example.test','fixture'));assert.equal(f.session.active(),null);assert.ok(f.calls.some(c=>c[0]==='logout'));
 }
});
test('arbitrary provider errors cannot bypass message redaction by matching a prefix',()=>{
 for(const message of ['Could not expose private token','Sign in again secret','The session private detail'])assert.equal(accountErrorMessage(Error(message)),'Account request failed. Check your internet connection and try again.');
});

function recoveryFixture({enabled=true,wrongIdentity=false,verifyGate,sendError=false,verifyError=false,revokeError=false}={}){
 const calls=[];
 const session=createAccountSession((_url,_key,options)=>{
  assert.equal(options.auth.persistSession,false);assert.equal(options.auth.autoRefreshToken,false);
  return {auth:{
   async resetPasswordForEmail(email){calls.push(['request',email]);return sendError?{error:{message:'private'}}:{};},
   async verifyOtp(args){calls.push(['verify',args]);if(verifyGate)await verifyGate.promise;return verifyError?{error:{}}:{data:{session:{expires_at:Math.floor(Date.now()/1000)+3600}}};},
   async getUser(){return {data:{user:verified(wrongIdentity?'b':'a')}};},
   async updateUser(args){calls.push(['update',args.password]);return {};},
   async signOut(args){calls.push(['logout',args.scope]);return revokeError&&args.scope==='global'?{error:{}}:{};}
  }};
 },{url:'https://example.test',publishableKey:'fixture',recoveryOtpEnabled:enabled});
 return {session,calls};
}
test('recovery disabled until explicit deployment configuration; no guest network',async()=>{
 const f=recoveryFixture({enabled:false});await assert.rejects(f.session.requestRecovery('a@example.test'),/not enabled/);assert.deepEqual(f.calls,[]);
});
test('recovery uses isolated one-time email verification, changes password and revokes refresh sessions without signing in',async()=>{
 const f=recoveryFixture();await f.session.requestRecovery('a@example.test');
 await assert.rejects(f.session.signIn('a@example.test','old'),/cancel/);
 await assert.rejects(f.session.completeRecovery('bad','a-new-password'),/email code/);
 const result=await f.session.completeRecovery('123456','a-new-password');
 assert.equal(result.revoked,true);assert.equal(f.session.active(),null);
 assert.deepEqual(f.calls,[['request','a@example.test'],['verify',{email:'a@example.test',token:'123456',type:'recovery'}],['update','a-new-password'],['logout','global']]);
 await assert.rejects(f.session.completeRecovery('123456','a-new-password'),/new recovery code/);
});
test('unknown address or provider denial is not disclosed during request; rejected verification cannot update password',async()=>{
 const f=recoveryFixture({sendError:true,verifyError:true});await f.session.requestRecovery('a@example.test');
 await assert.rejects(f.session.completeRecovery('123456','a-new-password'),/Recovery failed/);
 assert.equal(f.calls.some(c=>c[0]==='update'),false);assert.equal(f.session.active(),null);
});
test('mismatched verified identity cannot reset password; temporary session is discarded',async()=>{
 const f=recoveryFixture({wrongIdentity:true});await f.session.requestRecovery('a@example.test');
 await assert.rejects(f.session.completeRecovery('123456','a-new-password'),/Recovery failed/);
 assert.equal(f.calls.some(c=>c[0]==='update'),false);assert.deepEqual(f.calls.at(-1),['logout','local']);
});
test('cancel during recovery verification prevents password change and discards temporary session',async()=>{
 const gate=deferred(),f=recoveryFixture({verifyGate:gate});await f.session.requestRecovery('a@example.test');
 const pending=f.session.completeRecovery('123456','a-new-password');f.session.cancelRecovery();gate.resolve();
 await assert.rejects(pending,/Recovery failed/);assert.equal(f.calls.some(c=>c[0]==='update'),false);assert.deepEqual(f.calls.at(-1),['logout','local']);
});
test('failed global revocation is accurately reported and local recovery session cleared',async()=>{
 const f=recoveryFixture({revokeError:true});await f.session.requestRecovery('a@example.test');
 assert.deepEqual(await f.session.completeRecovery('123456','a-new-password'),{revoked:false});
 assert.deepEqual(f.calls.slice(-2),[['logout','global'],['logout','local']]);assert.equal(f.session.active(),null);
});
test('late native Google bridge needs both open and cancel functions, preserves typed password',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),events=new Map(),elements=new Map(),timers=[];
 const get=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:'',textContent:'',addEventListener(name,fn){this[name]=fn;}});return elements.get(id);};
 const doc={getElementById:get,querySelectorAll:()=>[],addEventListener(){},defaultView:{addEventListener:(name,fn)=>events.set(name,fn),setInterval:fn=>timers.push(fn)}};
 const ctx=vm.createContext({document:doc,createGoogleFlow(){}});
 vm.runInContext(fs.readFileSync(require.resolve('../reader/account.js'),'utf8'),ctx);
 const google=get('sr-account-google');assert.equal(google.disabled,true);
 get('sr-account-password').value='typed-password';ctx.srWindowsAuthOpen=()=>true;events.get('sr-windows-bridge-ready')();assert.equal(google.disabled,true);
 ctx.srWindowsAuthCancel=()=>true;timers[0]();assert.equal(google.disabled,false);assert.equal(get('sr-account-password').value,'typed-password');
 delete ctx.srWindowsAuthCancel;timers[0]();assert.equal(google.disabled,true);
});
