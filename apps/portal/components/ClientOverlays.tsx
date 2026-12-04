'use client';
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

import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { recordClientDiagnosticError } from '@/features/remote-support/lib/diagnostics';

// AGENT-TRACE: Client component wrapper for dynamically imported overlays.
// CookieConsent is intentionally NOT ssr:false — it must be server-rendered into the
// initial HTML so it paints at first paint instead of post-hydration. A late-painting
// full-width banner was winning LCP on the login page (4.4s in dev). PWAInstallButton
// stays ssr:false (it is not contentful and must not flash).
const CookieConsent = dynamic(() => import('@repo/ui/CookieConsent').then((m) => m.CookieConsent));

const PWAInstallButton = dynamic(
  () => import('@/components/PWAInstallButton').then((m) => m.PWAInstallButton),
  { ssr: false }
);

// Performance & Speed Index: Defer off-critical-path client overlays
const OfflineBanner = dynamic(
  () => import('@/components/OfflineBanner').then((m) => ({ default: m.OfflineBanner })),
  { ssr: false }
);

const WebVitalsReporter = dynamic(
  () => import('@/components/WebVitalsReporter').then((m) => ({ default: m.WebVitalsReporter })),
  { ssr: false }
);

const ArchCursorWaitIndicator = dynamic(
  () =>
    import('@/components/ArchCursorWaitIndicator').then((m) => ({
      default: m.ArchCursorWaitIndicator,
    })),
  { ssr: false }
);

const RemoteSupportSessionOverlay = dynamic(
  () =>
    import('@/features/remote-support/components/RemoteSupportSessionOverlay').then((m) => ({
      default: m.RemoteSupportSessionOverlay,
    })),
  { ssr: false }
);

export function ClientOverlays() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onError = (event: ErrorEvent) => {
      if (event.message) {
        recordClientDiagnosticError(event.message);
      }
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
      if (reason) {
        recordClientDiagnosticError(reason);
      }
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  return (
    <>
      <ArchCursorWaitIndicator />
      <PWAInstallButton />
      <CookieConsent />
      <OfflineBanner />
      <WebVitalsReporter />
      <RemoteSupportSessionOverlay />
    </>
  );
}
