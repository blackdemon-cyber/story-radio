# Supabase development setup

The existing local reader and guest mode remain available. Account creation does not upload stories. Cloud sync and cloud narration are separate opt-in features and are not enabled by this migration.

## Owner setup

The owner has created the development project and supplied its public URL and publishable key. These are recorded in `reader/supabase-config.js`. No private credentials are needed or stored. The next owner step is applying the migration in SQL Editor; the client configuration alone does not enable live authentication or cloud synchronisation.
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
