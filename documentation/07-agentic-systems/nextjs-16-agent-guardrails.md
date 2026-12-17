# Next.js 16 & Supabase SSR Agent Guardrails

**Companion to:** `AGENTS.md` (`## Gotchas`)  
**Last Verified:** 2026-12-15 (Next.js `16.5.1`, `@supabase/ssr` `0.12.7`)

## 1. Version-Matched Local Documentation

- Read `apps/portal/node_modules/next/dist/docs/` (`cacheTag`, `revalidateTag`, `updateTag`, `cacheLife`, `proxy.ts`, CSP) before implementing cache, proxy, or Server Function changes.

## 2. Route Handler vs. Server Action Cache Invalidation

- `updateTag(tag)` is **Server Actions only** and throws when invoked from Route Handlers (`app/api/**/route.ts`).
- Route Handlers must use `revalidateTagInRouteHandler(tag, 'max' | { expire: 0 })` or `revalidateTagsInRouteHandler(tags, { expire: 0 })` from `@/lib/server-cache`.

## 3. `@supabase/ssr` Cache-Control Header Propagation

- `setAll(cookiesToSet, headers)` in `packages/supabase/src/{middleware,proxy}.ts` must apply both cookies and `Cache-Control` / `Expires` / `Pragma` headers onto `supabaseResponse.headers`.
- Redirect helpers in `apps/portal/server/proxy.ts` (`copyCookies`) must propagate those auth cache headers onto redirect responses so CDNs/proxies never cache `Set-Cookie` responses.

## 4. CSP with `cacheComponents: true`

- Next.js documents nonce-based CSP (`'nonce-...'` + `'strict-dynamic'`) as **incompatible with Partial Prerendering**. With `cacheComponents: true`, prerendered shells bake a nonce generated at render time while `proxy.ts` emits a fresh header nonce per request, so every script tag mismatches the policy and gets blocked (blank white screen).
- `apps/portal/lib/security/csp.js` therefore keeps `'unsafe-inline'` in `script-src` and must not emit a nonce or `'strict-dynamic'`. Do not set `Content-Security-Policy` or `x-nonce` on `request.headers` for nonce extraction.
