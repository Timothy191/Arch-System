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

/* cspell:ignore imei velily maingate */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuditEquipmentWorkspaceClient } from '~/features/departments/components/audit-equipment/AuditEquipmentWorkspaceClient';
import {
  type AuditEquipmentSnapshot,
  recordEquipmentAudit,
} from '~/features/departments/components/audit-equipment/actions';

jest.mock('~/features/departments/components/audit-equipment/actions', () => ({
  recordEquipmentAudit: jest.fn(async (input) => ({
    ok: true,
    record: {
      id: input.recordId ?? 'audit-1',
      recordId: input.recordId ?? 'audit-1',
      category: input.category,
      assetCode: input.category === 'scanner' ? input.serialNumber : input.assetCode,
      assetName: input.category === 'scanner' ? 'C66 Handheld Scanner' : input.assetName,
      serialNumber: input.serialNumber,
      imei1: input.category === 'scanner' ? input.imei1 : undefined,
      imei2: input.category === 'scanner' ? input.imei2 : undefined,
      dateAudited: input.dateAudited,
      auditCriteria: input.category === 'tools' ? input.auditCriteria : undefined,
      assignedAuditor:
        input.category === 'tools' ? input.assignedAuditor || 'Test Admin' : undefined,
      dueDate: input.category === 'tools' ? input.dueDate : undefined,
      condition: input.condition,
      location: input.location,
      calibrationValid: input.calibrationValid ?? true,
      notes: input.notes ?? '',
      images: input.images,
      auditedBy: 'Test Admin',
      auditedAt: '2026-12-11T08:00:00.000Z',
    },
  })),
}));

const MOCK_SCANNER_SNAPSHOT: AuditEquipmentSnapshot = {
  category: 'scanner',
  syncedAt: '2026-12-11T08:00:00.000Z',
  siteOptions: ['Main Security Gate', 'Control Room', 'Pit North'],
  scannerInventory: [
    {
      id: 'reg-1',
      equipCode: 'ACS-01',
      group: 'velily-security',
      rowNo: 1,
      ipAddress: 'fe80::6153:c71a:14:60a0 / 192.168.53',
      wifiMacAddress: '6c:15:24:89:66:a2',
      serialNumber: 'HC660DE250500543',
      location: 'EXIT MAINGATE',
      status: 'CONNECTED',
      additionalNumber: '—',
    },
    {
      id: 'reg-2',
      equipCode: 'DSL-09',
      group: 'diesel-cards',
      rowNo: 9,
      ipAddress: 'Not specified',
      wifiMacAddress: 'Not specified',
      serialNumber: 'HC660DE250500577',
      location: 'MOTHERBOARD CRUSHED',
      status: 'SCANNER BROKEN',
      additionalNumber: '—',
    },
  ],
  assets: [
    {
      id: 'scanner-1',
      assetCode: 'C66-GATE-01',
      assetType: 'C66 Handheld Scanner',
      serialNumber: 'C66-GATE-01',
      manufacturer: 'Chainway',
      model: 'C66',
      status: 'Active',
      calibrationExpiry: null,
      location: 'Main Gate',
      lastSeenAt: '2026-12-11T07:45:00.000Z',
      grantedCount: 42,
      deniedCount: 1,
    },
  ],
  auditHistory: [],
  summary: {
    totalAssets: 1,
    passedAudits: 0,
    attentionAudits: 0,
    failedAudits: 0,
  },
};

const MOCK_TOOLS_SNAPSHOT: AuditEquipmentSnapshot = {
  category: 'tools',
  syncedAt: '2026-12-11T08:00:00.000Z',
  siteOptions: ['Workshop Bay 1'],
  scannerInventory: [],
  assets: [
    {
      id: 'tool-1',
      assetCode: 'EQ-WRENCH-04',
      assetType: 'Hydraulic Torque Wrench',
      serialNumber: 'TW-9901',
      manufacturer: 'Caterpillar',
      model: 'S3000',
      status: 'Active',
      calibrationExpiry: '2027-06-01',
      location: 'Workshop Bay 1',
      lastSeenAt: null,
    },
  ],
  auditHistory: [],
  summary: {
    totalAssets: 1,
    passedAudits: 0,
    attentionAudits: 0,
    failedAudits: 0,
  },
};

describe('AuditEquipmentWorkspaceClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders Scanner Audit mode with prominent dedicated scanner button and opens modal', () => {
    render(
      <AuditEquipmentWorkspaceClient mode="scanner-audit" initialSnapshot={MOCK_SCANNER_SNAPSHOT} />
    );

    expect(screen.getByRole('heading', { name: 'Scanner Audit' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '1. Access Control Scanners – Velily Security' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '2. Diesel Scanners – Scanning Cards' })
    ).toBeInTheDocument();
    expect(screen.getByText('HC660DE250500543')).toBeInTheDocument();
    expect(screen.getByText('SCANNER BROKEN')).toBeInTheDocument();
    const auditBtn = screen.getByTestId('open-scanner-audit-btn');
    expect(auditBtn).toHaveTextContent('Audit Scanner');

    fireEvent.click(auditBtn);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog.parentElement).toHaveClass('z-[110]');
    expect(dialog.parentElement?.parentElement).toBe(document.body);
    expect(screen.getByLabelText(/S\/N number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/IMEI1/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/IMEI2/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Date audited/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Condition/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Location\/Site/i)).toBeInTheDocument();
  });

  it('validates all required fields and rejects non-alphanumeric S/N or IMEI', () => {
    render(
      <AuditEquipmentWorkspaceClient mode="scanner-audit" initialSnapshot={MOCK_SCANNER_SNAPSHOT} />
    );

    fireEvent.click(screen.getByTestId('open-scanner-audit-btn'));
    fireEvent.click(screen.getByRole('button', { name: /Save Scanner Audit/i }));

    expect(screen.getByText('S/N number is required.')).toBeInTheDocument();
    expect(screen.getByText('IMEI1 is required.')).toBeInTheDocument();
    expect(screen.getByText('IMEI2 is required.')).toBeInTheDocument();
    expect(screen.getByText('Location/Site is required.')).toBeInTheDocument();
    expect(screen.getByText('At least one scanner image is required.')).toBeInTheDocument();
    expect(recordEquipmentAudit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/S\/N number/i), { target: { value: 'BAD SN!@#' } });
    fireEvent.change(screen.getByLabelText(/IMEI1/i), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Scanner Audit/i }));

    expect(
      screen.getByText('S/N number must be 3–64 alphanumeric characters (hyphens allowed).')
    ).toBeInTheDocument();
    expect(screen.getByText('IMEI1 must be 8–20 alphanumeric characters.')).toBeInTheDocument();
  });

  it('uploads scanner image, submits valid audit, persists to history, and closes modal', async () => {
    const mockFetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        image: {
          storagePath: 'audit-equipment/scanners/u1/scanner.jpg',
          url: 'https://example.com/scanner.jpg',
          fileName: 'scanner.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 1024,
        },
      }),
    }));
    global.fetch = mockFetch as unknown as typeof fetch;

    render(
      <AuditEquipmentWorkspaceClient mode="scanner-audit" initialSnapshot={MOCK_SCANNER_SNAPSHOT} />
    );

    fireEvent.click(screen.getByTestId('open-scanner-audit-btn'));

    fireEvent.change(screen.getByLabelText(/S\/N number/i), { target: { value: 'C66-SN-202601' } });
    fireEvent.change(screen.getByLabelText(/IMEI1/i), { target: { value: '864201051234567' } });
    fireEvent.change(screen.getByLabelText(/IMEI2/i), { target: { value: '864201051234568' } });
    fireEvent.change(screen.getByLabelText(/Date audited/i), { target: { value: '2026-12-11' } });
    fireEvent.change(screen.getByLabelText(/^Condition/i), { target: { value: 'pass' } });
    fireEvent.change(screen.getByLabelText(/Location\/Site/i), {
      target: { value: 'Main Security Gate' },
    });

    const fileInput = document.querySelector('#scanner-images') as HTMLInputElement;
    const file = new File(['img-bytes'], 'scanner.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(screen.getByText('scanner.jpg')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Save Scanner Audit/i }));

    await waitFor(() => {
      expect(recordEquipmentAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          category: 'scanner',
          serialNumber: 'C66-SN-202601',
          imei1: '864201051234567',
          imei2: '864201051234568',
          dateAudited: '2026-12-11',
          condition: 'pass',
          location: 'Main Security Gate',
        })
      );
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(screen.getByText('C66-SN-202601')).toBeInTheDocument();
    expect(screen.getByText(/IMEI1: 864201051234567/i)).toBeInTheDocument();
  });

  it('closes modal on Cancel without saving', () => {
    render(
      <AuditEquipmentWorkspaceClient mode="scanner-audit" initialSnapshot={MOCK_SCANNER_SNAPSHOT} />
    );

    fireEvent.click(screen.getByTestId('open-scanner-audit-btn'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(recordEquipmentAudit).not.toHaveBeenCalled();
  });

  it('renders Tools Audit mode with workspace table, sorting, filtering, pagination, and row selection', () => {
    const manyToolsSnapshot: AuditEquipmentSnapshot = {
      ...MOCK_TOOLS_SNAPSHOT,
      assets: Array.from({ length: 7 }, (_, i) => ({
        id: `tool-${i + 1}`,
        assetCode: `EQ-TOOL-0${i + 1}`,
        assetType: `Torque Wrench ${i + 1}`,
        serialNumber: `TW-990${i + 1}`,
        manufacturer: 'Caterpillar',
        model: 'S3000',
        status: 'Active',
        calibrationExpiry: `2027-06-0${i + 1}`,
        location: i % 2 === 0 ? 'Workshop Bay 1' : 'Pit North',
        lastSeenAt: null,
      })),
    };

    render(
      <AuditEquipmentWorkspaceClient mode="tools-audit" initialSnapshot={manyToolsSnapshot} />
    );

    expect(screen.getByRole('heading', { name: 'Tools Audit' })).toBeInTheDocument();
    expect(screen.getByTestId('open-tools-audit-btn')).toHaveTextContent('Audit Tool');
    expect(screen.getByText('Showing 1–5 of 7')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    expect(screen.getByText('Showing 6–7 of 7')).toBeInTheDocument();
    expect(screen.getByText('EQ-TOOL-06')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Previous/i }));
    expect(screen.getByText('EQ-TOOL-01')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Select EQ-TOOL-01'));
    expect(screen.getByText('1 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Select all rows on page'));
    expect(screen.getByText('5 selected')).toBeInTheDocument();

    const equipmentHeader = screen.getByRole('columnheader', { name: /Equipment/i });
    expect(equipmentHeader).toHaveAttribute('aria-sort', 'ascending');
    fireEvent.click(screen.getByRole('button', { name: /Equipment/i }));
    expect(equipmentHeader).toHaveAttribute('aria-sort', 'descending');

    fireEvent.change(screen.getByLabelText('Search tools audit records'), {
      target: { value: 'EQ-TOOL-07' },
    });
    expect(screen.getByText('EQ-TOOL-07')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter tools by audit status'), {
      target: { value: 'fail' },
    });
    expect(screen.getByText('No tools or equipment matched your filter.')).toBeInTheDocument();
  });

  it('opens ToolsAuditModal at z-[110], validates required fields, and closes on Cancel or Escape', () => {
    render(
      <AuditEquipmentWorkspaceClient mode="tools-audit" initialSnapshot={MOCK_TOOLS_SNAPSHOT} />
    );

    fireEvent.click(screen.getByTestId('open-tools-audit-btn'));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog.parentElement).toHaveClass('z-[110]');
    expect(dialog.parentElement?.parentElement).toBe(document.body);

    fireEvent.click(screen.getByRole('button', { name: /Save Tools Audit/i }));
    expect(screen.getByText('Tool code is required.')).toBeInTheDocument();
    expect(screen.getByText('Tool name is required.')).toBeInTheDocument();
    expect(recordEquipmentAudit).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('open-tools-audit-btn'));
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('submits new Tools Audit with attachment, edits existing row, and handles server errors', async () => {
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        image: {
          storagePath: 'audit-equipment/tools/u1/cert.pdf',
          url: 'https://example.com/cert.pdf',
          fileName: 'cert.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 2048,
        },
      }),
    })) as unknown as typeof fetch;

    render(
      <AuditEquipmentWorkspaceClient mode="tools-audit" initialSnapshot={MOCK_TOOLS_SNAPSHOT} />
    );

    fireEvent.click(screen.getByTestId('open-tools-audit-btn'));
    fireEvent.change(screen.getByLabelText(/Tool \/ Equipment Code/i), {
      target: { value: 'EQ-WRENCH-04' },
    });
    fireEvent.change(screen.getByLabelText(/Tool Name \/ Category/i), {
      target: { value: 'Hydraulic Torque Wrench' },
    });
    fireEvent.change(screen.getByLabelText(/Assigned Auditor/i), {
      target: { value: 'J. Mokoena' },
    });

    const fileInput = document.querySelector('#tools-attachments') as HTMLInputElement;
    const file = new File(['pdf-bytes'], 'cert.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByText('cert.pdf')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Save Tools Audit/i }));
    await waitFor(() =>
      expect(recordEquipmentAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          category: 'tools',
          assetCode: 'EQ-WRENCH-04',
          assignedAuditor: 'J. Mokoena',
        })
      )
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('J. Mokoena')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Edit EQ-WRENCH-04/i }));
    expect(screen.getByRole('heading', { name: 'Edit Tools Audit' })).toBeInTheDocument();

    (recordEquipmentAudit as jest.Mock).mockResolvedValueOnce({
      ok: false,
      error: 'Server failure',
    });
    fireEvent.click(screen.getByRole('button', { name: /Update Tools Audit/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Server failure'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
