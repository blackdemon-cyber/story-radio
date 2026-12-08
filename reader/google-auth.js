/* Google PKCE flow: one pending request, exact return target, no tokens in URLs.
 * Platform launch/return adapters must be provided before enabling the UI. */
function createGoogleFlow({client,projectUrl,redirectTo,openExternal,now=Date.now}){
  const project=new URL(projectUrl),target=new URL(redirectTo);
  if(project.protocol!=="https:"||target.username||target.password||target.hash||target.search)throw Error("Invalid authentication configuration.");
  let pending=null,busy=false;
  async function start(){
    if(busy||pending)throw Error("An authentication request is already active.");
    busy=true;
    try{
      const {data,error}=await client.auth.signInWithOAuth({provider:"google",options:{redirectTo:target.href,skipBrowserRedirect:true,scopes:"openid email profile"}});
      if(error||!data?.url)throw Error("Could not start Google sign-in.");
      const url=new URL(data.url);
      if(url.origin!==project.origin||url.pathname!=="/auth/v1/authorize"||url.username||url.password||url.hash||url.href.length>4096||new Set(url.searchParams.keys()).size!==[...url.searchParams.keys()].length||url.searchParams.get("provider")!=="google"||url.searchParams.get("redirect_to")!==target.href||url.searchParams.get("code_challenge_method")?.toLowerCase()!=="s256"||!/^[A-Za-z0-9_-]{43}$/.test(url.searchParams.get("code_challenge")||""))throw Error("Invalid Google authorization request.");
      pending=now()+10*60*1000;
      await openExternal(url.href);
    }catch(e){pending=null;throw e;}finally{busy=false;}
  }
  async function finish(raw){
    if(busy||!pending||now()>=pending){pending=null;throw Error("No active Google sign-in. Start again.");}
    const url=new URL(raw);
    if(url.protocol!==target.protocol||url.host!==target.host||url.pathname!==target.pathname||url.username||url.password||url.hash)throw Error("Unexpected authentication callback.");
    pending=null;
    if(url.searchParams.has("error")||url.searchParams.has("error_code"))throw Error("Google sign-in was declined or failed.");
    const codes=url.searchParams.getAll("code");
    if(codes.length!==1||!codes[0]||codes[0].length>2048||url.searchParams.has("access_token")||url.searchParams.has("refresh_token"))throw Error("Invalid authentication code.");
    busy=true;
    try{
      const {data,error}=await client.auth.exchangeCodeForSession(codes[0]);
      if(error||!data?.session)throw Error("Could not complete Google sign-in.");
      const verified=await client.auth.getUser();
      if(verified.error||!verified.data?.user?.id)throw Error("Could not verify Google account.");
      return {session:data.session,user:verified.data.user};
    }catch(e){try{await client.auth.signOut({scope:"local"});}catch{}throw e;}finally{busy=false;}
  }
  return {start,finish,cancel(){if(!busy)pending=null;},pending:()=>pending!==null&&now()<pending};
}
if(typeof module!=="undefined")module.exports={createGoogleFlow};
