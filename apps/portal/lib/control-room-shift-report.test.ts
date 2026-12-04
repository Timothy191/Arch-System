/**
 * @jest-environment node
 */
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

import { getRedisClient } from '@repo/redis';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { createServiceRoleClient } from '@repo/supabase/service-role';
import { AuthError } from '@/lib/errors/error-classes';
import { LocalPostgrestServer } from '@/test/helpers/local-postgrest-server';
import {
  autoSaveShiftReportDraft,
  getShiftReport,
  persistChecklistReport,
  submitShiftReport,
} from './control-room-shift-report';

const server = new LocalPostgrestServer();

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(async () => server.createClient()),
}));

jest.mock('@repo/supabase/service-role', () => ({
  createServiceRoleClient: jest.fn(() => server.createClient()),
}));

const DEPT_ID = '0f160914-d92e-45d9-9547-d3d1a11ef6a1';
const OTHER_DEPT_ID = '00000000-0000-4000-8000-000000000099';
const AUTH_USER_ID = '00000000-0000-4000-8000-0000000000a1';
const AUTH_USER_2_ID = '00000000-0000-4000-8000-0000000000a2';
const EMP_ID = '00000000-0000-4000-8000-0000000000e1';
const EMP_2_ID = '00000000-0000-4000-8000-0000000000e2';
const DATE = '2026-08-18';
const SHIFT = 'day' as const;

const validInput = {
  departmentId: DEPT_ID,
  date: DATE,
  shift: SHIFT,
  alarmResponseAvgSeconds: 42,
  incidentAckAvgSeconds: 18,
  systemUptimePercent: 99.98,
  missedIncidentsCount: 0,
  summaryNotes: 'Quiet shift',
  operatorName: 'Jane Operator',
  completedChecklistCount: 8,
  totalChecklistCount: 8,
  checklistItems: [],
  supervisorSignature: null,
};

function defaultEmployee(overrides: Record<string, unknown> = {}) {
  return {
    id: EMP_ID,
    auth_id: AUTH_USER_ID,
    role: 'operator',
    department_id: DEPT_ID,
    accessible_departments: [],
    deleted_at: null,
    ...overrides,
  };
}

