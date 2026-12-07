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
import { Calendar, Moon, RotateCcw, Sun } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTransition } from 'react';

export interface ControlRoomShiftDateBarProps {
  readonly shiftDate: string;
  readonly shiftType?: 'day' | 'night';
  readonly operationalToday?: string;
  readonly showShiftSelector?: boolean;
  readonly className?: string;
}

const BAR_WRAPPER_CLASS =
  'liquid-glass-light gold-steel-border gold-steel-border-slim inline-flex flex-wrap items-center gap-2 rounded-xl border border-white/25 bg-[var(--material-ultra-thin)] px-3 py-1.5 shadow-diffusion-sm backdrop-blur-md';

const DATE_GROUP_CLASS =
  'flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-white/90 px-2.5 py-1 text-xs shadow-2xs';

const DATE_INPUT_CLASS =
  'w-[122px] cursor-pointer border-none bg-transparent font-mono font-semibold text-[var(--text-heading)] text-xs outline-hidden focus:ring-0';

const SHIFT_SEGMENT_CLASS =
  'inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white/90 p-0.5 shadow-2xs';

const SHIFT_BTN_BASE_CLASS =
  'inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-semibold text-xs transition-colors';

const SHIFT_BTN_ACTIVE_CLASS = 'bg-[var(--accent-blue)] text-white shadow-2xs';

const SHIFT_BTN_IDLE_CLASS =
  'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-heading)]';

const TODAY_BTN_CLASS =
  'inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-50/90 px-2.5 py-1 font-semibold text-amber-900 text-xs transition-colors hover:bg-amber-100/90';

export function ControlRoomShiftDateBar({
  shiftDate,
  shiftType,
  operationalToday,
  showShiftSelector = false,
  className,
}: ControlRoomShiftDateBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const updateUrlParams = (patch: { date?: string | null; shift?: 'day' | 'night' | null }) => {
    const params = new URLSearchParams(searchParams?.toString() ?? '');
    if (patch.date !== undefined) {
      if (!patch.date || (operationalToday && patch.date === operationalToday)) {
        params.delete('date');
      } else {
        params.set('date', patch.date);
      }
    }
    if (patch.shift !== undefined) {
      if (!patch.shift) {
        params.delete('shift');
      } else {
        params.set('shift', patch.shift);
      }
    }
    const query = params.toString();
    const targetPath = pathname || '/control-room';
    startTransition(() => {
      router.push(query ? `${targetPath}?${query}` : targetPath);
    });
  };

  const isHistoricalDate = Boolean(operationalToday && shiftDate !== operationalToday);

  return (
    <div
      data-testid="control-room-shift-date-bar"
      aria-busy={isPending}
      className={cn(BAR_WRAPPER_CLASS, className)}
    >
      <label className={DATE_GROUP_CLASS}>
        <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
        <span className="font-medium text-[11px] text-[var(--text-secondary)]">Shift Date</span>
        <input
          type="date"
          aria-label="Shift Date"
          data-testid="control-room-shift-date-input"
          value={shiftDate}
          onChange={(e) => {
            if (e.target.value) {
              updateUrlParams({ date: e.target.value });
            }
          }}
          className={DATE_INPUT_CLASS}
        />
      </label>

      {showShiftSelector && shiftType && (
        <div role="group" aria-label="Shift window" className={SHIFT_SEGMENT_CLASS}>
          <button
            type="button"
            data-testid="control-room-shift-day-btn"
            aria-pressed={shiftType === 'day'}
            onClick={() => updateUrlParams({ shift: 'day' })}
            className={cn(
              SHIFT_BTN_BASE_CLASS,
              shiftType === 'day' ? SHIFT_BTN_ACTIVE_CLASS : SHIFT_BTN_IDLE_CLASS
            )}
          >
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Day</span>
          </button>
          <button
            type="button"
            data-testid="control-room-shift-night-btn"
            aria-pressed={shiftType === 'night'}
            onClick={() => updateUrlParams({ shift: 'night' })}
            className={cn(
              SHIFT_BTN_BASE_CLASS,
              shiftType === 'night' ? SHIFT_BTN_ACTIVE_CLASS : SHIFT_BTN_IDLE_CLASS
            )}
          >
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Night</span>
          </button>
        </div>
      )}

      {isHistoricalDate && operationalToday && (
        <button
          type="button"
          data-testid="control-room-shift-today-reset"
          onClick={() => updateUrlParams({ date: operationalToday })}
          className={TODAY_BTN_CLASS}
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Today</span>
        </button>
      )}
    </div>
  );
}
