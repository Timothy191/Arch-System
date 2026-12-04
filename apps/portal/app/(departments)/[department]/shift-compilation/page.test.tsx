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

import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { LocalPostgrestServer } from '@/test/helpers/local-postgrest-server';
import { clearDeptCache } from '~/lib/dept-registry';
import ShiftCompilationPage from './page';

const server = new LocalPostgrestServer();

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(() => ({
    push: jest.fn(),
    replace: jest.fn(),
    refresh: jest.fn(),
    back: jest.fn(),
    forward: jest.fn(),
    prefetch: jest.fn(),
  })),
  useSearchParams: jest.fn(() => new URLSearchParams()),
  usePathname: jest.fn(() => '/control-room/shift-compilation'),
  notFound: jest.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(async () => server.createClient()),
}));

jest.mock('@repo/supabase/service-role', () => ({
  createServiceRoleClient: jest.fn(() => server.createClient()),
}));

jest.mock('@repo/supabase/client', () => ({
  createBrowserSupabaseClient: jest.fn(() => server.createClient()),
}));

jest.mock('@repo/supabase/read-replica', () => ({
  createReadReplicaClient: jest.fn(() => server.createClient()),
}));

const DEPT_ID = '0f160914-d92e-45d9-9547-d3d1a11ef6a1';
const AUTH_USER_ID = 'auth-user-1';
const EMP_ID = '00000000-0000-4000-8000-0000000000e1';
const SUBMITTER_EMP_ID = '00000000-0000-4000-8000-0000000000e2';
const MACHINE_ID = '00000000-0000-4000-8000-000000000301';
const SHIFT_STATUS_ID = '00000000-0000-4000-8000-000000000401';

function buildValidUnifiedReport(
  overrides: { shiftDate?: string; shiftType?: 'day' | 'night' } = {}
) {
  const shiftDate = overrides.shiftDate ?? '2026-10-21';
  const shiftType = overrides.shiftType ?? 'night';
  return {
    meta: {
      department_id: DEPT_ID,
      shift_date: shiftDate,
      shift_type: shiftType,
      compiled_at: '2026-10-21T22:00:00Z',
    },
    shift_status: {
      id: SHIFT_STATUS_ID,
      status: 'open',
      closed_at: null,
      closed_by: null,
      approved_by: null,
      notes: null,
    },
    production: {
      total_loads: 42,
      machines: [
        {
          machine_id: MACHINE_ID,
          machine_name: 'EX-101',
          machine_type: 'excavator',
          total_loads: 42,
          hourly_distribution: { '18': 20, '19': 22 },
        },
      ],
    },
    fleet_performance: [
      {
        machine_id: MACHINE_ID,
        machine_name: 'EX-101',
        machine_type: 'excavator',
        hours_worked: 10.5,
        start_time: '18:00',
        end_time: '04:30',
        start_smu: 1440,
        end_smu: 1450.5,
        breakdown_hours: 0,
        delay_hours: 1.5,
        mechanical_availability_pct: 100,
      },
    ],
    breakdowns: [],
    tire_management: [],
  };
}

function buildValidMultiSiteReport(
  overrides: { shiftDate?: string; shiftType?: 'day' | 'night' } = {}
) {
  const shiftDate = overrides.shiftDate ?? '2026-10-21';
  const shiftType = overrides.shiftType ?? 'night';
  return {
    meta: {
      department_id: DEPT_ID,
      shift_date: shiftDate,
      shift_type: shiftType,
      status: 'open',
      closed_at: null,
      closed_by: null,
      notes: null,
    },
    production: {},
    rollover: { total_bcm: 0, entries: [] },
    fleet_smu: {},
    ancillary: [],
    breakdowns: [],
    bredell_workshop: [],
  };
}

