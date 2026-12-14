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

import { Skeleton } from '@repo/ui/components/ui/skeleton';
import { Divider } from '@repo/ui/Divider';
import nextDynamic from 'next/dynamic';
import { connection } from 'next/server';
import { getDepartmentContext } from '~/lib/dept-context';
import {
  getAccessControlMetrics,
  getBadgeStatusDistribution,
  getEntityBadgeStatus,
  getHourlyAccessStats,
  getLivePerimeterGates,
  getMusterRollCall,
  getRecentAccessActivity,
} from './actions';
import { getAccessControlOperatorRoster } from './actions/operator-roster';
import { HeadcountMusterBanner } from './components/HeadcountMusterBanner';
import { OperatorRosterPanel } from './components/OperatorRosterPanel';
import { PerimeterGateHUD } from './components/PerimeterGateHUD';
import { QuickActionHub } from './components/QuickActionHub';

const DashboardKPIGrid = nextDynamic(() => import('./components/DashboardKPIGrid'), {
  loading: () => <Skeleton className="h-[140px] w-full" />,
});
const DashboardChartsRow = nextDynamic(() => import('./components/DashboardChartsRow'), {
  loading: () => <Skeleton className="h-[260px] w-full" />,
});
const DashboardActivityFeed = nextDynamic(() => import('./components/DashboardActivityFeed'), {
  loading: () => <Skeleton className="h-[360px] w-full" />,
});
const DashboardEntityStatus = nextDynamic(() => import('./components/DashboardEntityStatus'), {
  loading: () => <Skeleton className="h-[360px] w-full" />,
});

async function loadAccessControlDashboardData(deptId: string, today: string) {
  return Promise.all([
    getAccessControlMetrics(deptId),
    getRecentAccessActivity(deptId, 10),
    getEntityBadgeStatus(deptId),
    getHourlyAccessStats(deptId, today),
    getBadgeStatusDistribution(deptId),
    getLivePerimeterGates(),
    getMusterRollCall(deptId),
    getAccessControlOperatorRoster(deptId),
  ]);
}

function buildMusterBannerProps(
  musterSummary: Awaited<ReturnType<typeof getMusterRollCall>>,
  entityStatus: Awaited<ReturnType<typeof getEntityBadgeStatus>>
) {
  return {
    totalSouls: musterSummary.totalSoulsOnSite,
    employeesCount: musterSummary.records.filter(
      (r) => r.entityType === 'personnel' && r.company === 'Plantcor Operations'
    ).length,
    contractorsCount: musterSummary.records.filter(
      (r) => r.entityType === 'personnel' && r.company !== 'Plantcor Operations'
    ).length,
    visitorsCount: musterSummary.records.filter((r) => r.entityType === 'visitor').length,
    vehiclesCount: entityStatus.find((e) => e.type === 'Vehicles')?.active ?? 0,
    blastStatus: musterSummary.blastStatus,
    siteName: 'Active Site Perimeter',
  };
}

export default async function AccessControlDashboardPage() {
  await connection();
  const { deptId, today } = await getDepartmentContext({ department: 'access-control' });
  const [
    metrics,
    activity,
    entityStatus,
    hourlyStats,
    distribution,
    perimeterGates,
    musterSummary,
    operatorRoster,
  ] = await loadAccessControlDashboardData(deptId, today);

  return (
    <div className="space-y-6">
      <HeadcountMusterBanner {...buildMusterBannerProps(musterSummary, entityStatus)} />
      <QuickActionHub />
      <PerimeterGateHUD initialGates={perimeterGates} />
      <OperatorRosterPanel deptId={deptId} initialSummary={operatorRoster} />
      <Divider variant="dotted" label="CREDENTIAL METRICS & ZONE SURVEILLANCE" />
      <DashboardKPIGrid metrics={metrics} />
      <DashboardChartsRow hourlyStats={hourlyStats} distribution={distribution} />
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <DashboardActivityFeed activity={activity} />
        </div>
        <div className="xl:col-span-1">
          <DashboardEntityStatus entityStatus={entityStatus} />
        </div>
      </div>
    </div>
  );
}
