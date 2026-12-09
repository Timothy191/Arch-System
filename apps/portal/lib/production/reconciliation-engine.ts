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
  type AliasResolutionResult,
  type RegisteredMachine,
  resolveMachineAlias,
} from './machine-alias';

export type ValidationClassification = 'PASS' | 'WARNING' | 'FAILED' | 'NOT VERIFIABLE';

export interface ValidationFinding {
  check: string;
  classification: ValidationClassification;
  entity: string;
  message: string;
  sourceValue?: unknown;
  normalizedValue?: unknown;
}

export interface MachineHourSourceRow {
  sourceIdentifier: string;
  operatorName?: string | null;
  startSmu?: number | null;
  endSmu?: number | null;
  reportedHours?: number | null;
  siteCode?: string | null;
  shiftDate?: string | null;
  shiftType?: string | null;
}

export interface ExcavatorSourceGroup {
  excavatorCode: string;
  unit: 'bcm' | 'tonnes';
  reportedLoads: number;
  reportedTotal: number;
  tallies: Array<{ truckCode: string; loadCount: number; perLoadValue: number | null }>;
}

export interface DrillingSourceRow {
  machineCode: string;
  blockDrilled?: string | null;
  holes?: number | null;
  metersDrilled?: number | null;
}

export interface BreakdownSourceRow {
  machineCode: string;
  sharedWithDepartments?: string[] | null;
}

export interface ReconciliationInput {
  expectedDate: string;
  expectedShift: 'day' | 'night';
  sourceReportId?: string | null;
  departmentId?: string | null;
  registry: readonly RegisteredMachine[];
  machineHours: readonly MachineHourSourceRow[];
  excavators: readonly ExcavatorSourceGroup[];
  drilling: readonly DrillingSourceRow[];
  breakdowns: readonly BreakdownSourceRow[];
}

export interface ReconciliationSummary {
  overallStatus: ValidationClassification;
  counts: Record<ValidationClassification, number>;
  findings: ValidationFinding[];
  resolvedAliases: AliasResolutionResult[];
}

function validateSmuReading(
  row: MachineHourSourceRow,
  canonical: string,
  findings: ValidationFinding[]
): void {
  if (row.startSmu == null || row.endSmu == null) {
    if (row.reportedHours != null) {
      findings.push({
        check: 'hours-smu-consistency',
        classification: 'NOT VERIFIABLE',
        entity: canonical,
        message: 'Start or end SMU missing; reported hours cannot be verified against SMU',
      });
    }
    return;
  }

  if (row.endSmu < row.startSmu) {
    findings.push({
      check: 'decreasing-smu',
      classification: 'FAILED',
      entity: canonical,
      message: `Decreasing SMU reading (${row.startSmu} -> ${row.endSmu}) preserved as exception`,
      sourceValue: { startSmu: row.startSmu, endSmu: row.endSmu },
    });
    return;
  }

  if (row.reportedHours != null) {
    const delta = Number((row.endSmu - row.startSmu).toFixed(2));
    if (Math.abs(delta - row.reportedHours) > 0.5) {
      findings.push({
        check: 'hours-smu-consistency',
        classification: 'WARNING',
        entity: canonical,
        message: `Reported hours (${row.reportedHours}) differ from SMU delta (${delta})`,
        sourceValue: row.reportedHours,
        normalizedValue: delta,
      });
    }
  }
}

function validateMachineHourRow(
  row: MachineHourSourceRow,
  input: ReconciliationInput,
  seen: Set<string>,
  findings: ValidationFinding[],
  resolvedAliases: AliasResolutionResult[]
): void {
  const alias = resolveMachineAlias(row.sourceIdentifier, input.registry);
  resolvedAliases.push(alias);

  if (alias.status !== 'RESOLVED') {
    findings.push({
      check: 'machine-registration',
      classification: 'FAILED',
      entity: row.sourceIdentifier,
      message: alias.reason,
      sourceValue: row.sourceIdentifier,
      normalizedValue: alias.canonicalIdentifier,
    });
    return;
  }

  const rowDate = row.shiftDate || input.expectedDate;
  const rowShift = row.shiftType || input.expectedShift;
  const dedupeKey = `${alias.machineId}:${rowDate}:${rowShift}`;
  if (seen.has(dedupeKey)) {
    findings.push({
      check: 'duplicate-record',
      classification: 'FAILED',
      entity: alias.canonicalIdentifier,
      message: `Duplicate machine-hour entry for ${alias.canonicalIdentifier} on ${rowDate} ${rowShift}`,
    });
  }
  seen.add(dedupeKey);

  if (rowDate !== input.expectedDate || rowShift !== input.expectedShift) {
    findings.push({
      check: 'date-shift-attribution',
      classification: 'FAILED',
      entity: alias.canonicalIdentifier,
      message: `Date/shift mismatch: expected ${input.expectedDate} ${input.expectedShift}, got ${rowDate} ${rowShift}`,
    });
  }

  if (!row.operatorName?.trim()) {
    findings.push({
      check: 'missing-operator',
      classification: 'WARNING',
      entity: alias.canonicalIdentifier,
      message: 'Operator name is missing',
    });
  }

  validateSmuReading(row, alias.canonicalIdentifier, findings);
}

