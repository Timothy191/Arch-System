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

import { shiftCloseoutPayloadSchema } from '@repo/contract';
import { logger } from '@repo/logger/server';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { logError } from '@/lib/errors/error-logger';
import { enqueueShiftCloseoutReport } from '@/lib/jobs/closeout-report-queue';
import { addEvent, setAttributes, withAsyncSpan } from '@/lib/observability/tracing';
import { revalidateTagInRouteHandler } from '@/lib/server-cache';

export const maxDuration = 60;

const MAX_BODY_BYTES = 1024 * 1024;
const CLOSEOUT_ROLES = ['admin', 'operator', 'supervisor'] as const;

type SupabaseServerClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;
type CloseoutPrincipal = NonNullable<Awaited<ReturnType<typeof getAuthenticatedEmployee>>>;
type AuthenticatedCloseoutPrincipal = CloseoutPrincipal & {
  readonly employee: NonNullable<CloseoutPrincipal['employee']>;
};
type CloseoutPayload = ReturnType<typeof shiftCloseoutPayloadSchema.parse>;

type FailureResult = { readonly ok: false; readonly response: NextResponse };
type HandlerResult<T> = { readonly ok: true; readonly value: T } | FailureResult;

function failure(status: number, message: string, code = 'API_ERROR'): FailureResult {
  return {
    ok: false,
    response: NextResponse.json({ success: false, error: { message, code } }, { status }),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function createCloseoutMutationId(reportId: string, machineId: string, index: number): string {
  const hash = crypto
    .createHash('sha256')
    .update(`shift-closeout:${reportId}:${machineId}:${index}`)
    .digest('hex')
    .slice(0, 32)
    .split('');
  hash[12] = '8';
  hash[16] = ((Number.parseInt(hash[16] ?? '0', 16) & 0x3) | 0x8).toString(16);
  const hex = hash.join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

interface ParsedCloseoutRequest {
  readonly rawBody: string;
  readonly idempotencyKey: string;
  readonly payload: CloseoutPayload;
}

interface CloseoutContext {
  readonly supabase: SupabaseServerClient;
  readonly user: CloseoutPrincipal['user'];
  readonly employee: NonNullable<CloseoutPrincipal['employee']>;
  readonly payload: CloseoutPayload;
  readonly rawBody: string;
  readonly idempotencyKey: string;
}

async function parseCloseoutRequest(
  req: NextRequest
): Promise<HandlerResult<ParsedCloseoutRequest>> {
  const idempotencyKey = req.headers.get('Idempotency-Key');
  if (!idempotencyKey) {
    return failure(400, 'Missing Idempotency-Key header');
  }

  const rawBody = await req.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return failure(413, 'Request body too large');
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return failure(400, 'Malformed JSON');
  }

  const parseResult = shiftCloseoutPayloadSchema.safeParse(body);
  if (!parseResult.success) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid payload', details: parseResult.error.format() },
        { status: 400 }
      ),
    };
  }

  return { ok: true, value: { rawBody, idempotencyKey, payload: parseResult.data } };
}

async function authenticateCloseout(
  supabase: SupabaseServerClient
): Promise<HandlerResult<AuthenticatedCloseoutPrincipal>> {
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal) {
    return failure(401, 'Unauthorized');
  }
  if (!principal.employee) {
    return failure(403, 'Employee record not found');
  }
  return { ok: true, value: principal as AuthenticatedCloseoutPrincipal };
}

function closeoutAccessError(
  employee: NonNullable<CloseoutPrincipal['employee']>,
  departmentId: string
): string | null {
  if (!(CLOSEOUT_ROLES as readonly string[]).includes(employee.role)) {
    return 'Insufficient permissions';
  }
  if (employee.role === 'admin' || employee.department_id === departmentId) {
    return null;
  }
  return employee.accessible_departments?.includes(departmentId)
    ? null
    : 'Department access denied';
}

function buildCloseoutRpcArgs(ctx: CloseoutContext, requestHash: string) {
  const { payload, idempotencyKey, user, employee } = ctx;
  return {
    p_idempotency_key: idempotencyKey,
    p_user_id: user.id,
    p_route: '/api/control-room/shift-closeout',
    p_request_hash: requestHash,
    p_dept_id: payload.deptId,
    p_date: payload.date,
    p_shift: payload.shift,
    p_operator_name: payload.operatorName,
    p_alarm_response_avg: payload.alarmResponseAvgSeconds,
    p_incident_ack_avg: payload.incidentAckAvgSeconds,
    p_uptime_percent: payload.systemUptimePercent,
    p_missed_count: payload.missedIncidentsCount,
    p_summary: payload.summaryNotes ?? null,
    p_checklist: payload.checklistItems,
    p_completed_count: payload.checklistItems.filter((i) => i.status === 'completed').length,
    p_total_count: payload.checklistItems.length,
    p_supervisor_signature: payload.supervisorSignature ?? null,
    p_employee_id: employee.id,
  };
}