describe('control-room-shift-report (LocalPostgrestServer)', () => {
  beforeAll(async () => {
    await server.start();
  });

  afterAll(async () => {
    await server.stop();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    server.reset({
      user: { id: AUTH_USER_ID, email: 'jane.operator@plantcor.co.za' },
      tables: {
        employees: [defaultEmployee()],
        control_room_shift_reports: [],
        audit_logs: [],
      },
    });
  });

  describe('submitShiftReport', () => {
    it('throws AuthError when user is not logged in', async () => {
      server.reset({
        user: null,
        tables: {
          employees: [defaultEmployee()],
          control_room_shift_reports: [],
          audit_logs: [],
        },
      });

      await expect(submitShiftReport(validInput)).rejects.toBeInstanceOf(AuthError);
      await expect(submitShiftReport(validInput)).rejects.toThrow('Unauthorized');
      expect(server.tables.control_room_shift_reports).toHaveLength(0);
      expect(server.tables.audit_logs).toHaveLength(0);
    });

    it('throws AuthError when employee record is missing', async () => {
      server.reset({
        user: { id: AUTH_USER_ID },
        tables: {
          employees: [],
          control_room_shift_reports: [],
          audit_logs: [],
        },
      });

      await expect(submitShiftReport(validInput)).rejects.toBeInstanceOf(AuthError);
      await expect(submitShiftReport(validInput)).rejects.toThrow('Unauthorized');
      expect(server.tables.control_room_shift_reports).toHaveLength(0);
    });

    it('inserts a new report and persists a real audit_logs row via HTTP PostgREST', async () => {
      const result = await submitShiftReport(validInput);

      expect(result).toEqual({ success: true, reportId: expect.any(String) });
      expect(createServerSupabaseClient).toHaveBeenCalled();
      expect(createServiceRoleClient).toHaveBeenCalled();

      expect(server.tables.control_room_shift_reports).toHaveLength(1);
      expect(server.tables.control_room_shift_reports[0]).toMatchObject({
        id: result.reportId,
        department_id: DEPT_ID,
        report_date: DATE,
        shift_type: SHIFT,
        operator_name: 'Jane Operator',
        summary_notes: 'Quiet shift',
        created_by: EMP_ID,
      });

      expect(server.tables.audit_logs).toHaveLength(1);
      expect(server.tables.audit_logs[0]).toMatchObject({
        action: 'insert',
        table_name: 'control_room_shift_reports',
        record_id: result.reportId,
        performed_by: EMP_ID,
        department_id: DEPT_ID,
      });
    });

    it('updates the existing report in place while preserving original created_by', async () => {
      const existingReportId = '00000000-0000-4000-8000-000000000101';
      server.reset({
        user: { id: AUTH_USER_2_ID, email: 'supervisor@plantcor.co.za' },
        tables: {
          employees: [
            defaultEmployee({ id: EMP_ID, auth_id: AUTH_USER_ID }),
            defaultEmployee({ id: EMP_2_ID, auth_id: AUTH_USER_2_ID, role: 'supervisor' }),
          ],
          control_room_shift_reports: [
            {
              id: existingReportId,
              department_id: DEPT_ID,
              report_date: DATE,
              shift_type: SHIFT,
              operator_name: 'Jane Operator',
              alarm_response_avg_seconds: 42,
              incident_ack_avg_seconds: 18,
              system_uptime_percent: 99.98,
              missed_incidents_count: 0,
              summary_notes: 'Initial notes',
              checklist_items: [],
              completed_checklist_count: 8,
              total_checklist_count: 8,
              supervisor_signature: null,
              created_by: EMP_ID,
              created_at: '2026-08-18T06:00:00Z',
              updated_at: '2026-08-18T06:00:00Z',
            },
          ],
          audit_logs: [],
        },
      });

      const result = await submitShiftReport({
        ...validInput,
        operatorName: 'Supervisor Two',
        summaryNotes: 'Updated notes before lock',
      });

      expect(result).toEqual({ success: true, reportId: existingReportId });
      expect(server.tables.control_room_shift_reports).toHaveLength(1);
      expect(server.tables.control_room_shift_reports[0]).toMatchObject({
        id: existingReportId,
        operator_name: 'Supervisor Two',
        summary_notes: 'Updated notes before lock',
        // Original author must be preserved across revisions
        created_by: EMP_ID,
      });

      expect(server.tables.audit_logs).toHaveLength(1);
      expect(server.tables.audit_logs[0]).toMatchObject({
        action: 'update',
        table_name: 'control_room_shift_reports',
        record_id: existingReportId,
        performed_by: EMP_2_ID,
        department_id: DEPT_ID,
      });
    });

    it('rejects invalid input at the Zod boundary before touching the database', async () => {
      await expect(
        submitShiftReport({ ...validInput, systemUptimePercent: 150 })
      ).rejects.toThrow();

      expect(createServiceRoleClient).not.toHaveBeenCalled();
      expect(server.tables.control_room_shift_reports).toHaveLength(0);
      expect(server.tables.audit_logs).toHaveLength(0);
    });

    it('throws AuthError when employee role is viewer', async () => {
      server.reset({
        user: { id: AUTH_USER_ID },
        tables: {
          employees: [defaultEmployee({ role: 'viewer' })],
          control_room_shift_reports: [],
          audit_logs: [],
        },
      });

      await expect(submitShiftReport(validInput)).rejects.toBeInstanceOf(AuthError);
      await expect(submitShiftReport(validInput)).rejects.toThrow('Forbidden: role cannot submit');
      expect(createServiceRoleClient).not.toHaveBeenCalled();
      expect(server.tables.control_room_shift_reports).toHaveLength(0);
    });

    it('throws AuthError when non-admin employee lacks department access', async () => {
      server.reset({
        user: { id: AUTH_USER_ID },
        tables: {
          employees: [
            defaultEmployee({
              role: 'operator',
              department_id: OTHER_DEPT_ID,
              accessible_departments: [],
            }),
          ],
          control_room_shift_reports: [],
          audit_logs: [],
        },
      });

      await expect(submitShiftReport(validInput)).rejects.toBeInstanceOf(AuthError);
      await expect(submitShiftReport(validInput)).rejects.toThrow(
        'Forbidden: department access denied'
      );
      expect(createServiceRoleClient).not.toHaveBeenCalled();
      expect(server.tables.control_room_shift_reports).toHaveLength(0);
    });

    it('persists checklist report via persistChecklistReport server action wrapper', async () => {
      await expect(persistChecklistReport(validInput)).resolves.toBeUndefined();

      expect(server.tables.control_room_shift_reports).toHaveLength(1);
      expect(server.tables.audit_logs).toHaveLength(1);
      expect(server.tables.audit_logs[0]).toMatchObject({
        action: 'insert',
        table_name: 'control_room_shift_reports',
      });
    });

    it('allows control_room_operator role to submit shift reports', async () => {
      server.reset({
        user: { id: AUTH_USER_ID, email: 'cro@plantcor.co.za' },
        tables: {
          employees: [defaultEmployee({ role: 'control_room_operator' })],
          control_room_shift_reports: [],
          audit_logs: [],
        },
      });

      const result = await submitShiftReport(validInput);

      expect(result).toEqual({ success: true, reportId: expect.any(String) });
      expect(server.tables.control_room_shift_reports).toHaveLength(1);
      expect(server.tables.audit_logs).toHaveLength(1);
    });

    it('best-effort deletes the Redis autosave draft key on successful submit', async () => {
      const redis = await getRedisClient();
      const draftKey = `arch:autosave:shift:${DEPT_ID}:${DATE}:${SHIFT}:${AUTH_USER_ID}`;

      await autoSaveShiftReportDraft(DEPT_ID, DATE, SHIFT, { summaryNotes: 'Unsaved draft' });
      expect(await redis.get(draftKey)).not.toBeNull();

      const result = await submitShiftReport(validInput);
      expect(result.success).toBe(true);
      expect(redis.del).toHaveBeenCalledWith(draftKey);
      expect(await redis.get(draftKey)).toBeNull();

      (redis.del as jest.Mock).mockRejectedValueOnce(new Error('Redis unavailable'));
      const retryResult = await submitShiftReport({
        ...validInput,
        summaryNotes: 'Updated despite Redis outage',
      });
      expect(retryResult.success).toBe(true);
    });
  });

  describe('getShiftReport', () => {
    it('throws AuthError when user is not logged in', async () => {
      server.reset({ user: null, tables: { control_room_shift_reports: [] } });

      await expect(getShiftReport(DEPT_ID, DATE, SHIFT)).rejects.toBeInstanceOf(AuthError);
      await expect(getShiftReport(DEPT_ID, DATE, SHIFT)).rejects.toThrow('Unauthorized');
    });

    it('returns null when no report exists', async () => {
      await expect(getShiftReport(DEPT_ID, DATE, SHIFT)).resolves.toBeNull();
    });

    it('maps a stored report to the camelCase record shape', async () => {
      const reportId = '00000000-0000-4000-8000-000000000202';
      server.reset({
        user: { id: AUTH_USER_ID },
        tables: {
          employees: [defaultEmployee()],
          control_room_shift_reports: [
            {
              id: reportId,
              department_id: DEPT_ID,
              report_date: DATE,
              shift_type: SHIFT,
              operator_name: 'Jane Operator',
              alarm_response_avg_seconds: '42',
              incident_ack_avg_seconds: '18',
              system_uptime_percent: '99.98',
              missed_incidents_count: 0,
              summary_notes: 'Quiet shift',
              checklist_items: [],
              completed_checklist_count: 8,
              total_checklist_count: 8,
              supervisor_signature: null,
              created_at: '2026-08-18T06:00:00Z',
              updated_at: '2026-08-18T06:00:00Z',
            },
          ],
        },
      });

      const result = await getShiftReport(DEPT_ID, DATE, SHIFT);

      expect(result).toMatchObject({
        id: reportId,
        departmentId: DEPT_ID,
        date: DATE,
        shift: SHIFT,
        operatorName: 'Jane Operator',
        alarmResponseAvgSeconds: 42,
        incidentAckAvgSeconds: 18,
        systemUptimePercent: 99.98,
        missedIncidentsCount: 0,
        summaryNotes: 'Quiet shift',
        checklistItems: [],
        completedChecklistCount: 8,
        totalChecklistCount: 8,
        supervisorSignature: null,
        createdAt: '2026-08-18T06:00:00Z',
        updatedAt: '2026-08-18T06:00:00Z',
      });
    });
  });
});
