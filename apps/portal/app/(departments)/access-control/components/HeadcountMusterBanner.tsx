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

import { GlassCard } from '@repo/ui/GlassCard';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HardHat,
  LifeBuoy,
  Radio,
  Shield,
  Truck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { MusterStatCarousel, type MusterStatSlide } from './MusterStatCarousel';

interface HeadcountMusterBannerProps {
  totalSouls?: number;
  employeesCount?: number;
  contractorsCount?: number;
  visitorsCount?: number;
  vehiclesCount?: number;
  blastStatus?: 'ALL_CLEAR' | 'STANDBY_BLAST_SCHEDULED' | 'MUSTER_EVACUATION_ACTIVE';
  siteName?: string;
}

export function HeadcountMusterBanner({
  totalSouls = 0,
  employeesCount = 0,
  contractorsCount = 0,
  visitorsCount = 0,
  vehiclesCount = 0,
  blastStatus = 'STANDBY_BLAST_SCHEDULED',
  siteName = 'Active Site Perimeter',
}: HeadcountMusterBannerProps) {
  const isEmergency = blastStatus === 'MUSTER_EVACUATION_ACTIVE';
  const isStandby = blastStatus === 'STANDBY_BLAST_SCHEDULED';

  const statSlides: MusterStatSlide[] = [
    {
      key: 'personnel',
      label: 'Personnel',
      unit: 'employees on site',
      value: employeesCount,
      icon: HardHat,
      tone: {
        frame: 'border-blue-500/40 bg-blue-500/10',
        icon: 'border-blue-500/30 bg-blue-500/10 text-blue-600',
        dot: 'bg-blue-500',
        value: 'text-blue-700',
      },
    },
    {
      key: 'contractors',
      label: 'Contractors',
      unit: 'contractor crew on site',
      value: contractorsCount,
      icon: Shield,
      tone: {
        frame: 'border-amber-500/40 bg-amber-500/10',
        icon: 'border-amber-500/30 bg-amber-500/10 text-amber-600',
        dot: 'bg-amber-500',
        value: 'text-amber-700',
      },
    },
    {
      key: 'visitors',
      label: 'Visitors',
      unit: 'signed-in visitors',
      value: visitorsCount,
      icon: Users,
      tone: {
        frame: 'border-teal-500/40 bg-teal-500/10',
        icon: 'border-teal-500/30 bg-teal-500/10 text-teal-600',
        dot: 'bg-teal-500',
        value: 'text-teal-700',
      },
    },
    {
      key: 'fleet',
      label: 'Fleet / Trucks',
      unit: 'vehicles active in field',
      value: vehiclesCount,
      icon: Truck,
      tone: {
        frame: 'border-indigo-500/40 bg-indigo-500/10',
        icon: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-600',
        dot: 'bg-indigo-500',
        value: 'text-indigo-700',
      },
    },
  ];

  return (
    <GlassCard className="relative overflow-hidden border-l-4 border-l-[var(--accent-blue)] p-4 sm:p-5">
      <div className="flex flex-col items-start justify-between gap-4 xl:flex-row xl:items-center">
        {/* Left: Real-Time Headcount & Status */}
        <div className="flex items-start gap-4 sm:items-center">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-blue)]/20 bg-[var(--accent-blue)]/10 text-[var(--accent-blue)]">
            <Radio className="h-6 w-6 animate-pulse" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded bg-[var(--accent-blue)]/10 px-2 py-0.5 font-mono font-semibold text-[var(--accent-blue)] text-xs uppercase tracking-wider">
                LIVE SOC TELEMETRY
              </span>
              <div className="flex items-center gap-1.5 font-medium text-[var(--text-secondary)] text-xs">
                <span className="h-2 w-2 animate-ping rounded-full bg-emerald-500" />
                <span>{siteName}</span>
              </div>
            </div>
            <div className="mt-1 flex items-baseline gap-3">
              <h2 className="font-extrabold font-mono text-3xl text-[var(--text-heading)] tracking-tight">
                {totalSouls}{' '}
                <span className="font-medium font-sans text-[var(--text-muted)] text-sm">
                  Souls On-Site
                </span>
              </h2>
            </div>
          </div>
        </div>

        {/* Center: Sequential Headcount Breakdown */}
        <div className="w-full min-w-0 flex-1 xl:max-w-md">
          <MusterStatCarousel slides={statSlides} />
        </div>

        {/* Right: Blast Status & Muster Action */}
        <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
          <div className="hidden text-right sm:block">
            <div className="flex items-center justify-end gap-1.5">
              {isEmergency ? (
                <AlertTriangle className="h-4 w-4 animate-bounce text-red-600" />
              ) : isStandby ? (
                <AlertTriangle className="h-4 w-4 text-amber-500" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              )}
              <span
                className={`font-bold text-xs uppercase tracking-wider ${
                  isEmergency ? 'text-red-600' : isStandby ? 'text-amber-600' : 'text-emerald-700'
                }`}
              >
                {isEmergency
                  ? 'Muster Evacuation Active'
                  : isStandby
                    ? 'Blast Window Scheduled'
                    : 'Clearance: All Clear'}
              </span>
            </div>
            <p className="font-mono text-[11px] text-[var(--text-muted)]">
              Live Roll Call Telemetry
            </p>
          </div>

          <Link
            href="/access-control/muster"
            className="flex shrink-0 items-center gap-2 rounded-lg bg-[var(--accent-blue)] px-4 py-2 font-bold text-white text-xs shadow-sm transition-all hover:bg-[var(--accent-blue)]/90 active:scale-95"
          >
            <LifeBuoy className="h-4 w-4" />
            <span>On-Site Roll Call</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </GlassCard>
  );
}
