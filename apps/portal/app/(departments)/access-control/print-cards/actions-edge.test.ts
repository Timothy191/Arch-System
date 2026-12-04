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

jest.mock('@repo/redis', () => ({
  cacheInvalidateTags: jest.fn(async () => undefined),
}));

jest.mock('next/cache', () => ({
  revalidatePath: jest.fn(),
}));

const mockFrom = jest.fn();
jest.mock('../actions/shared', () => ({
  ACCESS_CONTROL_WRITE_ROLES: ['admin', 'access_control', 'supervisor'],
  assertAccessControlRoleFor: jest.fn(async () => ({
    supabase: { from: (...args: unknown[]) => mockFrom(...args) },
    user: { id: 'user-1' },
    employee: { id: 'emp-admin', department_id: 'dept-1', role: 'admin' },
  })),
}));

import {
  getNeo300PrinterStatus,
  sendNeo300PrintJob,
  upsertEmployeeForCardPrinting,
} from './actions';

function makeChain(result: unknown) {
  const chain: Record<string, jest.Mock> = {};
  for (const methodName of [
    'select',
    'insert',
    'update',
    'upsert',
    'eq',
    'in',
    'ilike',
    'is',
    'or',
    'order',
    'limit',
  ]) {
    chain[methodName] = jest.fn(() => chain);
  }
  chain.maybeSingle = jest.fn(async () => result);
  chain.single = jest.fn(async () => result);
  chain.then = jest.fn((resolve: (value: unknown) => void) =>
    Promise.resolve(result).then(resolve)
  );
  return chain;
}

describe('print-cards actions edge cases', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects upsert when Coy Number or required identity fields are missing', async () => {
    await expect(
      upsertEmployeeForCardPrinting({
        emp_code: '',
        first_name: 'Alice',
        surname: 'ADT',
        id_number: '9001015009081',
        job_title: 'Operator',
        department_id: 'd1',
      })
    ).rejects.toThrow('Coy Number, First Name, Surname, and ID Number are required');
  });

  it('registers an offline Neo 300 printer when none exists and fails closed on dispatch', async () => {
    let printerSelectCount = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'card_printers') {
        const printerChain = makeChain({
          data: {
            id: '00000000-0000-4000-8000-000000000010',
            name: 'Neo 300',
            model: 'Magicard Neo 300',
            cups_name: 'Magicard_Neo300',
            connection_type: 'usb',
            status: 'offline',
            status_message: 'Printer offline / awaiting hardware verification',
            last_online_at: null,
          },
          error: null,
        });
        printerSelectCount += 1;
        if (printerSelectCount === 1) {
          printerChain.maybeSingle = jest.fn(async () => ({ data: null, error: null }));
        }
        return printerChain;
      }
      if (table === 'personnel') {
        return makeChain({
          data: {
            id: 'p1',
            first_name: 'Alice',
            surname: 'ADT',
            job_title: 'ADT Operator',
            emp_code: 'Brak 0043',
            induction_expiry: '2028-01-01',
          },
          error: null,
        });
      }
      if (table === 'badges') {
        const badgeChain = makeChain({
          data: { id: 'b-new', qr_code: 'EMP-BRAK-0043', rfid_code: null },
          error: null,
        });
        badgeChain.maybeSingle = jest.fn(async () => ({ data: null, error: null }));
        return badgeChain;
      }
      if (table === 'print_jobs') {
        return makeChain({
          data: {
            id: 'job-99',
            personnel_id: 'p1',
            employee_name: 'Alice ADT',
            role_title: 'ADT Operator',
            qr_code_data: 'EMP-BRAK-0043',
            status: 'queued',
            queued_at: '2026-11-20T08:00:00Z',
            printer_id: 'pr-new',
          },
          error: null,
        });
      }
      return makeChain({ data: [], error: null });
    });

    const printer = await getNeo300PrinterStatus();
    expect(printer.id).toBe('00000000-0000-4000-8000-000000000010');
    expect(printer.status).toBe('offline');

    const result = await sendNeo300PrintJob('00000000-0000-4000-8000-000000000001');
    expect(result.success).toBe(true);
    expect(result.job.id).toBe('job-99');
    expect(result.job.status).toBe('queued');
  });
});
