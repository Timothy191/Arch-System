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

import type { ShiftCompleteness } from '@/lib/shift-completeness';
import type {
  RawBreakdownRow,
  RawDailyLogRow,
  RawDozerRollRow,
  RawEngineeringNoteRow,
  RawExcavatorActivityNode,
  RawExcavatorAssignmentRow,
  RawHourlyLoadRow,
  RawMachineOperationRow,
} from './reports-server-queries';
import type {
  EngineeringLogItem,
  MachineOperationLogItem,
  PdfReportDataPayload,
  ShiftCoverageMissingItem,
  ShiftReportRow,
} from './reports-types';

interface ExcavatorSummaryAccum {
  machineId: string;
  machineName: string;
  operatorName: string;
  siteName: string;
  date: string;
  shift: 'day' | 'night';
  blockCodes: Set<string>;
  materials: Set<string>;
  totalLoads: number;
  totalBcm: number;
  dumpers: Map<string, { loads: number; bcm: number }>;
}

interface DumperSummaryAccum {
  machineId: string;
  machineName: string;
  machineType: string;
  siteName: string;
  date: string;
  shift: 'day' | 'night';
  excavators: Set<string>;
  materials: Set<string>;
  totalLoads: number;
  totalBcm: number;
}

interface DozerRollAccum {
  machineId: string;
  machineName: string;
  operatorName: string;
  siteName: string;
  date: string;
  shift: 'day' | 'night';
  bladePasses: number;
  hoursOperated: number;
}

interface ShiftAndMachineReportsParams {
  operations: RawMachineOperationRow[];
  loads: RawHourlyLoadRow[];
  delays: Array<{ delay_date: string; shift_type: string; delay_minutes: number }>;
  excavatorAssignments: RawExcavatorAssignmentRow[];
  dozerRolls: RawDozerRollRow[];
  breakdowns: RawBreakdownRow[];
  dailyLogs: RawDailyLogRow[];
  isControlRoom: boolean;
  deptId: string;
  machineHoursByLog: Map<string, number>;
  fuelLogsByLog: Map<string, number>;
  productionByLog: Map<string, { coal_tonnes: number; waste_tonnes: number }>;
}

interface ShiftAndMachineReportsResult {
  shiftRows: ShiftReportRow[];
  machineOperationLogs: MachineOperationLogItem[];
}

interface ShiftReportContext {
  operations: RawMachineOperationRow[];
  delays: Array<{ delay_date: string; shift_type: string; delay_minutes: number }>;
  dailyLogs: RawDailyLogRow[];
  isControlRoom: boolean;
  deptId: string;
  machineHoursByLog: Map<string, number>;
  fuelLogsByLog: Map<string, number>;
  productionByLog: Map<string, { coal_tonnes: number; waste_tonnes: number }>;
  machineDateShiftLoadsMap: Map<string, number>;
  excavatorSummaryMap: Map<string, ExcavatorSummaryAccum>;
  dumperSummaryMap: Map<string, DumperSummaryAccum>;
  rowMap: Map<string, ShiftReportRow>;
  loadBcmMap: Map<string, number>;
  assignmentBcmMap: Map<string, number>;
  dozerRollMap: Map<string, DozerRollAccum>;
  breakdownMinutesByMachineDate: Map<string, number>;
}

interface EngineeringAndExportPayloadsParams {
  breakdowns: RawBreakdownRow[];
  engNotes: RawEngineeringNoteRow[];
  completeness: ShiftCompleteness;
  shiftRows: ShiftReportRow[];
  departmentDisplayName: string;
  todayStr: string;
  fromDateStr: string;
  toDateStr: string;
}

interface EngineeringAndExportPayloadsResult {
  engineeringLogs: EngineeringLogItem[];
  totalFleetCount: number;
  coveredFleetCount: number;
  missingCoverage: ShiftCoverageMissingItem[];
  csvContent: string;
  exportRows: Record<string, string | number>[];
  pdfReportData: PdfReportDataPayload;
}

type DelayBucket = 'natural' | 'engineering' | 'production' | 'nonSite';

interface OperationDelayTotals {
  delayMin: number;
  productionDelayMinutes: number;
  engineeringDelayMinutes: number;
  naturalDelayMinutes: number;
  nonSiteDelayMinutes: number;
}

interface AssignmentExcavatorInfo {
  excId: string;
  machineName: string;
  operatorName: string;
  siteName: string;
  date: string;
  shift: 'day' | 'night';
  blockCode: string;
  mat: string;
  loadsCount: number;
  bcmCount: number;
  dumperName: string | undefined;
}

interface AssignmentDumperInfo {
  dumperMachineId: string;
  machineName: string;
  machineType: string;
  siteName: string;
  date: string;
  shift: 'day' | 'night';
  excavatorName: string | undefined;
  mat: string;
  loadsCount: number;
  bcmCount: number;
}

interface HourlyLoadsState {
  machineDateShiftLoadsMap: Map<string, number>;
  excavatorSummaryMap: Map<string, ExcavatorSummaryAccum>;
  dumperSummaryMap: Map<string, DumperSummaryAccum>;
  rowMap: Map<string, ShiftReportRow>;
  loadBcmMap: Map<string, number>;
}

interface MachineKindResult {
  isExcavator: boolean;
  isDozer: boolean;
}

interface DozerRolloverState {
  isRolloverDozer: boolean;
  rollHours: number;
}

interface OperationBcmResult {
  bcmMoved: number;
  siteGroupRole: 'excavator' | 'rollover' | 'site_machine';
  excavatorActivity: string;
}

interface OperationBcmParams {
  isExcavator: boolean;
  isDozer: boolean;
  hasExplicitDozerRolls: boolean;
  hours: number;
  mLoads: number;
  binFactor: number | null | undefined;
  excSummary: ExcavatorSummaryAccum | undefined;
  dumperSummary: DumperSummaryAccum | undefined;
  dozerSummary: DozerRollAccum | undefined;
  row: ShiftReportRow;
}

interface ResolvedOperationMeta {
  shift: 'day' | 'night';
  mKey: string;
  siteName: string;
  machineTypeStr: string;
  machineNameStr: string;
  operatorName: string;
  binFactor: number | null | undefined;
  serialNumber: string | null | undefined;
  isExcavator: boolean;
  isDozer: boolean;
  excSummary: ExcavatorSummaryAccum | undefined;
  dumperSummary: DumperSummaryAccum | undefined;
  dozerSummary: DozerRollAccum | undefined;
}

interface AssembleOperationLogParams {
  op: RawMachineOperationRow;
  meta: ResolvedOperationMeta;
  hours: number;
  mLoads: number;
  delays: OperationDelayTotals;
  bcmAndRole: OperationBcmResult;
}

