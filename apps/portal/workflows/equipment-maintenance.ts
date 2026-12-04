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

import { createServiceRoleClient } from '@repo/supabase/service-role';
import { FatalError, sleep } from 'workflow';
import { triggerOperationalAlertWorkflow } from '@/lib/alerts/operational-alert-triggers';
import { logError } from '@/lib/errors/error-logger';

// Step 1: Notify engineering
async function notifyEngineering(equipmentId: string, description: string) {
  'use step';
  console.log(
    `[Alert] Equipment ${equipmentId} reported broken: ${description}. Notifying Engineering...`
  );

  const supabase = createServiceRoleClient();
  const { error } = await supabase.from('audit_logs').insert({
    action: 'EQUIPMENT_BREAKDOWN_NOTIFICATION',
    table_name: 'fleet',
    new_data: {
      equipment_id: equipmentId,
      title: 'Equipment Breakdown',
      message: `Equipment ${equipmentId} reported broken: ${description}`,
      priority: 'high',
      department: 'engineering',
    },
  });

  if (error && error.code !== '42P01') {
    logError(error, { context: 'notify_engineering_workflow' });
  }

  const reportedAt = new Date().toISOString();
  await triggerOperationalAlertWorkflow({
    event: {
      eventType: 'equipment.breakdown.reported',
      source: 'workflow.equipment-maintenance',
      equipmentId,
      description,
      reportedAt,
    },
  });

  return { notifiedAt: reportedAt };
}

// Step 2: Escalate to supervisor
async function escalateToSupervisor(equipmentId: string) {
  'use step';
  console.log(
    `[Escalation] Equipment ${equipmentId} is still down after 24 hours. Escalating to Supervisor...`
  );

  const supabase = createServiceRoleClient();
  const { error } = await supabase.from('audit_logs').insert({
    action: 'EQUIPMENT_ESCALATION_NOTIFICATION',
    table_name: 'fleet',
    new_data: {
      equipment_id: equipmentId,
      title: 'Equipment Escalation',
      message: `Equipment ${equipmentId} has been down for over 24 hours without resolution.`,
      priority: 'critical',
      department: 'management',
    },
  });

  if (error && error.code !== '42P01') {
    logError(error, { context: 'escalate_supervisor_workflow' });
  }

  const escalatedAt = new Date().toISOString();
  await triggerOperationalAlertWorkflow({
    event: {
      eventType: 'equipment.breakdown.escalated',
      source: 'workflow.equipment-maintenance',
      equipmentId,
      status: 'breakdown',
      downtimeHours: 24,
      escalationThresholdHours: 24,
      escalatedAt,
    },
  });

  return { escalatedAt };
}

// Step 3: Check equipment status
async function checkEquipmentStatus(equipmentId: string) {
  'use step';
  const supabase = createServiceRoleClient();
  const { data: fleet, error } = await supabase
    .from('fleet')
    .select('status')
    .eq('id', equipmentId)
    .single();

  if (error) {
    if (error.code === '42P01') {
      return { status: 'unknown' };
    }
    throw new FatalError(`Failed to check equipment status: ${error.message}`);
  }

  return { status: fleet?.status || 'unknown' };
}

export async function handleEquipmentBreakdown(equipmentId: string, description: string) {
  'use workflow';

  // 1. Initial notification
  await notifyEngineering(equipmentId, description);

  // 2. Wait for 24 hours to give them time to fix it
  await sleep('24h');

  // 3. Check if it's still broken
  const statusCheck = await checkEquipmentStatus(equipmentId);

  // 4. If still broken, escalate
  if (statusCheck.status === 'breakdown' || statusCheck.status === 'maintenance') {
    await escalateToSupervisor(equipmentId);
  }

  return { status: 'completed', equipmentId };
}
