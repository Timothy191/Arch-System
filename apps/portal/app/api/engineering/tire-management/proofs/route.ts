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

/* cspell:ignore Tyre tyre */
import { randomUUID } from 'node:crypto';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import {
  ALL_TIRE_POSITIONS,
  hasTireManagementAccess,
  TIRE_PROOF_ALLOWED_MIME,
  TIRE_PROOF_BUCKET,
  TIRE_PROOF_MAX_BYTES,
  TIRE_PROOF_MODULE,
  TIRE_PROOF_SIGNED_URL_TTL_SECONDS,
  type TireProofDocument,
} from '@/app/(departments)/[department]/tire-management/tire-constants';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';
import { logAuditEvent } from '@/lib/audit';
import { getDeptId, STATIC_DEPT_UUIDS } from '@/lib/dept-registry';

// Multipart framing/headers on top of the file itself.
const MAX_REQUEST_BYTES = TIRE_PROOF_MAX_BYTES + 64 * 1024;
const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const PDF_SIGNATURE = '%PDF-';
const ALLOWED_POSITIONS: ReadonlySet<string> = new Set(ALL_TIRE_POSITIONS);

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json({ success: false, error: { message } }, { status });
}

function sanitizeFileName(rawName: string): string {
  const base = rawName.replace(/[^\w.\-()[\] ]+/g, '_').trim();
  return (base || 'tyre-proof.pdf').slice(0, 160);
}

export async function POST(request: Request): Promise<NextResponse> {
  return handleUpload(request);
}

