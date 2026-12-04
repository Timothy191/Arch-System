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

import { Database, Layers } from 'lucide-react';
import type { PlantDataSource } from './types';

interface PlantDataSourceBadgeProps {
  source: PlantDataSource;
  testId?: string;
  detail?: string;
}

const SOURCE_CONFIG: Record<
  PlantDataSource,
  {
    label: string;
    containerClass: string;
    dotClass: string;
    title: string;
  }
> = {
  live: {
    label: 'Live Database',
    containerClass:
      'inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-medium text-[11px] text-emerald-800',
    dotClass: 'h-1.5 w-1.5 rounded-full bg-emerald-600',
    title: 'All displayed records are hydrated from live Supabase tables.',
  },
  mixed: {
    label: 'Live DB + Baseline',
    containerClass:
      'inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 font-medium text-[11px] text-sky-800',
    dotClass: 'h-1.5 w-1.5 rounded-full bg-sky-600',
    title: 'Persisted database records merged with baseline shift templates.',
  },
  seeded: {
    label: 'Seeded / Local Fallback',
    containerClass:
      'inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 font-medium text-[11px] text-amber-800',
    dotClass: 'h-1.5 w-1.5 rounded-full bg-amber-600',
    title: 'Displaying seeded baseline or browser localStorage fallback data.',
  },
};

export function PlantDataSourceBadge({
  source,
  testId = 'plant-data-source-badge',
  detail,
}: PlantDataSourceBadgeProps) {
  const cfg = SOURCE_CONFIG[source];
  const Icon = source === 'seeded' ? Layers : Database;

  return (
    <span
      data-testid={testId}
      data-source={source}
      title={detail || cfg.title}
      className={cfg.containerClass}
    >
      <span className={cfg.dotClass} aria-hidden="true" />
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
