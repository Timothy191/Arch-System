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
import type { TrendDataPoint } from './ProductionTrend';

const ProductionTrendInner = dynamic(
  () => import('./ProductionTrend').then((m) => m.ProductionTrend),
  {
    ssr: false,
    loading: () => <div className="h-64 animate-pulse rounded-xl bg-[var(--bg-tertiary)]" />,
  }
);

interface ProductionTrendProps {
  data: TrendDataPoint[];
  isFallback?: boolean;
}

export function ProductionTrendWrapper({ data, isFallback }: ProductionTrendProps) {
  return <ProductionTrendInner data={data} isFallback={isFallback} />;
}
