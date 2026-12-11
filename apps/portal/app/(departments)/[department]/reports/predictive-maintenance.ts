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

import type { MachineMonthlySummaryRow } from './reports-types';

export interface MachinePredictiveMetric {
  machineId: string;
  machineName: string;
  machineType: string;
  siteName: string;
  totalSmrWorked: number;
  breakdownCount: number;
  totalBreakdownHours: number;
  mtbfHours: number; // Mean Time Between Failures
  mttrHours: number; // Mean Time to Repair
  hoursSinceLastBreakdown: number;
  serviceIntervalProximity: {
    hoursToNext250Service: number;
    hoursToNext500Service: number;
    isApproaching250Service: boolean;
    isApproaching500Service: boolean;
    isServiceOverdue: boolean;
  };
  healthRiskLevel: 'low' | 'moderate' | 'elevated' | 'critical';
}

const SERVICE_INTERVAL_250 = 250;
const SERVICE_INTERVAL_500 = 500;
const SERVICE_WARNING_WINDOW_HOURS = 25; // Alert when within 25h of 250h/500h service
const HIGH_MTTR_THRESHOLD_HOURS = 6;
const LOW_MTBF_THRESHOLD_HOURS = 40;
const DECIMAL_PLACES_ONE = 1;

type HealthRiskLevel = MachinePredictiveMetric['healthRiskLevel'];

interface HealthRiskFacts {
  totalBreakdownHours: number;
  breakdownCount: number;
  isServiceOverdue: boolean;
  isApproaching250Service: boolean;
  isApproaching500Service: boolean;
  mttrHours: number;
  mtbfHours: number;
  totalWorked: number;
}

function isCriticalRisk(facts: HealthRiskFacts): boolean {
  return facts.totalBreakdownHours >= 24 || facts.breakdownCount >= 4 || facts.isServiceOverdue;
}

function isElevatedRisk(facts: HealthRiskFacts): boolean {
  if (facts.totalBreakdownHours >= 12 || facts.breakdownCount >= 2) return true;
  if (facts.isApproaching500Service) return true;
  return facts.mttrHours >= HIGH_MTTR_THRESHOLD_HOURS && facts.breakdownCount > 0;
}

function isModerateRisk(facts: HealthRiskFacts): boolean {
  if (facts.totalBreakdownHours > 0 || facts.isApproaching250Service) return true;
  return facts.mtbfHours < LOW_MTBF_THRESHOLD_HOURS && facts.totalWorked > 20;
}

function assessHealthRisk(facts: HealthRiskFacts): HealthRiskLevel {
  if (isCriticalRisk(facts)) return 'critical';
  if (isElevatedRisk(facts)) return 'elevated';
  if (isModerateRisk(facts)) return 'moderate';
  return 'low';
}

function computeMtbfHours(totalWorked: number, breakdownCount: number): number {
  if (breakdownCount > 0) {
    return Number((totalWorked / breakdownCount).toFixed(DECIMAL_PLACES_ONE));
  }
  return Number(totalWorked.toFixed(DECIMAL_PLACES_ONE));
}

function computeMttrHours(totalBreakdownHours: number, breakdownCount: number): number {
  if (breakdownCount > 0) {
    return Number((totalBreakdownHours / breakdownCount).toFixed(DECIMAL_PLACES_ONE));
  }
  return 0;
}

function computeServiceProximity(
  closingSmr: number
): MachinePredictiveMetric['serviceIntervalProximity'] {
  const hoursToNext250Service = Number(
    (SERVICE_INTERVAL_250 - (closingSmr % SERVICE_INTERVAL_250)).toFixed(DECIMAL_PLACES_ONE)
  );
  const hoursToNext500Service = Number(
    (SERVICE_INTERVAL_500 - (closingSmr % SERVICE_INTERVAL_500)).toFixed(DECIMAL_PLACES_ONE)
  );
  return {
    hoursToNext250Service,
    hoursToNext500Service,
    isApproaching250Service: hoursToNext250Service <= SERVICE_WARNING_WINDOW_HOURS,
    isApproaching500Service: hoursToNext500Service <= SERVICE_WARNING_WINDOW_HOURS,
    isServiceOverdue: hoursToNext250Service === 0 || hoursToNext500Service === 0,
  };
}

/**
 * MTBF, MTTR, and hours-since-last-breakdown all derive from the machine's
 * monthly day rows (`breakdownDays`, `delays.breakdown`,
 * `hoursSinceLastBreakdown`) so counts and hours always share one source.
 */
export function computeMachinePredictiveMetrics(params: {
  summaryRow: MachineMonthlySummaryRow;
}): MachinePredictiveMetric {
  const { summaryRow } = params;

  const breakdownCount = summaryRow.breakdownDays;
  const totalBreakdownHours = summaryRow.delays.breakdown ?? 0;
  const totalWorked = summaryRow.totalSmrWorked;
  const mtbfHours = computeMtbfHours(totalWorked, breakdownCount);
  const mttrHours = computeMttrHours(totalBreakdownHours, breakdownCount);
  const serviceIntervalProximity = computeServiceProximity(
    summaryRow.closingSmr > 0 ? summaryRow.closingSmr : summaryRow.openingSmr
  );
  const healthRiskLevel = assessHealthRisk({
    totalBreakdownHours,
    breakdownCount,
    isServiceOverdue: serviceIntervalProximity.isServiceOverdue,
    isApproaching250Service: serviceIntervalProximity.isApproaching250Service,
    isApproaching500Service: serviceIntervalProximity.isApproaching500Service,
    mttrHours,
    mtbfHours,
    totalWorked,
  });

  return {
    machineId: summaryRow.machineId,
    machineName: summaryRow.machineName,
    machineType: summaryRow.machineType,
    siteName: summaryRow.siteName,
    totalSmrWorked: totalWorked,
    breakdownCount,
    totalBreakdownHours,
    mtbfHours,
    mttrHours,
    hoursSinceLastBreakdown: summaryRow.hoursSinceLastBreakdown,
    serviceIntervalProximity,
    healthRiskLevel,
  };
}
