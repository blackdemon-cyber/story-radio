const {test}=require("node:test"),assert=require("node:assert/strict");
const {createAccountSession}=require("../reader/account.js");
function fixture({denied=false,profileError=false,logoutError=false}={}){
  const calls=[];let row=null,created=0;
  const auth={
    async signInWithPassword(args){calls.push(["login",args.email]);return denied?{error:{}}:{data:{session:{expires_at:Math.floor(Date.now()/1000)+3600}}};},
    async getUser(){calls.push(["verify"]);return {data:{user:{id:"user-a",email:"a@example.test",email_confirmed_at:"2026-12-01T00:00:00Z",is_anonymous:false}}};},
    async signOut(args){calls.push(["logout",args]);return {error:logoutError?{}:null};}
  };
  function from(table){assert.equal(table,"story_radio_profiles");return {
    select(field){assert.equal(field,"username");return {eq(key,id){assert.deepEqual([key,id],["user_id","user-a"]);return {async maybeSingle(){return {data:row,error:profileError?{}:null};}};}};},
    async insert(payload){calls.push(["insert",payload]);row={username:payload.username};return {};},
    update(payload){calls.push(["update",payload]);return {async eq(key,id){assert.deepEqual([key,id],["user_id","user-a"]);row=payload;return {};}};}
  };}
  const session=createAccountSession((url,key,options)=>{created++;assert.equal(options.auth.persistSession,false);assert.equal(options.auth.detectSessionInUrl,false);return {auth,from};},{url:"https://example.test",publishableKey:"public-test"});
  return {session,calls,created:()=>created};
}
test("guest mode does not initialise auth or make requests",async()=>{const f=fixture();assert.equal(f.session.active(),null);assert.equal(f.created(),0);await assert.rejects(f.session.profile(),/Sign in again/);assert.deepEqual(f.calls,[]);});
test("verified sign-in, private username create/update and local sign-out",async()=>{const {session,calls}=fixture();await session.signIn("a@example.test","test-password");assert.deepEqual(session.active(),{id:"user-a",email:"a@example.test"});assert.equal(await session.profile(),"");await assert.rejects(session.saveUsername("Invalid Name"),/3–24/);assert.equal(await session.saveUsername("story_reader"),"story_reader");assert.equal(await session.saveUsername("reader_2"),"reader_2");assert.deepEqual(calls.filter(x=>x[0]==="insert"||x[0]==="update"),[["insert",{user_id:"user-a",username:"story_reader"}],["update",{username:"reader_2"}]]);assert.equal(await session.signOut(),true);assert.deepEqual(calls.at(-1),["logout",{scope:"local"}]);assert.equal(session.active(),null);});
test("rejected login never creates a local session",async()=>{const {session}=fixture({denied:true});await assert.rejects(session.signIn("a@example.test","wrong"),/Could not sign in/);assert.equal(session.active(),null);});
test("server sign-out failure still clears local identity",async()=>{const {session}=fixture({logoutError:true});await session.signIn("a@example.test","test-password");assert.equal(await session.signOut(),false);assert.equal(session.active(),null);});
test("profile failure cannot be mistaken for a new profile",async()=>{const {session,calls}=fixture({profileError:true});await session.signIn("a@example.test","test-password");await assert.rejects(session.saveUsername("valid_name"),/Could not load/);assert.equal(calls.some(x=>x[0]==="insert"),false);});

