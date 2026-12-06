const {test}=require("node:test"),assert=require("node:assert/strict");
const {createGoogleFlow}=require("../reader/google-auth.js");
function fixture(){
 const projectUrl="https://example.supabase.co",redirectTo="http://127.0.0.1:37941/auth-return";
 let time=1000,exchanges=0,opened=[];
 const client={auth:{async signInWithOAuth({provider,options}){assert.equal(provider,"google");assert.equal(options.skipBrowserRedirect,true);const u=new URL(projectUrl+"/auth/v1/authorize");u.searchParams.set("provider",provider);u.searchParams.set("redirect_to",options.redirectTo);u.searchParams.set("code_challenge_method","s256");u.searchParams.set("code_challenge","fake-test-challenge");return {data:{url:u.href}};},async exchangeCodeForSession(code){exchanges++;assert.equal(code,"test-code");return {data:{session:{expires_at:999999}}};},async getUser(){return {data:{user:{id:"test-user"}}};},async signOut(){return {};}}};
 const flow=createGoogleFlow({client,projectUrl,redirectTo,openExternal:async url=>opened.push(url),now:()=>time});
 return {flow,redirectTo,opened,advance:()=>time+=600001,exchanges:()=>exchanges};
}
test("valid callback exchanges once",async()=>{const f=fixture();await f.flow.start();assert.equal(f.opened.length,1);assert.equal((await f.flow.finish(f.redirectTo+"?code=test-code")).user.id,"test-user");await assert.rejects(f.flow.finish(f.redirectTo+"?code=test-code"),/No active/);assert.equal(f.exchanges(),1);});
test("wrong target and token fragments never exchange",async()=>{const f=fixture();await f.flow.start();await assert.rejects(f.flow.finish("https://evil.example/auth-return?code=test-code"),/Unexpected/);await assert.rejects(f.flow.finish(f.redirectTo+"#access_token=test"),/Unexpected/);assert.equal(f.exchanges(),0);});
test("duplicate, cancelled and expired flows",async()=>{const f=fixture();await f.flow.start();await assert.rejects(f.flow.start(),/already active/);f.flow.cancel();await assert.rejects(f.flow.finish(f.redirectTo+"?code=test-code"),/No active/);await f.flow.start();f.advance();await assert.rejects(f.flow.finish(f.redirectTo+"?code=test-code"),/No active/);assert.equal(f.exchanges(),0);});
test("provider denial and duplicate codes rejected",async()=>{const f=fixture();await f.flow.start();await assert.rejects(f.flow.finish(f.redirectTo+"?error=access_denied"),/declined/);await f.flow.start();await assert.rejects(f.flow.finish(f.redirectTo+"?code=test-code&code=other"),/Invalid/);assert.equal(f.exchanges(),0);});
