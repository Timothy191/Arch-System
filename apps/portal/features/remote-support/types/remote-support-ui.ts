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

import type {
  RemoteSupportAuditEventsRow,
  RemoteSupportDevicesRow,
  RemoteSupportSessionsRow,
} from '@repo/supabase';

export interface SupportSessionView extends RemoteSupportSessionsRow {
  readonly requesterName?: string | null;
  readonly agentName?: string | null;
}

export interface SupportDeviceView extends RemoteSupportDevicesRow {
  readonly siteName?: string | null;
  readonly departmentName?: string | null;
  readonly assignedEmployeeName?: string | null;
}

export interface SupportAuditEventView extends RemoteSupportAuditEventsRow {
  readonly actorName?: string | null;
  readonly sessionCode?: string | null;
}
