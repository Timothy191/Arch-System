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
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { logAuditEvent } from '@/lib/audit';
import { POST } from './route';

jest.mock('@/lib/api/rate-limit-middleware', () => ({
  withRateLimit: (_request: unknown, handler: () => Promise<unknown>) => handler(),
}));

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

jest.mock('@repo/supabase', () => ({
  getAuthenticatedEmployee: jest.fn(),
}));

jest.mock('@/lib/audit', () => ({
  logAuditEvent: jest.fn(async () => undefined),
}));

jest.mock('next/cache', () => ({
  revalidatePath: jest.fn(),
}));

const mockCreateServerSupabaseClient = createServerSupabaseClient as jest.Mock;
const mockGetAuthenticatedEmployee = getAuthenticatedEmployee as jest.Mock;
const mockLogAuditEvent = logAuditEvent as jest.Mock;

const ENGINEERING_PRINCIPAL = {
  user: { id: 'user-1' },
  employee: {
    id: 'emp-1',
    role: 'engineering',
    department_id: 'dept-engineering-uuid',
    accessible_departments: ['engineering'],
  },
};

function buildSupabaseMock(machine: Record<string, unknown> = { id: 'm1', name: 'DT-01' }) {
  const upload = jest.fn(async () => ({ error: null }));
  const remove = jest.fn(async () => ({ error: null }));
  const createSignedUrl = jest.fn(async () => ({
    data: { signedUrl: 'https://signed.example/proof.pdf' },
    error: null,
  }));
  const insertSingle = jest.fn(async () => ({ data: { id: 'doc-1' }, error: null }));
  const insert = jest.fn(() => ({ select: () => ({ single: insertSingle }) }));
  const machineSingle = jest.fn(async () => ({ data: machine, error: null }));

  const client = {
    from: jest.fn((table: string) => {
      if (table === 'machines') {
        return { select: () => ({ eq: () => ({ single: machineSingle }) }) };
      }
      if (table === 'documents') {
        return { insert };
      }
      return {};
    }),
    storage: {
      from: () => ({ upload, remove, createSignedUrl }),
    },
  };

  return { client, upload, remove, createSignedUrl, insert };
}

function buildRequest(
  file: File | null,
  overrides: Partial<Record<'machineId' | 'position' | 'jobCardNumber' | 'actionDate', string>> = {}
): Request {
  const form = new FormData();
  if (file) form.append('file', file);
  form.append('machineId', overrides.machineId ?? 'm1');
  form.append('position', overrides.position ?? 'Front Left');
  form.append('jobCardNumber', overrides.jobCardNumber ?? 'JC-1001');
  form.append('actionDate', overrides.actionDate ?? '2026-12-01');
  return new Request('http://localhost/api/engineering/tire-management/proofs', {
    method: 'POST',
    body: form,
  });
}

function pdfFile(contents = '%PDF-1.7 tyre proof'): File {
  return new File([contents], 'job-card.pdf', { type: 'application/pdf' });
}

describe('POST /api/engineering/tire-management/proofs', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAuthenticatedEmployee.mockResolvedValue(ENGINEERING_PRINCIPAL);
  });

  it('returns 401 when unauthenticated', async () => {
    mockGetAuthenticatedEmployee.mockResolvedValue(null);
    mockCreateServerSupabaseClient.mockResolvedValue(buildSupabaseMock().client);

    const response = await POST(buildRequest(pdfFile()));

    expect(response.status).toBe(401);
  });

  it('returns 403 for roles without tire management access', async () => {
    mockGetAuthenticatedEmployee.mockResolvedValue({
      user: { id: 'user-2' },
      employee: {
        id: 'emp-2',
        role: 'operator',
        department_id: 'dept-other',
        accessible_departments: [],
      },
    });
    mockCreateServerSupabaseClient.mockResolvedValue(buildSupabaseMock().client);

    const response = await POST(buildRequest(pdfFile()));

    expect(response.status).toBe(403);
  });

  it('rejects non-PDF uploads', async () => {
    mockCreateServerSupabaseClient.mockResolvedValue(buildSupabaseMock().client);
    const png = new File(['not a pdf'], 'photo.png', { type: 'image/png' });

    const response = await POST(buildRequest(png));

    expect(response.status).toBe(415);
  });

  it('rejects files whose content is not a PDF', async () => {
    mockCreateServerSupabaseClient.mockResolvedValue(buildSupabaseMock().client);
    const spoofed = new File(['plain text'], 'spoofed.pdf', { type: 'application/pdf' });

    const response = await POST(buildRequest(spoofed));

    expect(response.status).toBe(415);
  });

  it('rejects uploads without a job card link', async () => {
    mockCreateServerSupabaseClient.mockResolvedValue(buildSupabaseMock().client);

    const response = await POST(buildRequest(pdfFile(), { jobCardNumber: '' }));

    expect(response.status).toBe(400);
  });

  it('stores the PDF, records the linkage row, and returns a signed document', async () => {
    const mock = buildSupabaseMock();
    mockCreateServerSupabaseClient.mockResolvedValue(mock.client);

    const response = await POST(buildRequest(pdfFile()));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(mock.upload).toHaveBeenCalledTimes(1);
    expect(mock.insert).toHaveBeenCalledTimes(1);
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'insert',
        tableName: 'documents',
        departmentId: 'dept-engineering-uuid',
      })
    );
    expect(body.document).toEqual(
      expect.objectContaining({
        id: 'doc-1',
        fileName: 'job-card.pdf',
        jobCardNumber: 'JC-1001',
        machineName: 'DT-01',
        signedUrl: 'https://signed.example/proof.pdf',
      })
    );
  });

  it("uses the machine's department when the employee has no department_id", async () => {
    const mock = buildSupabaseMock({
      id: 'm1',
      name: 'DT-01',
      department_id: 'dept-engineering-uuid',
    });
    mockCreateServerSupabaseClient.mockResolvedValue(mock.client);
    mockGetAuthenticatedEmployee.mockResolvedValue({
      user: { id: 'user-3' },
      employee: {
        id: 'emp-3',
        role: 'operator',
        department_id: null,
        accessible_departments: ['engineering'],
      },
    });

    const response = await POST(buildRequest(pdfFile()));

    expect(response.status).toBe(201);
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ departmentId: 'dept-engineering-uuid' })
    );
  });

  it('authorizes Engineering operator UUID and scopes proof to employee department when machine belongs to production', async () => {
    const mock = buildSupabaseMock({
      id: 'm1',
      name: 'DT-01',
      department_id: 'd03eb891-ca1f-40df-90c7-ba0104303b71',
    });
    mockCreateServerSupabaseClient.mockResolvedValue(mock.client);
    mockGetAuthenticatedEmployee.mockResolvedValue({
      user: { id: 'user-eng-clerk' },
      employee: {
        id: 'emp-eng-clerk',
        role: 'operator',
        department_id: '1046533d-55a4-4dbd-a174-e57717d18812',
        accessible_departments: ['1046533d-55a4-4dbd-a174-e57717d18812'],
      },
    });

    const response = await POST(buildRequest(pdfFile()));

    expect(response.status).toBe(201);
    expect(mock.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^1046533d-55a4-4dbd-a174-e57717d18812\/emp-eng-clerk\/tire-proofs\//),
      expect.anything(),
      expect.anything()
    );
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        departmentId: '1046533d-55a4-4dbd-a174-e57717d18812',
      })
    );
  });
});
