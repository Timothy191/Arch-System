# Secret Rotation

Procedure for rotating Arch-System production credentials and remediating a
secret-scanning alert. Scope: Vercel (Production/Preview env vars), GitHub Actions secrets, Supabase,
Upstash, and third-party API keys read by the portal at runtime.

## Principles

- Rotate at the provider first, then update the consumers, then revoke the old value. Never delete a
  credential before every consumer uses the replacement.
- Never paste secret values into issues, PRs, chat, or commit messages. Never add a value to
  `config/tools/.gitleaks.toml`; allowlists suppress real findings and defeat the alert.
- Prefer re-issuing (new key) over revealing (reading the old value).

## Inventory

| Secret                                                                      | Provider        | Consumers                                                  |
| --------------------------------------------------------------------------- | --------------- | ---------------------------------------------------------- |
| `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `DATABASE_POOLER_URL`          | Supabase        | Portal server, cron routes, migrations                     |
| `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_PUBLISHABLE_KEY`                        | Supabase        | Portal SSR + client (publishable by design)                |
| `UPSTASH_REDIS_REST_TOKEN`                                                  | Upstash         | `@repo/redis` REST transport                               |
| `CRON_SECRET`                                                               | Self-issued     | `/api/cron/*` routes (`authorizeCronRequest`), Vercel Cron |
| `SHIFT_SIGNING_SECRET`, `INTERNAL_API_SECRET`, `WEBHOOK_SECRET`             | Self-issued     | Shift handoff signatures, internal API, webhooks           |
| `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY(S)` | Model providers | AI service fallbacks                                       |
| `NOVU_API_KEY`, `VIBEMON_API_KEY`, `BLOB_*`, `VERCEL_DRAIN_SECRET`          | Various         | Notifications, agent sessions, blob storage, log drain     |
| `SENTRY_AUTH_TOKEN`                                                         | Sentry          | Source-map upload during build                             |

## Rotation procedure (per secret)

1. **Re-issue** the credential at the provider with the narrowest scope available.
2. **Update Vercel** Project Settings → Environment Variables (Production, and Preview where used).
   Mark the variable _Encrypted_ unless it is `NEXT_PUBLIC_*`.
3. **Update GitHub Actions** secrets if CI consumes it (`gh secret set NAME --repo Timothy191/Arch-System`).
4. **Redeploy** production (`pnpm deploy:vercel:prod`) so functions pick up the new env.
5. **Verify**: `node tools/scripts/quality-gate-post-deploy.cjs --url=https://plantcorarch.app`,
   then exercise the feature that uses the secret (e.g. run a cron route, load the dashboard).
6. **Revoke** the old credential at the provider.
7. Record the rotation here (date, secret name, operator) without values.

| Date      | Secret | Reason | Operator |
| --------- | ------ | ------ | -------- |
| _pending_ |        |        |          |

## Responding to a secret-scanning alert

1. Open the alert (GitHub → Security → Secret scanning). Treat as compromised even if it looks
   like a test value until proven otherwise.
2. Identify every consumer and rotate per the procedure above.
3. Check blast radius: audit provider logs for use from unexpected IPs/agents during exposure.
4. If the value is in git history, rotate — do not rely on history rewriting alone. Rewriting
   history is a last resort and requires owner approval.
5. Close the alert with a note linking the rotation entry in this file.

Provider scanners that flag private keys in fixtures or deliberately fake values should be fixed by
**removing the fixture from the repo**, not by allowlisting.

## Related

- `docs/operations/platform-access-control.md` — who can read/change production credentials
- `docs/DISASTER_RECOVERY.md` — restore path if a rotation goes wrong
- `docs/operations/status-communication.md` — communicating an exposure incident
