---
name: nextjs-16-app-router
description: Version-matched Next.js 16.5+ App Router workflow for proxy.ts, Cache Components, updateTag vs revalidateTagInRouteHandler, and CSP headers.
---

# Next.js 16 App Router Workflow

1. **Read local version-matched docs first**: Inspect `apps/portal/node_modules/next/dist/docs/` before writing cache, proxy, or Server Function code.
2. **Cache invalidation**:
   - **Server Actions (`'use server'`)**: Use `updateTag(tag)` for read-your-own-writes.
   - **Route Handlers (`app/api/**/route.ts`)**: Never call `updateTag()`; use `revalidateTagInRouteHandler(tag, 'max' | { expire: 0 })` or `revalidateTagsInRouteHandler(...)` from `@/lib/server-cache`.
3. **CSP & `cacheComponents: true`**:
   - Build CSP via `apps/portal/lib/security/csp.js` (`buildCspHeader`) and apply it on `response.headers` in `apps/portal/proxy.ts`.
   - Do **not** use per-request nonces (`'nonce-...'` + `'strict-dynamic'`): Next.js documents nonce CSP as incompatible with Partial Prerendering, and `cacheComponents: true` prerenders shells with a baked nonce that never matches the request header (scripts get blocked). Keep `'unsafe-inline'` in `script-src`.
   - Keep `frame-ancestors 'none'` documented/referenced in `apps/portal/proxy.ts` for Gate 11 (`audit:hooks`).
   - Do not read `headers()` in `app/layout.tsx` just to pass a nonce to `<SpeculationRules />`; render it statically inside `<Suspense fallback={null}>`.
4. **Verify**: Run `pnpm --filter portal test -- --testPathPatterns="lib/security/csp|server/proxy|server-cache"` and `pnpm --filter portal build`.
