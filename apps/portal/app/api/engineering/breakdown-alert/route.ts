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

import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { NextResponse } from 'next/server';
import { start } from 'workflow/api';
import { handleEquipmentBreakdown } from '@/workflows/equipment-maintenance';

const ALLOWED_ROLES = ['admin', 'supervisor', 'operator'];

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const principal = await getAuthenticatedEmployee(supabase);
    if (!principal) {
      return NextResponse.json(
        { success: false, error: { message: 'Unauthorized', code: 'UNAUTHORIZED' } },
        { status: 401 }
      );
    }
    if (!principal.employee || !ALLOWED_ROLES.includes(principal.employee.role)) {
      return NextResponse.json(
        { success: false, error: { message: 'Forbidden', code: 'FORBIDDEN' } },
        { status: 403 }
      );
    }

    const { equipmentId, description } = await request.json();

    if (!equipmentId || !description) {
      return NextResponse.json(
        {
          success: false,
          error: { message: 'Missing equipmentId or description', code: 'API_ERROR' },
        },
        { status: 400 }
      );
    }

    // Start the durable workflow asynchronously
    const { runId } = await start(handleEquipmentBreakdown, [equipmentId, description]);

    return NextResponse.json({
      message: 'Breakdown alert workflow started',
      equipmentId,
      runId,
    });
  } catch (_error) {
    return NextResponse.json(
      { success: false, error: { message: 'Failed to start workflow', code: 'API_ERROR' } },
      { status: 500 }
    );
  }
}
