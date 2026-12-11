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
  DEPARTMENTS,
  type DepartmentLiveMetricsMap,
  fetchLiveDepartmentMetrics,
} from '@repo/departments/data-access';
import { CacheCategory } from '@repo/redis';
import { createReadReplicaClient } from '@repo/supabase/read-replica';
import { createServerSupabaseClient, getUserSafely } from '@repo/supabase/server';
import { Shield } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { CoreOperationalModules, HeroBackground, HeroRotator } from '@/features/hub';
import { withCache } from '@/lib/cache-utils';
import {
  getAccessibleDepartmentNames,
  getEmployeeClearance,
  getEmployeeRole,
} from '@/lib/hub-departments';
import { getPluginWidgets } from '@/lib/plugins/consumers';
import { cacheLife, cacheTag } from '@/lib/server-cache';

export const metadata: Metadata = {
  title: 'Hub — Arch Systems',
  description:
    'Central operations portal for Arch Systems industrial complexes. Access administration, access control, production, drilling, plant & processing, plant inventory, engineering, control room, system overview, presentation, audit equipment, office, and database dashboards.',
};

async function getDashboardCounts(today: string) {
  'use cache';

  cacheLife({ stale: 300, revalidate: 300, expire: 300 });
  cacheTag('table:breakdowns');
  cacheTag('table:machines');

  return withCache(
    async () => {
      const db = await createReadReplicaClient([]);
      const [breakdowns, machines] = await Promise.all([
        db
          .from('breakdowns')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'active')
          .is('deleted_at', null),

        db.from('machines').select('id', { count: 'exact', head: true }).eq('active', false),
      ]);
      return {
        incidentCount: breakdowns.count ?? 0,
        breakdownCount: breakdowns.count ?? 0,
        offlineMachineCount: machines.count ?? 0,
      };
    },
    {
      category: CacheCategory.METRICS,
      keyParts: ['hub', 'counts-v2', today],
      tags: ['table:breakdowns', 'table:machines'],
    }
  );
}

// AGENT-TRACE: getEmployeeDepartments moved to @/lib/hub-departments for shared
// cached access between layout.tsx and page.tsx.

async function getLiveDepartmentMetrics(today: string): Promise<DepartmentLiveMetricsMap> {
  'use cache';

  cacheLife('minutes');
  cacheTag('table:hourly_loads');
  cacheTag('table:daily_logs');
  cacheTag('table:production_logs');
  cacheTag('table:breakdowns');
  cacheTag('table:machines');

  return withCache(
    async () => {
      const db = await createReadReplicaClient([]);
      return fetchLiveDepartmentMetrics(db, today);
    },
    {
      category: CacheCategory.METRICS,
      keyParts: ['hub', 'live-department-metrics-v2', today],
      tags: [
        'table:hourly_loads',
        'table:daily_logs',
        'table:production_logs',
        'table:breakdowns',
        'table:machines',
      ],
    }
  );
}

const EXECUTIVE_SYSTEM_MODULES = [
  'plant-processing',
  'plant-inventory',
  'overview',
  'database',
  'availability-utilization',
  'office',
  'executive',
  'presentation',
  'audit-equipment',
] as const;

const HUB_MODULE_ORDER = [
  'admin',
  'access-control',
  'cloudflare',
  'production',
  'drilling',
  'plant-processing',
  'plant-inventory',
  'engineering',
  'control-room',
  'availability-utilization',
  'overview',
  'database',
  'office',
  'executive',
  'presentation',
  'audit-equipment',
];

function appendExecutiveModules(raw: (typeof DEPARTMENTS)[number][]) {
  const result = [...raw];
  for (const name of EXECUTIVE_SYSTEM_MODULES) {
    const sysDept = DEPARTMENTS.find((d) => d.name === name);
    if (sysDept && !result.some((d) => d.name === name)) result.push(sysDept);
  }
  return result;
}

function filterByRoleAndExecutive(userRole: string | null, accessibleDeptIds: readonly string[]) {
  const canSeeExecutive = userRole === 'admin' || userRole === 'manager';
  let raw = canSeeExecutive
    ? [...DEPARTMENTS]
    : DEPARTMENTS.filter((d) => accessibleDeptIds.includes(d.name));

  if (userRole === 'admin') {
    const adminDept = DEPARTMENTS.find((d) => d.name === 'admin');
    if (adminDept && !raw.some((d) => d.name === 'admin')) raw = [adminDept, ...raw];
  } else {
    raw = raw.filter((d) => d.name !== 'admin');
  }

  return canSeeExecutive ? appendExecutiveModules(raw) : raw;
}

function resolveHubDepartments(
  userRole: string | null,
  accessibleDeptIds: readonly string[],
  liveMetrics: DepartmentLiveMetricsMap
) {
  const raw = filterByRoleAndExecutive(userRole, accessibleDeptIds);
  raw.sort((a, b) => {
    const idxA = HUB_MODULE_ORDER.indexOf(a.name);
    const idxB = HUB_MODULE_ORDER.indexOf(b.name);
    return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB);
  });

  return raw.map((dept) => {
    const overlay = liveMetrics[dept.name];
    return overlay ? { ...dept, ...overlay } : dept;
  });
}

