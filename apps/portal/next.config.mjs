// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

/* cspell:ignore agentsroom */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import withBundleAnalyzer from '@next/bundle-analyzer';
import { withSentryConfig } from '@sentry/nextjs';
import { withWorkflow } from 'workflow/next';

const require = createRequire(import.meta.url);
const { version: PORTAL_VERSION } = require('./package.json');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Root includes both Arch-System and Arch-Base so Turbopack allows cross-repo symlinked packages
const workspaceRoot = path.resolve(__dirname, '../..');

const isProduction = process.env.NODE_ENV === 'production';
const isCI = process.env.CI === 'true';
// next build always sets NODE_ENV=production, so we use CI to distinguish local builds
const enableHeavyPlugins = isCI || process.env.ENABLE_HEAVY_PLUGINS === 'true';

// Paths that must never land in function traces: .vercelignore strips them from
// uploads, and the prebuilt uploader fails with ENOENT on traced-but-ignored
// files. Each entry is also applied at the repo root (see the config below).
const traceExcludes = [
  // Local agent, tooling, and CI artifact state
  '**/.agents/**',
  '**/.agentsroom/**',
  '**/.antigravity/**',
  '**/.cline/**',
  '**/.codebase-memory/**',
  '**/.composer/**',
  '**/.devcontainer/**',
  '**/.handoff/**',
  '**/.jules/**',
  '**/.kilo/**',
  '**/.qoder/**',
  '**/.husky/**',
  '**/.turbo/**',
  '**/.venv/**',
  '**/.cargo/**',
  '**/.vibemon/**',
  '**/.vscode/**',
  '**/.changeset/**',
  '**/.memory_base/**',
  '**/graphify-out/**',
  '**/.gemini/**',
  '**/.palabre/**',
  '**/.swarm/**',
  '**/.remember/**',
  '**/.claude/**',
  '**/.cursor/**',
  '**/.omg/**',
  '**/.kiro/**',
  '**/.junie/**',
  '**/.ori/**',
  '**/.ci-local/**',
  // Agent instruction files
  '**/AGENTS.md',
  '**/CLAUDE.md',
  '**/GEMINI.md',
  '**/.claude.local.md',
  '**/.cursorrules',
  '**/REVIEW.md',
  '**/AGENT_TRACER.md',
  '**/*AGENT_TRACER.md',
  '**/.mcp.json*',
  // Non-production trees
  '**/docs/**',
  '**/documentation/**',
  '**/tests/**',
  '**/e2e/**',
  '**/k6/**',
  '**/playwright-report/**',
  '**/coverage/**',
  '**/tools/**',
  '**/scripts/**',
  '**/.github/**',
  // Tests, stories, and env files never belong in a function bundle
  '**/*.test.ts',
  '**/*.test.tsx',
  '**/*.test.mts',
  '**/*.spec.ts',
  '**/*.spec.tsx',
  '**/*.stories.tsx',
  '**/.env*',
];

