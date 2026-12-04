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

import '@repo/ui/globals.css';
import '@/styles/print-report.css';
import { ArchThemeProvider } from '@repo/theme/react';
import { AnimationProvider } from '@repo/ui';
import { EveLogo } from '@repo/ui/EveLogo';
import { OwnershipNotice } from '@repo/ui/OwnershipNotice';
import { Toaster } from '@repo/ui/Toaster';
import { SpeedInsights } from '@vercel/speed-insights/next';
import type { Metadata, Viewport } from 'next';
import dynamic from 'next/dynamic';
import { IBM_Plex_Sans, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import { Suspense } from 'react';
import { SkipLinks } from '@/components/accessibility/SkipLinks';
import { ClientOverlays } from '@/components/ClientOverlays';
import { MenuIdentity, MenuIdentitySkeleton } from '@/components/nav/MenuIdentity';
import { PortalRuntimeSettingsBanner } from '@/components/PortalRuntimeSettingsBanner';
import { RouteAnnouncer } from '@/components/RouteAnnouncer';
import { SpeculationRules } from '@/components/SpeculationRules';
import { SystemTrayPill } from '@/components/system/SystemTray';
import { DepartmentReviews } from '@/features/hub';
import ClientProviders from './ClientProviders';

const HeaderWidgets = dynamic(
  () =>
    import('@/components/HeaderWidgets').then((m) => ({
      default: m.HeaderWidgets,
    })),
  {
    loading: () => (
      <div className="flex items-center gap-1.5" aria-hidden="true">
        <span className="select-none font-bold font-mono text-[11px] text-accent-gold leading-none">
          |
        </span>
        <span className="inline-block h-4 w-[58px] rounded-full bg-black/5" />
        <span className="select-none font-bold font-mono text-[11px] text-accent-gold leading-none">
          |
        </span>
        <span className="inline-block h-4 w-5 rounded-full bg-black/5" />
      </div>
    ),
  }
);

const CommandBar = dynamic(() =>
  import('@/components/CommandBar').then((m) => ({ default: m.CommandBar }))
);

// AGENT-TRACE: MacMenuBar deferred via next/dynamic to remove framer-motion
// from the shared layout chunk. Without this, framer-motion lands in every
// page's bundle (including error.tsx, global-error.tsx) because MacMenuBar
// is synchronously imported in a Server Component layout boundary.
const MacMenuBar = dynamic(
  () => import('@repo/ui/MacMenuBar').then((m) => ({ default: m.MacMenuBar })),
  {
    ssr: true,
  }
);

import { RouteBackground } from '@/components/RouteBackground';
import { SplitWindowLayout } from '@/components/system/SplitWindowLayout';

// Font strategy (measured, latin woff2, self-hosted + immutable-cached by next/font):
//   --font-sans    IBM Plex Sans  ~40 KB  body/UI
//   --font-display Space Grotesk  ~22 KB  headings + `.font-anurati`
//   --font-mono    JetBrains Mono ~31 KB  telemetry/tables (below the fold)
// All three stay `preload: false`: next/font also injects these preloads into the
// RSC prefetch `Link` header, which Chrome reports as unused preloads on client
// navigations (fixed in 79333bf7). Fonts are discovered from the CSS chunk instead.
// A fourth family (Inter) used to be loaded here, but no CSS rule ever referenced
// `--font-inter`, so it only added @font-face rules to the render-blocking CSS.
const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  preload: false,
  adjustFontFallback: true,
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  weight: ['400', '500'],
  display: 'swap',
  preload: false,
  adjustFontFallback: true,
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-display',
  weight: 'variable',
  display: 'swap',
  preload: false,
  adjustFontFallback: true,
});

import { APP_VERSION } from '@/lib/version';

const SITE_NAME = 'Arch-Systems';
const SITE_TITLE = 'Arch-Systems | Arch OS';
const SITE_DESCRIPTION = 'Multi-departmental industrial operations portal';
const LOCAL_SITE_ORIGIN = 'http://localhost:3000';

/**
 * Resolves the canonical origin used to absolutize metadata URLs (Open Graph images,
 * canonical links). `metadataBase` must be an absolute URL, so the local dev origin is
 * the safe final fallback rather than an undefined value.
 */
function resolveSiteOrigin(): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL;
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return LOCAL_SITE_ORIGIN;
}

export const metadata: Metadata = {
  metadataBase: new URL(resolveSiteOrigin()),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/logo.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  // `./` resolves against the current route pathname, so every page emits a
  // self-referencing canonical on the canonical origin (metadataBase).
  alternates: {
    canonical: './',
  },
  // AGENT-TRACE: This is an authenticated industrial operations portal (SCADA telemetry,
  // employee records, shift closeout). Nothing here belongs in a search index. Enforced in
  // three places: this directive, `app/robots.ts`, and the `X-Robots-Tag` response header in
  // next.config.mjs (which also covers static assets that never hit a React render).
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
  },
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    locale: 'en_GB',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: '/',
  },
  // `app/opengraph-image.tsx` supplies the 1200x630 card to both Open Graph and
  // Twitter via Next's file-convention fallback, so no manual image list is needed.
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Arch Portal',
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: '#f3f4f6',
  colorScheme: 'light',
  viewportFit: 'cover',
};

