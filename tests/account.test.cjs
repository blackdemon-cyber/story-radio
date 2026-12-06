const {test}=require("node:test"),assert=require("node:assert/strict");
const {createAccountSession}=require("../reader/account.js");
function fixture({denied=false,profileError=false,logoutError=false}={}){
  const calls=[];let row=null,created=0;
  const auth={
    async signInWithPassword(args){calls.push(["login",args.email]);return denied?{error:{}}:{data:{session:{expires_at:Math.floor(Date.now()/1000)+3600}}};},
    async getUser(){calls.push(["verify"]);return {data:{user:{id:"user-a",email:"a@example.test"}}};},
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
