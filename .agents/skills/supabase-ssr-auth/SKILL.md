---
name: supabase-ssr-auth
description: Enforces @supabase/ssr 0.12+ patterns for Next.js 16 (per-request client, getClaims vs getUser, setAll headers, and redirect header propagation).
---

# Supabase SSR Auth Workflow

1. **Per-request client only**: Never store `createServerClient` at module scope.
2. **Auth verification**:
   - Default to `supabase.auth.getClaims()` in `proxy.ts` / RSCs (local JWKS verification).
   - Use `supabase.auth.getUser()` only when server-side revocation checks or fresh user metadata are required.
   - Never use `getSession()` for server authorization.
3. **Propagate `setAll(cookiesToSet, headers)`**:
   - Apply the 2nd `headers` argument (`Cache-Control`, `Expires`, `Pragma`) onto `supabaseResponse.headers` in `packages/supabase/src/{middleware,proxy}.ts`.
   - Copy `['cache-control', 'expires', 'pragma']` onto redirect `NextResponse`s in `apps/portal/server/proxy.ts` (`copyCookies`).
4. **Verify**: Run `pnpm --filter @repo/supabase test` and `pnpm --filter portal test -- --testPathPatterns="server/proxy"`.