interface FleetCoverageResult {
  totalFleetCount: number;
  coveredFleetCount: number;
  missingCoverage: ShiftCoverageMissingItem[];
}

interface ShiftExportRow {
  Date: string;
  Shift: 'day' | 'night';
  Site: string;
  Hours: number;
  'Total Loads': number;
  'Haul BCM': number;
  'Dozer Roll-over BCM': number;
  'Total BCM': number;
  'Delay (min)': number;
  'Dozer Passes': number;
  [key: string]: string | number;
}

const CANONICAL_DEFAULT_SITE = 'Brakfontein Pit';

const ENGINEERING_CAT_KEYWORDS = [
  'engineering',
  'breakdown',
  'equipment',
  'maintenance',
  'tyre',
  'tram',
  'greas',
];

const PRODUCTION_CAT_KEYWORDS = [
  'blasting',
  'lunch',
  'safety talk',
  'refuel',
  'no operator',
  'operator unavailable',
  'standby',
];

const NON_SITE_CAT_KEYWORDS = ['external', 'non site', 'non-site'];

function firstItem<T>(val: T | T[] | null | undefined): T | undefined {
  return Array.isArray(val) ? val[0] : (val ?? undefined);
}

function normalizeShift(shift: string | null | undefined): 'day' | 'night' {
  return shift === 'night' ? 'night' : 'day';
}

function strOr(val: string | null | undefined, fallback: string): string {
  return val || fallback;
}

function numOr(val: number | null | undefined, fallback = 0): number {
  return Number(val) || fallback;
}

function firstNonEmpty(candidates: Array<string | null | undefined>, fallback: string): string {
  return candidates.find((c): c is string => Boolean(c)) ?? fallback;
}

function firstNonEmptyOptional(candidates: Array<string | null | undefined>): string | undefined {
  return candidates.find((c): c is string => Boolean(c));
}

function firstTruthyNumber(values: Array<number | undefined>): number {
  return values.find((v): v is number => Boolean(v)) ?? 0;
}

function firstSetItem(set: Set<string> | undefined): string | undefined {
  return set ? Array.from(set)[0] : undefined;
}

