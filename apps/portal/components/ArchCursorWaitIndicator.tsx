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

import { ArchLogoBadge } from '@repo/ui/Logo';
import { useIsFetching, useIsMutating } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

// PERF: `[role="progressbar"]` was removed — static KPI progress bars kept the
// indicator permanently "busy" on dashboards.
const WAIT_SELECTOR = [
  '[aria-busy="true"]',
  '[data-loading="true"]',
  '[data-state="loading"]',
  '.cursor-wait',
  '.cursor-progress',
  'button:disabled .animate-spin',
].join(', ');

/** Delay before re-scanning the document after a click (lets busy states mount). */
const POST_CLICK_SCAN_DELAY_MS = 60;

/**
 * Renders a bouncing animated Google Antigravity Logo next to the user's
 * Gold Arch cursor whenever a loading state, route transition, query/mutation,
 * or operator-wait process is active.
 */
export function ArchCursorWaitIndicator() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname();
  const isFetching = useIsFetching();
  const isMutating = useIsMutating();

  const [isPointerVisible, setIsPointerVisible] = useState(false);
  const [isRoutePending, setIsRoutePending] = useState(false);
  const [isDomBusy, setIsDomBusy] = useState(false);

  // Clear route-pending state as soon as pathname updates
  useEffect(() => {
    if (!pathname) return;
    setIsRoutePending(false);
  }, [pathname]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let routeTimer: ReturnType<typeof setTimeout> | null = null;
    let scanTimer: ReturnType<typeof setTimeout> | null = null;
    // Result of the last full-document scan. Full scans are expensive on large
    // DOMs, so they run on discrete events only — never on mousemove.
    let isRootBusy = false;

    const clearRouteTimer = () => {
      if (routeTimer !== null) {
        clearTimeout(routeTimer);
        routeTimer = null;
      }
    };

    const startTimedWait = (durationMs = 1400) => {
      setIsRoutePending(true);
      clearRouteTimer();
      routeTimer = setTimeout(() => {
        setIsRoutePending(false);
      }, durationMs);
    };

    const scanDocument = () => {
      isRootBusy =
        document.readyState !== 'complete' ||
        document.documentElement.dataset.cursorWait === 'true' ||
        document.querySelector(WAIT_SELECTOR) !== null;
      setIsDomBusy(isRootBusy);
    };

    const scheduleScan = () => {
      if (scanTimer !== null) clearTimeout(scanTimer);
      scanTimer = setTimeout(() => {
        scanTimer = null;
        scanDocument();
      }, POST_CLICK_SCAN_DELAY_MS);
    };

    const handleMouseMove = (e: MouseEvent) => {
      const node = containerRef.current;
      if (node && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
        node.style.transform = `translate3d(${e.clientX + 20}px, ${e.clientY + 6}px, 0)`;
      }
      setIsPointerVisible(true);
      // Cheap ancestor walk only (O(depth)), not a full-document query.
      const target = e.target;
      const isTargetBusy = target instanceof Element && target.closest(WAIT_SELECTOR) !== null;
      setIsDomBusy(isRootBusy || isTargetBusy);
    };

    const handleMouseLeave = () => {
      setIsPointerVisible(false);
    };

    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      scheduleScan();

      const anchor = target.closest('a[href]');
      if (anchor instanceof HTMLAnchorElement) {
        const href = anchor.getAttribute('href');
        if (
          href?.startsWith('/') &&
          !href.startsWith('//') &&
          anchor.target !== '_blank' &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.shiftKey &&
          !e.altKey
        ) {
          startTimedWait(1600);
          return;
        }
      }

      const submitBtn = target.closest('button[type="submit"], input[type="submit"]');
      if (submitBtn) {
        startTimedWait(1400);
      }
    };

    const handleFormSubmit = () => {
      startTimedWait(1600);
      scheduleScan();
    };

    const handleCustomWait = (e: Event) => {
      const custom = e as CustomEvent<{ active?: boolean; durationMs?: number }>;
      if (custom.detail?.active === false) {
        clearRouteTimer();
        isRootBusy = false;
        setIsRoutePending(false);
        setIsDomBusy(false);
      } else {
        startTimedWait(custom.detail?.durationMs ?? 1500);
      }
    };

    const handleReadyStateChange = () => {
      scanDocument();
    };

    scanDocument();

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('mouseleave', handleMouseLeave, { passive: true });
    document.addEventListener('click', handleDocumentClick, { passive: true });
    document.addEventListener('submit', handleFormSubmit, { passive: true });
    window.addEventListener('arch:cursor-wait', handleCustomWait);
    document.addEventListener('readystatechange', handleReadyStateChange);

    return () => {
      clearRouteTimer();
      if (scanTimer !== null) clearTimeout(scanTimer);
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
      document.removeEventListener('click', handleDocumentClick);
      document.removeEventListener('submit', handleFormSubmit);
      window.removeEventListener('arch:cursor-wait', handleCustomWait);
      document.removeEventListener('readystatechange', handleReadyStateChange);
    };
  }, []);

  const isWaiting = isFetching > 0 || isMutating > 0 || isRoutePending || isDomBusy;
  const shouldShow = isPointerVisible && isWaiting;

  return (
    <div
      ref={containerRef}
      data-testid="arch-cursor-wait-indicator"
      data-active={shouldShow ? 'true' : 'false'}
      aria-hidden="true"
      className={`pointer-events-none fixed top-0 left-0 z-[var(--z-priority)] select-none transition-opacity duration-150 ${
        shouldShow ? 'opacity-100' : 'opacity-0'
      }`}
      style={{ transform: 'translate3d(-100px, -100px, 0)' }}
    >
      <div className="flex animate-bounce flex-col items-center">
        <ArchLogoBadge size="sm" className="h-6 w-6" logoClassName="h-3.5 w-3.5" />
        <span className="mt-0.5 h-0.5 w-1.5 animate-pulse rounded-full bg-[var(--accent-gold)]/85" />
      </div>
    </div>
  );
}
