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

import { randomUUID } from 'node:crypto';
import { createLogger } from '@repo/logger/server';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/api/rate-limit-middleware';

const logger = createLogger('api:audit-equipment:scanner-images');
const SCANNER_IMAGE_BUCKET = 'documents';
const SCANNER_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const MAX_REQUEST_BYTES = SCANNER_IMAGE_MAX_BYTES + 64 * 1024;
const SIGNED_URL_TTL_SECONDS = 604_800; // 7 days
const AUTHORIZED_ROLES = new Set(['admin', 'manager', 'supervisor', 'access_control']);
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json({ ok: false, error: message }, { status });
}

function sanitizeFileName(rawName: string): string {
  const base = rawName.replace(/[^\w.\-()[\] ]+/g, '_').trim();
  return (base || 'scanner-audit.jpg').slice(0, 120);
}

function validateUploadedFile(rawFile: FormDataEntryValue | null): File | NextResponse {
  if (!rawFile || typeof rawFile !== 'object' || !('arrayBuffer' in rawFile)) {
    return errorResponse('No image file was uploaded.', 400);
  }
  const file = rawFile as File;
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    return errorResponse('Unsupported image format. Use JPEG, PNG, WebP, or HEIC.', 400);
  }
  if (file.size <= 0 || file.size > SCANNER_IMAGE_MAX_BYTES) {
    return errorResponse('Image must be between 1 byte and 5 MB.', 400);
  }
  return file;
}

async function authorizeScannerUpload(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  request: Request
): Promise<string | NextResponse> {
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal?.user?.id) {
    return errorResponse('Authentication required to upload scanner audit images.', 401);
  }

  const role = String(principal.employee?.role ?? '').toLowerCase();
  if (!AUTHORIZED_ROLES.has(role)) {
    return errorResponse('Insufficient permissions to upload scanner audit images.', 403);
  }

  const rateResult = await checkRateLimit(
    principal.user.id,
    { maxRequests: 30, windowMs: 60_000 },
    '/api/audit-equipment/scanner-images'
  );
  if (!rateResult.allowed) {
    return errorResponse('Rate limit exceeded. Please wait before uploading more images.', 429);
  }

  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return errorResponse('Image exceeds the 5 MB size limit.', 413);
  }

  return principal.user.id;
}

async function uploadAndSignScannerImage(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string,
  file: File
): Promise<NextResponse> {
  const sanitizedName = sanitizeFileName(file.name);
  const storagePath = `audit-equipment/scanners/${userId}/${randomUUID()}-${sanitizedName}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadError } = await supabase.storage
    .from(SCANNER_IMAGE_BUCKET)
    .upload(storagePath, buffer, { contentType: file.type, upsert: false });

  if (uploadError) {
    logger.error({ error: uploadError.message }, 'Scanner image upload failed');
    return errorResponse(uploadError.message || 'Failed to upload scanner image.', 500);
  }

  const { data: signedData } = await supabase.storage
    .from(SCANNER_IMAGE_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS);

  return NextResponse.json(
    {
      ok: true,
      image: {
        storagePath,
        url: signedData?.signedUrl ?? '',
        fileName: sanitizedName,
        mimeType: file.type,
        sizeBytes: file.size,
      },
    },
    { status: 201 }
  );
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const supabase = await createServerSupabaseClient();
    const authResult = await authorizeScannerUpload(supabase, request);
    if (authResult instanceof NextResponse) return authResult;

    const formData = await request.formData();
    const validated = validateUploadedFile(formData.get('file'));
    if (validated instanceof NextResponse) return validated;

    return await uploadAndSignScannerImage(supabase, authResult, validated);
  } catch (err) {
    logger.error(
      { error: err instanceof Error ? err.message : String(err) },
      'Unexpected error in scanner image upload'
    );
    return errorResponse('Malformed upload payload or internal error.', 400);
  }
}