function validateExcavators(
  excavators: readonly ExcavatorSourceGroup[],
  findings: ValidationFinding[]
): void {
  for (const exc of excavators) {
    const tallyLoads = exc.tallies.reduce((sum, t) => sum + t.loadCount, 0);
    if (tallyLoads !== exc.reportedLoads) {
      findings.push({
        check: 'excavator-tally-loads',
        classification: 'FAILED',
        entity: exc.excavatorCode,
        message: `Load count mismatch: reported=${exc.reportedLoads}, tallies=${tallyLoads}`,
        sourceValue: exc.reportedLoads,
        normalizedValue: tallyLoads,
      });
    }
    const tallyTotal = exc.tallies.reduce((sum, t) => sum + t.loadCount * (t.perLoadValue ?? 0), 0);
    if (Math.abs(tallyTotal - exc.reportedTotal) > 0.5) {
      findings.push({
        check: 'excavator-tally-total',
        classification: 'WARNING',
        entity: exc.excavatorCode,
        message: `Total ${exc.unit} mismatch: reported=${exc.reportedTotal}, tallies=${tallyTotal.toFixed(2)}`,
        sourceValue: exc.reportedTotal,
        normalizedValue: Number(tallyTotal.toFixed(2)),
      });
    }
  }
}

function validateDrillingAndBreakdowns(
  drilling: readonly DrillingSourceRow[],
  breakdowns: readonly BreakdownSourceRow[],
  findings: ValidationFinding[]
): void {
  for (const drill of drilling) {
    if (drill.holes == null || drill.metersDrilled == null) {
      findings.push({
        check: 'incomplete-drilling',
        classification: 'WARNING',
        entity: drill.machineCode,
        message: `Incomplete drilling measurements for ${drill.machineCode} (${drill.blockDrilled || 'unknown block'}): retained as null`,
      });
    }
  }

  for (const bd of breakdowns) {
    const shared = bd.sharedWithDepartments || [];
    if (!shared.includes('control-room') || !shared.includes('engineering')) {
      findings.push({
        check: 'breakdown-sharing',
        classification: 'FAILED',
        entity: bd.machineCode,
        message: `Production breakdown for ${bd.machineCode} is missing control-room or engineering sharing`,
      });
    }
  }
}

export function reconcileProductionShift(input: ReconciliationInput): ReconciliationSummary {
  const findings: ValidationFinding[] = [];
  const resolvedAliases: AliasResolutionResult[] = [];
  const seen = new Set<string>();

  if (!input.sourceReportId) {
    findings.push({
      check: 'source-report-reference',
      classification: 'FAILED',
      entity: 'shift',
      message: 'Missing source_report_id reference for shift reconciliation',
    });
  }
  if (!input.departmentId) {
    findings.push({
      check: 'department-relationship',
      classification: 'FAILED',
      entity: 'shift',
      message: 'Missing department_id relationship',
    });
  }

  for (const row of input.machineHours) {
    validateMachineHourRow(row, input, seen, findings, resolvedAliases);
  }
  validateExcavators(input.excavators, findings);
  validateDrillingAndBreakdowns(input.drilling, input.breakdowns, findings);

  const counts: Record<ValidationClassification, number> = {
    PASS: 0,
    WARNING: 0,
    FAILED: 0,
    'NOT VERIFIABLE': 0,
  };
  for (const f of findings) counts[f.classification] += 1;

  const overallStatus: ValidationClassification =
    counts.FAILED > 0
      ? 'FAILED'
      : counts.WARNING > 0
        ? 'WARNING'
        : counts['NOT VERIFIABLE'] > 0
          ? 'NOT VERIFIABLE'
          : 'PASS';

  return { overallStatus, counts, findings, resolvedAliases };
}