function matchesAny(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

function formatExcavatorSummary(exc: ExcavatorSummaryAccum | undefined, fallbackBcm: number) {
  if (!exc || (exc.totalLoads === 0 && exc.totalBcm === 0)) {
    return fallbackBcm > 0
      ? `Excavator Loading · ${fallbackBcm.toFixed(1)} BCM`
      : 'Excavator Bench Operations';
  }
  const parts: string[] = [];
  if (exc.blockCodes.size > 0) {
    parts.push(`Block ${Array.from(exc.blockCodes).join(', ')}`);
  }
  if (exc.materials.size > 0) {
    parts.push(Array.from(exc.materials).join(' / '));
  }
  parts.push(`${exc.totalLoads} loads (${exc.totalBcm.toFixed(1)} BCM)`);
  if (exc.dumpers.size > 0) {
    const dumperList = Array.from(exc.dumpers.entries())
      .map(([name, stats]) => `${name} (${stats.loads})`)
      .join(', ');
    parts.push(`Dumpers: ${dumperList}`);
  }
  return parts.join(' · ');
}

function formatDumperSummary(
  dumper: DumperSummaryAccum | undefined,
  fallbackLoads: number,
  fallbackBcm: number
) {
  if (dumper && (dumper.totalLoads > 0 || dumper.totalBcm > 0)) {
    const parts: string[] = [];
    if (dumper.excavators.size > 0) {
      parts.push(`Excavator: ${Array.from(dumper.excavators).join(', ')}`);
    }
    if (dumper.materials.size > 0) {
      parts.push(Array.from(dumper.materials).join(' / '));
    }
    parts.push(`${dumper.totalLoads} loads (${dumper.totalBcm.toFixed(1)} BCM)`);
    return parts.join(' · ');
  }
  if (fallbackLoads > 0) {
    return `${fallbackLoads} haul loads (${fallbackBcm.toFixed(1)} BCM)`;
  }
  return 'Site Operations';
}

function formatRolloverActivity(bcmMoved: number, rollHours: number, passes: number): string {
  const formattedBcm = Number(bcmMoved.toFixed(1)).toLocaleString('en-US');
  const passesSuffix = passes > 0 ? ` · ${passes} passes` : '';
  return `Roll-over: ${formattedBcm} BCM (${rollHours.toFixed(1)}h × 250 BCM/h${passesSuffix})`;
}

function getOrCreateShiftRow(
  rowMap: Map<string, ShiftReportRow>,
  siteRaw: string,
  date: string,
  shiftRaw: string
): ShiftReportRow {
  const site = siteRaw.trim() || CANONICAL_DEFAULT_SITE;
  const shift = normalizeShift(shiftRaw);
  const key = `${site}|${date}|${shift}`;
  const existing = rowMap.get(key);
  if (existing) return existing;
  const created: ShiftReportRow = {
    id: key,
    site,
    date,
    shift,
    hours: 0,
    loads: 0,
    haulBcm: 0,
    dozerRolloverBcm: 0,
    totalBcm: 0,
    delayMin: 0,
    dozerPasses: 0,
    fuelLitres: 0,
    coalTonnes: 0,
    wasteTonnes: 0,
    notes: '',
  };
  rowMap.set(key, created);
  return created;
}

export function buildShiftAndMachineReports(
  params: ShiftAndMachineReportsParams
): ShiftAndMachineReportsResult {
  const ctx = buildShiftReportPhase1(params);
  return buildShiftReportPhase2(ctx);
}

function buildShiftReportPhase1(params: ShiftAndMachineReportsParams): ShiftReportContext {
  const excavatorSummaryMap = new Map<string, ExcavatorSummaryAccum>();
  const dumperSummaryMap = new Map<string, DumperSummaryAccum>();
  const machineDateShiftLoadsMap = new Map<string, number>();
  const rowMap = new Map<string, ShiftReportRow>();
  const loadBcmMap = new Map<string, number>();
  const assignmentBcmMap = new Map<string, number>();
  const dozerRollMap = new Map<string, DozerRollAccum>();

  collectAssignmentSummaries(params.excavatorAssignments, excavatorSummaryMap, dumperSummaryMap);
  const hourlyLoadShiftKeys = collectHourlyLoads(params.loads, {
    machineDateShiftLoadsMap,
    excavatorSummaryMap,
    dumperSummaryMap,
    rowMap,
    loadBcmMap,
  });
  collectAssignmentBcm(params.excavatorAssignments, hourlyLoadShiftKeys, rowMap, assignmentBcmMap);
  collectDozerRolls(params.dozerRolls, rowMap, dozerRollMap);
  const breakdownMinutesByMachineDate = collectBreakdownMinutes(params.breakdowns);

  return {
    operations: params.operations,
    delays: params.delays,
    dailyLogs: params.dailyLogs,
    isControlRoom: params.isControlRoom,
    deptId: params.deptId,
    machineHoursByLog: params.machineHoursByLog,
    fuelLogsByLog: params.fuelLogsByLog,
    productionByLog: params.productionByLog,
    machineDateShiftLoadsMap,
    excavatorSummaryMap,
    dumperSummaryMap,
    rowMap,
    loadBcmMap,
    assignmentBcmMap,
    dozerRollMap,
    breakdownMinutesByMachineDate,
  };
}

function collectAssignmentSummaries(
  excavatorAssignments: RawExcavatorAssignmentRow[],
  excavatorSummaryMap: Map<string, ExcavatorSummaryAccum>,
  dumperSummaryMap: Map<string, DumperSummaryAccum>
): void {
  for (const assignment of excavatorAssignments) {
    const act = firstItem(assignment.excavator_activity);
    if (!act) continue;
    processSingleAssignmentSummary(assignment, act, excavatorSummaryMap, dumperSummaryMap);
  }
}

function processSingleAssignmentSummary(
  a: RawExcavatorAssignmentRow,
  act: RawExcavatorActivityNode,
  excavatorSummaryMap: Map<string, ExcavatorSummaryAccum>,
  dumperSummaryMap: Map<string, DumperSummaryAccum>
): void {
  const shift = normalizeShift(act.shift_type);
  const excMach = firstItem(act.machine);
  const excOp = firstItem(act.operator);
  const excSite = firstItem(act.site);
  const excBlock = firstItem(act.block_mined);
  const dumperMach = firstItem(a.dumper);
  const siteName = strOr(excSite?.name, CANONICAL_DEFAULT_SITE);
  const excId = firstNonEmpty([act.machine_id, excMach?.name], 'excavator');
  const loadsCount = Number(a.total_loads ?? act.loads ?? 0);
  const bcmCount = Number(a.total_bcm ?? 0);
  const mat = firstNonEmpty([a.material_type, act.material_type], '');

  recordAssignmentExcavator(excavatorSummaryMap, {
    excId,
    machineName: strOr(excMach?.name, 'Excavator'),
    operatorName: strOr(excOp?.full_name, 'Assigned Operator'),
    siteName,
    date: act.activity_date,
    shift,
    blockCode: firstNonEmpty([excBlock?.code, excBlock?.name], ''),
    mat,
    loadsCount,
    bcmCount,
    dumperName: dumperMach?.name,
  });

  if (a.dumper_machine_id) {
    recordAssignmentDumper(dumperSummaryMap, {
      dumperMachineId: a.dumper_machine_id,
      machineName: strOr(dumperMach?.name, 'Haul Truck'),
      machineType: strOr(dumperMach?.machine_type, 'ADT'),
      siteName,
      date: act.activity_date,
      shift,
      excavatorName: excMach?.name,
      mat,
      loadsCount,
      bcmCount,
    });
  }
}

function recordAssignmentExcavator(
  excavatorSummaryMap: Map<string, ExcavatorSummaryAccum>,
  info: AssignmentExcavatorInfo
): void {
  const excKey = `${info.excId}|${info.date}|${info.shift}`;
  let excEntry = excavatorSummaryMap.get(excKey);
  if (!excEntry) {
    excEntry = {
      machineId: info.excId,
      machineName: info.machineName,
      operatorName: info.operatorName,
      siteName: info.siteName,
      date: info.date,
      shift: info.shift,
      blockCodes: new Set<string>(),
      materials: new Set<string>(),
      totalLoads: 0,
      totalBcm: 0,
      dumpers: new Map<string, { loads: number; bcm: number }>(),
    };
    excavatorSummaryMap.set(excKey, excEntry);
  }
  if (info.blockCode) excEntry.blockCodes.add(info.blockCode);
  if (info.mat) excEntry.materials.add(info.mat);
  excEntry.totalLoads += info.loadsCount;
  excEntry.totalBcm += info.bcmCount;
  if (info.dumperName) {
    const prevD = excEntry.dumpers.get(info.dumperName) ?? { loads: 0, bcm: 0 };
    excEntry.dumpers.set(info.dumperName, {
      loads: prevD.loads + info.loadsCount,
      bcm: prevD.bcm + info.bcmCount,
    });
  }
}

function recordAssignmentDumper(
  dumperSummaryMap: Map<string, DumperSummaryAccum>,
  info: AssignmentDumperInfo
): void {
  const dKey = `${info.dumperMachineId}|${info.date}|${info.shift}`;
  let dEntry = dumperSummaryMap.get(dKey);
  if (!dEntry) {
    dEntry = {
      machineId: info.dumperMachineId,
      machineName: info.machineName,
      machineType: info.machineType,
      siteName: info.siteName,
      date: info.date,
      shift: info.shift,
      excavators: new Set<string>(),
      materials: new Set<string>(),
      totalLoads: 0,
      totalBcm: 0,
    };
    dumperSummaryMap.set(dKey, dEntry);
  }
  if (info.excavatorName) dEntry.excavators.add(info.excavatorName);
  if (info.mat) dEntry.materials.add(info.mat);
  dEntry.totalLoads += info.loadsCount;
  dEntry.totalBcm += info.bcmCount;
}

function collectHourlyLoads(loads: RawHourlyLoadRow[], state: HourlyLoadsState): Set<string> {
  const hourlyLoadShiftKeys = new Set<string>();
  for (const loadRow of loads) {
    processSingleHourlyLoad(loadRow, hourlyLoadShiftKeys, state);
  }
  return hourlyLoadShiftKeys;
}

function processSingleHourlyLoad(
  l: RawHourlyLoadRow,
  hourlyLoadShiftKeys: Set<string>,
  state: HourlyLoadsState
): void {
  const shift = normalizeShift(l.shift_type);
  const loadCount = numOr(l.total_loads);
  if (loadCount > 0) {
    hourlyLoadShiftKeys.add(`${l.load_date}|${shift}`);
  }
  recordMachineShiftLoad(
    state.machineDateShiftLoadsMap,
    l.machine_id,
    l.load_date,
    shift,
    loadCount
  );

  const excObj = firstItem(l.excavator);
  const machObj = firstItem(l.machine);
  const siteName = firstNonEmpty(
    [firstItem(excObj?.sites)?.name, firstItem(machObj?.sites)?.name],
    CANONICAL_DEFAULT_SITE
  );
  const row = getOrCreateShiftRow(state.rowMap, siteName, l.load_date, shift);
  row.loads += loadCount;
  const loadBcm = loadCount * numOr(machObj?.bin_factor, 40.5);
  const rowKey = `${row.site}|${row.date}|${row.shift}`;
  state.loadBcmMap.set(rowKey, (state.loadBcmMap.get(rowKey) ?? 0) + loadBcm);

  recordLoadExcavatorSummary(
    state.excavatorSummaryMap,
    l,
    excObj?.name,
    siteName,
    shift,
    loadCount,
    loadBcm
  );
  recordLoadDumperSummary(
    state.dumperSummaryMap,
    l,
    machObj,
    excObj?.name,
    siteName,
    shift,
    loadCount,
    loadBcm
  );
}

function recordMachineShiftLoad(
  machineDateShiftLoadsMap: Map<string, number>,
  machineId: string | null | undefined,
  loadDate: string,
  shift: 'day' | 'night',
  loadCount: number
): void {
  if (!machineId) return;
  const mk = `${machineId}|${loadDate}|${shift}`;
  machineDateShiftLoadsMap.set(mk, (machineDateShiftLoadsMap.get(mk) ?? 0) + loadCount);
}

function recordLoadExcavatorSummary(
  excavatorSummaryMap: Map<string, ExcavatorSummaryAccum>,
  l: RawHourlyLoadRow,
  excavatorName: string | undefined,
  siteName: string,
  shift: 'day' | 'night',
  loadCount: number,
  loadBcm: number
): void {
  if (!l.excavator_id || loadCount <= 0) return;
  const excKey = `${l.excavator_id}|${l.load_date}|${shift}`;
  let excEntry = excavatorSummaryMap.get(excKey);
  if (!excEntry) {
    excEntry = {
      machineId: l.excavator_id,
      machineName: strOr(excavatorName, 'Excavator'),
      operatorName: 'Assigned Operator',
      siteName,
      date: l.load_date,
      shift,
      blockCodes: new Set<string>(),
      materials: new Set<string>(),
      totalLoads: 0,
      totalBcm: 0,
      dumpers: new Map<string, { loads: number; bcm: number }>(),
    };
    excavatorSummaryMap.set(excKey, excEntry);
  }
  if (l.material_type) excEntry.materials.add(l.material_type);
  if (excEntry.totalLoads === 0) {
    excEntry.totalLoads += loadCount;
    excEntry.totalBcm += loadBcm;
  }
}

function recordLoadDumperSummary(
  dumperSummaryMap: Map<string, DumperSummaryAccum>,
  l: RawHourlyLoadRow,
  machObj: { name?: string; machine_type?: string } | undefined,
  excavatorName: string | undefined,
  siteName: string,
  shift: 'day' | 'night',
  loadCount: number,
  loadBcm: number
): void {
  if (!l.machine_id || loadCount <= 0) return;
  const dKey = `${l.machine_id}|${l.load_date}|${shift}`;
  const dEntry = dumperSummaryMap.get(dKey);
  if (!dEntry) {
    dumperSummaryMap.set(dKey, {
      machineId: l.machine_id,
      machineName: strOr(machObj?.name, 'Haul Truck'),
      machineType: strOr(machObj?.machine_type, 'ADT'),
      siteName,
      date: l.load_date,
      shift,
      excavators: new Set<string>(),
      materials: new Set<string>(),
      totalLoads: loadCount,
      totalBcm: loadBcm,
    });
    return;
  }
  if (excavatorName) dEntry.excavators.add(excavatorName);
  if (l.material_type) dEntry.materials.add(l.material_type);
  if (dEntry.totalLoads === 0) {
    dEntry.totalLoads += loadCount;
    dEntry.totalBcm += loadBcm;
  }
}

function collectAssignmentBcm(
  excavatorAssignments: RawExcavatorAssignmentRow[],
  hourlyLoadShiftKeys: Set<string>,
  rowMap: Map<string, ShiftReportRow>,
  assignmentBcmMap: Map<string, number>
): void {
  for (const a of excavatorAssignments) {
    const act = firstItem(a.excavator_activity);
    if (!act) continue;
    const shift = normalizeShift(act.shift_type);
    const siteName = strOr(firstItem(act.site)?.name, CANONICAL_DEFAULT_SITE);
    const row = getOrCreateShiftRow(rowMap, siteName, act.activity_date, shift);
    const k = `${row.site}|${row.date}|${row.shift}`;
    assignmentBcmMap.set(k, (assignmentBcmMap.get(k) ?? 0) + numOr(a.total_bcm));
    if (!hourlyLoadShiftKeys.has(`${act.activity_date}|${shift}`)) {
      row.loads += numOr(a.total_loads);
    }
  }
}

function collectDozerRolls(
  dozerRolls: RawDozerRollRow[],
  rowMap: Map<string, ShiftReportRow>,
  dozerRollMap: Map<string, DozerRollAccum>
): void {
  for (const r of dozerRolls) {
    processSingleDozerRoll(r, rowMap, dozerRollMap);
  }
}

function processSingleDozerRoll(
  r: RawDozerRollRow,
  rowMap: Map<string, ShiftReportRow>,
  dozerRollMap: Map<string, DozerRollAccum>
): void {
  const machObj = firstItem(r.machine);
  const opObj = firstItem(r.operator);
  const siteName = strOr(firstItem(machObj?.sites)?.name, CANONICAL_DEFAULT_SITE);
  const shift = normalizeShift(r.shift_type);
  const row = getOrCreateShiftRow(rowMap, siteName, r.roll_date, shift);
  const passes = numOr(r.blade_passes);
  const hoursOp = numOr(r.hours_operated);
  row.dozerPasses += passes;

  if (!r.machine_id && hoursOp <= 0) return;
  const key = r.machine_id
    ? `${r.machine_id}|${r.roll_date}|${shift}`
    : `unkeyed-${siteName}|${r.roll_date}|${shift}`;
  const prev = dozerRollMap.get(key);
  dozerRollMap.set(key, {
    machineId: strOr(r.machine_id, key),
    machineName: strOr(machObj?.name, 'Dozer'),
    operatorName: firstNonEmpty([opObj?.full_name, prev?.operatorName], 'Assigned Operator'),
    siteName,
    date: r.roll_date,
    shift,
    bladePasses: (prev?.bladePasses ?? 0) + passes,
    hoursOperated: (prev?.hoursOperated ?? 0) + hoursOp,
  });
}

function collectBreakdownMinutes(breakdowns: RawBreakdownRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const bd of breakdowns) {
    const mins = numOr(bd.duration_minutes);
    if (mins <= 0) continue;
    if (bd.machine_name) {
      const k = `${bd.machine_name.toLowerCase()}|${bd.date_in}`;
      map.set(k, (map.get(k) ?? 0) + mins);
    }
    if (bd.fleet_id) {
      const k = `${bd.fleet_id.toLowerCase()}|${bd.date_in}`;
      map.set(k, (map.get(k) ?? 0) + mins);
    }
  }
  return map;
}

