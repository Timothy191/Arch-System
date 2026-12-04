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
 * @swagger
 * /api/integrations/{id}:
 *   get:
 *     summary: Get installation detail with audit log tail
 *     description: Admins see any installation; other employees only installations scoped to their departments (or global ones).
 *     tags:
 *       - Integrations
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Installation detail with recent audit logs
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Not found
 *   patch:
 *     summary: Update an installation
 *     description: Admin-only. Toggle status, edit config/allowlist, rotate the secret, or point the catalog entry at a new server URL.
 *     tags:
 *       - Integrations
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Updated installation
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden (non-admin)
 *       404:
 *         description: Not found
 *   delete:
 *     summary: Uninstall an integration
 *     description: Admin-only. Cascades credentials; keeps audit logs.
 *     tags:
 *       - Integrations
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Deleted
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden (non-admin)
 *       404:
 *         description: Not found
 */

import { updateInstallationSchema } from '@repo/contract/schemas/integration.schema';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { type NextRequest, NextResponse } from 'next/server';
import { withBodyLimit } from '@/lib/api/body-limit';
import { applyCors } from '@/lib/api/cors';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';
import { validateBody } from '@/lib/api/response';
import { logError } from '@/lib/errors/error-logger';
import { checkInstallationHealth } from '@/lib/integrations/health';
import {
  deleteInstallation,
  getInstallation,
  listAuditLogs,
  updateInstallation,
} from '@/lib/integrations/service';
import {
  getIntegrationCircuitBreakerFailures,
  resetIntegrationCircuitBreaker,
} from '@/lib/integrations/tool-bridge';

function canView(
  employee: { role: string; department_id: string | null; accessible_departments: string[] | null },
  installation: { scope: string; department_id: string | null }
): boolean {
  if (employee.role === 'admin') return true;
  if (installation.scope === 'global') return true;
  return (
    installation.department_id === employee.department_id ||
    (employee.accessible_departments ?? []).includes(installation.department_id ?? '')
  );
}

async function handleGet(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getAuthenticatedEmployee();
  if (!principal)
    return NextResponse.json(
      { success: false, error: { message: 'Unauthorized', code: 'API_ERROR' } },
      { status: 401 }
    );
  if (!principal.employee) {
    return NextResponse.json(
      { success: false, error: { message: 'Employee not found', code: 'API_ERROR' } },
      { status: 404 }
    );
  }

  const { id } = await params;
  const installation = await getInstallation(id);
  if (!canView(principal.employee, installation)) {
    return NextResponse.json(
      { success: false, error: { message: 'Forbidden', code: 'API_ERROR' } },
      { status: 403 }
    );
  }

  const auditLogs = principal.employee.role === 'admin' ? await listAuditLogs(id) : [];
  const circuitBreakerFailures = getIntegrationCircuitBreakerFailures(id);
  return NextResponse.json({ installation, auditLogs, circuitBreakerFailures });
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const response = await withRateLimit(request, () => handleGet(request, context));
  return applyCors(request, response);
}

async function handlePatch(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getAuthenticatedEmployee();
  if (!principal)
    return NextResponse.json(
      { success: false, error: { message: 'Unauthorized', code: 'API_ERROR' } },
      { status: 401 }
    );
  if (principal.employee?.role !== 'admin') {
    return NextResponse.json(
      { success: false, error: { message: 'Admin access required', code: 'API_ERROR' } },
      { status: 403 }
    );
  }

  const parsed = await validateBody(request, updateInstallationSchema);
  if (parsed instanceof NextResponse) return parsed;

  const { id } = await params;
  const { reset_circuit_breaker, ping_health, ...patchFields } = parsed.data;

  if (reset_circuit_breaker) {
    resetIntegrationCircuitBreaker(id);
  }

  const installation = await updateInstallation(id, {
    ...patchFields,
    ...(reset_circuit_breaker ? { status: patchFields.status ?? 'active', last_error: null } : {}),
  });

  if (ping_health) {
    const health = await checkInstallationHealth(id);
    const refreshed = await getInstallation(id);
    return NextResponse.json({
      installation: refreshed,
      health,
      circuitBreakerFailures: getIntegrationCircuitBreakerFailures(id),
    });
  }

  return NextResponse.json({
    installation,
    circuitBreakerFailures: getIntegrationCircuitBreakerFailures(id),
  });
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const response = await withRateLimit(request, () =>
    withBodyLimit(request, () => handlePatch(request, context), { maxSize: 262_144 })
  );
  return applyCors(request, response);
}

async function handleDelete(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const principal = await getAuthenticatedEmployee();
  if (!principal)
    return NextResponse.json(
      { success: false, error: { message: 'Unauthorized', code: 'API_ERROR' } },
      { status: 401 }
    );
  if (principal.employee?.role !== 'admin') {
    return NextResponse.json(
      { success: false, error: { message: 'Admin access required', code: 'API_ERROR' } },
      { status: 403 }
    );
  }

  const { id } = await params;
  await getInstallation(id); // 404 when missing
  await deleteInstallation(id);
  return NextResponse.json({ success: true });
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const response = await withRateLimit(request, () => handleDelete(request, context));
    return applyCors(request, response);
  } catch (error) {
    await logError(error, { context: 'integrations_delete_route' });
    return NextResponse.json(
      { success: false, error: { message: 'Failed to delete installation', code: 'API_ERROR' } },
      { status: 500 }
    );
  }
}
