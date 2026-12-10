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