function buildShiftReportPhase2(ctx: ShiftReportContext): ShiftAndMachineReportsResult {
  const machineOperationLogs: MachineOperationLogItem[] = [];
  const seenMachineShiftKeys = new Set<string>();

  for (const op of ctx.operations) {
    machineOperationLogs.push(processOperationRow(op, ctx, seenMachineShiftKeys));
  }

  appendUnseenExcavatorLogs(ctx.excavatorSummaryMap, seenMachineShiftKeys, machineOperationLogs);
  appendUnseenDozerLogs(ctx.dozerRollMap, seenMachineShiftKeys, ctx.rowMap, machineOperationLogs);
  appendUnseenDumperLogs(ctx.dumperSummaryMap, seenMachineShiftKeys, machineOperationLogs);
  applyStandAloneDelays(ctx.delays, ctx.rowMap);
  applyDailyLogs(ctx);

  const shiftRows = finalizeShiftRows(ctx.rowMap, ctx.assignmentBcmMap, ctx.loadBcmMap);
  return { shiftRows, machineOperationLogs };
}

function isNaturalDelay(catName: string, desc: string): boolean {
  return (
    catName.includes('weather') ||
    catName.includes('natural') ||
    (!catName && /weather|rain|storm|lightning|fog|wind|natural|mud|flood/.test(desc))
  );
}

