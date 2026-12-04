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

import { BorderBox } from '@repo/ui/BorderBox';
import { Divider } from '@repo/ui/Divider';
import { GlassCard } from '@repo/ui/GlassCard';

const SKELETON_CARD_IDS = ['documents', 'sheets', 'decks'] as const;

export default function OfficeLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading office operations">
      <div className="flex items-center justify-between">
        <div className="h-8 w-64 animate-pulse rounded bg-[var(--bg-secondary)]" />
        <div className="h-6 w-40 animate-pulse rounded bg-[var(--bg-secondary)]" />
      </div>

      <Divider variant="fading" label="OFFICE PRODUCTIVITY SUITE METRICS" />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {SKELETON_CARD_IDS.map((idx) => (
          <GlassCard key={idx}>
            <div className="flex items-center gap-2">
              <div className="h-4 w-4 animate-pulse rounded bg-[var(--bg-tertiary)]" />
              <div className="h-3 w-24 animate-pulse rounded bg-[var(--bg-tertiary)]" />
            </div>
            <div className="mt-2 h-8 w-20 animate-pulse rounded bg-[var(--bg-secondary)]" />
            <div className="mt-1 h-3 w-32 animate-pulse rounded bg-[var(--bg-tertiary)]" />
          </GlassCard>
        ))}

        <BorderBox variant="patterned" padding="none" className="overflow-hidden">
          <div className="p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <div className="h-4 w-4 animate-pulse rounded bg-[var(--bg-tertiary)]" />
              <div className="h-3 w-24 animate-pulse rounded bg-[var(--bg-tertiary)]" />
            </div>
            <div className="mt-2 h-8 w-16 animate-pulse rounded bg-[var(--bg-secondary)]" />
            <div className="mt-1 h-3 w-28 animate-pulse rounded bg-[var(--bg-tertiary)]" />
          </div>
        </BorderBox>
      </div>

      <div className="h-64 animate-pulse rounded-xl bg-[var(--bg-secondary)]" aria-hidden="true" />
    </div>
  );
}
