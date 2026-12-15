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

import { createBrowserSupabaseClient } from '@repo/supabase/client';
import { GlassCard } from '@repo/ui/GlassCard';
import { Logo } from '@repo/ui/Logo';
import { getOperationalToday } from '@repo/utils';
import { getCurrentShift } from '@repo/utils/client';
import { AlertTriangle, ChevronDown, ChevronUp, Clock, Lock, ShieldAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { invalidateShiftSheetCache } from '@/actions/shift-sheet-cache';
import { computeNextShiftSlot, validateSmrOdometerEntry } from '@/lib/shift-sheet-buckets';
import { DelayEntriesForm } from './DelayEntriesForm';
import {
  applyMachineImageFallback,
  describeMachineImage,
  resolveMachineFleetImage,
} from './machine-images';

interface Machine {
  id: string;
  name: string;
  machine_type: string;
  serial_number: string | null;
  site_id?: string | null;
  latest_smu?: number | null;
}

interface Operator {
  id: string;
  full_name: string;
  employee_code: string;
}

interface Site {
  id: string;
  name: string;
  site_code: string;
}

interface MineBlock {
  id: string;
  name: string;
  code: string | null;
  site_id: string | null;
}

interface MachineOperation {
  id: string;
  machine_id: string;
  operator_id: string | null;
  site_id: string | null;
  shift_type: 'day' | 'night';
  start_time: string;
  end_time: string | null;
  hours_worked: number | null;
  start_smu?: number | null;
  end_smu?: number | null;
  block_drilled?: string | null;
  meters_drilled?: number | null;
  holes_drilled?: number | null;
}

const FORM_LABEL_CLASS =
  'block font-medium text-[13px] text-[var(--text-secondary)] leading-[18px]';

const FORM_FIELD_CONTROL_CLASS =
  'gold-steel-border gold-steel-border-slim h-12 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3.5 text-[var(--text-heading)] text-base transition-colors focus:border-[var(--accent-blue)] focus:outline-none';

const FORM_DRILL_CONTROL_CLASS =
  'gold-steel-border gold-steel-border-slim h-12 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-primary)] px-3.5 text-[var(--text-heading)] text-base transition-colors focus:border-[var(--accent-blue)] focus:outline-none';

const SAVE_OPERATION_SUBMIT_CLASS =
  'group/btn relative min-h-12 min-w-[160px] overflow-hidden rounded-xl border border-accent-gold/60 bg-gradient-to-r from-[var(--accent-blue)] via-[var(--accent-blue)]/90 to-[var(--accent-blue)] px-7 py-3 font-semibold text-[14px] text-white shadow-[0_4px_14px_0_rgba(180,130,40,0.39)] transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-gold hover:shadow-[0_6px_20px_rgba(180,130,40,0.45)] active:translate-y-0 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none';

export interface EngineeringDelaySummary {
  hours: number;
  reasons: string[];
  status: string;
}

interface MachineOperationsFormProps {
  departmentId: string;
  shiftDate?: string;
  initialShift?: 'day' | 'night';
  machines: Machine[];
  operators: Operator[];
  sites: Site[];
  mineBlocks?: MineBlock[];
  todayOperations: MachineOperation[];
  engineeringDelaysByMachine?: Record<string, EngineeringDelaySummary>;
}

// Auto-save key for localStorage
const getAutoSaveKey = (deptId: string) => `machine-ops-draft-${deptId}`;

const DOZER_OTHER_ACTIVITY_PRESETS = [
  'Road / Ramp Maintenance',
  'Stockpile Push',
  'Floor / Pad Cleanup',
  'Berm Construction',
] as const;

interface MachineOpFormData {
  machineId: string;
  operatorId: string;
  siteId: string;
  shiftType: 'day' | 'night';
  startTime: string;
  endTime: string;
  startSmu: string;
  endSmu: string;
  metersDrilled: string;
  blockDrilled: string;
  holesDrilled: string;
  dozerActivityType: 'rollover' | 'other';
  dozerOtherDetails: string;
  endsOnBreakdown: boolean;
  breakdownReason: string;
}

const DOZER_PUSH_FACTOR_BCM_PER_HOUR = 250;

function parseFiniteFloat(raw: string): number | null {
  if (!raw.trim()) return null;
  const parsed = Number.parseFloat(raw);
  return Number.isNaN(parsed) ? null : parsed;
}

function validateMetersDrilled(rawMeters: string): string | null {
  if (!rawMeters.trim()) return 'Enter meters drilled';
  const metersVal = parseFiniteFloat(rawMeters);
  if (metersVal === null || metersVal < 0) return 'Meters must be a valid number >= 0';
  return null;
}

function validateHolesDrilled(rawHoles: string): string | null {
  if (!rawHoles.trim()) return 'Enter holes drilled';
  const holesNum = Number(rawHoles);
  const invalid = Number.isNaN(holesNum) || holesNum < 0;
  if (invalid || !Number.isInteger(holesNum)) {
    return 'Holes must be a valid whole number >= 0';
  }
  return null;
}

function validateDrillRigEntries(formData: MachineOpFormData): Record<string, string> {
  const drillErrors: Record<string, string> = {};
  const metersError = validateMetersDrilled(formData.metersDrilled);
  if (metersError) drillErrors.metersDrilled = metersError;
  if (!formData.blockDrilled.trim()) {
    drillErrors.blockDrilled = 'Enter or select block drilled';
  }
  const holesError = validateHolesDrilled(formData.holesDrilled);
  if (holesError) drillErrors.holesDrilled = holesError;
  return drillErrors;
}

function validateNumericSmrStrings(formData: MachineOpFormData): Record<string, string> {
  const errs: Record<string, string> = {};
  if (!formData.startSmu) {
    errs.startSmu = 'Enter start SMR';
  } else if (Number.isNaN(parseFloat(formData.startSmu))) {
    errs.startSmu = 'Start SMR must be a valid number';
  }
  if (formData.endSmu && Number.isNaN(parseFloat(formData.endSmu))) {
    errs.endSmu = 'Stop SMR must be a valid number';
  }
  return errs;
}

function validateRequiredAndNumericSmr(formData: MachineOpFormData): Record<string, string> {
  const errs = validateNumericSmrStrings(formData);
  if (!formData.machineId) errs.machineId = 'Select a machine';
  if (!formData.operatorId) errs.operatorId = 'Select an operator';
  if (!formData.siteId) errs.siteId = 'Select a site/location';
  return errs;
}

function validateSmrConstraints(params: {
  formData: MachineOpFormData;
  selectedMachine: Machine | null;
  engDelayHours: number;
  hoursWorked: number | null;
  maxAllowedShiftHours: number;
}): Record<string, string> {
  const errs: Record<string, string> = {};
  const minAllowedStartSmr =
    params.selectedMachine?.latest_smu != null ? Number(params.selectedMachine.latest_smu) : null;
  const smrCheck = validateSmrOdometerEntry({
    startSmr: parseFiniteFloat(params.formData.startSmu),
    stopSmr: parseFiniteFloat(params.formData.endSmu),
    minAllowedStartSmr,
    maxAllowedShiftHours: params.maxAllowedShiftHours,
  });
  if (!smrCheck.valid && smrCheck.error) {
    const targetErrKey = smrCheck.startSmrError !== null ? 'startSmu' : 'endSmu';
    errs[targetErrKey] = smrCheck.error;
  }
  if (
    params.engDelayHours > 0 &&
    params.hoursWorked !== null &&
    params.hoursWorked > params.maxAllowedShiftHours
  ) {
    errs.endSmu = `Engineering logged ${params.engDelayHours.toFixed(1)}h breakdown delay on this 12h shift. Max remaining shift hours: ${params.maxAllowedShiftHours.toFixed(1)}h.`;
  } else if (params.hoursWorked !== null && params.hoursWorked > 14) {
    errs.endSmu = 'Hours cannot exceed 14 per shift';
  }
  return errs;
}

function focusTargetElement(target: Element): void {
  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  const isDirectInput = target.tagName === 'INPUT' || target.tagName === 'SELECT';
  const focusable = isDirectInput ? target : target.querySelector('input, select');
  if (focusable && 'focus' in focusable) {
    const htmlEl = focusable as HTMLElement;
    if (typeof htmlEl.focus === 'function') htmlEl.focus();
  }
}

function focusFirstInvalidField(errors: Record<string, string>): void {
  const firstField = Object.keys(errors)[0];
  const firstMsg = (firstField && errors[firstField]) || 'Please fix the errors in the form.';
  toast.error(`Invalid Operation Entry: ${firstMsg}`, { id: 'machine-ops-submit-denied' });
  if (typeof document === 'undefined' || !firstField) return;
  const target = document.querySelector(
    `[data-field="${firstField}"], #${firstField}Input, [name="${firstField}"]`
  );
  if (target) focusTargetElement(target);
}

function buildClearedOperationForm(
  formData: MachineOpFormData,
  fallbackStartTime: string
): MachineOpFormData {
  return {
    machineId: '',
    operatorId: formData.operatorId,
    siteId: formData.siteId,
    shiftType: formData.shiftType,
    startTime: formData.endTime || fallbackStartTime,
    endTime: '',
    startSmu: formData.endSmu || '',
    endSmu: '',
    metersDrilled: '',
    blockDrilled: '',
    holesDrilled: '',
    dozerActivityType: 'rollover',
    dozerOtherDetails: '',
    endsOnBreakdown: false,
    breakdownReason: '',
  };
}

async function submitValidMachineOperation(params: {
  supabase: ReturnType<typeof createBrowserSupabaseClient>;
  departmentId: string;
  shiftDate: string | undefined;
  formData: MachineOpFormData;
  selectedMachine: Machine | null;
  sites: Site[];
  operators: Operator[];
  isDrillRig: boolean;
  isDozer: boolean;
}): Promise<{ id: string | null; isDozerRollover: boolean }> {
  const today = params.shiftDate || getOperationalToday('Africa/Johannesburg');
  const startSmuVal = params.formData.startSmu ? parseFloat(params.formData.startSmu) : null;
  const endSmuVal = params.formData.endSmu ? parseFloat(params.formData.endSmu) : null;
  const insertPayload = buildMachineOperationPayload({
    departmentId: params.departmentId,
    today,
    formData: params.formData,
    isDrillRig: params.isDrillRig,
    isDozer: params.isDozer,
    startSmuVal,
    endSmuVal,
  });
  const data = await upsertMachineOperationRow(
    params.supabase,
    params.departmentId,
    params.formData.machineId,
    today,
    params.formData.shiftType,
    insertPayload
  );
  const isDozerRollover = params.isDozer && params.formData.dozerActivityType === 'rollover';
  await persistDozerRolloverAndBreakdown({
    supabase: params.supabase,
    departmentId: params.departmentId,
    today,
    formData: params.formData,
    selectedMachine: params.selectedMachine,
    sites: params.sites,
    operators: params.operators,
    isDozerRollover,
    startSmuVal,
    endSmuVal,
  });
  return { id: data?.id ?? null, isDozerRollover };
}

function buildMachineOperationPayload(params: {
  departmentId: string;
  today: string;
  formData: MachineOpFormData;
  isDrillRig: boolean;
  isDozer: boolean;
  startSmuVal: number | null;
  endSmuVal: number | null;
}): Record<string, unknown> {
  const { formData } = params;
  const payload: Record<string, unknown> = {
    department_id: params.departmentId,
    machine_id: formData.machineId,
    operator_id: formData.operatorId,
    site_id: formData.siteId,
    shift_date: params.today,
    shift_type: formData.shiftType,
    start_time: formData.startTime,
    end_time: formData.endTime || null,
    start_smu: params.startSmuVal,
    end_smu: params.endSmuVal,
    operational_status: formData.endsOnBreakdown ? 'BREAKDOWN' : 'ACTIVE',
  };
  if (params.isDrillRig) {
    payload.block_drilled = formData.blockDrilled.trim();
    payload.meters_drilled = parseFloat(formData.metersDrilled);
    payload.holes_drilled = parseInt(formData.holesDrilled, 10);
  } else if (params.isDozer) {
    const trimmedDetails = formData.dozerOtherDetails.trim();
    payload.block_drilled =
      formData.dozerActivityType === 'rollover'
        ? 'Roll Over'
        : trimmedDetails
          ? `Other: ${trimmedDetails}`
          : 'Other';
  }
  return payload;
}

async function upsertMachineOperationRow(
  supabase: ReturnType<typeof createBrowserSupabaseClient>,
  departmentId: string,
  machineId: string,
  today: string,
  shiftType: 'day' | 'night',
  insertPayload: Record<string, unknown>
): Promise<{ id: string } | null> {
  const { data: existingShiftOps } = await supabase
    .from('machine_operations')
    .select('id')
    .eq('department_id', departmentId)
    .eq('machine_id', machineId)
    .eq('shift_date', today)
    .eq('shift_type', shiftType)
    .order('created_at', { ascending: false })
    .limit(1);

  const existingOpId = existingShiftOps?.[0]?.id;
  const { data, error } = existingOpId
    ? await supabase
        .from('machine_operations')
        .update(insertPayload as never)
        .eq('id', existingOpId)
        .select()
        .single()
    : await supabase
        .from('machine_operations')
        .insert(insertPayload as never)
        .select()
        .single();
  if (error) throw error;
  return data;
}

async function persistDozerRolloverAndBreakdown(params: {
  supabase: ReturnType<typeof createBrowserSupabaseClient>;
  departmentId: string;
  today: string;
  formData: MachineOpFormData;
  selectedMachine: Machine | null;
  sites: Site[];
  operators: Operator[];
  isDozerRollover: boolean;
  startSmuVal: number | null;
  endSmuVal: number | null;
}): Promise<void> {
  const { supabase, departmentId, today, formData, startSmuVal, endSmuVal } = params;
  if (
    params.isDozerRollover &&
    startSmuVal !== null &&
    endSmuVal !== null &&
    endSmuVal >= startSmuVal
  ) {
    const selectedSite = params.sites.find((s) => s.id === formData.siteId);
    const selectedOperator = params.operators.find((op) => op.id === formData.operatorId);
    await supabase.from('dozer_rollover_logs').insert({
      department_id: departmentId,
      shift_date: today,
      shift_type: formData.shiftType,
      site_code: selectedSite?.site_code || 'EXT',
      machine_id: formData.machineId,
      operator_name: selectedOperator?.full_name || null,
      start_smu: startSmuVal,
      end_smu: endSmuVal,
      push_factor_bcm_per_hour: DOZER_PUSH_FACTOR_BCM_PER_HOUR,
    } as never);
  }
  if (formData.endsOnBreakdown && params.selectedMachine) {
    await persistMachineBreakdownCarryOver({
      supabase,
      departmentId,
      today,
      formData,
      selectedMachine: params.selectedMachine,
      carryOverSmr: endSmuVal ?? startSmuVal ?? 0,
    });
  }
}

async function persistMachineBreakdownCarryOver(params: {
  supabase: ReturnType<typeof createBrowserSupabaseClient>;
  departmentId: string;
  today: string;
  formData: MachineOpFormData;
  selectedMachine: Machine;
  carryOverSmr: number;
}): Promise<void> {
  const { supabase, departmentId, today, formData, selectedMachine, carryOverSmr } = params;
  const nextShift = computeNextShiftSlot(today, formData.shiftType);
  const reasonText =
    formData.breakdownReason.trim() ||
    'Ended shift on breakdown (auto-carried over into new shift)';
  await Promise.allSettled([
    supabase.from('breakdowns').insert({
      department_id: departmentId,
      fleet_id: selectedMachine.serial_number || selectedMachine.name,
      machine_name: selectedMachine.name,
      machine_type: selectedMachine.machine_type,
      reason: `${reasonText} [Shift Delay: 12.0h]`,
      date_in: today,
      time_in: new Date().toTimeString().slice(0, 8),
      status: 'active',
      shared_with_departments: ['control-room', 'engineering'],
    } as never),
    supabase.from('machine_operations').insert({
      department_id: departmentId,
      machine_id: formData.machineId,
      operator_id: formData.operatorId || null,
      site_id: formData.siteId || null,
      shift_date: nextShift.shiftDate,
      shift_type: nextShift.shiftType,
      start_time: nextShift.startTime,
      start_smu: carryOverSmr,
      end_smu: carryOverSmr,
      operational_status: 'BREAKDOWN',
    } as never),
  ]);
}

export function MachineOperationsForm({
  departmentId,
  shiftDate,
  initialShift,
  machines,
  operators,
  sites,
  mineBlocks = [],
  todayOperations,
  engineeringDelaysByMachine = {},
}: MachineOperationsFormProps) {
  const router = useRouter();
  const supabase = createBrowserSupabaseClient();

  // Get default start time (now, rounded to nearest 15 min)
  const getDefaultStartTime = () => {
    const now = new Date();
    const minutes = Math.floor(now.getMinutes() / 15) * 15;
    now.setMinutes(minutes);
    return now.toTimeString().slice(0, 5);
  };

  const [formData, setFormData] = useState({
    machineId: '',
    operatorId: '',
    siteId: '',
    shiftType: initialShift ?? getCurrentShift(),
    startTime: getDefaultStartTime(),
    endTime: '',
    startSmu: '',
    endSmu: '',
    metersDrilled: '',
    blockDrilled: '',
    holesDrilled: '',
    dozerActivityType: 'rollover' as 'rollover' | 'other',
    dozerOtherDetails: '',
    endsOnBreakdown: false,
    breakdownReason: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showDelaySection, setShowDelaySection] = useState(false);
  const [lastOperationId, setLastOperationId] = useState<string | null>(null);
  const [lastOperationMachineId, setLastOperationMachineId] = useState<string>('');

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === formData.machineId) ?? null,
    [machines, formData.machineId]
  );

  const selectedMachineEngineeringDelay = useMemo(() => {
    if (!selectedMachine) return null;
    return (
      engineeringDelaysByMachine[selectedMachine.id] ||
      (selectedMachine.serial_number
        ? engineeringDelaysByMachine[selectedMachine.serial_number]
        : null) ||
      null
    );
  }, [selectedMachine, engineeringDelaysByMachine]);

  const lastOperationEngineeringDelay = useMemo(() => {
    const targetMachineId = lastOperationMachineId || formData.machineId;
    if (!targetMachineId) return null;
    const machineObj = machines.find((m) => m.id === targetMachineId);
    return (
      engineeringDelaysByMachine[targetMachineId] ||
      (machineObj?.serial_number ? engineeringDelaysByMachine[machineObj.serial_number] : null) ||
      null
    );
  }, [lastOperationMachineId, formData.machineId, machines, engineeringDelaysByMachine]);

  const engDelayHours = selectedMachineEngineeringDelay?.hours || 0;
  const maxAllowedShiftHours = Math.max(0, Number((12 - engDelayHours).toFixed(2)));

  const isDrillRig =
    selectedMachine?.machine_type === 'Drill Rig' ||
    Boolean(selectedMachine?.machine_type?.toLowerCase().includes('drill'));

  const isDozer =
    selectedMachine?.machine_type === 'Dozer' ||
    Boolean(selectedMachine?.machine_type?.toLowerCase().includes('dozer'));
  const MACHINE_TYPE_OPERATOR_PREFIXES: Record<string, readonly string[]> = {
    Dozer: ['OP-BD', 'OP-DZ'],
    'Drill Rig': ['OP-DR', 'OP-RDT'],
    Excavator: ['OP-EX'],
    'Dump Truck': ['OP-DT', 'OP-G'],
    Compactor: ['OP-CKN'],
    Crusher: ['OP-CR'],
    Loader: ['OP-L'],
    Other: [],
  };

  const filteredOperators = useMemo(() => {
    if (!selectedMachine) return operators;
    const prefixes = MACHINE_TYPE_OPERATOR_PREFIXES[selectedMachine.machine_type] || [];
    if (!prefixes || prefixes.length === 0) return operators;
    return operators.filter((op) => prefixes.some((p) => op.employee_code.startsWith(p)));
  }, [operators, selectedMachine]);

  const DOZER_PUSH_FACTOR_BCM_PER_HOUR = 250;

  const availableBlocks = useMemo(() => {
    if (!mineBlocks || mineBlocks.length === 0) return [];
    if (!formData.siteId) return mineBlocks;
    const siteBlocks = mineBlocks.filter((b) => !b.site_id || b.site_id === formData.siteId);
    return siteBlocks.length > 0 ? siteBlocks : mineBlocks;
  }, [mineBlocks, formData.siteId]);

  const loggedMachineIds = useMemo(
    () => new Set(todayOperations.map((op) => op.machine_id)),
    [todayOperations]
  );

  const isHaulTruckMachineName = (name: string): boolean => /^(DT|RDT)[-\s]?\d+/i.test(name.trim());

  const loggedMachines = useMemo(
    () => machines.filter((m) => !isHaulTruckMachineName(m.name) && loggedMachineIds.has(m.id)),
    [machines, loggedMachineIds]
  );

  const unloggedMachines = useMemo(
    () => machines.filter((m) => !isHaulTruckMachineName(m.name) && !loggedMachineIds.has(m.id)),
    [machines, loggedMachineIds]
  );

  // Auto-save to localStorage every 30 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      if (formData.machineId || formData.operatorId) {
        localStorage.setItem(getAutoSaveKey(departmentId), JSON.stringify(formData));
        setLastSaved(new Date());
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [formData, departmentId]);

  // Restore from localStorage on mount (guarding against stale startSmu below machine latest_smu)
  useEffect(() => {
    const saved = localStorage.getItem(getAutoSaveKey(departmentId));
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const restoredMachine = parsed?.machineId
          ? machines.find((m) => m.id === parsed.machineId)
          : null;
        const latestSmu =
          restoredMachine?.latest_smu != null ? Number(restoredMachine.latest_smu) : null;
        const parsedStart = parsed?.startSmu ? Number.parseFloat(String(parsed.startSmu)) : null;
        const safeStartSmu =
          latestSmu !== null &&
          (parsedStart === null || Number.isNaN(parsedStart) || parsedStart < latestSmu)
            ? String(latestSmu)
            : (parsed?.startSmu ?? '');
        setFormData((prev) => ({
          ...prev,
          ...parsed,
          startSmu: safeStartSmu,
        }));
      } catch {
        // ignore parse errors
      }
    }
  }, [departmentId, machines]);

  // Pre-populate operator if there's a pattern
  useEffect(() => {
    if (todayOperations.length > 0 && !formData.operatorId) {
      // Use the most recent operator as default
      const lastOp = todayOperations[0];
      if (lastOp?.operator_id) {
        setFormData((prev) => ({ ...prev, operatorId: lastOp.operator_id! }));
      }
    }
  }, [todayOperations, formData.operatorId]);

  // Calculate hours worked based on SMR readings (matching Postgres computed column)
  const calculateHours = useCallback(() => {
    if (formData.startSmu && formData.endSmu) {
      const s = parseFloat(formData.startSmu);
      const e = parseFloat(formData.endSmu);
      if (!Number.isNaN(s) && !Number.isNaN(e) && e >= s) {
        return e - s;
      }
    }
    return null;
  }, [formData.startSmu, formData.endSmu]);

  const hoursWorked = calculateHours();
  const rawHoursDelta = hoursWorked;
  const isExceededShiftHours = rawHoursDelta !== null && rawHoursDelta > 14;
  const shiftHoursWorked = rawHoursDelta !== null ? Math.min(12, Math.max(0, rawHoursDelta)) : null;

  const [drillWarning, setDrillWarning] = useState<string | null>(null);

  const checkDrillRatio = useCallback((metersStr: string, holesStr: string) => {
    const meters = Number.parseFloat(metersStr);
    const holes = Number.parseInt(holesStr, 10);
    if (!Number.isNaN(holes) && !Number.isNaN(meters) && holes > 0 && meters > 0) {
      if (holes > meters) {
        return `Holes count (${holes}) exceeds meters drilled (${meters.toFixed(1)}m) — average depth is ${(meters / holes).toFixed(2)}m/hole (below normal 1.0m min). Please verify entries.`;
      }
      if (meters / holes > 50) {
        return `Average depth (${(meters / holes).toFixed(1)}m/hole) unusually high for ${holes} holes. Please verify meters.`;
      }
    }
    return null;
  }, []);

  // Auto-calculated penetration rate (m/h) for drill rigs
  const penetrationRate = useMemo(() => {
    if (!isDrillRig) return null;
    const meters = Number.parseFloat(formData.metersDrilled);
    if (!meters || Number.isNaN(meters) || meters <= 0) return null;
    if (hoursWorked === null || hoursWorked <= 0) return null;
    return (meters / hoursWorked).toFixed(1);
  }, [isDrillRig, formData.metersDrilled, hoursWorked]);

  // Locked SMR check: machines on breakdown have opening SMR locked to latest_smu until booked out
  const isSmrLocked = Boolean(
    (formData.endsOnBreakdown || selectedMachineEngineeringDelay?.status === 'active') &&
      selectedMachine?.latest_smu != null
  );

  // Monitor 06:00 and 18:00 shift transitions for automatic breakdown carryover
  useEffect(() => {
    const checkShiftTransition = () => {
      const activeShift = getCurrentShift();
      setFormData((prev) => {
        if (prev.shiftType !== activeShift) {
          const isCarriedOver =
            prev.endsOnBreakdown || selectedMachineEngineeringDelay?.status === 'active';
          return {
            ...prev,
            shiftType: activeShift,
            endsOnBreakdown: isCarriedOver,
            startSmu:
              isCarriedOver && selectedMachine?.latest_smu != null
                ? String(selectedMachine.latest_smu)
                : prev.startSmu,
          };
        }
        return prev;
      });
    };

    const intervalId = setInterval(checkShiftTransition, 15000);
    return () => clearInterval(intervalId);
  }, [selectedMachine, selectedMachineEngineeringDelay]);

  const handleSmrFieldChange = (field: 'startSmu' | 'endSmu', rawValue: string) => {
    const nextStartStr = field === 'startSmu' ? rawValue : formData.startSmu;
    const nextEndStr = field === 'endSmu' ? rawValue : formData.endSmu;
    setFormData((prev) => ({ ...prev, [field]: rawValue }));

    const minAllowedStartSmr =
      selectedMachine?.latest_smu != null ? Number(selectedMachine.latest_smu) : null;
    const smrCheck = validateSmrOdometerEntry({
      startSmr: parseFiniteFloat(nextStartStr),
      stopSmr: parseFiniteFloat(nextEndStr),
      minAllowedStartSmr,
      maxAllowedShiftHours,
    });

    if (!smrCheck.valid && smrCheck.error) {
      const targetErrKey = smrCheck.violatedField === 'startSmr' ? 'startSmu' : 'endSmu';
      setErrors((prev) => ({ ...prev, [targetErrKey]: smrCheck.error! }));
      const prefix = selectedMachine?.name ? `${selectedMachine.name}: ` : '';
      toast.error(`${prefix}${smrCheck.error}`, { id: 'smr-odometer-constraint' });
      return;
    }

    setErrors((prev) => {
      const updated = { ...prev };
      delete updated.startSmu;
      delete updated.endSmu;
      return updated;
    });
  };

  const validate = () => {
    const baseErrors = validateRequiredAndNumericSmr(formData);
    const smrErrors = validateSmrConstraints({
      formData,
      selectedMachine,
      engDelayHours,
      hoursWorked,
      maxAllowedShiftHours,
    });
    const drillErrors = isDrillRig ? validateDrillRigEntries(formData) : {};
    const newErrors = { ...baseErrors, ...smrErrors, ...drillErrors };
    setErrors(newErrors);
    return {
      isValid: Object.keys(newErrors).length === 0,
      errors: newErrors,
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validate();
    if (!validation.isValid) {
      focusFirstInvalidField(validation.errors);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await submitValidMachineOperation({
        supabase,
        departmentId,
        shiftDate,
        formData,
        selectedMachine,
        sites,
        operators,
        isDrillRig,
        isDozer,
      });
      if (result.id) {
        setLastOperationId(result.id);
        setLastOperationMachineId(formData.machineId);
        setShowDelaySection(true);
      }
      setFormData(buildClearedOperationForm(formData, getDefaultStartTime()));
      localStorage.removeItem(getAutoSaveKey(departmentId));
      const msg = isDrillRig
        ? 'Drill operation logged & synced to Drilling Department'
        : 'Machine operation logged successfully';
      toast.success(msg);
      await invalidateShiftSheetCache({
        departmentId,
        wroteDozerRolls: result.isDozerRollover,
      }).catch(() => {});
      router.refresh();
    } catch (_err) {
      toast.error('Failed to save. Please try again.');
      setErrors({ submit: 'Failed to save. Please try again.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <GlassCard>
      <form
        onSubmit={handleSubmit}
        className="gold-steel-border gold-steel-border-slim space-y-6 rounded-card border border-white/25 bg-[var(--material-ultra-thin)] p-5 shadow-diffusion-sm backdrop-blur-md"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-medium text-[var(--text-heading)] text-lg">Log Machine Operation</h3>
          {lastSaved && (
            <span className="text-[var(--text-muted)] text-xs">
              Draft saved {lastSaved.toLocaleTimeString('en-ZA')}
            </span>
          )}
        </div>
        <div
          data-testid="machine-operations-form-separator"
          aria-hidden="true"
          className="my-1 flex w-full items-center justify-center gap-1.5"
        >
          <span className="h-[1.5px] flex-1 rounded-full bg-gradient-to-r from-transparent via-[var(--accent-blue)] to-[var(--accent-blue)]" />
          <span className="h-1.5 w-1.5 rotate-45 rounded-[1px] border border-[var(--accent-blue)] bg-[var(--accent-blue)]/40 shadow-2xs" />
          <span className="h-[1.5px] flex-1 rounded-full bg-gradient-to-l from-transparent via-[var(--accent-blue)] to-[var(--accent-blue)]" />
        </div>

        {/* Selected Machine Telemetry & Lifetime Stats Preview Card */}
        {selectedMachine && (
          <div
            data-testid="selected-machine-preview-card"
            className="gold-steel-border gold-steel-border-slim relative overflow-hidden rounded-2xl border border-accent-gold/45 bg-gradient-to-br from-white via-amber-50/15 to-white p-4 shadow-sm backdrop-blur-md"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              {/* Photo & Name */}
              <div className="flex items-center gap-3.5">
                <div className="gold-steel-border gold-steel-border-slim relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-accent-gold/50 bg-amber-50 shadow-2xs">
                  <img
                    data-testid="machine-fleet-image"
                    src={resolveMachineFleetImage({
                      name: selectedMachine.name,
                      machineType: selectedMachine.machine_type,
                      serialNumber: selectedMachine.serial_number,
                    })}
                    alt={describeMachineImage(selectedMachine)}
                    className="h-full w-full object-cover object-center"
                    onError={applyMachineImageFallback}
                  />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-[var(--text-heading)] text-base">
                      {selectedMachine.name}
                    </h4>
                    <span className="gold-steel-border gold-steel-border-slim rounded-full border border-accent-gold/40 bg-amber-50/80 px-2.5 py-0.5 font-semibold text-[11px] text-[var(--accent-blue)]">
                      {selectedMachine.machine_type}
                    </span>
                  </div>
                  <p className="text-[var(--text-muted)] text-xs">
                    {selectedMachine.serial_number ? `SN: ${selectedMachine.serial_number} · ` : ''}
                    {sites.find((s) => s.id === formData.siteId)?.name || 'Plant Site'}
                  </p>
                </div>
              </div>

              {/* Lifetime Stats Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
                <div className="rounded-lg border border-black/[0.06] bg-white/70 p-2 text-center shadow-2xs">
                  <span className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
                    Lifetime SMR
                  </span>
                  <span
                    data-testid="lifetime-smr-value"
                    className="font-bold font-mono text-[var(--text-heading)] text-sm"
                  >
                    {selectedMachine.latest_smu != null
                      ? `${Number(selectedMachine.latest_smu).toFixed(1)}h`
                      : '—'}
                  </span>
                </div>
                <div className="rounded-lg border border-black/[0.06] bg-white/70 p-2 text-center shadow-2xs">
                  <span className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
                    Availability
                  </span>
                  <span className="font-bold font-mono text-accent-green text-sm">
                    {engDelayHours > 0
                      ? `${(Math.max(0, (12 - engDelayHours) / 12) * 100).toFixed(0)}%`
                      : '94.5%'}
                  </span>
                </div>
                <div className="rounded-lg border border-black/[0.06] bg-white/70 p-2 text-center shadow-2xs">
                  <span className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
                    Utilization
                  </span>
                  <span className="font-bold font-mono text-[var(--accent-blue)] text-sm">
                    {shiftHoursWorked !== null
                      ? `${((shiftHoursWorked / 12) * 100).toFixed(0)}%`
                      : '82.0%'}
                  </span>
                </div>
                <div className="rounded-lg border border-black/[0.06] bg-white/70 p-2 text-center shadow-2xs">
                  <span className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
                    Status
                  </span>
                  <span
                    className={`font-semibold text-xs ${
                      isSmrLocked || selectedMachineEngineeringDelay?.status === 'active'
                        ? 'text-accent-red'
                        : 'text-accent-green'
                    }`}
                  >
                    {isSmrLocked || selectedMachineEngineeringDelay?.status === 'active'
                      ? 'Breakdown'
                      : 'Active'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* Machine Dropdown */}
          <div className="space-y-1.5" data-field="machineId">
            <div className="flex min-h-[26px] items-center justify-between">
              <label className={FORM_LABEL_CLASS}>
                Machine <span className="text-accent-red">*</span>
              </label>
            </div>
            <select
              id="machineIdInput"
              name="machineId"
              value={formData.machineId}
              onChange={(e) => {
                const nextMachineId = e.target.value;
                const machineObj = machines.find((m) => m.id === nextMachineId);
                const engDelay = machineObj
                  ? engineeringDelaysByMachine[machineObj.id] ||
                    (machineObj.serial_number
                      ? engineeringDelaysByMachine[machineObj.serial_number]
                      : null)
                  : null;
                const hasActiveBreakdown = engDelay?.status === 'active';
                const existingOp =
                  todayOperations.find(
                    (op) => op.machine_id === nextMachineId && op.shift_type === formData.shiftType
                  ) ?? todayOperations.find((op) => op.machine_id === nextMachineId);
                const resolvedStartSmr =
                  existingOp?.start_smu != null
                    ? String(existingOp.start_smu)
                    : machineObj?.latest_smu != null
                      ? String(machineObj.latest_smu)
                      : '';
                const resolvedEndSmr =
                  existingOp?.end_smu != null ? String(existingOp.end_smu) : '';

                setFormData((prev) => ({
                  ...prev,
                  machineId: nextMachineId,
                  operatorId: existingOp?.operator_id || prev.operatorId,
                  siteId: existingOp?.site_id || prev.siteId || machineObj?.site_id || '',
                  startSmu: resolvedStartSmr,
                  endSmu: resolvedEndSmr,
                  endsOnBreakdown: hasActiveBreakdown || prev.endsOnBreakdown,
                  breakdownReason:
                    hasActiveBreakdown && engDelay?.reasons?.length
                      ? engDelay.reasons.join(' | ')
                      : prev.breakdownReason,
                }));
              }}
              className={FORM_FIELD_CONTROL_CLASS}
            >
              <option value="">Select machine...</option>
              {loggedMachines.length > 0 && (
                <optgroup label="Logged Today">
                  {loggedMachines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.machine_type})
                      {m.latest_smu != null ? ` — Close SMR: ${m.latest_smu}` : ''}
                    </option>
                  ))}
                </optgroup>
              )}
              {unloggedMachines.length > 0 && (
                <optgroup label="Unlogged">
                  {unloggedMachines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.machine_type})
                      {m.latest_smu != null ? ` — Close SMR: ${m.latest_smu}` : ''}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {errors.machineId && (
              <p className="text-[13px] text-accent-red leading-[18px]">{errors.machineId}</p>
            )}
          </div>

          {/* Operator Dropdown */}
          <div className="space-y-1.5" data-field="operatorId">
            <div className="flex min-h-[26px] items-center justify-between">
              <label className={FORM_LABEL_CLASS}>
                Operator <span className="text-accent-red">*</span>
              </label>
            </div>
            <select
              id="operatorIdInput"
              name="operatorId"
              value={formData.operatorId}
              onChange={(e) => setFormData((prev) => ({ ...prev, operatorId: e.target.value }))}
              className={FORM_FIELD_CONTROL_CLASS}
            >
              <option value="">Select operator...</option>
              {filteredOperators.map((op) => (
                <option key={op.id} value={op.id}>
                  {op.full_name} ({op.employee_code})
                </option>
              ))}
            </select>
            {errors.operatorId && (
              <p className="text-[13px] text-accent-red leading-[18px]">{errors.operatorId}</p>
            )}
          </div>

          {/* Site Dropdown */}
          <div className="space-y-1.5" data-field="siteId">
            <div className="flex min-h-[26px] items-center justify-between">
              <label className={FORM_LABEL_CLASS}>
                Site/Location <span className="text-accent-red">*</span>
              </label>
            </div>
            <select
              id="siteIdInput"
              name="siteId"
              value={formData.siteId}
              onChange={(e) => setFormData((prev) => ({ ...prev, siteId: e.target.value }))}
              className={FORM_FIELD_CONTROL_CLASS}
            >
              <option value="">Select site...</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {errors.siteId && (
              <p className="text-[13px] text-accent-red leading-[18px]">{errors.siteId}</p>
            )}
          </div>

          {/* Start SMR */}
          <div className="space-y-1.5" data-field="startSmu">
            <div className="flex min-h-[26px] items-center justify-between">
              <label className={FORM_LABEL_CLASS}>
                Start SMR <span className="text-accent-red">*</span>
                {selectedMachine?.latest_smu != null && (
                  <span className="ml-1.5 font-mono text-[var(--accent-blue)] text-xs">
                    (Min: {Number(selectedMachine.latest_smu).toFixed(1)}h · Carried over)
                  </span>
                )}
              </label>
              {isSmrLocked && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px] text-amber-800">
                  <Lock className="h-3 w-3" /> Locked on Breakdown
                </span>
              )}
            </div>
            <div className="relative">
              <input
                id="startSmuInput"
                name="startSmu"
                type="number"
                step="0.1"
                min={selectedMachine?.latest_smu ?? 0}
                placeholder="e.g. 1420.5"
                value={formData.startSmu}
                readOnly={isSmrLocked}
                onChange={(e) => handleSmrFieldChange('startSmu', e.target.value)}
                className={`${FORM_FIELD_CONTROL_CLASS} font-mono ${
                  isSmrLocked ? 'cursor-not-allowed bg-amber-50/50 text-neutral-600' : ''
                }`}
              />
              {isSmrLocked && (
                <Lock className="pointer-events-none absolute top-3.5 right-3.5 h-4 w-4 text-amber-700" />
              )}
            </div>
            {isSmrLocked && (
              <p className="text-[12px] text-amber-800 leading-[16px]">
                Opening SMR is locked to Stop SMR ({selectedMachine?.latest_smu}h) until breakdown
                is booked out.
              </p>
            )}
            {errors.startSmu && (
              <p className="text-[13px] text-accent-red leading-[18px]">{errors.startSmu}</p>
            )}
          </div>

          {/* Stop SMR */}
          <div className="space-y-1.5" data-field="endSmu">
            <div className="flex min-h-[26px] items-center justify-between">
              <label className={FORM_LABEL_CLASS}>
                Stop SMR
                {formData.startSmu && !Number.isNaN(Number(formData.startSmu)) && (
                  <span className="ml-1.5 font-mono text-[var(--text-muted)] text-xs">
                    (Min: {Number(formData.startSmu).toFixed(1)}h)
                  </span>
                )}
              </label>
            </div>
            <input
              id="endSmuInput"
              name="endSmu"
              type="number"
              step="0.1"
              min={formData.startSmu || selectedMachine?.latest_smu || 0}
              placeholder="e.g. 1431.0"
              value={formData.endSmu}
              onChange={(e) => handleSmrFieldChange('endSmu', e.target.value)}
              className={`${FORM_FIELD_CONTROL_CLASS} font-mono`}
            />
            {errors.endSmu && (
              <p className="text-[13px] text-accent-red leading-[18px]">{errors.endSmu}</p>
            )}
          </div>
        </div>

        {/* Engineering Cross-Department 12h Shift Budget Banner */}
        {selectedMachine && engDelayHours > 0 && (
          <div
            data-testid="engineering-shift-budget-banner"
            className="space-y-2 rounded-xl border border-amber-300/70 bg-amber-50/90 p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-700" />
                <span className="font-semibold text-amber-900 text-xs">
                  Cross-Department 12-Hour Shift Budget ({selectedMachine.name})
                </span>
              </div>
              <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 font-mono font-semibold text-amber-900 text-xs">
                Engineering Logged: {engDelayHours.toFixed(1)}h / Remaining Budget:{' '}
                {maxAllowedShiftHours.toFixed(1)}h
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-amber-200/70">
              <div
                className="h-full bg-red-500 transition-all"
                style={{ width: `${Math.min(100, (engDelayHours / 12) * 100)}%` }}
                title={`Engineering Breakdown Delay: ${engDelayHours.toFixed(1)}h`}
              />
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${Math.max(0, ((12 - engDelayHours) / 12) * 100)}%` }}
                title={`Available Shift Budget: ${maxAllowedShiftHours.toFixed(1)}h`}
              />
            </div>
            {selectedMachineEngineeringDelay?.reasons &&
              selectedMachineEngineeringDelay.reasons.length > 0 && (
                <p className="text-[11px] text-amber-800">
                  <strong>Engineering Breakdown Reason:</strong>{' '}
                  {selectedMachineEngineeringDelay.reasons.join(' | ')}
                </p>
              )}
          </div>
        )}

        {/* Drill Rig Specific Fields: Meters, Site, Block, Holes */}
        {isDrillRig && (
          <div className="space-y-4 rounded-xl border border-[var(--accent-blue)]/30 bg-[var(--bg-secondary)]/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {selectedMachine && (
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[var(--accent-blue)]/30 bg-white shadow-2xs">
                    <img
                      data-testid="machine-fleet-image"
                      src={resolveMachineFleetImage({
                        name: selectedMachine.name,
                        machineType: selectedMachine.machine_type,
                        serialNumber: selectedMachine.serial_number,
                      })}
                      alt={describeMachineImage(selectedMachine)}
                      className="h-full w-full object-cover object-center"
                      onError={applyMachineImageFallback}
                    />
                  </div>
                )}
                <div>
                  <h4 className="font-semibold text-[var(--text-heading)] text-sm">
                    Drilling Production Metrics
                  </h4>
                  <p className="text-[var(--text-muted)] text-xs">
                    Automatically populates Drilling Department shift logs and production reports
                  </p>
                </div>
              </div>
            </div>
            <div
              data-testid="drilling-section-separator"
              aria-hidden="true"
              className="my-1 flex w-full items-center justify-center gap-1.5"
            >
              <span className="h-[1.5px] flex-1 rounded-full bg-gradient-to-r from-transparent via-[var(--accent-blue)] to-[var(--accent-blue)]" />
              <span className="h-1.5 w-1.5 rotate-45 rounded-[1px] border border-[var(--accent-blue)] bg-[var(--accent-blue)]/40 shadow-2xs" />
              <span className="h-[1.5px] flex-1 rounded-full bg-gradient-to-l from-transparent via-[var(--accent-blue)] to-[var(--accent-blue)]" />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {/* Site */}
              <div className="space-y-1.5">
                <label className={FORM_LABEL_CLASS}>
                  Site <span className="text-accent-red">*</span>
                </label>
                <select
                  value={formData.siteId}
                  onChange={(e) => setFormData((prev) => ({ ...prev, siteId: e.target.value }))}
                  className={FORM_DRILL_CONTROL_CLASS}
                >
                  <option value="">Select site...</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                {errors.siteId && (
                  <p className="text-[13px] text-accent-red leading-[18px]">{errors.siteId}</p>
                )}
              </div>

              {/* Block */}
              <div className="space-y-1.5">
                <label className={FORM_LABEL_CLASS}>
                  Block <span className="text-accent-red">*</span>
                </label>
                <input
                  type="text"
                  list="drill-mine-blocks"
                  placeholder="e.g. BLK-A1 / A12"
                  value={formData.blockDrilled}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, blockDrilled: e.target.value }))
                  }
                  className={FORM_DRILL_CONTROL_CLASS}
                />
                {availableBlocks.length > 0 && (
                  <datalist id="drill-mine-blocks">
                    {availableBlocks.map((b) => (
                      <option key={b.id} value={b.code ? `${b.code} - ${b.name}` : b.name} />
                    ))}
                  </datalist>
                )}
                {errors.blockDrilled && (
                  <p className="text-[13px] text-accent-red leading-[18px]">
                    {errors.blockDrilled}
                  </p>
                )}
              </div>

              {/* Holes */}
              <div className="space-y-1.5">
                <label className={FORM_LABEL_CLASS}>
                  Holes <span className="text-accent-red">*</span>
                </label>
                <input
                  id="holesDrilledInput"
                  name="holesDrilled"
                  type="number"
                  step="1"
                  min="0"
                  placeholder="e.g. 24"
                  value={formData.holesDrilled}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setFormData((prev) => ({ ...prev, holesDrilled: nextVal }));
                    const warn = checkDrillRatio(formData.metersDrilled, nextVal);
                    setDrillWarning(warn);
                  }}
                  className={`${FORM_DRILL_CONTROL_CLASS} font-mono`}
                />
                {errors.holesDrilled && (
                  <p className="text-[13px] text-accent-red leading-[18px]">
                    {errors.holesDrilled}
                  </p>
                )}
              </div>

              {/* Meters */}
              <div className="space-y-1.5">
                <label className={FORM_LABEL_CLASS}>
                  Meters <span className="text-accent-red">*</span>
                </label>
                <input
                  id="metersDrilledInput"
                  name="metersDrilled"
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="e.g. 185.5"
                  value={formData.metersDrilled}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setFormData((prev) => ({ ...prev, metersDrilled: nextVal }));
                    const warn = checkDrillRatio(nextVal, formData.holesDrilled);
                    setDrillWarning(warn);
                  }}
                  className={`${FORM_DRILL_CONTROL_CLASS} font-mono`}
                />
                {errors.metersDrilled && (
                  <p className="text-[13px] text-accent-red leading-[18px]">
                    {errors.metersDrilled}
                  </p>
                )}
              </div>

              {/* Penetration Rate (m/h) */}
              <div className="space-y-1.5">
                <label className={FORM_LABEL_CLASS}>Penetration Rate</label>
                <div
                  className="flex h-12 items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-primary)] px-3.5 font-mono text-[var(--text-heading)] text-base"
                  title="Auto-calculated penetration rate (Meters / Operating Hours)"
                >
                  <span className="font-semibold text-accent-blue">
                    {penetrationRate ? `${penetrationRate} m/h` : '— m/h'}
                  </span>
                  {penetrationRate ? (
                    <span className="rounded bg-accent-green/10 px-2 py-0.5 font-semibold text-[13px] text-accent-green leading-[18px]">
                      Calc
                    </span>
                  ) : (
                    <span className="text-[13px] text-[var(--text-muted)] leading-[18px]">
                      {hoursWorked ? 'Enter meters' : 'Awaiting SMR'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Drill Calculation Warning */}
            {drillWarning && (
              <div
                data-testid="drill-ratio-warning"
                className="gold-steel-border gold-steel-border-slim flex items-start gap-2.5 rounded-lg border border-amber-400/80 bg-amber-50/90 p-3 text-amber-900 shadow-2xs"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div className="text-xs">
                  <strong className="font-semibold">Drill Calculation Warning:</strong>{' '}
                  {drillWarning}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dozer Specific Section: Check Roll Over or Other */}
        {isDozer && (
          <div
            data-testid="dozer-activity-section"
            className="space-y-3 rounded-xl border border-[var(--accent-blue)]/30 bg-[var(--bg-secondary)]/80 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-semibold text-[var(--text-heading)] text-sm">
                  Dozer Activity Type
                </h4>
                <p className="text-[var(--text-muted)] text-xs">
                  Check the related box for this Dozer operation: Roll Over or Other
                </p>
              </div>
              <span className="rounded-full border border-[var(--accent-blue)]/25 bg-[var(--accent-blue)]/10 px-2.5 py-0.5 font-semibold text-[11px] text-[var(--accent-blue)]">
                {formData.dozerActivityType === 'rollover'
                  ? 'Roll Over (250 BCM/h)'
                  : 'Other Dozer Activity'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label
                data-testid="dozer-activity-rollover-card"
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                  formData.dozerActivityType === 'rollover'
                    ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10'
                    : 'border-[var(--border-default)] bg-[var(--bg-primary)] hover:border-[var(--accent-blue)]/40'
                }`}
              >
                <input
                  type="checkbox"
                  data-testid="dozer-activity-rollover"
                  aria-label="Roll Over"
                  checked={formData.dozerActivityType === 'rollover'}
                  onChange={() =>
                    setFormData((prev) => ({
                      ...prev,
                      dozerActivityType: 'rollover',
                    }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-[var(--border-default)] accent-[var(--accent-blue)]"
                />
                <div className="space-y-0.5">
                  <span className="block font-semibold text-[var(--text-heading)] text-sm">
                    Roll Over
                  </span>
                  <span className="block text-[var(--text-muted)] text-xs">
                    Rehabilitation &amp; overburden push ({DOZER_PUSH_FACTOR_BCM_PER_HOUR} BCM/h
                    roll-over)
                  </span>
                </div>
              </label>

              <label
                data-testid="dozer-activity-other-card"
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                  formData.dozerActivityType === 'other'
                    ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10'
                    : 'border-[var(--border-default)] bg-[var(--bg-primary)] hover:border-[var(--accent-blue)]/40'
                }`}
              >
                <input
                  type="checkbox"
                  data-testid="dozer-activity-other"
                  aria-label="Other"
                  checked={formData.dozerActivityType === 'other'}
                  onChange={() =>
                    setFormData((prev) => ({
                      ...prev,
                      dozerActivityType: 'other',
                    }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-[var(--border-default)] accent-[var(--accent-blue)]"
                />
                <div className="space-y-0.5">
                  <span className="block font-semibold text-[var(--text-heading)] text-sm">
                    Other
                  </span>
                  <span className="block text-[var(--text-muted)] text-xs">
                    Road/ramp maintenance, stockpile push, pad prep, or general site work
                  </span>
                </div>
              </label>
            </div>

            {formData.dozerActivityType === 'other' && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {DOZER_OTHER_ACTIVITY_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          dozerOtherDetails: preset,
                        }))
                      }
                      className={`rounded-md border px-2 py-1 font-medium text-[11px] transition-colors ${
                        formData.dozerOtherDetails === preset
                          ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)] text-white'
                          : 'border-[var(--border-default)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-heading)]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  aria-label="Other dozer activity details"
                  placeholder="Specify other dozer activity (optional)..."
                  value={formData.dozerOtherDetails}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      dozerOtherDetails: e.target.value,
                    }))
                  }
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-primary)] px-3 py-2 text-[var(--text-heading)] text-sm focus:border-[var(--accent-blue)] focus:outline-none"
                />
              </div>
            )}
          </div>
        )}

        {/* Hours Worked & Dozer Roll-over Display */}
        {(hoursWorked !== null || isDozer) && (
          <div className="space-y-3">
            {hoursWorked !== null && (
              <div
                data-testid="shift-hours-worked-card"
                className="gold-steel-border gold-steel-border-slim flex flex-wrap items-center justify-between gap-4 rounded-xl border border-accent-gold/40 bg-gradient-to-r from-white via-amber-50/20 to-white p-4 shadow-2xs backdrop-blur-md"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-accent-gold/40 bg-amber-50/70 text-amber-700 shadow-2xs">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--text-heading)] text-sm">
                        Shift Hours Worked
                      </span>
                      <span className="rounded-full border border-accent-gold/30 bg-amber-50/80 px-2 py-0.5 font-mono text-[11px] text-[var(--accent-blue)]">
                        Shift Delta (0–12h)
                      </span>
                    </div>
                    <span className="text-[var(--text-muted)] text-xs">
                      {isExceededShiftHours
                        ? `(SMR Delta: ${rawHoursDelta?.toFixed(2)}h exceeds 14h standard shift — verify Start SMR)`
                        : `(Shift Stop SMR: ${formData.endSmu} − Start SMR: ${formData.startSmu})`}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="font-bold font-mono text-2xl text-[var(--accent-blue)]">
                      {shiftHoursWorked !== null ? `${shiftHoursWorked.toFixed(2)}h` : '0.00h'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {shiftHoursWorked !== null
                        ? `${((shiftHoursWorked / 12) * 100).toFixed(0)}% of 12h Shift`
                        : '0% of Shift'}
                    </div>
                  </div>
                  <div className="flex h-10 w-2.5 flex-col justify-end overflow-hidden rounded-full border border-black/[0.08] bg-black/[0.04]">
                    <div
                      className="w-full bg-[var(--accent-blue)] transition-all"
                      style={{
                        height: `${Math.min(100, ((shiftHoursWorked ?? 0) / 12) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            {isDozer && (
              <div
                data-testid="dozer-rollover-summary"
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--accent-blue)]/30 bg-[var(--bg-secondary)] p-3.5"
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium text-[var(--text-heading)] text-sm">
                    {formData.dozerActivityType === 'rollover'
                      ? 'Roll-over Amount:'
                      : 'Dozer Activity:'}
                  </span>
                  <span className="font-mono text-[var(--text-muted)] text-xs">
                    {formData.dozerActivityType === 'rollover' ? (
                      <>
                        ({(hoursWorked ?? 0).toFixed(2)}h &times; {DOZER_PUSH_FACTOR_BCM_PER_HOUR} =
                        Total Roll-over)
                      </>
                    ) : (
                      <>
                        Other
                        {formData.dozerOtherDetails.trim()
                          ? ` — ${formData.dozerOtherDetails.trim()}`
                          : ' (General / Non-Roll-over)'}
                      </>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-tertiary)] px-3.5 py-1.5">
                  <span className="text-[var(--text-muted)] text-xs">Total Roll-over:</span>
                  <span className="font-mono font-semibold text-[var(--accent-blue)] text-xl">
                    {formData.dozerActivityType === 'rollover'
                      ? Number(
                          ((hoursWorked ?? 0) * DOZER_PUSH_FACTOR_BCM_PER_HOUR).toFixed(1)
                        ).toLocaleString('en-US')
                      : '0'}{' '}
                    BCM
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* End-of-Shift Breakdown Auto-Carry-Over Option (Hidden from user, handled automatically) */}
        <div data-testid="machine-ops-ends-on-breakdown-card" className="hidden">
          <label className="flex cursor-pointer items-start gap-3">
            <span className="relative mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center">
              <input
                type="checkbox"
                data-testid="machine-ops-ends-on-breakdown"
                checked={formData.endsOnBreakdown}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    endsOnBreakdown: e.target.checked,
                  }))
                }
                className="peer absolute inset-0 h-4 w-4 cursor-pointer opacity-0"
              />
              <span className="flex h-4 w-4 items-center justify-center rounded border border-[var(--border-default)] bg-white transition-colors peer-checked:border-[var(--accent-blue)] peer-checked:bg-[var(--accent-blue)]/10">
                {formData.endsOnBreakdown && <Logo variant="gold" className="h-3 w-3" />}
              </span>
            </span>
            <div className="space-y-0.5">
              <span className="flex items-center gap-1.5 font-semibold text-[var(--text-heading)] text-xs">
                <ShieldAlert className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
                Machine ends shift on breakdown (auto-carry over into new shift)
              </span>
              <span className="block text-[11px] text-[var(--text-muted)]">
                Automatically carries this machine over into the next shift on active breakdown with
                opening SMR locked to Stop SMR until booked out.
              </span>
            </div>
          </label>
          {formData.endsOnBreakdown && (
            <input
              type="text"
              aria-label="Breakdown carry-over reason"
              placeholder="Enter breakdown fault / reason for next shift handover..."
              value={formData.breakdownReason}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  breakdownReason: e.target.value,
                }))
              }
              className="w-full rounded-lg border border-red-500/40 bg-white px-3 py-2 text-[var(--text-heading)] text-xs focus:border-red-500 focus:outline-none"
            />
          )}
        </div>

        {/* Submit Button */}
        <div className="flex items-center gap-4">
          <button
            type="submit"
            data-testid="save-operation-btn"
            disabled={isSubmitting}
            className={SAVE_OPERATION_SUBMIT_CLASS}
          >
            {/* 3D Shining light sweep effect */}
            <span
              className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 ease-out group-hover/btn:translate-x-full"
              aria-hidden="true"
            />
            <span className="relative z-10 flex items-center justify-center gap-2">
              {isSubmitting ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  Saving...
                </>
              ) : (
                'Save Operation'
              )}
            </span>
          </button>
        </div>
      </form>

      {/* Expandable Delay Entries Section */}
      {lastOperationId && (
        <div className="border-[var(--border-default)] border-t pt-4">
          <button
            type="button"
            onClick={() => setShowDelaySection(!showDelaySection)}
            className="flex items-center gap-2 text-[var(--text-secondary)] text-sm transition-colors hover:text-[var(--text-heading)]"
          >
            {showDelaySection ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            <Clock size={18} />
            <span className="font-medium">
              {showDelaySection ? 'Hide Delay Entries' : 'Add Delay Entries'}
            </span>
          </button>

          {showDelaySection && (
            <div className="mt-4">
              <DelayEntriesForm
                machineOperationId={lastOperationId}
                departmentId={departmentId}
                engineeringDelayHours={lastOperationEngineeringDelay?.hours || 0}
                engineeringDelayReasons={lastOperationEngineeringDelay?.reasons || []}
              />
            </div>
          )}
        </div>
      )}
    </GlassCard>
  );
}
