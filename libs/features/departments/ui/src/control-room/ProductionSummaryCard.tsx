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

import type { UnifiedShiftReport } from '@repo/contract/types/shift-compilation.types';
import { GlassCard } from '@repo/ui/GlassCard';
import { BarChart2, Truck } from 'lucide-react';

interface ProductionSummaryCardProps {
  production: UnifiedShiftReport['production'];
  shiftType: 'day' | 'night';
}

export function ProductionSummaryCard({ production, shiftType }: ProductionSummaryCardProps) {
  const activeHours =
    shiftType === 'day'
      ? ['06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17']
      : ['18', '19', '20', '21', '22', '23', '00', '01', '02', '03', '04', '05'];

  return (
    <GlassCard className="overflow-hidden border border-[var(--border-subtle)] bg-[var(--vibrancy-surface)] shadow-card backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-[var(--border-subtle)] border-b bg-[var(--bg-secondary)]/50 px-5 py-4">
        <div>
          <h3 className="flex items-center gap-2 font-semibold text-[var(--text-heading)] text-sm tracking-tight">
            <Truck className="h-4 w-4 text-[var(--text-secondary)]" />
            Excavator & Hauling Output
          </h3>
          <p className="mt-0.5 text-[var(--text-muted)] text-xs">
            Total loads hauled and hourly loader production rates
          </p>
        </div>
      </div>

      <div className="p-5">
        {production.machines.length === 0 ? (
          <div className="py-8 text-center text-[var(--text-muted)] text-xs">
            <BarChart2 className="mx-auto mb-2 h-8 w-8 text-[var(--text-muted)]" />
            No hourly load tallies recorded for this shift date.
          </div>
        ) : (
          <div className="space-y-4">
            {production.machines.map((machine) => {
              const maxHourly = Math.max(
                1,
                ...Object.values(machine.hourly_distribution).map((v) => Number(v) || 0)
              );

              return (
                <div
                  key={machine.machine_id}
                  className="space-y-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-secondary)]/40 p-3.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-semibold text-[var(--text-heading)]">
                      <span>{machine.machine_name}</span>
                      <span className="rounded bg-[var(--bg-secondary)] px-2 py-0.5 font-normal text-[10px] text-[var(--text-muted)] uppercase">
                        {machine.machine_type}
                      </span>
                    </div>
                    <div className="font-medium font-mono text-[var(--text-secondary)]">
                      Loads:{' '}
                      <strong className="font-bold text-[var(--text-heading)]">
                        {machine.total_loads}
                      </strong>
                    </div>
                  </div>

                  {/* Hourly spark bars */}
                  <div className="grid grid-cols-12 gap-1.5 pt-1">
                    {activeHours.map((h) => {
                      const loadCount =
                        machine.hourly_distribution[`hour_${h}`] ||
                        machine.hourly_distribution[`h${h}`] ||
                        0;
                      const heightPct = Math.min(100, Math.max(12, (loadCount / maxHourly) * 100));

                      return (
                        <div key={h} className="flex flex-col items-center gap-1">
                          <div className="flex h-10 w-full items-end overflow-hidden rounded-sm bg-neutral-100 p-0.5">
                            <div
                              className={`w-full rounded-xs transition-all duration-300 ${
                                loadCount > 0
                                  ? 'bg-neutral-800 hover:bg-neutral-900'
                                  : 'bg-neutral-200'
                              }`}
                              style={{ height: `${heightPct}%` }}
                              title={`${h}:00 - ${loadCount} loads`}
                            />
                          </div>
                          <span className="font-mono text-[9px] text-neutral-400">{h}h</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </GlassCard>
  );
}