function isEngineeringDelay(catName: string, desc: string): boolean {
  if (matchesAny(catName, ENGINEERING_CAT_KEYWORDS)) return true;
  return !catName && /breakdown|mech|maint|repair|elec|hydraulic|engine|tire|tyre/.test(desc);
}

function isNonSiteDelay(catName: string, desc: string): boolean {
  if (catName === 'other' || catName === 'other production delay') return true;
  if (matchesAny(catName, NON_SITE_CAT_KEYWORDS)) return true;
  return /external|eskom|power|community|roadblock|off-site|offsite|non-site/.test(desc);
}

function classifyDelayBucket(catName: string, desc: string): DelayBucket {
  if (isNaturalDelay(catName, desc)) return 'natural';
  if (isEngineeringDelay(catName, desc)) return 'engineering';
  if (matchesAny(catName, PRODUCTION_CAT_KEYWORDS)) return 'production';
  if (isNonSiteDelay(catName, desc)) return 'nonSite';
  return 'production';
}

function getDelayEntryMinutes(
  d: NonNullable<RawMachineOperationRow['delay_entries']>[number]
): number {
  if (d.deleted_at) return 0;
  const effectiveHours =
    d.is_manual_override && d.manual_duration_hours != null
      ? Number(d.manual_duration_hours)
      : numOr(d.duration_hours);
  const mins = Math.round(effectiveHours * 60);
  return mins > 0 ? mins : 0;
}

function lookupBreakdownFallback(
  machineNameStr: string,
  serialNumber: string | null | undefined,
  shiftDate: string,
  breakdownMinutesByMachineDate: Map<string, number>
): number {
  const byName = breakdownMinutesByMachineDate.get(`${machineNameStr.toLowerCase()}|${shiftDate}`);
  if (byName && byName > 0) return byName;
  if (!serialNumber) return 0;
  const bySerial = breakdownMinutesByMachineDate.get(`${serialNumber.toLowerCase()}|${shiftDate}`);
  return bySerial && bySerial > 0 ? bySerial : 0;
}

function computeOperationDelays(
  op: RawMachineOperationRow,
  machineNameStr: string,
  serialNumber: string | null | undefined,
  breakdownMinutesByMachineDate: Map<string, number>
): OperationDelayTotals {
  const totals: Record<DelayBucket, number> = {
    production: 0,
    engineering: 0,
    natural: 0,
    nonSite: 0,
  };
  for (const d of op.delay_entries ?? []) {
    const mins = getDelayEntryMinutes(d);
    if (mins <= 0) continue;
    const catName = (firstItem(d.delay_category)?.name ?? '').trim().toLowerCase();
    const desc = (d.description ?? '').toLowerCase();
    totals[classifyDelayBucket(catName, desc)] += mins;
  }
  if (totals.engineering === 0) {
    totals.engineering += lookupBreakdownFallback(
      machineNameStr,
      serialNumber,
      op.shift_date,
      breakdownMinutesByMachineDate
    );
  }
  const delayMin = totals.production + totals.engineering + totals.natural + totals.nonSite;
  return {
    delayMin,
    productionDelayMinutes: totals.production,
    engineeringDelayMinutes: totals.engineering,
    naturalDelayMinutes: totals.natural,
    nonSiteDelayMinutes: totals.nonSite,
  };
}

function computeOperationHours(op: RawMachineOperationRow): number {
  if (op.hours_worked != null) return Number(op.hours_worked);
  if (op.start_smu != null && op.end_smu != null && Number(op.end_smu) >= Number(op.start_smu)) {
    return Number(op.end_smu) - Number(op.start_smu);
  }
  return 0;
}

function detectMachineKind(
  machineTypeStr: string,
  machineNameStr: string,
  excSummary: ExcavatorSummaryAccum | undefined,
  dozerSummary: DozerRollAccum | undefined
): MachineKindResult {
  const typeLower = machineTypeStr.toLowerCase();
  const isExcavator =
    typeLower.includes('excavator') ||
    machineNameStr.toLowerCase().includes('excavator') ||
    Boolean(excSummary);
  const isDozer = !isExcavator && (typeLower.includes('dozer') || Boolean(dozerSummary));
  return { isExcavator, isDozer };
}

function resolveNonExcavatorBcm(
  dumperSummary: DumperSummaryAccum | undefined,
  mLoads: number,
  binFactor: number | null | undefined
): number {
  if (dumperSummary && dumperSummary.totalBcm > 0) return dumperSummary.totalBcm;
  return mLoads * numOr(binFactor);
}

function resolveDozerRolloverState(
  isDozer: boolean,
  hasExplicitDozerRolls: boolean,
  dozerSummary: DozerRollAccum | undefined,
  hours: number
): DozerRolloverState {
  const hasDozerHours = Boolean(dozerSummary && dozerSummary.hoursOperated > 0);
  const isRolloverDozer = isDozer && (!hasExplicitDozerRolls || hasDozerHours);
  const rollHours = hasDozerHours ? dozerSummary!.hoursOperated : hours;
  return { isRolloverDozer, rollHours };
}

