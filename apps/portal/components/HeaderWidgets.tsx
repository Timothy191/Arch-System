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

import { ArchSeparator } from '@repo/ui/Separator';
import dynamic from 'next/dynamic';

function WidgetFallback({ width = 'w-[58px]' }: { readonly width?: string }) {
  return (
    <span className={`inline-block ${width} h-4 rounded-full bg-black/5`} aria-hidden="true" />
  );
}

// AGENT-TRACE: Pass loading placeholders directly to next/dynamic so ssr:false
// reserves exact width during SSR and hydration (eliminates taskbar-unified-pill CLS).
const SystemClock = dynamic(
  () => import('@/components/clock/SystemClock').then((m) => ({ default: m.SystemClock })),
  { ssr: false, loading: () => <WidgetFallback width="w-[58px]" /> }
);

const ServicesDropdown = dynamic(
  () => import('@/components/nav/ServicesDropdown').then((m) => ({ default: m.ServicesDropdown })),
  { ssr: false, loading: () => <WidgetFallback width="w-5" /> }
);

/**
 * HeaderWidgets
 *
 * Groups the system clock and services dropdown into a single
 * lazy-loaded chunk for the top taskbar header. Support / Feedback is now
 * cleanly merged into SystemTrayPill.
 */
export function HeaderWidgets() {
  return (
    <>
      <ArchSeparator variant="pipe" testId="system-tray-gold-separator" />

      <SystemClock embedded />

      <ArchSeparator variant="pipe" testId="system-tray-gold-separator" />

      <ServicesDropdown embedded />
    </>
  );
}
