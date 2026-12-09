'use client';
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

import { QrCode } from 'lucide-react';
import { QRCodeSection } from '../components/QRCodeSection';
import type { EmployeeCardProfile } from './actions';

interface EmployeeBadgeCardProps {
  readonly employee: EmployeeCardProfile;
  readonly isSelected: boolean;
  readonly onSelect: (employee: EmployeeCardProfile) => void;
}

const EMPLOYEE_CARD_BASE =
  'flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50';
const EMPLOYEE_CARD_SELECTED = 'border-blue-500/50 bg-blue-600/12 shadow-sm';
const EMPLOYEE_CARD_DEFAULT =
  'border-[var(--border-default)] bg-[var(--bg-secondary)]/30 hover:bg-[var(--bg-secondary)]/60';
const QR_TILE =
  'flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-accent-gold/55 bg-white p-1 shadow-2xs';
const CREDENTIAL_READY =
  'inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-700';
const CREDENTIAL_MISSING =
  'inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-700';

export function EmployeeBadgeCard({ employee, isSelected, onSelect }: EmployeeBadgeCardProps) {
  const coyNumber = employee.coy_number || employee.emp_code;

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      className={`${EMPLOYEE_CARD_BASE} ${
        isSelected ? EMPLOYEE_CARD_SELECTED : EMPLOYEE_CARD_DEFAULT
      }`}
      data-testid={`employee-badge-${employee.id}`}
      onClick={() => onSelect(employee)}
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className={QR_TILE} data-testid={`employee-row-qr-${employee.id}`}>
          {employee.qr_code ? (
            <QRCodeSection data={employee.qr_code} framed={false} showLabel={false} size={48} />
          ) : (
            <span className="px-1 text-center font-mono text-[9px] text-[var(--text-muted)]">
              NO QR
            </span>
          )}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold text-[var(--text-heading)] text-sm">
            {employee.first_name} {employee.surname}
          </span>
          <span className="block truncate text-[var(--text-muted)] text-xs">
            COY: {coyNumber} • {employee.job_title || 'Personnel'}
          </span>
          <span className="mt-0.5 block truncate text-[11px] text-[var(--text-muted)]">
            {employee.department_name ?? 'Unassigned department'} • {employee.status}
          </span>
        </span>
      </span>

      <span className="flex shrink-0 flex-col items-end gap-1">
        {employee.qr_code ? (
          <span className={CREDENTIAL_READY}>
            <QrCode className="h-3 w-3" aria-hidden="true" />
            Ready
          </span>
        ) : (
          <span className={CREDENTIAL_MISSING}>New Card</span>
        )}
        <span className="max-w-[110px] truncate font-mono text-[10px] text-[var(--text-muted)]">
          {employee.qr_code ?? 'No credential'}
        </span>
      </span>
    </button>
  );
}
