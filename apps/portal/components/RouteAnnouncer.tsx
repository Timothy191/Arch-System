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

import { usePathname } from 'next/navigation';
import { Suspense, useEffect, useRef } from 'react';

function RouteAnnouncerInner() {
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  const announcerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (pathRef.current === pathname) return;
    pathRef.current = pathname;

    // Give the DOM a tick to render the new page content, then announce
    const id = requestAnimationFrame(() => {
      if (announcerRef.current) {
        const title = document.title || pathname;
        announcerRef.current.textContent = `Navigated to ${title}`;
      }
    });
    return () => cancelAnimationFrame(id);
  }, [pathname]);

  return <div ref={announcerRef} aria-live="polite" aria-atomic="true" className="sr-only" />;
}

export function RouteAnnouncer() {
  return (
    <Suspense fallback={null}>
      <RouteAnnouncerInner />
    </Suspense>
  );
}
