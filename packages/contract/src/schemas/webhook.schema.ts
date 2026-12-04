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

import { z } from 'zod';
import { uuidSchema } from './common.schema';

export const WEBHOOK_EVENT_TYPES = [
  'daily_log.created',
  'daily_log.updated',
  'breakdown.created',
  'breakdown.resolved',
  'shift.closeout',
  'access_log.denied',
  'scada_anomaly.detected',
  'fleet_maintenance.due',
] as const;

export const webhookEventTypeSchema = z.enum(WEBHOOK_EVENT_TYPES);
export type WebhookEventType = z.infer<typeof webhookEventTypeSchema>;

export const createWebhookSchema = z.object({
  url: z.string().url('Must be a valid URL').max(2048, 'URL too long'),
  description: z.string().max(500).optional(),
  event_types: z
    .array(z.string().min(1))
    .min(1, 'At least one event type required')
    .max(20, 'Too many event types'),
  department_id: uuidSchema,
  secret: z.string().min(16, 'Secret must be at least 16 chars').optional(),
  active: z.boolean().optional().default(true),
});

export const updateWebhookSchema = z.object({
  url: z.string().url().max(2048).optional(),
  description: z.string().max(500).optional(),
  event_types: z.array(z.string().min(1)).min(1).max(20).optional(),
  active: z.boolean().optional(),
  secret: z.string().min(16).optional(),
});
