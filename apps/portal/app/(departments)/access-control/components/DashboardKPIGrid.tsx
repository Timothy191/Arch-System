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

import {
  AlertCircle,
  CheckCircle2,
  Clock,
  type LucideIcon,
  Minus,
  QrCode,
  ScanLine,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { AccessControlMetrics } from '../actions';

interface KPICardProps {
  id: string;
  title: string;
  value: string | number;
  subtext: string;
  icon: LucideIcon;
  trend?: { direction: 'up' | 'down' | 'neutral'; label: string };
  variant?: 'default' | 'warning' | 'danger' | 'success';
  hero?: boolean;
}

const KPI_CARD_MOTION_CLASS =
  'liquid-glass-light gold-steel-border gold-steel-border-slim border border-white/25 bg-[var(--material-ultra-thin)] shadow-diffusion-sm backdrop-blur-md transition-all hover:shadow-xl active:scale-95';

const variantStyles = {
  default: {
    card: `${KPI_CARD_MOTION_CLASS} hover:shadow-blue-500/20`,
    icon: 'bg-blue-500/10 text-blue-600',
    value: 'text-blue-800',
  },
  warning: {
    card: `${KPI_CARD_MOTION_CLASS} hover:shadow-amber-500/20`,
    icon: 'bg-amber-500/10 text-amber-600',
    value: 'text-amber-800',
  },
  danger: {
    card: `${KPI_CARD_MOTION_CLASS} hover:shadow-red-500/20`,
    icon: 'bg-red-500/10 text-red-600',
    value: 'text-red-700',
  },
  success: {
    card: `${KPI_CARD_MOTION_CLASS} hover:shadow-emerald-500/20`,
    icon: 'bg-emerald-500/10 text-emerald-600',
    value: 'text-emerald-700',
  },
};

function KPICard({
  id,
  title,
  value,
  subtext,
  icon: IconComp,
  trend,
  variant = 'default',
  hero = false,
}: KPICardProps) {
  const styles = variantStyles[variant];
  const TrendIcon =
    trend?.direction === 'up' ? TrendingUp : trend?.direction === 'down' ? TrendingDown : Minus;
  const trendColor =
    trend?.direction === 'up'
      ? 'text-success'
      : trend?.direction === 'down'
        ? 'text-danger'
        : 'text-muted-foreground';

  return (
    <div
      key={id}
      className={`flex flex-col justify-between rounded-xl border p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl ${styles.card} ${hero ? 'min-h-[140px]' : 'min-h-[120px]'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="mb-1 font-semibold text-[11px] text-muted-foreground uppercase tracking-widest">
            {title}
          </p>
          <p className={`font-bold tabular-nums ${hero ? 'text-4xl' : 'text-3xl'} ${styles.value}`}>
            {value}
          </p>
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${styles.icon}`}
        >
          <IconComp size={20} />
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <p className="text-muted-foreground text-xs">{subtext}</p>
        {trend && (
          <span className={`flex items-center gap-1 font-medium text-xs ${trendColor}`}>
            <TrendIcon size={12} />
            {trend.label}
          </span>
        )}
      </div>
    </div>
  );
}

interface DashboardKPIGridProps {
  metrics: AccessControlMetrics;
}

export default function DashboardKPIGrid({ metrics }: DashboardKPIGridProps) {
  const kpiData: KPICardProps[] = [
    {
      id: 'kpi-active-qr',
      title: 'Active QR Codes',
      value: metrics.activeQrCodes.toLocaleString('en-US'),
      subtext: 'Across employees, vehicles & equipment',
      icon: QrCode,
      trend: {
        direction: metrics.activeQrCodes > 0 ? 'up' : 'neutral',
        label: `${metrics.activeQrCodes.toLocaleString('en-US')} active`,
      },
      variant: 'success',
      hero: true,
    },
    {
      id: 'kpi-expiring-soon',
      title: 'Expiring Within 7 Days',
      value: metrics.expiringSoon.toLocaleString('en-US'),
      subtext: 'Require renewal before expiry',
      icon: Clock,
      trend: {
        direction: metrics.expiringSoon > 0 ? 'up' : 'neutral',
        label: metrics.expiringSoon > 0 ? `${metrics.expiringSoon} pending` : 'None expiring',
      },
      variant: 'warning',
    },
    {
      id: 'kpi-denied-today',
      title: 'Denied Attempts Today',
      value: metrics.deniedToday.toLocaleString('en-US'),
      subtext: 'Across all zones — review required',
      icon: ShieldAlert,
      trend: {
        direction: metrics.deniedToday > 0 ? 'up' : 'neutral',
        label: metrics.deniedToday > 0 ? `${metrics.deniedToday} blocked` : 'Zero denied',
      },
      variant: 'danger',
    },
    {
      id: 'kpi-access-today',
      title: 'Access Events Today',
      value: metrics.accessEventsToday.toLocaleString('en-US'),
      subtext: 'Total scans across all entry points',
      icon: ScanLine,
      trend: {
        direction: metrics.accessEventsToday > 0 ? 'up' : 'neutral',
        label: `${metrics.accessEventsToday.toLocaleString('en-US')} logged`,
      },
      variant: 'default',
    },
    {
      id: 'kpi-expired-assigned',
      title: 'Expired Still Assigned',
      value: metrics.expiredAssigned.toLocaleString('en-US'),
      subtext: 'Critical — revoke immediately',
      icon: AlertCircle,
      trend: {
        direction: metrics.expiredAssigned > 0 ? 'up' : 'down',
        label: metrics.expiredAssigned > 0 ? `${metrics.expiredAssigned} active` : 'All cleared',
      },
      variant: 'danger',
    },
    {
      id: 'kpi-entity-coverage',
      title: 'Entity QR Coverage',
      value: `${metrics.entityCoverage}%`,
      subtext: 'Of all registered entities have active QR',
      icon: CheckCircle2,
      trend: {
        direction: metrics.entityCoverage >= 90 ? 'up' : 'neutral',
        label: `${metrics.entityCoverage}% covered`,
      },
      variant: 'success',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="sm:col-span-2 lg:col-span-2">
        <KPICard {...kpiData[0]!} />
      </div>
      <div className="col-span-1">
        <KPICard {...kpiData[1]!} />
      </div>
      <div className="col-span-1">
        <KPICard {...kpiData[2]!} />
      </div>
      <div className="col-span-1">
        <KPICard {...kpiData[3]!} />
      </div>
      <div className="col-span-1">
        <KPICard {...kpiData[4]!} />
      </div>
      <div className="sm:col-span-2 lg:col-span-2">
        <KPICard {...kpiData[5]!} />
      </div>
    </div>
  );
}
