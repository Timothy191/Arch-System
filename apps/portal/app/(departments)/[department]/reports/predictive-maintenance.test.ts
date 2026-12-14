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

import { computeMachinePredictiveMetrics } from './predictive-maintenance';
import type { MachineMonthlySummaryRow } from './reports-types';

describe('Predictive Maintenance Intelligence (MTBF / MTTR & Service Proximity)', () => {
  const baseSummaryRow: MachineMonthlySummaryRow = {
    machineId: 'mach-ex-01',
    machineName: 'EX-01 Liebherr 984',
    machineType: 'Excavator',
    serialNumber: 'SN-984-001',
    siteName: 'Pit North',
    month: '2026-10',
    daysInMonth: 31,
    activeDaysLogged: 20,
    openingSmr: 12000,
    closingSmr: 12240, // 240 hours SMR -> 10 hours to 12250 (approaching 250h service)
    totalSmrWorked: 240,
    delays: {
      natural: 0,
      blasting: 0,
      lunches: 0,
      safetyTalks: 0,
      refueling: 0,
      noOperator: 0,
      standby: 0,
      other: 0,
      gesMaintenance: 0,
      tyresTracks: 0,
      greasingStartups: 0,
      breakdown: 12,
    },
    productionDelayHours: 0,
    nonProductionDelayHours: 0,
    engineeringDelayHours: 12,
    totalDelayHours: 12,
    scheduledHours: 252,
    availableHours: 240,
    availabilityPercent: 95.2,
    utilizationPercent: 95.2,
    breakdownDays: 2,
    hoursSinceLastBreakdown: 8,
  };

  it('should accurately calculate MTBF and MTTR from the monthly summary only', () => {
    const metrics = computeMachinePredictiveMetrics({ summaryRow: baseSummaryRow });

    // 240 worked hours / 2 breakdown days = 120.0h MTBF
    expect(metrics.mtbfHours).toBe(120);
    // 12 breakdown hours / 2 breakdown days = 6.0h MTTR
    expect(metrics.mttrHours).toBe(6);
    expect(metrics.breakdownCount).toBe(2);
    expect(metrics.totalBreakdownHours).toBe(12);
    expect(metrics.hoursSinceLastBreakdown).toBe(8);
  });

  it('should detect when a machine is approaching its 250h standard service interval', () => {
    const metrics = computeMachinePredictiveMetrics({ summaryRow: baseSummaryRow });

    // Closing SMR 12240 % 250 = 240 -> 10 hours until 250h service (12250)
    expect(metrics.serviceIntervalProximity.hoursToNext250Service).toBe(10);
    expect(metrics.serviceIntervalProximity.isApproaching250Service).toBe(true);
    expect(metrics.healthRiskLevel).toBe('elevated');
  });

  it('should assign low risk to a machine with zero breakdowns and far from service intervals', () => {
    const cleanSummary: MachineMonthlySummaryRow = {
      ...baseSummaryRow,
      closingSmr: 12100, // 100h into 250h cycle -> 150h remaining
      totalSmrWorked: 100,
      delays: { ...baseSummaryRow.delays, breakdown: 0 },
      engineeringDelayHours: 0,
      totalDelayHours: 0,
      breakdownDays: 0,
      hoursSinceLastBreakdown: 100,
    };

    const metrics = computeMachinePredictiveMetrics({ summaryRow: cleanSummary });

    expect(metrics.breakdownCount).toBe(0);
    expect(metrics.mtbfHours).toBe(100);
    expect(metrics.mttrHours).toBe(0);
    expect(metrics.hoursSinceLastBreakdown).toBe(100);
    expect(metrics.serviceIntervalProximity.isApproaching250Service).toBe(false);
    expect(metrics.healthRiskLevel).toBe('low');
  });
});