function computeOperationBcmAndRole(params: OperationBcmParams): OperationBcmResult {
  const rollover = resolveDozerRolloverState(
    params.isDozer,
    params.hasExplicitDozerRolls,
    params.dozerSummary,
    params.hours
  );
  if (rollover.isRolloverDozer) {
    const bcmMoved = rollover.rollHours * 250;
    params.row.dozerRolloverBcm += bcmMoved;
    const passes = params.dozerSummary?.bladePasses ?? 0;
    return {
      bcmMoved,
      siteGroupRole: 'rollover',
      excavatorActivity: formatRolloverActivity(bcmMoved, rollover.rollHours, passes),
    };
  }
  if (params.isDozer) {
    return {
      bcmMoved: 0,
      siteGroupRole: 'site_machine',
      excavatorActivity: formatDumperSummary(params.dumperSummary, params.mLoads, 0),
    };
  }
  if (params.isExcavator) {
    const bcmMoved =
      params.excSummary && params.excSummary.totalBcm > 0
        ? params.excSummary.totalBcm
        : resolveNonExcavatorBcm(params.dumperSummary, params.mLoads, params.binFactor);
    return {
      bcmMoved,
      siteGroupRole: 'excavator',
      excavatorActivity: formatExcavatorSummary(params.excSummary, bcmMoved),
    };
  }
  const bcmMoved = resolveNonExcavatorBcm(params.dumperSummary, params.mLoads, params.binFactor);
  return {
    bcmMoved,
    siteGroupRole: 'site_machine',
    excavatorActivity: formatDumperSummary(params.dumperSummary, params.mLoads, bcmMoved),
  };
}

function resolveOperationMeta(
  op: RawMachineOperationRow,
  ctx: ShiftReportContext
): ResolvedOperationMeta {
  const machineObj = firstItem(op.machine);
  const operatorObj = firstItem(op.operator);
  const opSiteObj = firstItem(op.site);
  const shift = normalizeShift(op.shift_type);
  const mKey = `${op.machine_id}|${op.shift_date}|${shift}`;
  const excSummary = ctx.excavatorSummaryMap.get(mKey);
  const dumperSummary = ctx.dumperSummaryMap.get(mKey);
  const dozerSummary = ctx.dozerRollMap.get(mKey);
  const machineTypeStr = strOr(machineObj?.machine_type, 'Equipment');
  const machineNameStr = strOr(machineObj?.name, 'Unknown Machine');
  const { isExcavator, isDozer } = detectMachineKind(
    machineTypeStr,
    machineNameStr,
    excSummary,
    dozerSummary
  );
  const siteCandidates = [
    opSiteObj?.name,
    excSummary?.siteName,
    dumperSummary?.siteName,
    dozerSummary?.siteName,
    firstItem(machineObj?.sites)?.name,
  ];
  const opCandidates = [
    operatorObj?.full_name,
    op.operator_name,
    excSummary?.operatorName,
    dozerSummary?.operatorName,
  ];
  return {
    shift,
    mKey,
    siteName: firstNonEmpty(siteCandidates, CANONICAL_DEFAULT_SITE),
    machineTypeStr,
    machineNameStr,
    operatorName: firstNonEmpty(opCandidates, 'Assigned Operator'),
    binFactor: machineObj?.bin_factor,
    serialNumber: machineObj?.serial_number,
    isExcavator,
    isDozer,
    excSummary,
    dumperSummary,
    dozerSummary,
  };
}

function processOperationRow(
  op: RawMachineOperationRow,
  ctx: ShiftReportContext,
  seenMachineShiftKeys: Set<string>
): MachineOperationLogItem {
  const meta = resolveOperationMeta(op, ctx);
  seenMachineShiftKeys.add(meta.mKey);
  const hours = computeOperationHours(op);
  const delays = computeOperationDelays(
    op,
    meta.machineNameStr,
    meta.serialNumber,
    ctx.breakdownMinutesByMachineDate
  );
  const row = getOrCreateShiftRow(ctx.rowMap, meta.siteName, op.shift_date, meta.shift);
  row.hours += hours;
  row.delayMin += delays.delayMin;

  const mLoads = firstTruthyNumber([
    meta.dumperSummary?.totalLoads,
    meta.excSummary?.totalLoads,
    ctx.machineDateShiftLoadsMap.get(meta.mKey),
  ]);
  const bcmAndRole = computeOperationBcmAndRole({
    isExcavator: meta.isExcavator,
    isDozer: meta.isDozer,
    hasExplicitDozerRolls: ctx.dozerRollMap.size > 0,
    hours,
    mLoads,
    binFactor: meta.binFactor,
    excSummary: meta.excSummary,
    dumperSummary: meta.dumperSummary,
    dozerSummary: meta.dozerSummary,
    row,
  });
  return assembleOperationLogItem({ op, meta, hours, mLoads, delays, bcmAndRole });
}

function assembleOperationLogItem(params: AssembleOperationLogParams): MachineOperationLogItem {
  const { op, meta, delays, bcmAndRole } = params;
  const material = firstNonEmptyOptional([
    firstSetItem(meta.excSummary?.materials),
    firstSetItem(meta.dumperSummary?.materials),
  ]);
  return {
    id: op.id,
    date: op.shift_date,
    shift: meta.shift,
    machineName: meta.machineNameStr,
    machineType: meta.machineTypeStr,
    operatorName: meta.operatorName,
    siteName: meta.siteName,
    startSmu: op.start_smu != null ? Number(op.start_smu) : null,
    endSmu: op.end_smu != null ? Number(op.end_smu) : null,
    hoursWorked: params.hours,
    bcmMoved: bcmAndRole.bcmMoved,
    isDozer: meta.isDozer,
    delayMinutes: delays.delayMin,
    productionDelayMinutes: delays.productionDelayMinutes,
    engineeringDelayMinutes: delays.engineeringDelayMinutes,
    naturalDelayMinutes: delays.naturalDelayMinutes,
    nonSiteDelayMinutes: delays.nonSiteDelayMinutes,
    excavatorActivity: bcmAndRole.excavatorActivity,
    siteGroupRole: bcmAndRole.siteGroupRole,
    loadsCount: params.mLoads,
    bladePasses: meta.dozerSummary?.bladePasses ?? 0,
    status: op.end_smu != null ? 'completed' : 'active',
    material,
    blockMined: firstSetItem(meta.excSummary?.blockCodes),
    binFactor: meta.binFactor ? Number(meta.binFactor) : undefined,
    assignedExcavatorName: firstSetItem(meta.dumperSummary?.excavators),
  };
}

function appendUnseenExcavatorLogs(
  excavatorSummaryMap: Map<string, ExcavatorSummaryAccum>,
  seenMachineShiftKeys: Set<string>,
  machineOperationLogs: MachineOperationLogItem[]
): void {
  for (const [excKey, exc] of excavatorSummaryMap.entries()) {
    if (seenMachineShiftKeys.has(excKey)) continue;
    seenMachineShiftKeys.add(excKey);
    machineOperationLogs.push(buildUnseenExcavatorLog(excKey, exc));
  }
}

