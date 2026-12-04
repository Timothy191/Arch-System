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
import type { ComponentType } from 'react';
import type { ExecutiveChartsProps } from './ExecutiveChartsClient';

function ChartsSkeleton() {
  return (
    <div aria-hidden="true" className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="h-80 animate-pulse rounded-xl bg-[var(--bg-tertiary)] lg:col-span-2" />
      <div className="h-80 animate-pulse rounded-xl bg-[var(--bg-tertiary)]" />
    </div>
  );
}

/** Lazy, client-only entry so recharts stays out of the RSC payload and initial bundle. */
export const ExecutiveCharts: ComponentType<ExecutiveChartsProps> = dynamic(
  () => import('./ExecutiveChartsClient').then((mod) => mod.ExecutiveChartsClient),
  { ssr: false, loading: ChartsSkeleton }
);