// Build-time environment validation (Rule P8 / Quality gates)
if (isProduction && !process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.IGNORE_ENV_VALIDATION) {
  console.warn('⚠️  WARNING: NEXT_PUBLIC_SUPABASE_URL is not set at build time.');
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactCompiler: true,
  // AGENT-TRACE: Next.js 16 Cache Components enabled for 'use cache' directives and granular component prerendering
  cacheComponents: true,
  partialPrefetching: true,
  // AGENT-TRACE: Turbopack is used for both dev (`next dev --turbopack`) and production builds
  // (`next build`). Webpack (`next build --webpack`) produces better chunk deduplication (0 vs
  // 3×576 KB duplicates), but fails because `inngest` uses `node:async_hooks` which Webpack 5
  // can't handle. Until Turbopack improves deduplication or inngest is excluded from the client
  outputFileTracingRoot: workspaceRoot,
  // Next resolves these patterns against the portal app dir and joins them with
  // path.join, so a repo-root path like /repo/.ci-local only matches when the
  // pattern is prefixed with ../../ — plain `**/.ci-local/**` silently misses.
  outputFileTracingExcludes: {
    '*': [...new Set(traceExcludes.flatMap((pattern) => [pattern, `../../${pattern}`]))],
  },
  turbopack: {
    root: workspaceRoot,
  },
  // AGENT-TRACE: On Vercel, omit standalone output so Next.js uses native Vercel lambda tracing.
  // In Docker/self-hosted environments, produce standalone output.
  output: process.env.VERCEL ? undefined : 'standalone',
  // Keep buildId deterministic across Next.js 16 / withWorkflow config evaluations
  generateBuildId: async () =>
    process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || PORTAL_VERSION,
  env: {
    PORTAL_VERSION,
    NEXT_PUBLIC_PORTAL_VERSION: PORTAL_VERSION,
  },
  async redirects() {
    return [
      {
        source: '/',
        destination: '/hub',
        permanent: false,
      },
      {
        source: '/drilling/machine-telemetry',
        destination: '/drilling/drilling-operations',
        permanent: false,
      },
    ];
  },
  typescript: {
    // !! DANGER !!
    // Only allow skipping type checks in local development!
    // Never skip type checking in CI.
    ignoreBuildErrors: process.env.SKIP_TYPE_CHECK === 'true' && process.env.CI !== 'true',
  },
  transpilePackages: [
    '@repo/ui',
    '@repo/supabase',
    '@repo/utils',
    '@repo/redis',
    '@repo/theme',
    '@repo/rate-limiter',
    '@repo/logger',
    '@repo/contract',
    '@repo/errors',
    '@repo/agents',
    '@repo/intelligence',
    '@repo/auth/ui',
    '@repo/auth/data-access',
    '@repo/auth/utils',
    '@repo/shared/data-access',
    '@repo/shared/utils',
    '@repo/shared/hooks',
    '@repo/departments/ui',
    '@repo/departments/data-access',
    '@repo/hub/ui',
  ],
  images: {
    // DECISION (measured 2026-11): image optimization stays OFF at the Vercel layer.
    // `unoptimized: true` short-circuits `generateImgAttrs` in next/dist/shared/lib/get-img-props.js
    // (line ~242), so nothing is resized, no AVIF/WebP variant is produced, and `sizes`/`formats`
    // below have no runtime effect. Consequence, measured on disk: hub department cards request
    // a 155-278 KB JPEG into a ~380 px banner (public/images/departments is 2.0 MB of JPEG).
    // Flip this only together with a custom `loader` (Cloudinary is already allowlisted) — otherwise
    // Vercel transformation billing resumes on every unique width. The alternative, cheaper path is
    // pre-generating AVIF/WebP derivatives with sharp (already in the lockfile) at build time.
    unoptimized: true,
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 14400,
    qualities: [75],
    dangerouslyAllowSVG: true,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    // Allowlist for the local asset roots that next/image may touch. Inert while
    // `unoptimized: true`, but prevents arbitrary-path optimization (and the 400s that
    // follow) the moment a loader is wired up.
    localPatterns: [
      { pathname: '/images/**', search: '' },
      { pathname: '/background/**', search: '' },
      { pathname: '/error-pages/**', search: '' },
      { pathname: '/icons/**', search: '' },
      { pathname: '/logo.svg', search: '' },
      { pathname: '/whatsapp-logo.jpeg', search: '' },
    ],
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: '*.supabase.in' },
      { protocol: 'https', hostname: 'res.cloudinary.com' },
      { protocol: 'https', hostname: '*.whatsapp.net' },
      { protocol: 'https', hostname: '*.whatsapp.com' },
    ],
  },
  compiler: {
    // AGENT-TRACE: In production, strip console.warn and console.info to reduce bundle size
    // and prevent sensitive data leakage. Keep console.error for Sentry error capture.
    removeConsole: isProduction && {
      exclude: ['error'],
    },
  },
  reactStrictMode: true,
  webpack: (config, { isServer, dev }) => {
    if (!isServer) {
      config.performance = {
        hints: dev ? false : 'warning',
        maxAssetSize: 1024000, // 1 MB
        maxEntrypointSize: 2048000, // 2 MB
        assetFilter: (assetFilename) =>
          !assetFilename.includes('exceljs') &&
          (assetFilename.endsWith('.js') || assetFilename.endsWith('.css')),
      };
    }
    return config;
  },
  // AGENT-TRACE: Next.js 16 Cache Components custom cacheLife profiles (moved out of experimental)
  // Kept in strict sync with apps/portal/lib/server-cache.ts cacheProfiles (the canonical SSoT).
  cacheLife: {
    telemetry: {
      stale: 10,
      revalidate: 10,
      expire: 60,
    },
    departments: {
      stale: 300,
      revalidate: 3600,
      expire: 86400,
    },
    reports: {
      stale: 60,
      revalidate: 300,
      expire: 3600,
    },
    max: {
      stale: 300,
      revalidate: 3600,
      expire: 86400,
    },
    hours: {
      stale: 60,
      revalidate: 3600,
      expire: 86400,
    },
    minutes: {
      stale: 10,
      revalidate: 60,
      expire: 300,
    },
    realtime: {
      stale: 5,
      revalidate: 15,
      expire: 60,
    },
    default: {
      stale: 5,
      revalidate: 15,
      expire: 30,
    },
  },
  logging: {
    fetches: {
      fullUrl: !isProduction,
      hmrRefreshes: !isProduction,
    },
    browserToTerminal: 'warn',
  },
  serverExternalPackages: [
    '@babel/core',
    '@babel/traverse',
    'p-limit',
    'pg',
    'pino',
    'pino-pretty',
  ],
  experimental: {
    agentUpgrade: 'security',
    // AGENT-TRACE: Next.js 16 persistent Turbopack file-system cache for ~400% faster warm dev startups & builds
    turbopackFileSystemCacheForDev: true,
    turbopackFileSystemCacheForBuild: true,
    // AGENT-TRACE: Native Rust React Compiler inside Turbopack (avoids Babel/JS bridge overhead)
    turbopackRustReactCompiler: true,
    // AGENT-TRACE: React 19 Taint APIs enabled to prevent sensitive database objects/tokens crossing RSC boundary
    taint: true,
    // AGENT-TRACE: Client Router Cache staleTimes under cacheComponents: true to prevent redundant RSC re-fetches on tab navigation
    staleTimes: {
      dynamic: 30,
      static: 300,
    },
    // AGENT-TRACE: optimizePackageImports tree-shakes large icon, UI, and animation modules at compile time
    optimizePackageImports: [
      'lucide-react',
      'framer-motion',
      '@tremor/react',
      '@xyflow/react',
      'clsx',
      'tailwind-merge',
      'date-fns',
      'recharts',
      'sonner',
      '@radix-ui/react-tabs',
      '@radix-ui/react-dialog',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-select',
      '@radix-ui/react-tooltip',
      '@radix-ui/react-popover',
      '@radix-ui/react-avatar',
      '@radix-ui/react-checkbox',
      '@radix-ui/react-label',
      '@radix-ui/react-progress',
      '@radix-ui/react-scroll-area',
      '@radix-ui/react-separator',
      '@radix-ui/react-slot',
      '@radix-ui/react-switch',
      '@repo/ui',
      '@repo/theme',
      '@repo/contract',
      '@repo/utils',
      '@repo/departments/ui',
      '@repo/departments/data-access',
      '@repo/hub/ui',
      '@repo/shared/hooks',
      '@univerjs/presets',
      '@univerjs/preset-sheets-core',
    ],
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            // AGENT-TRACE: Belt-and-braces crawl refusal. The `robots` metadata directive and
            // `app/robots.ts` only cover rendered routes and the robots probe; this header also
            // covers static assets, API responses, and error pages served without a React render.
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow, noarchive, nosnippet',
          },
          {
            key: 'Permissions-Policy',
            value:
              'camera=(), microphone=(), geolocation=(), display-capture=(self), clipboard-write=(self), clipboard-read=(self)',
          },
          ...(isProduction
            ? [
                {
                  key: 'Content-Security-Policy',
                  value:
                    "default-src 'self'; script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.supabase.co https://*.supabase.in https://*.whatsapp.net https://*.whatsapp.com https://res.cloudinary.com; media-src 'self' data: blob: https://*.supabase.co https://*.supabase.in https://res.cloudinary.com; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.supabase.in wss://*.supabase.in https://us.cloud.langfuse.com https://*.r2.cloudflarestorage.com https://*.grafana.net https://api.open-meteo.com https://arch-system-nest-proxy.vercel.app wss://arch-system-nest-proxy.vercel.app https://plantcor-redis-serverless.vercel.app https://n8n-vercel-alpha.vercel.app https://va.vercel-scripts.com https://web.whatsapp.com https://*.whatsapp.com wss://*.whatsapp.com wss://*.web.whatsapp.com; frame-src 'self' https://*.supabase.co https://challenges.cloudflare.com https://*.grafana.net https://arch-system-nest-proxy.vercel.app https://n8n-vercel-alpha.vercel.app https://web.whatsapp.com https://*.whatsapp.com https://calendar.google.com https://docs.google.com https://drive.google.com; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self';",
                },
              ]
            : [
                {
                  key: 'Content-Security-Policy-Report-Only',
                  value:
                    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://va.vercel-scripts.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.supabase.co https://*.supabase.in https://*.whatsapp.net https://*.whatsapp.com https://res.cloudinary.com; media-src 'self' data: blob: https://*.supabase.co https://*.supabase.in https://res.cloudinary.com; connect-src 'self' http://localhost:* ws://localhost:* http://127.0.0.1:* ws://127.0.0.1:* https://*.supabase.co wss://*.supabase.co https://*.supabase.in wss://*.supabase.in https://us.cloud.langfuse.com https://*.r2.cloudflarestorage.com https://*.grafana.net https://api.open-meteo.com https://arch-system-nest-proxy.vercel.app wss://arch-system-nest-proxy.vercel.app https://plantcor-redis-serverless.vercel.app https://n8n-vercel-alpha.vercel.app https://va.vercel-scripts.com https://web.whatsapp.com https://*.whatsapp.com wss://*.whatsapp.com wss://*.web.whatsapp.com; frame-src 'self' http://localhost:* http://127.0.0.1:* https://*.ngrok-free.app https://*.supabase.co https://challenges.cloudflare.com https://*.grafana.net https://arch-system-nest-proxy.vercel.app https://n8n-vercel-alpha.vercel.app https://web.whatsapp.com https://*.whatsapp.com https://calendar.google.com https://docs.google.com https://drive.google.com; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; report-uri /api/csp-violations;",
                },
              ]),
        ],
      },
      // GAP-5: cache directives so upstream CDNs can absorb static and health
      // traffic. Per-user and per-session routes explicitly opt out.
      ...(isProduction
        ? [
            {
              source: '/manifest.webmanifest',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400',
                },
              ],
            },
            {
              source: '/manifest.json',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400',
                },
              ],
            },
            {
              source: '/images/:path*',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
                },
              ],
            },
            {
              source: '/background/:path*',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
                },
              ],
            },
            {
              source: '/video/:path*',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
                },
              ],
            },
            {
              source: '/icons/:path*',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
                },
              ],
            },
            {
              source: '/sw.js',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'public, max-age=0, must-revalidate',
                },
              ],
            },
            {
              source: '/workbox-:hash.js',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'public, max-age=0, must-revalidate',
                },
              ],
            },
            {
              source: '/login',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'no-store, no-cache, must-revalidate, max-age=0',
                },
                {
                  key: 'Cross-Origin-Opener-Policy',
                  value: 'same-origin',
                },
                {
                  key: 'Cross-Origin-Resource-Policy',
                  value: 'same-origin',
                },
              ],
            },
            {
              source: '/api/health',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'no-store, no-cache, must-revalidate, max-age=0',
                },
              ],
            },
            {
              source: '/api/health/:path*',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'no-store, no-cache, must-revalidate, max-age=0',
                },
              ],
            },
            {
              source: '/api/version',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'no-store, no-cache, must-revalidate, max-age=0',
                },
              ],
            },
            {
              source: '/api/auth/:path*',
              headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
            },
            {
              source: '/api/ai/:path*',
              headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
            },
            {
              source: '/error-pages/:path*',
              headers: [
                {
                  key: 'Cache-Control',
                  value: 'public, max-age=31536000, immutable',
                },
              ],
            },
          ]
        : []),
    ];
  },
};

// AGENT-TRACE: PWA configuration disabled in favor of manual service worker
// Next.js 16 + Turbopack doesn't support PWA plugins (next-pwa/Serwist)
// Manual service worker at public/sw.js handles caching instead
// Keeping PWA plugin disabled but available for future migration
const pwaConfig = nextConfig;

const analyzedConfig = withBundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
})(pwaConfig);

const workflowConfig = withWorkflow(analyzedConfig);

// Skip Sentry source-map upload in local builds — saves ~10-15s per clean build
export default enableHeavyPlugins
  ? withSentryConfig(workflowConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      silent: !isCI,
      dryRun: !isCI,
      widenClientFileUpload: isCI,
      tunnelRoute: '/api/sentry-proxy',
      hideSourceMaps: true,
    })
  : workflowConfig;