function buildUnseenExcavatorLog(
  excKey: string,
  exc: ExcavatorSummaryAccum
): MachineOperationLogItem {
  return {
    id: `exc-${excKey}`,
    date: exc.date,
    shift: exc.shift,
    machineName: exc.machineName,
    machineType: 'Excavator',
    operatorName: exc.operatorName,
    siteName: exc.siteName,
    startSmu: null,
    endSmu: null,
    hoursWorked: 0,
    bcmMoved: exc.totalBcm,
    isDozer: false,
    delayMinutes: 0,
    productionDelayMinutes: 0,
    engineeringDelayMinutes: 0,
    naturalDelayMinutes: 0,
    nonSiteDelayMinutes: 0,
    excavatorActivity: formatExcavatorSummary(exc, exc.totalBcm),
    siteGroupRole: 'excavator',
    loadsCount: exc.totalLoads,
    bladePasses: 0,
    status: 'completed',
    material: firstSetItem(exc.materials),
    blockMined: firstSetItem(exc.blockCodes),
  };
}

function appendUnseenDozerLogs(
  dozerRollMap: Map<string, DozerRollAccum>,
  seenMachineShiftKeys: Set<string>,
  rowMap: Map<string, ShiftReportRow>,
  machineOperationLogs: MachineOperationLogItem[]
): void {
  for (const [dozerKey, dr] of dozerRollMap.entries()) {
    if (seenMachineShiftKeys.has(dozerKey)) continue;
    seenMachineShiftKeys.add(dozerKey);
    machineOperationLogs.push(buildUnseenDozerLog(dozerKey, dr, rowMap));
  }
}

function buildUnseenDozerLog(
  dozerKey: string,
  dr: DozerRollAccum,
  rowMap: Map<string, ShiftReportRow>
): MachineOperationLogItem {
  const rollBcm = dr.hoursOperated * 250;
  if (rollBcm > 0) {
    getOrCreateShiftRow(rowMap, dr.siteName, dr.date, dr.shift).dozerRolloverBcm += rollBcm;
  }
  return {
    id: `dozer-${dozerKey}`,
    date: dr.date,
    shift: dr.shift,
    machineName: dr.machineName,
    machineType: 'Dozer',
    operatorName: dr.operatorName,
    siteName: dr.siteName,
    startSmu: null,
    endSmu: null,
    hoursWorked: dr.hoursOperated,
    bcmMoved: rollBcm,
    isDozer: true,
    delayMinutes: 0,
    productionDelayMinutes: 0,
    engineeringDelayMinutes: 0,
    naturalDelayMinutes: 0,
    nonSiteDelayMinutes: 0,
    excavatorActivity: formatRolloverActivity(rollBcm, dr.hoursOperated, dr.bladePasses),
    siteGroupRole: 'rollover',
    loadsCount: 0,
    bladePasses: dr.bladePasses,
    status: 'completed',
  };
}

function appendUnseenDumperLogs(
  dumperSummaryMap: Map<string, DumperSummaryAccum>,
  seenMachineShiftKeys: Set<string>,
  machineOperationLogs: MachineOperationLogItem[]
): void {
  for (const [dKey, dm] of dumperSummaryMap.entries()) {
    if (seenMachineShiftKeys.has(dKey)) continue;
    seenMachineShiftKeys.add(dKey);
    machineOperationLogs.push(buildUnseenDumperLog(dKey, dm));
  }
}

function buildUnseenDumperLog(dKey: string, dm: DumperSummaryAccum): MachineOperationLogItem {
  return {
    id: `dumper-${dKey}`,
    date: dm.date,
    shift: dm.shift,
    machineName: dm.machineName,
    machineType: dm.machineType,
    operatorName: 'Assigned Operator',
    siteName: dm.siteName,
    startSmu: null,
    endSmu: null,
    hoursWorked: 0,
    bcmMoved: dm.totalBcm,
    isDozer: false,
    delayMinutes: 0,
    productionDelayMinutes: 0,
    engineeringDelayMinutes: 0,
    naturalDelayMinutes: 0,
    nonSiteDelayMinutes: 0,
    excavatorActivity: formatDumperSummary(dm, dm.totalLoads, dm.totalBcm),
    siteGroupRole: 'site_machine',
    loadsCount: dm.totalLoads,
    bladePasses: 0,
    status: 'completed',
    material: firstSetItem(dm.materials),
    assignedExcavatorName: firstSetItem(dm.excavators),
  };
}

function applyStandAloneDelays(
  delays: Array<{ delay_date: string; shift_type: string; delay_minutes: number }>,
  rowMap: Map<string, ShiftReportRow>
): void {
  for (const d of delays) {
    getOrCreateShiftRow(rowMap, CANONICAL_DEFAULT_SITE, d.delay_date, d.shift_type).delayMin +=
      numOr(d.delay_minutes);
  }
}

function applyDailyLogs(ctx: ShiftReportContext): void {
  for (const dl of ctx.dailyLogs) {
    if (!ctx.isControlRoom && dl.department_id !== ctx.deptId) continue;
    applySingleDailyLog(dl, ctx);
  }
}

function hasAnyDailyLogMetric(
  mh: number,
  fl: number,
  pl: { coal_tonnes: number; waste_tonnes: number } | undefined,
  notes: string | null | undefined
): boolean {
  return mh > 0 || fl > 0 || Boolean(pl) || Boolean(notes);
}

function mergeDailyLogNotes(existing: string, incoming: string | null | undefined): string {
  if (!incoming) return existing;
  return existing ? `${existing} | ${incoming}` : incoming;
}

function applySingleDailyLog(dl: RawDailyLogRow, ctx: ShiftReportContext): void {
  const mh = ctx.machineHoursByLog.get(dl.id) ?? 0;
  const fl = ctx.fuelLogsByLog.get(dl.id) ?? 0;
  const pl = ctx.productionByLog.get(dl.id);
  if (!hasAnyDailyLogMetric(mh, fl, pl, dl.notes)) return;
  const row = getOrCreateShiftRow(ctx.rowMap, CANONICAL_DEFAULT_SITE, dl.log_date, dl.shift);
  if (row.hours === 0 && mh > 0) row.hours += mh;
  row.fuelLitres += fl;
  row.coalTonnes += numOr(pl?.coal_tonnes);
  row.wasteTonnes += numOr(pl?.waste_tonnes);
  row.notes = mergeDailyLogNotes(row.notes, dl.notes);
}

function finalizeShiftRows(
  rowMap: Map<string, ShiftReportRow>,
  assignmentBcmMap: Map<string, number>,
  loadBcmMap: Map<string, number>
): ShiftReportRow[] {
  for (const [k, row] of rowMap.entries()) {
    const assignBcm = assignmentBcmMap.get(k) ?? 0;
    const loadsBcm = loadBcmMap.get(k) ?? 0;
    row.haulBcm = Math.max(assignBcm, loadsBcm);
    row.totalBcm = row.haulBcm + row.dozerRolloverBcm;
  }
  return Array.from(rowMap.values()).sort(compareShiftRows);
}