const {accountErrorMessage}=require("../reader/account.js");
globalThis.createGoogleFlow=require("../reader/google-auth.js").createGoogleFlow;
function googleFixture({expired=false,verifyFailure=false,exchangeFailure=false,hold=false}={}){
  let logouts=0,exchanges=0,release;
  const gate=new Promise(resolve=>{release=resolve;});
  const project="https://example.test",target="http://127.0.0.1:37941/auth-return";
  const auth={
    async signInWithOAuth({options}){const u=new URL(project+"/auth/v1/authorize");u.search=new URLSearchParams({provider:"google",redirect_to:options.redirectTo,code_challenge_method:"s256",code_challenge:"A".repeat(43)});return {data:{url:u.href}};},
    async exchangeCodeForSession(){exchanges++;if(hold)await gate;return exchangeFailure?{error:{}}:{data:{session:{expires_at:Math.floor(Date.now()/1000)+(expired?-60:3600)}}};},
    async getUser(){return verifyFailure?{error:{}}:{data:{user:{id:"google-user",email:"google@example.test",email_confirmed_at:"2026-12-01T00:00:00Z",is_anonymous:false}}};},
    async signOut(args){assert.equal(args.scope,"local");logouts++;return {};}
  };
  const session=createAccountSession(()=>({auth}),{url:project,publishableKey:"fixture"});
  return {session,target,release,logouts:()=>logouts,exchanges:()=>exchanges,start:()=>session.startGoogle(target,async()=>{}),finish:()=>session.finishGoogle(target+"?code=fixture")};
}
test("Google successful sign-in establishes verified local identity",async()=>{const f=googleFixture();await f.start();await f.finish();assert.equal(f.session.active().id,"google-user");assert.equal(f.exchanges(),1);assert.equal(f.logouts(),0);await f.session.signOut();assert.equal(f.logouts(),1);});
test("expired Google exchange is rejected and signed out once",async()=>{const f=googleFixture({expired:true});await f.start();await assert.rejects(f.finish(),/expired/);assert.equal(f.session.active(),null);assert.equal(f.logouts(),1);});
test("cancel during exchange cleans up without establishing identity",async()=>{const f=googleFixture({hold:true});await f.start();const completion=f.finish();f.session.cancelGoogle();f.release();await assert.rejects(completion,/expired/);assert.equal(f.session.active(),null);assert.equal(f.logouts(),1);});
test("failed exchange and failed identity verification clean up once",async()=>{for(const opts of [{exchangeFailure:true},{verifyFailure:true}]){const f=googleFixture(opts);await f.start();await assert.rejects(f.finish(),/Could not/);assert.equal(f.session.active(),null);assert.equal(f.logouts(),1);}});
test("declined consent has accurate message without exposing arbitrary errors",async()=>{const f=googleFixture();await f.start();await assert.rejects(f.session.finishGoogle(f.target+"?error=access_denied"),e=>accountErrorMessage(e)==="Google sign-in was declined or failed.");assert.equal(f.exchanges(),0);assert.equal(accountErrorMessage(Error("unexpected private detail")),"Account request failed. Check your internet connection and try again.");});

test("reader queues early Google callback until browser launch resolves",async()=>{
  const vm=require("node:vm"),fs=require("node:fs");
  const elements=new Map(),events=new Map();
  const get=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:"",textContent:"",addEventListener(name,fn){this[name]=fn;}});return elements.get(id);};
  let release,exchanges=0,cancels=0,sendEarly=true;
  const gate=new Promise(resolve=>{release=resolve;});
  const target="http://127.0.0.1:37941/auth-return",project="https://example.test";
  const auth={
    async signInWithOAuth(){return {data:{url:project+"/auth/v1/authorize?"+new URLSearchParams({provider:"google",redirect_to:target,code_challenge_method:"s256",code_challenge:"A".repeat(43)})}};},
    async exchangeCodeForSession(){exchanges++;return {data:{session:{expires_at:Math.floor(Date.now()/1000)+3600}}};},
    async getUser(){return {data:{user:{id:"fixture",email:"fixture@example.test",email_confirmed_at:"2026-12-01T00:00:00Z",is_anonymous:false}}};},
    async signOut(){return {};}
  };
  const doc={getElementById:get,querySelectorAll:()=>[],addEventListener(){},defaultView:{addEventListener:(name,fn)=>events.set(name,fn),setInterval(){}}};
  const bridge={async open(){if(sendEarly){events.get("sr-google-return")({detail:target+"?code=fixture"});await gate;}},async cancel(){cancels++;}};
  const ctx=vm.createContext({document:doc,StoryRadioDesktopAuth:bridge,createGoogleFlow:globalThis.createGoogleFlow,SR_SUPABASE_CONFIG:{url:project,publishableKey:"test"},supabase:{createClient:()=>({auth,from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{username:"fixture"}})})})})})}});
  vm.runInContext(fs.readFileSync(require.resolve("../reader/account.js"),"utf8"),ctx);
  const click=get("sr-account-google").click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(exchanges,0);
  release();await click;await new Promise(resolve=>setImmediate(resolve));
  assert.equal(exchanges,1);
  assert.equal(get("sr-account-identity").textContent,"fixture@example.test");
  assert.equal(get("sr-account-username").value,"fixture");
  await get("sr-account-logout").click();
  sendEarly=false;await get("sr-account-google").click();
  get("sr-account-google-cancel").click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(cancels,1);
  events.get("sr-google-return")({detail:target+"?code=fixture"});
  assert.equal(exchanges,1);
  assert.equal(get("sr-account-status").textContent,"Google sign-in cancelled.");
});