async function runCloseoutRpc(
  ctx: CloseoutContext
): Promise<HandlerResult<Record<string, unknown>>> {
  const { supabase, payload, rawBody, idempotencyKey } = ctx;
  const requestHash = crypto
    .createHash('sha256')
    .update(rawBody + payload.deptId + payload.date + payload.shift)
    .digest('hex');

  setAttributes({
    department_id: payload.deptId,
    date: payload.date,
    shift: payload.shift,
    idempotency_key: idempotencyKey,
  });

  const { data: rpcResult, error: rpcError } = await supabase.rpc(
    'atomic_shift_closeout',
    buildCloseoutRpcArgs(ctx, requestHash)
  );

  if (rpcError) {
    if (rpcError.message.includes('conflict')) {
      return failure(409, 'Idempotency conflict');
    }
    if (rpcError.message.includes('unique_violation')) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Shift is already closed for this date and time.' },
          { status: 409 }
        ),
      };
    }
    throw new Error(rpcError.message);
  }

  const closeoutResult =
    isRecord(rpcResult) && rpcResult.status === 'already_closed' ? rpcResult.response : rpcResult;
  if (!isRecord(closeoutResult) || typeof closeoutResult.id !== 'string') {
    throw new Error('Shift closeout RPC returned an invalid response');
  }
  return { ok: true, value: closeoutResult };
}

async function applySmrReadings(
  ctx: CloseoutContext,
  reportId: string
): Promise<NextResponse | null> {
  if (ctx.payload.allocations.length === 0) {
    return null;
  }

  const mutations = ctx.payload.allocations.map((alloc, index) => ({
    id: createCloseoutMutationId(reportId, alloc.machine_id, index),
    hlc: { wall: Date.now(), counter: 0, node: 'server' },
    entity: 'smr',
    entityId: alloc.machine_id,
    op: 'smr.update',
    payload: {
      meterId: alloc.machine_id,
      reading: alloc.closing_smr,
      readingAt: new Date().toISOString(),
      deviceId: 'shift-closeout-form',
    },
  }));

  const { error: smrError } = await ctx.supabase.rpc('apply_offline_mutations', {
    p_tenant: ctx.payload.deptId,
    p_mutations: mutations,
  });

  if (!smrError) {
    return null;
  }

  logError(smrError, { context: 'shift_closeout_smr_update', report_id: reportId });
  return NextResponse.json(
    { error: 'Shift closed, but SMR readings were not saved. Retry this request.' },
    { status: 503, headers: { 'Retry-After': '5' } }
  );
}

async function finalizeCloseout(
  reportId: string,
  closeoutResult: Record<string, unknown>
): Promise<NextResponse> {
  const reportDelivery = await enqueueShiftCloseoutReport(reportId);
  addEvent('shift_closeout_report_handoff', {
    report_id: reportId,
    status: reportDelivery,
    via: reportDelivery === 'failed' ? 'none' : reportDelivery,
  });
  await Promise.all([
    revalidateTagInRouteHandler(CACHE_TAGS.CONTROL_ROOM, 'max'),
    revalidateTagInRouteHandler(CACHE_TAGS.SHIFT_CLOSEOUT, 'max'),
  ]);
  return NextResponse.json(closeoutResult, { status: 200 });
}

async function executeCloseout(req: NextRequest): Promise<NextResponse> {
  const parsed = await parseCloseoutRequest(req);
  if (!parsed.ok) return parsed.response;
  const { payload, rawBody, idempotencyKey } = parsed.value;

  const supabase = await createServerSupabaseClient();
  const principal = await authenticateCloseout(supabase);
  if (!principal.ok) return principal.response;

  const accessError = closeoutAccessError(principal.value.employee, payload.deptId);
  if (accessError) return failure(403, accessError).response;
  if (payload.idempotencyKey !== idempotencyKey) {
    return failure(400, 'Idempotency key mismatch').response;
  }

  const ctx: CloseoutContext = {
    supabase,
    user: principal.value.user,
    employee: principal.value.employee,
    payload,
    rawBody,
    idempotencyKey,
  };

  const rpc = await runCloseoutRpc(ctx);
  if (!rpc.ok) return rpc.response;

  const reportId = rpc.value.id as string;
  addEvent('shift_closed', {
    report_id: reportId,
    status: typeof rpc.value.status === 'string' ? rpc.value.status : 'closed',
  });

  const smrFailure = await applySmrReadings(ctx, reportId);
  if (smrFailure) return smrFailure;

  return finalizeCloseout(reportId, rpc.value);
}

export async function POST(req: NextRequest) {
  return withAsyncSpan('api_shift_closeout', {}, async () => {
    try {
      return await executeCloseout(req);
    } catch (error: unknown) {
      logError(error, { context: 'shift_closeout_route' });
      logger.error(
        {
          event: 'shift_closeout_route_failed',
          err: error instanceof Error ? error.message : String(error),
        },
        'Shift closeout request failed'
      );
      return NextResponse.json(
        { success: false, error: { message: 'Internal server error', code: 'API_ERROR' } },
        { status: 500 }
      );
    }
  });
}