function compareShiftRows(a: ShiftReportRow, b: ShiftReportRow): number {
  if (a.date !== b.date) return b.date.localeCompare(a.date);
  if (a.shift !== b.shift) return a.shift.localeCompare(b.shift);
  return a.site.localeCompare(b.site);
}

export function buildEngineeringAndExportPayloads(
  params: EngineeringAndExportPayloadsParams
): EngineeringAndExportPayloadsResult {
  const engineeringLogs = buildEngineeringLogs(params.breakdowns, params.engNotes);
  const coverage = computeFleetCoverage(params.completeness);
  const csvContent = buildCsvContent(params.shiftRows);
  const exportRows = buildExportRows(params.shiftRows);
  const pdfReportData = buildPdfReportData(params, exportRows);

  return {
    engineeringLogs,
    totalFleetCount: coverage.totalFleetCount,
    coveredFleetCount: coverage.coveredFleetCount,
    missingCoverage: coverage.missingCoverage,
    csvContent,
    exportRows,
    pdfReportData,
  };
}

function buildEngineeringLogs(
  breakdowns: RawBreakdownRow[],
  engNotes: RawEngineeringNoteRow[]
): EngineeringLogItem[] {
  return [
    ...breakdowns.map(mapBreakdownToEngineeringLog),
    ...engNotes.map(mapNoteToEngineeringLog),
  ].sort((a, b) => b.date.localeCompare(a.date));
}

function formatBreakdownAction(bd: RawBreakdownRow): string {
  if (bd.repair_notes) return bd.repair_notes;
  if (bd.status === 'completed') {
    return `Completed${bd.date_out ? ` on ${bd.date_out}` : ''}`;
  }
  return 'Active Engineering breakdown';
}

function mapBreakdownToEngineeringLog(bd: RawBreakdownRow): EngineeringLogItem {
  const isNight = Boolean(bd.time_in && Number.parseInt(bd.time_in.slice(0, 2), 10) >= 18);
  return {
    id: `bd-${bd.id}`,
    date: bd.date_in,
    shift: isNight ? 'night' : 'day',
    source: 'breakdown',
    machineName: strOr(bd.machine_name, bd.fleet_id),
    category: strOr(bd.machine_type, 'Breakdown'),
    severity: bd.status === 'active' ? 'high' : 'medium',
    status: bd.status === 'active' ? 'open' : 'resolved',
    description: `[${bd.fleet_id}] ${bd.reason}`,
    actionTaken: formatBreakdownAction(bd),
  };
}

function mapNoteToEngineeringLog(n: RawEngineeringNoteRow): EngineeringLogItem {
  const mObj = firstItem(n.machine);
  const isResolved = n.status === 'resolved' || n.status === 'closed';
  return {
    id: `note-${n.id}`,
    date: n.note_date,
    shift: normalizeShift(n.shift_type),
    source: 'engineering_note',
    machineName: strOr(mObj?.name, 'General Plant / Pit'),
    category: n.issue_type,
    severity: n.severity,
    status: isResolved ? 'resolved' : 'open',
    description: n.description,
    actionTaken: strOr(n.action_taken, ''),
  };
}

function computeFleetCoverage(completeness: ShiftCompleteness): FleetCoverageResult {
  const activeStatuses = completeness.statuses.filter((s) => !s.exempt);
  return {
    totalFleetCount: activeStatuses.length,
    coveredFleetCount: activeStatuses.filter((s) => s.hasEntry).length,
    missingCoverage: activeStatuses
      .filter((s) => !s.hasEntry)
      .map((s) => ({
        machineId: s.machineId,
        machineName: s.machineName,
        machineType: s.machineType,
        formPath: s.formPath,
        formLabel: s.formLabel,
      })),
  };
}

function buildCsvContent(shiftRows: ShiftReportRow[]): string {
  const csvRows = [
    [
      'Date',
      'Shift',
      'Site',
      'Hours',
      'Total Loads',
      'Haul BCM',
      'Dozer Roll-over BCM',
      'Total BCM',
      'Delay (min)',
      'Dozer Passes',
    ],
    ...shiftRows.map((r) => [
      r.date,
      r.shift,
      r.site,
      r.hours.toFixed(2),
      r.loads.toString(),
      r.haulBcm.toFixed(2),
      r.dozerRolloverBcm.toFixed(2),
      r.totalBcm.toFixed(2),
      r.delayMin.toString(),
      r.dozerPasses.toString(),
    ]),
  ];

  return csvRows
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');
}

function buildExportRows(shiftRows: ShiftReportRow[]): ShiftExportRow[] {
  return shiftRows.map((r) => ({
    Date: r.date,
    Shift: r.shift,
    Site: r.site,
    Hours: Number(r.hours.toFixed(2)),
    'Total Loads': r.loads,
    'Haul BCM': Number(r.haulBcm.toFixed(2)),
    'Dozer Roll-over BCM': Number(r.dozerRolloverBcm.toFixed(2)),
    'Total BCM': Number(r.totalBcm.toFixed(2)),
    'Delay (min)': r.delayMin,
    'Dozer Passes': r.dozerPasses,
  }));
}

function buildPdfReportData(
  params: EngineeringAndExportPayloadsParams,
  exportRows: ShiftExportRow[]
): PdfReportDataPayload {
  const totalHours = params.shiftRows.reduce((s, r) => s + r.hours, 0);
  const totalLoads = params.shiftRows.reduce((s, r) => s + r.loads, 0);
  const totalBcm = params.shiftRows.reduce((s, r) => s + r.totalBcm, 0);
  const totalDelayMin = params.shiftRows.reduce((s, r) => s + r.delayMin, 0);

  return {
    title: `${params.departmentDisplayName} Department Report`,
    subtitle: `Generated on ${params.todayStr} — Date range: ${params.fromDateStr} to ${params.toDateStr}`,
    kpis: [
      { label: 'Total Hours', value: `${totalHours.toFixed(1)} h` },
      { label: 'Total Loads', value: `${totalLoads.toLocaleString('en-US')}` },
      { label: 'Total Volume (BCM)', value: `${totalBcm.toFixed(1)} BCM` },
      { label: 'Delay Minutes', value: `${totalDelayMin.toLocaleString('en-US')} min` },
    ],
    tableHeaders: [
      'Date',
      'Shift',
      'Site',
      'Hours',
      'Loads',
      'Haul BCM',
      'Roll-over BCM',
      'Total BCM',
      'Delay (min)',
    ],
    tableRows: exportRows.map((r) => [
      r.Date,
      r.Shift,
      r.Site,
      r.Hours.toString(),
      r['Total Loads'].toString(),
      r['Haul BCM'].toString(),
      r['Dozer Roll-over BCM'].toString(),
      r['Total BCM'].toString(),
      r['Delay (min)'].toString(),
    ]),
  };
}
