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

import { handleAutonomousComplianceAudit } from './autonomous-compliance-audit';
import { handleEquipmentBreakdown } from './equipment-maintenance';
import { handleShiftReport } from './shift-report-compiler';
import { handleUserSignup } from './user-signup';

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  file: string;
  entryFunction: string;
  handler: (...args: never[]) => Promise<unknown>;
}

export const WORKFLOW_REGISTRY: Record<string, WorkflowDefinition> = {
  'autonomous-compliance-audit': {
    id: 'autonomous-compliance-audit',
    name: 'AutonomousComplianceAudit Workflow',
    description:
      'Periodically audits safety logs and alerts mining supervisors on compliance drift',
    file: 'autonomous-compliance-audit.ts',
    entryFunction: 'handleAutonomousComplianceAudit',
    handler: handleAutonomousComplianceAudit,
  },

  'equipment-breakdown': {
    id: 'equipment-breakdown',
    name: 'Equipment Breakdown Workflow',
    description: 'Notifies engineering, waits 24h, and escalates to supervisor if still broken.',
    file: 'equipment-maintenance.ts',
    entryFunction: 'handleEquipmentBreakdown',
    handler: handleEquipmentBreakdown,
  },
  'shift-report': {
    id: 'shift-report',
    name: 'Shift Report Compiler',
    description: 'Compiles SCADA telemetry into shift reports and alerts management.',
    file: 'shift-report-compiler.ts',
    entryFunction: 'handleShiftReport',
    handler: handleShiftReport,
  },
  'user-signup': {
    id: 'user-signup',
    name: 'User Signup Onboarding',
    description:
      'Creates user, dispatches welcome email, sleeps 5s, and sends onboarding follow-up.',
    file: 'user-signup.ts',
    entryFunction: 'handleUserSignup',
    handler: handleUserSignup,
  },
};

export {
  handleAutonomousComplianceAudit,
  handleEquipmentBreakdown,
  handleShiftReport,
  handleUserSignup,
};