function defaultTables(extra: Record<string, Array<Record<string, unknown>>> = {}) {
  return {
    departments: [
      {
        id: DEPT_ID,
        name: 'control-room',
        display_name: 'Control Room',
        type: 'control_room',
      },
    ],
    employees: [
      {
        id: EMP_ID,
        auth_id: AUTH_USER_ID,
        role: 'supervisor',
        department_id: DEPT_ID,
        accessible_departments: [],
        deleted_at: null,
      },
    ],
    control_room_shift_reports: [
      {
        id: '00000000-0000-4000-8000-000000000501',
        department_id: DEPT_ID,
        report_date: '2026-10-20',
        shift_type: 'day',
        operator_name: 'L. Dlamini',
        alarm_response_avg_seconds: 35,
        incident_ack_avg_seconds: 15,
        system_uptime_percent: 99.9,
        missed_incidents_count: 0,
        summary_notes: 'All telemetry nominal',
        checklist_items: [],
        completed_checklist_count: 4,
        total_checklist_count: 4,
        supervisor_signature: null,
        status: 'submitted',
        submitter_id: SUBMITTER_EMP_ID,
        created_by: SUBMITTER_EMP_ID,
        approver_id: null,
        approval_note: null,
        approved_at: null,
        created_at: '2026-10-20T06:00:00Z',
        updated_at: '2026-10-20T06:00:00Z',
      },
    ],
    machines: [
      {
        id: MACHINE_ID,
        name: 'EX-101',
        machine_type: 'excavator',
        active: true,
        site_id: null,
      },
    ],
    machine_operations: [
      {
        machine_id: MACHINE_ID,
        end_smu: 1450.5,
        shift_date: '2026-10-20',
      },
    ],
    smr_readings: [
      {
        meter_id: MACHINE_ID,
        reading: 1440,
        reading_at: '2026-10-19T06:00:00Z',
      },
    ],
    ...extra,
  };
}

describe('ShiftCompilationPage ([department]/shift-compilation/page.tsx)', () => {
  beforeAll(async () => {
    await server.start();
  });

  afterAll(async () => {
    await server.stop();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    clearDeptCache();
    server.reset({
      user: {
        id: AUTH_USER_ID,
        email: 'dispatch@plantcor.co.za',
        user_metadata: { full_name: 'L. Dlamini' },
      },
      tables: defaultTables(),
      rpc: {
        get_unified_shift_compilation: (args) =>
          buildValidUnifiedReport({
            shiftDate: String(args.p_shift_date ?? '2026-10-21'),
            shiftType: (args.p_shift_type as 'day' | 'night') ?? 'night',
          }),
        get_multi_site_shift_compilation: (args) =>
          buildValidMultiSiteReport({
            shiftDate: String(args.p_shift_date ?? '2026-10-21'),
            shiftType: (args.p_shift_type as 'day' | 'night') ?? 'night',
          }),
      },
    });
  });

  it('requires control-room department and rejects other department slugs', async () => {
    await expect(
      ShiftCompilationPage({
        params: Promise.resolve({ department: 'production' }),
        searchParams: Promise.resolve({}),
      })
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('renders real ShiftCompilationClient handover view with PostgREST RPC data', async () => {
    const jsx = await ShiftCompilationPage({
      params: Promise.resolve({ department: 'control-room' }),
      searchParams: Promise.resolve({ date: '2026-10-21', shift: 'night', tab: 'handover' }),
    });
    render(jsx);

    expect(screen.getByRole('heading', { name: 'Shift Operations' })).toBeInTheDocument();
    expect(screen.getByText('42 Loads')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Shift Handover/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('renders closeout tab with real SupervisorApprovalPanel and ControlRoomChecklistWidget', async () => {
    const jsx = await ShiftCompilationPage({
      params: Promise.resolve({ department: 'control-room' }),
      searchParams: Promise.resolve({ date: '2026-10-21', shift: 'night', tab: 'closeout' }),
    });
    render(jsx);

    expect(screen.getByRole('heading', { name: 'Shift Operations' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Shift Closeout/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByText('Supervisor Shift Closeout Governance')).toBeInTheDocument();
    expect(screen.getByText('2026-10-20 — DAY Shift')).toBeInTheDocument();
    expect(screen.getByText('Control Room Operations & Shift Checklist')).toBeInTheDocument();
  });

  it('falls back to 0 Loads when get_unified_shift_compilation returns null', async () => {
    server.reset({
      user: {
        id: AUTH_USER_ID,
        email: 'dispatch@plantcor.co.za',
        user_metadata: { full_name: 'L. Dlamini' },
      },
      tables: defaultTables({ control_room_shift_reports: [] }),
      rpc: {
        get_unified_shift_compilation: () => null,
        get_multi_site_shift_compilation: () => null,
      },
    });

    const jsx = await ShiftCompilationPage({
      params: Promise.resolve({ department: 'control-room' }),
      searchParams: Promise.resolve({}),
    });
    render(jsx);

    expect(screen.getByRole('heading', { name: 'Shift Operations' })).toBeInTheDocument();
    expect(screen.getByText('0 Loads')).toBeInTheDocument();
  });
});
