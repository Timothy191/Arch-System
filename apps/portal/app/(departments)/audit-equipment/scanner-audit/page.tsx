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

import { connection } from 'next/server';
import { ErrorBoundary } from '~/components/ErrorBoundary';
import { AuditEquipmentWorkspaceClient } from '~/features/departments/components/audit-equipment/AuditEquipmentWorkspaceClient';
import { getAuditEquipmentSnapshot } from '~/features/departments/components/audit-equipment/actions';

export default async function ScannerAuditPage() {
  await connection();
  const snapshot = await getAuditEquipmentSnapshot('scanner');

  return (
    <ErrorBoundary context="Department Dashboard: audit-equipment scanner-audit">
      <AuditEquipmentWorkspaceClient mode="scanner-audit" initialSnapshot={snapshot} />
    </ErrorBoundary>
  );
}
