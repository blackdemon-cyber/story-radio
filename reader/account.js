/* Account preview: no network until an explicit action; no persistent credentials. */
(function(){
"use strict";
function createAccountSession(createClient,config){
  let client=null,user=null,expires=0,google=null,login=null,recovery=null;
  function verifiedIdentity(identity){return !!identity&&typeof identity.id==='string'&&!!identity.id&&typeof identity.email==='string'&&!!identity.email.trim()&&identity.is_anonymous!==true&&typeof identity.email_confirmed_at==='string'&&Number.isFinite(Date.parse(identity.email_confirmed_at));}
  function fresh(){return createClient(config.url,config.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:"pkce"}});}
  function active(){
    if(!client||!user||Date.now()>=expires){client=null;user=null;expires=0;return null;}
    return user;
  }
  async function signOut(){
    const previous=client;client=null;user=null;expires=0;login=null;cancelGoogle();cancelRecovery();
    if(previous){try{const result=await previous.auth.signOut({scope:"local"});return !result.error;}catch{return false;}}
    return true;
  }
  async function signIn(email,password){
    if(active()||login||google||recovery)throw Error("Sign out or cancel the current login first.");
    const candidate=fresh(),attempt={candidate};login=attempt;
    try{
      const {data,error}=await candidate.auth.signInWithPassword({email,password});
      if(error||!data?.session)throw Error("Could not sign in. Check your credentials and email confirmation, then try again.");
      const expiry=Number(data.session.expires_at)*1000;
      if(!Number.isFinite(expiry)||expiry<=Date.now())throw Error("The session has expired. Sign in again.");
      const result=await candidate.auth.getUser();
      if(result.error||!verifiedIdentity(result.data?.user))throw Error("Could not verify the account. Try again.");
      if(login!==attempt||expiry<=Date.now())throw Error("The session has expired. Sign in again.");
      client=candidate;user={id:result.data.user.id,email:result.data.user.email||""};expires=expiry;
      return {...user};
    }catch(e){try{await candidate.auth.signOut({scope:"local"});}catch{}throw e;}finally{if(login===attempt)login=null;}
  }
  async function startGoogle(redirectTo,openExternal){
    if(active()||google||login||recovery)throw Error("Sign out or cancel the current login first.");
    const candidate=fresh(),flow=createGoogleFlow({client:candidate,projectUrl:config.url,redirectTo,openExternal});
    const attempt={candidate,flow};google=attempt;
    try{await flow.start();}catch(e){if(google===attempt)google=null;throw e;}
  }
  function cancelGoogle(){google?.flow.cancel();google=null;}
  async function finishGoogle(url){
    const attempt=google;if(!attempt)throw Error("No active Google sign-in.");
    let exchanged=false;
    try{
      const result=await attempt.flow.finish(url);
      exchanged=true;
      const expiry=Number(result.session.expires_at)*1000;
      if(!Number.isFinite(expiry)||expiry<=Date.now()||google!==attempt)throw Error("The session has expired. Sign in again.");
      if(!verifiedIdentity(result.user))throw Error("Could not verify the account. Try again.");
      client=attempt.candidate;user={id:result.user.id,email:result.user.email||""};expires=expiry;
      return {...user};
    }catch(e){
      // The flow cleans up its own failures; clean up a successful exchange rejected here.
      if(exchanged){try{await attempt.candidate.auth.signOut({scope:"local"});}catch{}}
      throw e;
    }finally{if(google===attempt)google=null;}
  }
  // Recovery is isolated from normal sign-in; a reset session is never promoted.
  function cancelRecovery(){recovery=null;}
  async function requestRecovery(email){
    if(config.recoveryOtpEnabled!==true)throw Error("Account recovery is not enabled in this build.");
    if(active()||login||google||recovery)throw Error("Sign out or cancel the current login first.");
    const address=String(email).trim();
    if(!address||address.length>254||!address.includes("@"))throw Error("Enter your account email address.");
    const attempt={candidate:fresh(),address,deadline:0,busy:true};recovery=attempt;
    // Do not disclose whether the email exists or expose provider error details.
    try{await attempt.candidate.auth.resetPasswordForEmail(address);}catch{}
    if(recovery!==attempt)throw Error("Account recovery was cancelled.");
    attempt.deadline=Date.now()+10*60*1000;attempt.busy=false;
  }
  async function completeRecovery(token,password){
    const attempt=recovery;
    if(!attempt||attempt.busy||Date.now()>=attempt.deadline){
      if(attempt&&!attempt.busy)cancelRecovery();
      throw Error("Request a new recovery code.");
    }
    if(!/^[0-9]{6,10}$/.test(token)||typeof password!=="string"||password.length<12||password.length>128)throw Error("Enter the email code and a new password of 12–128 characters.");
    attempt.busy=true;
    const auth=attempt.candidate.auth;
    let verifiedSession=false;
    try{
      const result=await auth.verifyOtp({email:attempt.address,token,type:"recovery"});
      if(result.error||!result.data?.session)throw Error("Recovery failed. Request a new code and try again.");
      verifiedSession=true;
      const expiry=Number(result.data.session.expires_at)*1000;
      const identity=await auth.getUser();
      if(recovery!==attempt||Date.now()>=attempt.deadline||!Number.isFinite(expiry)||expiry<=Date.now()||identity.error||!verifiedIdentity(identity.data?.user)||identity.data.user.email.trim().toLowerCase()!==attempt.address.toLowerCase())throw Error("Recovery failed. Request a new code and try again.");
      const changed=await auth.updateUser({password});
      if(changed.error)throw Error("Recovery failed. Request a new code and try again.");
      // Revoke refresh sessions where the service allows it; access tokens may remain valid until expiry.
      let revoked=false;
      try{const result=await auth.signOut({scope:"global"});revoked=!result.error;}catch{}
      if(!revoked){try{await auth.signOut({scope:"local"});}catch{}}
      verifiedSession=false;
      return {revoked};
    }finally{
      if(verifiedSession){try{await auth.signOut({scope:"local"});}catch{}}
      if(recovery===attempt)recovery=null;
    }
  }
  function requireSession(){const identity=active();if(!identity)throw Error("Sign in again to manage your profile.");return {client,id:identity.id};}
  function assertCurrent(snapshot){
    const current=requireSession();
    if(current.client!==snapshot.client||current.id!==snapshot.id)throw Error("Your account changed. Try again.");
  }
  async function profileFor(snapshot){
    assertCurrent(snapshot);
    const {data,error}=await snapshot.client.from("story_radio_profiles").select("username").eq("user_id",snapshot.id).maybeSingle();
    assertCurrent(snapshot);
    if(error)throw Error("Could not load your private profile. Try again later.");
    return data?.username||"";
  }
  async function profile(){return profileFor(requireSession());}
  async function saveUsername(value){
    if(!/^[a-z0-9_]{3,24}$/.test(value))throw Error("Use 3–24 lowercase letters, numbers or underscores.");
    const snapshot=requireSession(),existing=await profileFor(snapshot);
    assertCurrent(snapshot);
    const {client:current,id}=snapshot;
    const {error}=await (existing
      ? current.from("story_radio_profiles").update({username:value}).eq("user_id",id)
      : current.from("story_radio_profiles").insert({user_id:id,username:value}));
    assertCurrent(snapshot);
    if(error?.code==="23505")throw Error("That username is unavailable. Choose another.");
    if(error)throw Error("Could not save your username. Try again.");
    return value;
  }
  return {active:()=>{const a=active();return a?{...a}:null;},signIn,signOut,profile,saveUsername,startGoogle,finishGoogle,cancelGoogle,requestRecovery,completeRecovery,cancelRecovery};
}
function accountErrorMessage(e){
  const safeErrors=new Set([
    "Sign out or cancel the current login first.","Sign out before switching accounts.",
    "Google sign-in was declined or failed.","No active Google sign-in.","No active Google sign-in. Start again.",
    "Invalid Google authorization request.","Invalid authentication configuration.","Invalid authentication code.",
    "Unexpected authentication callback.","An authentication request is already active.",
    "Could not start Google sign-in.","Could not complete Google sign-in.","Could not verify Google account.","Could not open Google sign-in.",
    "Could not sign in. Check your credentials and email confirmation, then try again.",
    "The session has expired. Sign in again.","Could not verify the account. Try again.",
    "Sign in again to manage your profile.","Your account changed. Try again.",
    "Could not load your private profile. Try again later.","Use 3–24 lowercase letters, numbers or underscores.",
    "That username is unavailable. Choose another.","Could not save your username. Try again.",
    "Account recovery is not enabled in this build.","Enter your account email address.","Account recovery was cancelled.","Request a new recovery code.","Enter the email code and a new password of 12–128 characters.","Recovery failed. Request a new code and try again.",
    "Account support is missing from this build. Guest mode remains available."
  ]);
  return e instanceof Error&&safeErrors.has(e.message)?e.message:"Account request failed. Check your internet connection and try again.";
}
function install(doc){
  const get=id=>doc.getElementById(id),form=get("sr-account-login");
  if(!form)return;
  const status=get("sr-account-status"),email=get("sr-account-email"),password=get("sr-account-password"),guest=get("sr-account-guest"),signed=get("sr-account-signed"),username=get("sr-account-username"),profileForm=get("sr-account-profile");
  let session=null,busy=false,waiting=false,deadline=0,starting=false,queuedReturn=null;
  const googleButton=get('sr-account-google'),cancelButton=get('sr-account-google-cancel');
  const recoveryPanel=get("sr-account-recovery"),recoveryRequest=get("sr-account-recovery-request"),recoveryComplete=get("sr-account-recovery-complete"),recoveryCancel=get("sr-account-recovery-cancel");
  const recoveryEmail=get("sr-account-recovery-email"),recoveryCode=get("sr-account-recovery-code"),recoveryPassword=get("sr-account-recovery-password"),recoveryConfirm=get("sr-account-recovery-confirm");
  const recoveryEnabled=typeof SR_SUPABASE_CONFIG!=="undefined"&&SR_SUPABASE_CONFIG.recoveryOtpEnabled===true;
  let recoveryPending=false;
  function desktopBridge(){const b=globalThis.StoryRadioDesktopAuth;return typeof b?.open==="function"&&typeof b?.cancel==="function"?b:null;}
  function windowsReady(){return typeof globalThis.srWindowsAuthOpen==="function"&&typeof globalThis.srWindowsAuthCancel==="function";}
  function supported(){return (!!desktopBridge()||windowsReady())&&typeof createGoogleFlow==="function";}
  function refreshGoogleButton(){if(googleButton)googleButton.disabled=!supported()||busy||waiting||recoveryPending;}
  doc.defaultView.addEventListener("sr-windows-bridge-ready",refreshGoogleButton);
  async function openExternal(url){const desktop=desktopBridge();if(desktop)return desktop.open(url);if(!windowsReady()||globalThis.srWindowsAuthOpen(url)!==true)throw Error('Could not open Google sign-in.');}
  async function cancelExternal(){try{const desktop=desktopBridge();if(desktop)await desktop.cancel();else if(windowsReady())globalThis.srWindowsAuthCancel();}catch{/* Local cancellation remains effective. */}}
  const tell=s=>{status.textContent=s;};
  function render(){
    const current=session?.active();guest.hidden=!!current;signed.hidden=!current;
    get("sr-account-identity").textContent=current?.email||"";
    for(const element of doc.querySelectorAll("[data-sr-account-control]"))element.disabled=busy||waiting;
    refreshGoogleButton();
    if(recoveryPanel)recoveryPanel.hidden=!recoveryEnabled||!!current||waiting;
    if(recoveryRequest)recoveryRequest.hidden=recoveryPending;
    if(recoveryComplete)recoveryComplete.hidden=!recoveryPending;
    if(recoveryCancel)recoveryCancel.hidden=!recoveryPending;
    if(cancelButton){cancelButton.hidden=!waiting;cancelButton.disabled=busy;}
    if(!current)username.value="";
  }
  function getSession(){
    if(!session){
      if(typeof SR_SUPABASE_CONFIG==="undefined"||typeof globalThis.supabase?.createClient!=="function")throw Error("Account support is missing from this build. Guest mode remains available.");
      session=createAccountSession(globalThis.supabase.createClient,SR_SUPABASE_CONFIG);
    }
    return session;
  }
  async function run(work){
    if(busy)return;busy=true;render();
    try{await work();}catch(e){tell(accountErrorMessage(e));}
    finally{busy=false;render();}
  }
  function receiveGoogleReturn(url){
    if(typeof url!=="string")return;
    if(starting){if(queuedReturn===null)queuedReturn=url;return;}
    if(!waiting||busy)return;
    waiting=false;
    run(async()=>{await getSession().finishGoogle(url);tell("Signed in. Your stories are still local.");try{username.value=await session.profile();}catch{tell("Signed in, but your profile could not be loaded. You can retry.");}});
  }
  googleButton?.addEventListener("click",async()=>{
    if(!supported()||waiting||busy||recoveryPending)return;
    starting=true;queuedReturn=null;
    await run(async()=>{
      try{await getSession().startGoogle("http://127.0.0.1:37941/auth-return",openExternal);}
      catch(e){await cancelExternal();throw e;}
      waiting=true;deadline=Date.now()+600000;tell("Complete Google sign-in in your browser.");
    });
    starting=false;
    const url=queuedReturn;queuedReturn=null;
    if(waiting&&url!==null)receiveGoogleReturn(url);
  });
  function cancelPending(message){if(busy||!waiting)return;run(async()=>{session?.cancelGoogle();waiting=false;queuedReturn=null;await cancelExternal();tell(message);});}
  cancelButton?.addEventListener("click",()=>cancelPending("Google sign-in cancelled."));
  doc.defaultView.addEventListener("sr-google-return",event=>receiveGoogleReturn(event.detail));
  doc.addEventListener("sr-library-ready",render);
  doc.defaultView.setInterval(()=>{refreshGoogleButton();if(waiting&&!busy&&Date.now()>=deadline){cancelPending("Google sign-in expired. Try again.");}},1000);
  recoveryRequest?.addEventListener("submit",e=>{
    e.preventDefault();if(!recoveryEnabled||busy||waiting||recoveryPending)return;
    const address=recoveryEmail.value.trim();
    run(async()=>{await getSession().requestRecovery(address);recoveryPending=true;tell("If the account can be recovered, an email code has been sent. Enter it here.");});
  });
  recoveryComplete?.addEventListener("submit",e=>{
    e.preventDefault();if(!recoveryEnabled||busy||!recoveryPending)return;
    const code=recoveryCode.value.trim(),secret=recoveryPassword.value,confirm=recoveryConfirm.value;
    recoveryCode.value="";recoveryPassword.value="";recoveryConfirm.value="";
    if(secret!==confirm){tell("The new passwords do not match.");return;}
    if(!/^[0-9]{6,10}$/.test(code)||secret.length<12||secret.length>128){tell("Enter the email code and a new password of 12–128 characters.");return;}
    run(async()=>{try{const result=await getSession().completeRecovery(code,secret);tell(result.revoked?"Password reset. Sign in with your new password.":"Password reset. Other sessions could not be revoked; sign in with your new password.");}finally{session?.cancelRecovery();recoveryPending=false;recoveryEmail.value="";}});
  });
  recoveryCancel?.addEventListener("click",()=>{if(busy)return;session?.cancelRecovery();recoveryPending=false;recoveryCode.value="";recoveryPassword.value="";recoveryConfirm.value="";recoveryEmail.value="";tell("Account recovery cancelled.");render();});
  form.addEventListener("submit",e=>{
    e.preventDefault();if(busy||waiting||recoveryPending)return;
    const address=email.value.trim(),secret=password.value;password.value="";
    run(async()=>{tell("Signing in…");const s=getSession();await s.signIn(address,secret);email.value="";tell("Signed in. Your stories are still local.");try{username.value=await s.profile();}catch{tell("Signed in, but your profile could not be loaded. You can retry.");}});
  });
  profileForm.addEventListener("submit",e=>{e.preventDefault();const value=username.value;run(async()=>{await getSession().saveUsername(value);tell("Username saved.");});});
  get("sr-account-reload-profile").addEventListener("click",()=>run(async()=>{username.value=await getSession().profile();tell("Profile loaded.");}));
  get("sr-account-logout").addEventListener("click",()=>run(async()=>{const ok=await getSession().signOut();tell(ok?"Signed out on this device.":"Signed out locally. The server could not be reached.");}));
  // Expired sessions are dropped; never store passwords or refresh tokens in local storage.
  doc.defaultView.setInterval(()=>{if(!busy&&!signed.hidden&&!session?.active()){render();tell("Your session expired. Sign in again when online.");}},1000);
  render();
}
if(typeof module!=="undefined")module.exports={createAccountSession,accountErrorMessage};
if(typeof document!=="undefined")install(document);
})();
