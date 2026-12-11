# Production environment configuration

Keep all production values in the deployment platform's secret store or local `.env.local`; neither file belongs in source control.

| Variable | Purpose | Exposure rule |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Production Supabase API URL | Public browser configuration; must resolve to `njrnolikxsicpktfskao` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous client key | Browser-safe only when RLS remains enabled |
| `SUPABASE_SERVICE_ROLE_KEY` | Auth administration/invitations | Server-only; never expose to browser or logs |
| `DATABASE_URL` | Prisma runtime pooler connection | Server-only; use Supabase pooler URL |
| `DIRECT_URL` | Prisma CLI introspection/status/baseline connection | Server-only; use direct/session connection |
| `PRISMA_POOL_MAX` | Per-process Prisma pool cap | Server-only; defaults to 5 |
| `NEXT_PUBLIC_APP_URL` | Password recovery and app redirects | Production HTTPS origin; must match Supabase Auth allow-list |

Before release, run `npm run production:preflight -- njrnolikxsicpktfskao`. It validates endpoint/ref consistency without printing credentials. Use `npm.cmd` on systems where PowerShell blocks `npm.ps1`.

Never add database URLs, service-role keys, access tokens, or password-bearing CLI arguments to documentation, tickets, terminal history, client bundles, or test fixtures.
