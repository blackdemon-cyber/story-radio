/* Public client configuration. Never add a database password or secret/service-role key. */
const SR_SUPABASE_CONFIG=Object.freeze({
  // Private owner test preview only; do not merge or release.
  recoveryOtpEnabled:true,
  url:"https://uguxkbjscjnsfuyzlbwh.supabase.co",
  publishableKey:"sb_publishable_2o1z3ginMiMgTZkkNfabrA_gwFFE56O"
});
if(typeof module!=="undefined")module.exports=SR_SUPABASE_CONFIG;