import { ServiceWorkerRegister } from './ServiceWorkerRegister';
export default function RootLayout({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${ibmPlexSans.variable} ${jetbrainsMono.variable} ${spaceGrotesk.variable} bg-[#f3f4f6]`}
    >
      <head suppressHydrationWarning>
        <meta charSet="UTF-8" />
        <link
          rel="preconnect"
          href={process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://*.supabase.co'}
        />
        <link
          rel="preconnect"
          href={process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://*.supabase.co'}
          crossOrigin="anonymous"
        />
        <link
          rel="dns-prefetch"
          href={process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://*.supabase.co'}
        />
        <SpeculationRules />
      </head>
      <body
        suppressHydrationWarning
        className={`${ibmPlexSans.variable} ${jetbrainsMono.variable} ${spaceGrotesk.variable} relative min-h-dvh overflow-x-hidden bg-transparent font-sans text-[var(--text-heading)] antialiased selection:bg-[var(--accent-blue)]/30 selection:text-[var(--accent-blue)]`}
      >
        {/* Skip navigation links for keyboard users (WCAG 2.4.1) */}
        <SkipLinks />

        {/* Announce SPA route changes to screen readers (WCAG 4.1.3) */}
        <RouteAnnouncer />

        <ArchThemeProvider>
          <ClientProviders>
            <AnimationProvider>
              {/* Global ambient background wallpaper */}
              <RouteBackground />

              {/* Global Navigation Header with proper landmark (WCAG 1.3.1) */}
              <header aria-label="Global navigation">
                <MacMenuBar
                  userSlot={
                    <Suspense fallback={<MenuIdentitySkeleton />}>
                      <MenuIdentity />
                    </Suspense>
                  }
                  rightSlot={
                    <nav id="navigation" aria-label="Main menu">
                      <div
                        data-testid="taskbar-unified-pill"
                        className="gold-steel-border gold-steel-border-slim flex h-8 items-center gap-2 rounded-full border border-accent-gold/45 bg-[var(--material-ultra-thin)] px-3 shadow-diffusion-sm backdrop-blur-md transition-colors"
                      >
                        <SystemTrayPill embedded />
                        <HeaderWidgets />
                      </div>
                    </nav>
                  }
                />
              </header>

              {/* Content wrapper with main landmark (WCAG 1.3.1) */}
              <div className="relative mx-auto max-w-[1920px] shadow-window">
                <main id="main-content" aria-label="Main content" className="relative pt-16 pb-24">
                  <Suspense fallback={null}>
                    <PortalRuntimeSettingsBanner />
                  </Suspense>
                  <SplitWindowLayout>{children}</SplitWindowLayout>
                </main>

                {/*
                  In-flow ownership declaration (EULA §8): reproduced in full on every
                  page and not removable or dismissible through standard interactions.
                */}
                <section
                  aria-label="Ownership declaration"
                  className="mx-3 mb-6 rounded-2xl border border-black/[0.08] bg-white/70 px-6 py-4 shadow-card backdrop-blur-xl"
                >
                  <OwnershipNotice variant="page" />
                </section>

                {/* Global footer landmark (WCAG 1.3.1) — clean enterprise status bar */}
                <footer
                  role="contentinfo"
                  aria-label="Site footer"
                  className="liquid-glass-light gold-steel-border gold-steel-border-slim fixed inset-x-3 bottom-2 z-navigation flex h-9 items-center rounded-full border border-white/25 bg-[var(--material-ultra-thin)] px-3.5 text-[10px] text-[var(--text-muted)] shadow-diffusion-sm backdrop-blur-md"
                >
                  <div className="flex w-full items-center justify-between gap-3">
                    <div className="inline-flex shrink-0 items-center gap-2">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-green"
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[10px] text-[var(--text-heading)] tracking-wider">
                        Arch OS
                      </span>
                      <span className="rounded-md border border-arch-accent-blue/25 bg-arch-accent-blue/10 px-1.5 py-px font-mono font-semibold text-[9px] text-arch-accent-blue tabular-nums">
                        v{APP_VERSION}
                      </span>
                      <span className="hidden items-center gap-1.5 border-black/10 border-l pl-2 font-mono text-[9.5px] text-[var(--text-secondary)] tabular-nums sm:inline-flex">
                        99.95% SLA · 9 Modules
                      </span>
                    </div>

                    <span
                      className="hidden items-center gap-1 font-mono text-[9.5px] text-[var(--text-secondary)] sm:inline-flex"
                      data-testid="global-ownership-notice"
                    >
                      Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
                    </span>
                    <div className="min-w-0 flex-1 overflow-hidden">
                      <DepartmentReviews />
                    </div>

                    <div className="inline-flex shrink-0 items-center gap-2">
                      <span className="hidden items-center gap-1 border-black/10 border-r pr-2 font-mono font-semibold text-[9.5px] text-accent-green md:inline-flex">
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-accent-green"
                          aria-hidden="true"
                        />
                        Sync Active
                      </span>
                      <EveLogo className="h-2.5 w-auto text-accent-gold" />
                      <span className="font-medium font-mono text-[9.5px] text-[var(--text-secondary)]">
                        eve
                      </span>
                    </div>
                  </div>
                </footer>
              </div>

              <CommandBar />
              <ClientOverlays />
              <SpeedInsights />
              <Toaster />
            </AnimationProvider>
          </ClientProviders>
        </ArchThemeProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
