---
name: nextjs-16-app-router
description: Version-matched Next.js 16.5+ App Router workflow for proxy.ts, Cache Components, updateTag vs revalidateTagInRouteHandler, and per-request nonce CSP.
---

# Next.js 16 App Router Workflow

1. **Read local version-matched docs first**: Inspect `apps/portal/node_modules/next/dist/docs/` before writing cache, proxy, or Server Function code.
2. **Cache invalidation**:
   - **Server Actions (`'use server'`)**: Use `updateTag(tag)` for read-your-own-writes.
   - **Route Handlers (`app/api/**/route.ts`)**: Never call `updateTag()`; use `revalidateTagInRouteHandler(tag, 'max' | { expire: 0 })` or `revalidateTagsInRouteHandler(...)` from `@/lib/server-cache`.
3. **Nonce CSP & `cacheComponents: true`**:
   - Build CSP via `apps/portal/lib/security/csp.js` (`buildCspHeader`, no `'unsafe-inline'` in `script-src`).
   - Set `Content-Security-Policy` on **both** `request.headers` (for Next.js 16 SSR nonce extraction) and `response.headers` in `apps/portal/proxy.ts`.
   - Keep `frame-ancestors 'none'` documented/referenced in `apps/portal/proxy.ts` for Gate 11 (`audit:hooks`).
   - Wrap any `headers()` reader in `app/layout.tsx` (e.g., `<NonceSpeculationRules />`) inside `<Suspense fallback={null}>`.
4. **Verify**: Run `pnpm --filter portal test -- --testPathPatterns="lib/security/csp|server/proxy|server-cache"` and `pnpm --filter portal build`.
