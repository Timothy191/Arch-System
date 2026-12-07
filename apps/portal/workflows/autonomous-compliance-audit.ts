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

/**
 * Autonomous Durable Workflow: autonomous-compliance-audit
 * Description: Periodically audits safety logs and alerts mining supervisors on compliance drift
 */

import { createServiceRoleClient } from '@repo/supabase/service-role';
import { dispatchOperationalAlert } from '@repo/utils/novu';
import { logError } from '@/lib/errors/error-logger';

const DEFAULT_WINDOW_HOURS = 24;
const DEFAULT_MAX_ERROR_LOGS = 5;
const DEFAULT_SUBSCRIBER_ID = 'safety-supervisors';
const MAX_LOG_FETCH_LIMIT = 500;
const MS_PER_HOUR = 3_600_000;

export interface ComplianceAuditPayload {
  windowHours?: number;
  maxErrorLogs?: number;
  department?: string;
  subscriberId?: string;
}

export interface ComplianceLogRecord {
  id: string;
  level: string;
  category: string | null;
  message: string;
  created_at: string;
}

export interface ComplianceLogBatch {
  windowHours: number;
  cutoffIso: string;
  count: number;
  logs: ComplianceLogRecord[];
  sourceUnavailable?: boolean;
}

export interface SafetyDriftEvaluation {
  driftDetected: boolean;
  severity: 'critical' | 'warning' | 'nominal';
  logCount: number;
  threshold: number;
  topCategories: Record<string, number>;
  summary: string;
}

export interface SupervisorNotificationResult {
  auditLogged: boolean;
  notified: boolean;
  provider: 'novu' | 'unconfigured' | 'skipped';
  transactionId?: string;
  timestamp: string;
}

function normalizePayload(payload: unknown): {
  windowHours: number;
  maxErrorLogs: number;
  subscriberId: string;
  department?: string;
} {
  const raw =
    typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};

  const windowHours =
    typeof raw.windowHours === 'number' && Number.isFinite(raw.windowHours) && raw.windowHours > 0
      ? raw.windowHours
      : DEFAULT_WINDOW_HOURS;

  const maxErrorLogs =
    typeof raw.maxErrorLogs === 'number' &&
    Number.isFinite(raw.maxErrorLogs) &&
    raw.maxErrorLogs >= 0
      ? raw.maxErrorLogs
      : DEFAULT_MAX_ERROR_LOGS;

  const subscriberId =
    typeof raw.subscriberId === 'string' && raw.subscriberId.trim().length > 0
      ? raw.subscriberId.trim()
      : DEFAULT_SUBSCRIBER_ID;

  const department =
    typeof raw.department === 'string' && raw.department.trim().length > 0
      ? raw.department.trim()
      : undefined;

  return { windowHours, maxErrorLogs, subscriberId, department };
}

