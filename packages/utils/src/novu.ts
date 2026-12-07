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

import { Novu } from '@novu/node';
import { APIError, ValidationError } from '@repo/errors';

export interface DispatchOperationalAlertOptions {
  readonly subscriberId: string;
  readonly workflowId: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly transactionId?: string;
}

export interface OperationalAlertReceipt {
  readonly acknowledged: boolean;
  readonly status?: string;
  readonly transactionId?: string;
}

function getNovuClient(): Novu {
  const apiKey = process.env.NOVU_API_KEY?.trim();
  if (!apiKey) {
    throw new ValidationError('NOVU_API_KEY is not configured');
  }

  const backendUrl = process.env.NOVU_API_URL?.trim();
  return backendUrl ? new Novu(apiKey, { backendUrl }) : new Novu(apiKey);
}

function truncateDetail(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > 800 ? `${trimmed.slice(0, 800)}…` : trimmed;
}

function formatResponseData(data: unknown): string {
  if (typeof data === 'string') return truncateDetail(data);
  try {
    return truncateDetail(JSON.stringify(data));
  } catch {
    return truncateDetail(String(data));
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Surfaces the API's rejection reason (Novu returns 422 with a schema/detail
 * body when the workflow is unpublished or the payload is rejected) instead of
 * a bare "Request failed with status code 422".
 */
function describeNovuError(error: unknown): string {
  if (!isRecord(error)) return String(error);
  const response = isRecord(error.response) ? error.response : null;
  const status = typeof response?.status === 'number' ? response.status : null;
  const message = typeof error.message === 'string' ? error.message : '';

  if (status === null) return message || String(error);

  const detail = formatResponseData(response?.data);
  return detail ? `HTTP ${status}: ${detail}` : `HTTP ${status}`;
}

function assertAlertTarget(subscriberId: string, workflowId: string): void {
  if (!subscriberId) {
    throw new ValidationError('subscriberId is required to dispatch operational alert');
  }
  if (!workflowId) {
    throw new ValidationError('workflowId is required to dispatch operational alert');
  }
}

type NovuTriggerArgs = Parameters<Novu['trigger']>[1];

function buildTriggerArgs(
  subscriberId: string,
  options: DispatchOperationalAlertOptions
): NovuTriggerArgs {
  return {
    to: { subscriberId },
    payload: options.payload as NovuTriggerArgs['payload'],
    ...(options.transactionId ? { transactionId: options.transactionId } : {}),
  };
}

function toReceipt(responseData: Record<string, unknown>): OperationalAlertReceipt {
  return {
    acknowledged: Boolean(responseData.acknowledged ?? true),
    ...(typeof responseData.status === 'string' ? { status: responseData.status } : {}),
    ...(typeof responseData.transactionId === 'string'
      ? { transactionId: responseData.transactionId }
      : {}),
  };
}

/**
 * Validates trigger inputs, calls Novu workflow trigger API, and wraps transport failures
 * in a typed APIError without exposing secret credentials.
 */
export async function dispatchOperationalAlert(
  options: DispatchOperationalAlertOptions
): Promise<OperationalAlertReceipt> {
  const subscriberId = options.subscriberId.trim();
  const workflowId = options.workflowId.trim();
  assertAlertTarget(subscriberId, workflowId);

  const novu = getNovuClient();

  try {
    const response = await novu.trigger(workflowId, buildTriggerArgs(subscriberId, options));
    return toReceipt((response?.data ?? {}) as Record<string, unknown>);
  } catch (error) {
    throw new APIError(
      `Failed to trigger Novu workflow "${workflowId}": ${describeNovuError(error)}`,
      {
        statusCode: 502,
        cause: error,
      }
    );
  }
}

/**
 * Backward-compatible wrapper for triggering an operational alert workflow in Novu.
 */
export async function sendOperationalAlert(
  subscriberId: string,
  workflowId: string,
  payload: Record<string, unknown>
): Promise<OperationalAlertReceipt> {
  return dispatchOperationalAlert({ subscriberId, workflowId, payload });
}
