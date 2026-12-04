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

import { ExecutiveOperationsCharts, type OperationsChartsProps } from './ExecutiveOperationsCharts';
import { ExecutiveProductionCharts, type ProductionChartsProps } from './ExecutiveProductionCharts';

export type ExecutiveChartsProps = ProductionChartsProps & OperationsChartsProps;

/** Client-only chart island (recharts) — loaded lazily via `ExecutiveChartsLazy`. */
export function ExecutiveChartsClient({
  summaryAvailable,
  daily,
  mtd,
  avgDailyTonnes,
  fleet,
  breakdowns,
  personnelByDepartment,
}: ExecutiveChartsProps) {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <ExecutiveProductionCharts
        summaryAvailable={summaryAvailable}
        daily={daily}
        mtd={mtd}
        avgDailyTonnes={avgDailyTonnes}
      />
      <ExecutiveOperationsCharts
        fleet={fleet}
        breakdowns={breakdowns}
        personnelByDepartment={personnelByDepartment}
      />
    </div>
  );
}
