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

import { cn } from '@repo/ui/lib/utils';
import { Pause, Play } from 'lucide-react';

interface FreezeToggleProps {
  isFrozen: boolean;
  onToggle: (frozen: boolean) => void;
  className?: string;
}

/**
 * A specialized toggle button for "freezing" live data updates.
 * Essential for industrial operators to inspect transient spikes or anomalies.
 */
export function FreezeToggle({ isFrozen, onToggle, className }: FreezeToggleProps) {
  return (
    <button
      type="button"
      onClick={() => onToggle(!isFrozen)}
      className={cn(
        'flex select-none items-center gap-2 rounded-lg border px-3 py-1.5 font-medium text-xs transition-all duration-200',
        isFrozen
          ? 'border-accent-blue bg-accent-blue/10 text-accent-blue'
          : 'border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:border-[var(--border-emphasis)] hover:text-[var(--text-heading)]',
        className
      )}
      aria-pressed={isFrozen}
      aria-label={isFrozen ? 'Resume live updates' : 'Freeze live updates'}
    >
      {isFrozen ? (
        <>
          <Play className="h-3.5 w-3.5 fill-current" />
          <span>FROZEN</span>
        </>
      ) : (
        <>
          <Pause className="h-3.5 w-3.5" />
          <span>LIVE</span>
        </>
      )}
    </button>
  );
}
