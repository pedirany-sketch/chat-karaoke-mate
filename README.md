# Welcome to your Lovable project

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Open your project in the [Lovable editor](https://lovable.dev) and keep building.

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: connect the project to GitHub and every change made in Lovable is committed straight to your repository.
- **Full ownership**: this code is yours. Push to your repository and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Tailwind CSS

## External Auth-only web accounts

Web login uses the separately pinned external Auth project. Existing generated
`src/integrations/supabase/*` clients, Cloud data, Telegram roles and machine
worker authentication are unchanged. Never change `SUPABASE_URL` or any
`VITE_SUPABASE_*` variable to configure web accounts.

The approved public URL and publishable key are in `src/lib/auth/config.ts`.
No secret or service-role key is required for external Auth. Optional overrides
must exactly match the approved public configuration; mismatches fail closed:

| Variable | Scope |
| --- | --- |
| `VITE_EXTERNAL_SUPABASE_URL` | Browser, build-time public Auth URL |
| `VITE_EXTERNAL_SUPABASE_PUBLISHABLE_KEY` | Browser, build-time public publishable key |
| `EXTERNAL_SUPABASE_URL` | Server, runtime public Auth URL |
| `EXTERNAL_SUPABASE_PUBLISHABLE_KEY` | Server, runtime public publishable key |

With no overrides, both use the approved defaults. Never put secret keys into
these variables. Auth checks call `/auth/v1/user`; role checks read
`public.user_roles` with the user's same bearer under the external project's RLS.
No JWT is trusted by decoding it, and no external privileged key is used.

### Target project configuration still required

In the external project's Authentication settings, enable email/password signup
and keep email confirmation enabled unless deliberately changed. Set Site URL
to the intended published origin. Allow `/login` confirmation redirects for the
published origin, preview origin, and `http://localhost:8080` when testing locally.
The actual preview/published origins are available in this project's URL settings.
Sign-up without a session displays a confirmation message; it does not sign in.

New users receive only `user` from the existing target signup trigger. The app
never writes roles or trusts role metadata. For the first Owner, a trusted target
project administrator must verify the signed-up, email-confirmed account's exact
Auth UUID and update that account's `public.user_roles` row to `owner` using an
out-of-band administrative action. Do not grant Owner to the first signup or by
email domain. No bootstrap HTTP endpoint exists. Subsequent role administration
also remains out-of-band; no client role-write policy is needed.

### Access boundaries

- `/admin`, `/m` and the console API require `admin` or `owner`.
- `/setup`, token management and webhook setup API require `owner`.
- `/`, `/game` remain public; game scores still require an unexpired game token.
- Machine `/api/public/player/worker` keeps its worker key, assignments and leases.
- Telegram webhooks keep their per-bot secret checks.
- Browser management does not accept worker keys. Legacy browser copies are
  cleared on startup and logout; only the external Auth session persists.

The existing `src/start.ts` Cloud bearer attacher is not used by these raw API
calls. `src/lib/auth/api.ts` attaches the external session bearer explicitly.
Generated Cloud Auth is not used for web sign-in. Do not add external-auth server
functions without a matching external bearer attacher and verification middleware.

### Verification

Run `bun test src/lib/auth/verify.test.ts src/lib/telegram/*.test.ts` and
`python3 -m unittest discover -s worker -p 'test_*.py'`. Use the project's platform
build/typecheck check (or `oj typecheck -b --noEmit` if no fresh entry exists).
No real account credentials are committed. Mocked browser tests verify role and
navigation behavior; real confirmation/login requires a target account.