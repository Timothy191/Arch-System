import { GlassCard } from '@repo/ui/GlassCard';
import { cn } from '@repo/ui/lib/utils';
import { AlertTriangle, CheckCircle, Clock, Zap } from 'lucide-react';
import type { BreakdownMetrics } from './types';

interface BreakdownStatsProps {
  metrics: BreakdownMetrics;
}

export function BreakdownStats({ metrics }: BreakdownStatsProps) {
  const stats = [
    {
      label: 'Active Incidents',
      value: metrics.active,
      icon: Zap,
      color: 'text-accent-red',
      bg: 'border-accent-red/20 bg-accent-red/10',
      sub: 'Currently in workshop',
    },
    {
      label: 'Total Breakdowns',
      value: metrics.total,
      icon: AlertTriangle,
      color: 'text-[var(--accent-blue)]',
      bg: 'border-[var(--accent-blue)]/20 bg-[var(--accent-blue)]/10',
      sub: 'All time',
    },
    {
      label: 'Completed Today',
      value: metrics.completedToday,
      icon: CheckCircle,
      color: 'text-accent-green',
      bg: 'border-accent-green/20 bg-accent-green/10',
      sub: 'Back in service',
    },
    {
      label: 'Avg. Repair Time',
      value: metrics.avgRepairHours > 0 ? `${metrics.avgRepairHours.toFixed(1)}h` : '—',
      icon: Clock,
      color: 'text-[var(--accent-blue)]',
      bg: 'border-[var(--accent-blue)]/20 bg-[var(--accent-blue)]/10',
      sub: 'All completed',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map((stat) => {
        const Icon = stat.icon;
        return (
          <GlassCard key={stat.label} padding={false} className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-medium text-[var(--text-secondary)] text-xs uppercase tracking-wide">
                  {stat.label}
                </p>
                <p className="mt-1 font-bold text-2xl text-[var(--text-heading)] tabular-nums">
                  {stat.value}
                </p>
                <p className="mt-1 text-[var(--text-secondary)] text-xs">{stat.sub}</p>
              </div>
              <div className={cn('rounded-lg border p-2', stat.bg)}>
                <Icon className={cn('h-4 w-4', stat.color)} aria-hidden="true" />
              </div>
            </div>
          </GlassCard>
        );
      })}
    </div>
  );
}
