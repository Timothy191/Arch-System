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

import { connection } from 'next/server';
import { PlantInventoryWorkspaceClient } from '~/features/departments/components/plant-inventory/PlantInventoryWorkspaceClient';
import { getPlantProcessingWorkspaceData } from '~/features/departments/components/plant-processing/actions';
import { PlantHistoryDatabaseClient } from '~/features/departments/components/plant-processing/PlantHistoryDatabaseClient';
import { getProductionPerformanceData } from '~/features/departments/components/production/actions';
import { ProductionReportsWorkspace } from '~/features/departments/components/production/ProductionReportsWorkspace';
import type { ProductionReportTab } from '~/features/departments/components/production/production-types';
import { getDepartmentContext } from '~/lib/dept-context';
import { buildBreakdownHoursAllocations } from './breakdown-allocation';
import { mapOperationsToMachineDailyRecords } from './machine-activity-helpers';
import { ReportsDashboardClient } from './ReportsDashboardClient';
import {
  buildEngineeringAndExportPayloads,
  buildShiftAndMachineReports,
} from './reports-server-helpers';
import { fetchDepartmentReportsRawData } from './reports-server-queries';
import type { FleetMachineItem, FleetOperatorItem, ReportSubtab } from './reports-types';

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ department: string }>;
  searchParams: Promise<{ from?: string; to?: string; tab?: string }>;
}) {
  await connection();
  const { department: deptSlug } = await params;
  if (deptSlug === 'plant-processing') {
    const { today } = await getDepartmentContext({ department: deptSlug });
    const plantData = await getPlantProcessingWorkspaceData(today);
    return (
      <PlantHistoryDatabaseClient
        initialDate={plantData.currentDate}
        initialSheets={plantData.initialSheets}
        initialDelays={plantData.initialDelays}
        dataSource={plantData.dataSource}
      />
    );
  }
  const { from: fromParam, to: toParam, tab: tabParam } = await searchParams;
  if (deptSlug === 'plant-inventory') {
    const { today } = await getDepartmentContext({ department: deptSlug });
    const initialReportTab = tabParam === 'pdf-report' ? 'pdf-report' : 'dashboard';
    return (
      <PlantInventoryWorkspaceClient
        mode="reports"
        today={today}
        initialReportTab={initialReportTab}
      />
    );
  }
  if (deptSlug === 'production') {
    const { deptId } = await getDepartmentContext({ department: deptSlug });
    const initialProdTab: ProductionReportTab =
      tabParam === 'pdf-report' ||
      tabParam === 'daily' ||
      tabParam === 'monthly' ||
      tabParam === 'foreman'
        ? tabParam
        : 'foreman';
    const performanceData = await getProductionPerformanceData(undefined, deptId);
    return (
      <ProductionReportsWorkspace
        initialData={performanceData}
        initialTab={initialProdTab}
        deptId={deptId}
      />
    );
  }
  const initialTab: ReportSubtab =
    tabParam === 'pdf-report' ||
    tabParam === 'day' ||
    tabParam === 'machine-30d' ||
    tabParam === 'monthly-summary' ||
    tabParam === 'archived'
      ? tabParam
      : deptSlug === 'availability-utilization'
        ? 'machine-30d'
        : 'shift';
  const { dept, deptId, supabase, today } = await getDepartmentContext({
    department: deptSlug,
  });

  const todayStr = today || new Date().toISOString().split('T')[0]!;
  const toDateStr = toParam || todayStr;
  const fromDateStr =
    fromParam || new Date(Date.now() - 60 * 86400000).toISOString().split('T')[0]!;

  const currentHour = new Date().getHours();
  const currentShift: 'day' | 'night' = currentHour >= 6 && currentHour < 18 ? 'day' : 'night';
  const isControlRoom = dept.type === 'control_room';

  const {
    operations,
    loads,
    delays,
    excavatorAssignments,
    dozerRolls,
    breakdowns,
    engNotes,
    dailyLogs,
    rawMachines,
    rawOperators,
    completeness,
    queryWarnings,
    machineHoursByLog,
    fuelLogsByLog,
    productionByLog,
  } = await fetchDepartmentReportsRawData({
    supabase,
    deptId,
    deptSlug,
    fromDateStr,
    toDateStr,
    todayStr,
    currentShift,
  });

  const latestSmrByMachine = new Map<string, number>();
  for (const op of operations) {
    if (!op.machine_id || op.end_smu == null) continue;
    const prevSmr = latestSmrByMachine.get(op.machine_id) ?? 0;
    const endSmr = Number(op.end_smu);
    if (Number.isFinite(endSmr) && endSmr > prevSmr) {
      latestSmrByMachine.set(op.machine_id, endSmr);
    }
  }

  const fleetMachines: FleetMachineItem[] = rawMachines
    .filter((mach) => mach.active !== false)
    .map((mach) => {
      const siteRel = Array.isArray(mach.sites) ? mach.sites[0] : mach.sites;
      return {
        id: mach.id,
        name: mach.name,
        machineType: mach.machine_type || 'Equipment',
        serialNumber: mach.serial_number ?? null,
        siteId: mach.site_id ?? null,
        siteName: siteRel?.name || 'Brakfontein Pit',
        baselineSmr: latestSmrByMachine.get(mach.id) ?? 1200,
      };
    });

  const fleetOperators: FleetOperatorItem[] = rawOperators
    .filter((op) => op.active !== false)
    .map((op) => ({
      id: op.id,
      fullName: op.full_name,
      employeeCode: op.employee_code || '',
    }));

  const breakdownAllocations = buildBreakdownHoursAllocations({
    breakdowns,
    machines: fleetMachines,
  });

  const machineDailyRecords = mapOperationsToMachineDailyRecords({
    operations,
    fleetMachines,
    breakdownAllocations,
  });

  const { shiftRows, machineOperationLogs } = buildShiftAndMachineReports({
    operations,
    loads,
    delays,
    excavatorAssignments,
    dozerRolls,
    breakdowns,
    dailyLogs,
    isControlRoom,
    deptId,
    machineHoursByLog,
    fuelLogsByLog,
    productionByLog,
  });

  const {
    engineeringLogs,
    totalFleetCount,
    coveredFleetCount,
    missingCoverage,
    csvContent,
    exportRows,
    pdfReportData,
  } = buildEngineeringAndExportPayloads({
    breakdowns,
    engNotes,
    completeness,
    shiftRows,
    departmentDisplayName: dept.displayName,
    todayStr,
    fromDateStr,
    toDateStr,
  });

  return (
    <ReportsDashboardClient
      departmentId={deptId}
      departmentSlug={deptSlug}
      departmentName={dept.displayName}
      isControlRoom={isControlRoom}
      initialTab={initialTab}
      todayStr={todayStr}
      currentShift={currentShift}
      fromDateStr={fromDateStr}
      toDateStr={toDateStr}
      totalFleetCount={totalFleetCount}
      coveredFleetCount={coveredFleetCount}
      missingCoverage={missingCoverage}
      shiftRows={shiftRows}
      machineOperationLogs={machineOperationLogs}
      engineeringLogs={engineeringLogs}
      csvContent={csvContent}
      exportRows={exportRows}
      pdfReportData={pdfReportData}
      queryWarnings={queryWarnings}
      fleetMachines={fleetMachines}
      fleetOperators={fleetOperators}
      machineDailyRecords={machineDailyRecords}
      breakdownAllocations={breakdownAllocations}
    />
  );
}