async function handleUpload(request: Request): Promise<NextResponse> {
  // Step 1: Authenticate
  const supabase = await createServerSupabaseClient();
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal) {
    return errorResponse('Unauthorized', 401);
  }

  // Step 2: Authorize
  let engineeringDeptId: string | null = STATIC_DEPT_UUIDS.engineering ?? null;
  try {
    engineeringDeptId = (await getDeptId('engineering')) ?? engineeringDeptId;
  } catch {
    // Fallback to canonical static Engineering UUID if registry lookup fails
  }
  if (!principal.employee || !hasTireManagementAccess(principal.employee, engineeringDeptId)) {
    return errorResponse('Insufficient permissions for engineering tire management', 403);
  }
  const employee = principal.employee;

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return errorResponse(`PDF exceeds the ${TIRE_PROOF_MAX_BYTES / (1024 * 1024)} MB limit`, 413);
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return errorResponse('Malformed upload payload', 400);
  }

  // Step 3: Validate
  const rawFile = formData.get('file');
  if (
    !rawFile ||
    typeof rawFile !== 'object' ||
    !('arrayBuffer' in rawFile) ||
    !('size' in rawFile)
  ) {
    return errorResponse('No PDF file was uploaded', 400);
  }
  const file = rawFile as File;

  const machineId = String(formData.get('machineId') ?? '').trim();
  const jobCardNumber = String(formData.get('jobCardNumber') ?? '').trim();
  const position = String(formData.get('position') ?? '').trim();
  const actionDate = String(formData.get('actionDate') ?? '').trim();

  if (!machineId) return errorResponse('Select a machine before uploading proof', 400);
  if (jobCardNumber.length < 3) {
    return errorResponse('A Job Card No. is required to link the proof to a report', 400);
  }
  if (!ALLOWED_POSITIONS.has(position)) {
    return errorResponse('Select a valid wheel position', 400);
  }
  if (!DATE_YYYY_MM_DD_REGEX.test(actionDate)) {
    return errorResponse('Action date must follow YYYY-MM-DD format', 400);
  }

  const isPdf = file.type === TIRE_PROOF_ALLOWED_MIME || /\.pdf$/i.test(file.name ?? '');
  if (!isPdf) {
    return errorResponse('Only PDF documents are accepted', 415);
  }
  if (file.size <= 0) {
    return errorResponse('The uploaded file is empty', 400);
  }
  if (file.size > TIRE_PROOF_MAX_BYTES) {
    return errorResponse(`PDF exceeds the ${TIRE_PROOF_MAX_BYTES / (1024 * 1024)} MB limit`, 413);
  }

  const signature = new TextDecoder().decode(new Uint8Array(await file.slice(0, 5).arrayBuffer()));
  if (signature !== PDF_SIGNATURE) {
    return errorResponse('File content is not a valid PDF', 415);
  }

  // Step 4: Rate-limit (after Authenticate -> Authorize -> Validate)
  return withRateLimit(
    request,
    async () => {
      const { data: machineRow, error: machineError } = await supabase
        .from('machines')
        .select('id, name, department_id, deleted_at')
        .eq('id', machineId)
        .single();

      if (
        machineError ||
        !machineRow ||
        (machineRow as { deleted_at?: string | null }).deleted_at
      ) {
        return errorResponse('Selected machine could not be found', 400);
      }

      // The machine's owning department is preferred when the caller has access to it;
      // otherwise scope the proof under the caller's authorized department so RLS passes.
      const canUseMachineDept =
        Boolean(machineRow.department_id) &&
        (employee.role === 'admin' ||
          employee.department_id === machineRow.department_id ||
          (Array.isArray(employee.accessible_departments) &&
            employee.accessible_departments.includes(machineRow.department_id)));
      const departmentId =
        (canUseMachineDept ? machineRow.department_id : null) ??
        employee.department_id ??
        machineRow.department_id;
      if (!departmentId) {
        return errorResponse('Your account is not assigned to a department', 403);
      }

      // Step 5: Execute — store the file, then register the linkage row.
      const objectPath = `${departmentId}/${employee.id}/tire-proofs/${randomUUID()}.pdf`;
      const displayName = sanitizeFileName(file.name);

      const { error: uploadError } = await supabase.storage
        .from(TIRE_PROOF_BUCKET)
        .upload(objectPath, file, { contentType: TIRE_PROOF_ALLOWED_MIME, upsert: false });

      if (uploadError) {
        return errorResponse('Storage rejected the PDF. Please retry.', 502);
      }

      const title = `Tyre proof — ${jobCardNumber}`;
      const { data: inserted, error: insertError } = await supabase
        .from('documents')
        .insert({
          department_id: departmentId,
          title,
          content: {
            module: TIRE_PROOF_MODULE,
            machine_id: machineId,
            machine_name: machineRow.name,
            position,
            job_card_number: jobCardNumber,
            action_date: actionDate,
            original_file_name: displayName,
          },
          file_path: objectPath,
          file_name: displayName,
          file_size: file.size,
          mime_type: TIRE_PROOF_ALLOWED_MIME,
          created_by: employee.id,
        })
        .select('id')
        .single();

      if (insertError || !inserted?.id) {
        await supabase.storage.from(TIRE_PROOF_BUCKET).remove([objectPath]);
        return errorResponse('The PDF was stored but could not be linked to the report', 500);
      }

      const { data: signed } = await supabase.storage
        .from(TIRE_PROOF_BUCKET)
        .createSignedUrl(objectPath, TIRE_PROOF_SIGNED_URL_TTL_SECONDS);

      // Step 6: Audit log
      await logAuditEvent({
        action: 'insert',
        tableName: 'documents',
        recordId: inserted.id,
        newData: {
          module: TIRE_PROOF_MODULE,
          machineId,
          machineName: machineRow.name,
          position,
          jobCardNumber,
          actionDate,
          filePath: objectPath,
          fileName: displayName,
          fileSize: file.size,
        },
        departmentId,
      });

      // Step 7: Invalidate caches
      revalidatePath('/engineering/tire-management');

      // Step 8: Return typed result
      const document: TireProofDocument = {
        id: inserted.id,
        title,
        fileName: displayName,
        fileSize: file.size,
        jobCardNumber,
        machineId,
        machineName: machineRow.name,
        position,
        actionDate,
        uploadedAt: new Date().toISOString(),
        signedUrl: signed?.signedUrl ?? null,
      };

      return NextResponse.json({ success: true, document }, { status: 201 });
    },
    { customLimit: { windowMs: 60_000, maxRequests: 12 } }
  );
}