// Step 1: Collect recent unresolved error/critical compliance logs from database
async function fetchComplianceLogs(
  windowHours: number,
  department?: string
): Promise<ComplianceLogBatch> {
  'use step';
  const cutoffIso = new Date(Date.now() - windowHours * MS_PER_HOUR).toISOString();

  try {
    const supabase = createServiceRoleClient();
    let departmentId: string | undefined;

    if (department) {
      const { data: deptRow, error: deptError } = await supabase
        .from('departments')
        .select('id')
        .eq('name', department)
        .maybeSingle();

      if (deptError) {
        if (deptError.code === '42P01') {
          return { windowHours, cutoffIso, count: 0, logs: [], sourceUnavailable: true };
        }
        logError(deptError, { context: 'fetch_compliance_logs_department', department });
        return { windowHours, cutoffIso, count: 0, logs: [] };
      }

      departmentId = (deptRow as { id?: string } | null)?.id;
      if (!departmentId) {
        logError(new Error(`Department not found for compliance audit: ${department}`), {
          context: 'fetch_compliance_logs_department',
          department,
        });
        return { windowHours, cutoffIso, count: 0, logs: [] };
      }
    }

    let query = supabase
      .from('system_logs')
      .select('id, level, category, message, created_at')
      .in('level', ['error', 'critical', 'fatal'])
      .eq('resolved', false)
      .gte('created_at', cutoffIso);

    if (departmentId) {
      query = query.eq('department_id', departmentId);
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(MAX_LOG_FETCH_LIMIT);

    if (error) {
      if (error.code === '42P01') {
        return { windowHours, cutoffIso, count: 0, logs: [], sourceUnavailable: true };
      }
      logError(error, { context: 'fetch_compliance_logs_step', windowHours });
      return { windowHours, cutoffIso, count: 0, logs: [] };
    }

    const logs = (data ?? []) as ComplianceLogRecord[];
    return {
      windowHours,
      cutoffIso,
      count: logs.length,
      logs,
    };
  } catch (err) {
    logError(err, { context: 'fetch_compliance_logs_step', windowHours });
    return { windowHours, cutoffIso, count: 0, logs: [] };
  }
}

// Step 2: Compare logs against safety threshold
async function evaluateSafetyDrift(
  batch: ComplianceLogBatch,
  threshold: number
): Promise<SafetyDriftEvaluation> {
  'use step';
  const topCategories: Record<string, number> = {};
  for (const log of batch.logs) {
    const key = log.category?.trim() || 'general';
    topCategories[key] = (topCategories[key] ?? 0) + 1;
  }

  const driftDetected = threshold === 0 ? batch.count > 0 : batch.count >= threshold;
  const severity: SafetyDriftEvaluation['severity'] =
    threshold === 0
      ? batch.count > 0
        ? 'critical'
        : 'nominal'
      : batch.count >= threshold * 2
        ? 'critical'
        : driftDetected
          ? 'warning'
          : 'nominal';

  const summary = driftDetected
    ? `Compliance drift detected: ${batch.count} unresolved error/critical logs in the last ${batch.windowHours}h (threshold: ${threshold}).`
    : `Compliance nominal: ${batch.count} unresolved error/critical logs in the last ${batch.windowHours}h (threshold: ${threshold}).`;

  return {
    driftDetected,
    severity,
    logCount: batch.count,
    threshold,
    topCategories,
    summary,
  };
}

// Step 3: Record audit log and notify safety supervisor on drift
async function notifySupervisor(
  evaluation: SafetyDriftEvaluation,
  options: { subscriberId: string; department?: string }
): Promise<SupervisorNotificationResult> {
  'use step';
  const timestamp = new Date().toISOString();
  let auditLogged = false;

  try {
    const supabase = createServiceRoleClient();
    const { error } = await supabase.from('audit_logs').insert({
      action: evaluation.driftDetected ? 'COMPLIANCE_DRIFT_ALERT' : 'COMPLIANCE_AUDIT_COMPLETED',
      table_name: 'system_logs',
      new_data: {
        severity: evaluation.severity,
        log_count: evaluation.logCount,
        threshold: evaluation.threshold,
        drift_detected: evaluation.driftDetected,
        summary: evaluation.summary,
        top_categories: evaluation.topCategories,
        ...(options.department ? { department: options.department } : {}),
      },
    });

    if (error) {
      if (error.code !== '42P01') {
        logError(error, { context: 'notify_supervisor_audit_log' });
      }
    } else {
      auditLogged = true;
    }
  } catch (err) {
    logError(err, { context: 'notify_supervisor_audit_log' });
  }

  if (!evaluation.driftDetected) {
    return {
      auditLogged,
      notified: false,
      provider: 'skipped',
      timestamp,
    };
  }

  if (!process.env.NOVU_API_KEY?.trim()) {
    return {
      auditLogged,
      notified: false,
      provider: 'unconfigured',
      timestamp,
    };
  }

  try {
    const receipt = await dispatchOperationalAlert({
      subscriberId: options.subscriberId,
      workflowId: 'compliance-drift-alert',
      payload: {
        severity: evaluation.severity,
        logCount: evaluation.logCount,
        threshold: evaluation.threshold,
        topCategories: evaluation.topCategories,
        summary: evaluation.summary,
        ...(options.department ? { department: options.department } : {}),
      },
    });

    return {
      auditLogged,
      notified: receipt.acknowledged,
      provider: 'novu',
      ...(receipt.transactionId ? { transactionId: receipt.transactionId } : {}),
      timestamp,
    };
  } catch (err) {
    logError(err, { context: 'notify_supervisor_novu_dispatch' });
    return {
      auditLogged,
      notified: false,
      provider: 'novu',
      timestamp,
    };
  }
}

/**
 * Orchestrator: handleAutonomousComplianceAudit
 * Runs inside the deterministic Workflow VM.
 */
export async function handleAutonomousComplianceAudit(payload: unknown) {
  'use workflow';

  const normalized = normalizePayload(payload);
  const batch = await fetchComplianceLogs(normalized.windowHours, normalized.department);
  const evaluation = await evaluateSafetyDrift(batch, normalized.maxErrorLogs);
  const notification = await notifySupervisor(evaluation, {
    subscriberId: normalized.subscriberId,
    department: normalized.department,
  });

  return {
    workflow: 'autonomous-compliance-audit',
    status: 'completed',
    logsScanned: batch.count,
    driftDetected: evaluation.driftDetected,
    severity: evaluation.severity,
    notified: notification.notified,
    provider: notification.provider,
    completedAt: notification.timestamp,
  };
}
