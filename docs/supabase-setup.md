# Supabase development setup

The existing local reader and guest mode remain available. Account creation does not upload stories. Cloud sync and cloud narration are separate opt-in features and are not enabled by this migration.

## Owner setup

The owner has created the development project and supplied its public URL and publishable key. These are recorded in `reader/supabase-config.js`. No private credentials are needed or stored. Owner reports that the migration was applied successfully, Google OAuth web client credentials were entered directly in Supabase, and the Google provider was enabled. These dashboard results have not been independently tested from the app. Email confirmation is enabled; the default SMTP service remains in use.
1. Open https://supabase.com/dashboard, sign in, and create a development project on the Free plan (if available within your quota). Choose a suitable nearby region. Keep the database password in your own password manager.
2. From the project Connect panel copy the Project URL and the publishable key (sb_publishable_...). Only those public client values are needed for application configuration. Never send the database password, secret key, service_role key, personal password, access token or refresh token to a chat or repository.
3. Review the profile migration in supabase/migrations/20261206080500_story_radio_profiles.sql. Apply it to the development project only, using SQL Editor or the Supabase CLI, after confirming it is the intended project. Do not run CI fixtures on a hosted project.
4. Keep email confirmation enabled. Supabase's default hosted email service is restricted to project team addresses; use your own team email for initial testing. A suitable custom SMTP provider or alternative verified auth flow must be evaluated before public signup. No paid services or provider subscriptions without owner approval.
5. Verify auth endpoints and two independent accounts, then test native session storage, restart, sign out, confirmation/reset flows, and offline guest access. Native OAuth/PKCE and callback routing must be implemented and verified separately for Google/Apple sign-in; do not fake successful authentication.

## Profile security
The migration creates one private profile per authenticated user. Usernames are unique, lower-case, 3–24 ASCII letters/digits/underscores. Database constraints enforce this regardless of client validation. Auth user IDs are immutable and referenced by a foreign key; deleting the auth account cascades to its profile. Only the owner can read/create/update their profile. Anonymous roles have no table access; there is no public user directory. Only username updates are granted, and account deletion is handled through an authenticated server-side account-deletion flow, not a client-side privileged key.

## CI and limits
The disposable PostgreSQL fixture models auth.uid() and roles for policy testing, not the live Supabase Auth service. Passing this test does not prove end-to-end hosted authentication or security. Guest mode must stay functional during outages or free-project pauses. For optional sync, use user-scoped policies, explicit consent, conflict-aware versions, quotas and no automatic upload of an existing local bookshelf.

Sources:
- https://supabase.com/docs/guides/database/postgres/row-level-security
- https://supabase.com/docs/guides/getting-started/api-keys
- https://supabase.com/docs/guides/auth/auth-smtp
- https://supabase.com/docs/guides/platform/free-project-pausing

## Stage 5 account preview

The development reader has a first account screen for existing verified email/password accounts, local-session sign-out and private usernames. It bundles the pinned Supabase JS SDK at build time. Auth is initialized only after an explicit account action, and the preview does not persist sessions to disk, refresh them in the background, or upload stories. Guest mode remains usable when offline. The automated account tests use a fake SDK and do not prove live auth.

Remaining release gates: implement platform-specific external-browser PKCE callbacks for Google, secure confirmation and recovery redirects, safe native session storage and refresh, registration, account deletion, and end-to-end tests using two independent accounts. Do not enable disabled controls before those flows are ready. Keep Google provider secrets in Supabase, and never place them in the client. Review temporary Google Cloud support-account IAM roles after OAuth setup; do not grant owner privileges to the support inbox. No paid service or public release is authorised.


## 10 December — account security stage 1

The security branch now requires a server-returned verified email identity (nonempty email, valid email_confirmed_at, not anonymous) for password and Google sign-in; cancelled/stale sign-in results cannot restore local identity, concurrent sign-ins are refused and profile writes remain tied to the original client/account. Error strings use an exact safe-message allowlist. Sessions remain memory-only; no persistent refresh token, no background refresh. These are client safeguards, not a substitute for server authentication and RLS.

New migration: `supabase/migrations/20261210032000_require_permanent_profiles.sql`. It adds a restrictive RLS policy requiring an explicit boolean false is_anonymous JWT claim for all profile operations. Existing owner-specific policies and column grants remain unchanged. Supabase anonymous Auth accounts can use authenticated role; a local Story Radio guest does not need an Auth account. Missing claims fail closed, so test fresh permanent-user sessions after deployment; no direct claim that existing live tokens are compatible until checked.

[Client baseline failures](https://github.com/blackdemon-cyber/story-radio/actions/runs/48463411639) and [database baseline failure](https://github.com/blackdemon-cyber/story-radio/actions/runs/48463620171) reproduced on old code/policy. [Combined account and disposable database checks](https://github.com/blackdemon-cyber/story-radio/actions/runs/48463703518) passed. Not applied to the live Supabase project.

Owner dashboard checks before applying the new migration:

- Authentication → Sign In / Providers (or General configuration): confirm anonymous sign-ins are OFF. Guest mode is local; no anonymous server user required.
- Confirm Email ON; minimum password length and password-change verification retained. Confirm Google provider configuration and exact callback allowlist; do not disclose OAuth secret. For desktop the app return is http://127.0.0.1:37941/auth-return. Keep Google Cloud callback pointed at the project's Supabase Auth callback as shown by Supabase. Remove unused wildcards only after reviewing other legitimate clients. Allow new users to sign up affects first-time Google sign-ins too; do not toggle it without deciding the intended enrollment policy.
- Check test accounts in Authentication → Users; use two independent owner-controlled accounts, fresh tokens, and confirm own profile access and no cross-account access. No production user data in logs or test fixtures. Verify live sign-out and offline guest.
- Apply only the new reviewed migration in the intended development project's SQL Editor, not the fixture or tests. Verify permanent-account access after application; if incompatible JWT claims appear, investigate rather than loosening the policy casually. No application or dashboard migration automatically executed by the assistant.

Next stages: native bridge reconciliation with #19/#22, live OAuth tests on all supported platforms (Android not enabled), explicit recovery flow with scoped one-time tokens, optional TOTP MFA with enforced assurance level where required, OS-backed session vault with explicit persistence and revocation, account export and authenticated deletion with fresh authorization. Keep account deletion distinct from device-local manuscripts/backups. No server admin key in reader; design and test a trusted server-side deletion endpoint separately. Email reset delivery and free-tier SMTP limits need owner verification; no paid plan implied.

References: https://supabase.com/docs/guides/auth/auth-anonymous/access-control and https://supabase.com/docs/guides/auth/general-configuration.