function unwrapSettledValue<T>(result: PromiseSettledResult<T>, fallback: T): T {
  return result.status === 'fulfilled' ? result.value : fallback;
}

async function fetchHubPageData(userId: string, today: string) {
  const [countsRes, deptsRes, metricsRes, roleRes, clearanceRes, pluginsRes] =
    await Promise.allSettled([
      getDashboardCounts(today),
      getAccessibleDepartmentNames(userId),
      getLiveDepartmentMetrics(today),
      getEmployeeRole(userId),
      getEmployeeClearance(userId),
      getPluginWidgets(),
    ]);

  return {
    counts: unwrapSettledValue(countsRes, {
      incidentCount: 0,
      breakdownCount: 0,
      offlineMachineCount: 0,
    }),
    accessibleDeptIds: unwrapSettledValue(deptsRes, []),
    liveMetrics: unwrapSettledValue(metricsRes, {}),
    userRole: unwrapSettledValue(roleRes, null),
    employeeClearance: unwrapSettledValue(clearanceRes, {
      state: 'clear' as const,
      details: [] as string[],
    }),
    pluginWidgets: unwrapSettledValue(pluginsRes, []),
  };
}

export default async function HubPage() {
  await connection();
  const supabase = await createServerSupabaseClient();
  const user = await getUserSafely(supabase);
  if (!user?.id) redirect('/login');

  const today = new Date().toISOString().split('T')[0] as string;
  const { counts, accessibleDeptIds, liveMetrics, userRole, employeeClearance, pluginWidgets } =
    await fetchHubPageData(user.id as string, today);

  return (
    <HubPageContent
      departments={resolveHubDepartments(userRole, accessibleDeptIds, liveMetrics)}
      accessibleDeptIds={accessibleDeptIds}
      incidentCount={counts.incidentCount}
      breakdownCount={counts.breakdownCount}
      offlineMachineCount={counts.offlineMachineCount}
      employeeClearance={employeeClearance}
      pluginWidgets={pluginWidgets}
    />
  );
}

function HubPageContent({
  departments,
  accessibleDeptIds,
  incidentCount,
  breakdownCount,
  offlineMachineCount,
  employeeClearance,
  pluginWidgets,
}: {
  departments: ReturnType<typeof resolveHubDepartments>;
  accessibleDeptIds: readonly string[];
  incidentCount: number;
  breakdownCount: number;
  offlineMachineCount: number;
  employeeClearance: Awaited<ReturnType<typeof getEmployeeClearance>>;
  pluginWidgets: Awaited<ReturnType<typeof getPluginWidgets>>;
}) {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6 py-2">
      <h1 className="sr-only">Arch Systems Operations Hub</h1>
      {/* Light-theme glass hero section */}
      <section className="relative w-full pt-1 pb-1">
        <HeroBackground />

        {/* Heading, 3D Hero Carousel with separate cards, and CTAs */}
        <HeroRotator
          defaultTitle="Central Operations Portal"
          defaultDescription="Centralized monitoring and control system for Arch Systems industrial complexes. Access Modbus diagnostics, machine breakdowns, shifts, and live telemetry."
          primaryHref={
            accessibleDeptIds.includes('control-room')
              ? '/control-room'
              : accessibleDeptIds.length > 0
                ? `/${accessibleDeptIds[0]}`
                : '/'
          }
          primaryLabel={
            accessibleDeptIds.includes('control-room') ? 'Launch Monitor' : 'Go to Department'
          }
          secondaryHref={accessibleDeptIds.length > 0 ? `/${accessibleDeptIds[0]}` : '/'}
          secondaryLabel="System Guidelines"
          departments={departments}
          incidentCount={incidentCount}
          breakdownCount={breakdownCount}
          offlineMachineCount={offlineMachineCount}
        />
      </section>

      {/* Core Operational Modules - Primary Workspace Above the Fold (Fitts's Law & Primacy Effect) */}
      {departments.length === 0 ? (
        <div className="space-y-3 rounded-card border border-arch-border-subtle bg-arch-surface-secondary/40 p-8 text-center sm:p-12">
          <Shield className="mx-auto h-8 w-8 text-accent-amber" />
          <p className="font-medium text-arch-text-secondary text-base">
            No departments assigned to your account.
          </p>
          <p className="text-[13px] text-arch-text-tertiary leading-[18px]">
            Contact your administrator to request department access.
          </p>
        </div>
      ) : (
        <Suspense
          fallback={
            <div className="h-64 animate-pulse rounded-card bg-arch-surface-secondary/40" />
          }
        >
          <CoreOperationalModules departments={departments} clearance={employeeClearance} />
        </Suspense>
      )}

      {/* Plugin-contributed widgets (native ArchPlugin integrations) */}
      {pluginWidgets.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between border-arch-border-subtle border-b pb-3">
            <h2 className="font-semibold text-arch-text-primary text-base tracking-tight sm:text-lg">
              Plugin Widgets
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {pluginWidgets.map((widget) => (
              <div key={widget.id} className={widget.gridSpan ?? 'col-span-1'}>
                <widget.component departmentId={accessibleDeptIds[0] ?? ''} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
