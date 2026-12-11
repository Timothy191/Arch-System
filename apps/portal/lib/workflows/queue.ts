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

import { Queue } from 'bullmq';

export const WORKFLOW_QUEUE_NAME = 'n8n-workflow-queue';
export const WORKFLOW_JOB_NAME = 'execute-workflow';

const DEFAULT_REDIS_PORT = 6379;
const TLS_REDIS_PORT = 6380;
const DECIMAL_RADIX = 10;
const UPSTASH_HOST_MARKER = 'upstash.io';

interface QueueRedisConnectionOptions {
  maxRetriesPerRequest: null;
  enableOfflineQueue: boolean;
  lazyConnect: boolean;
  host?: string;
  port?: number;
  password?: string;
  username?: string;
  tls?: { rejectUnauthorized: boolean };
}

function parsePort(rawPort: string | undefined): number {
  return Number.parseInt(rawPort || String(DEFAULT_REDIS_PORT), DECIMAL_RADIX);
}

function isTcpRedisUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return (
      (parsed.protocol === 'redis:' || parsed.protocol === 'rediss:') && Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function applyRedisUrlCredentials(
  options: QueueRedisConnectionOptions,
  parsed: URL,
  rejectUnauthorized: boolean
): void {
  if (parsed.password) options.password = decodeURIComponent(parsed.password);
  if (parsed.username && parsed.username !== 'default') options.username = parsed.username;
  if (parsed.protocol === 'rediss:' || parsed.hostname.includes(UPSTASH_HOST_MARKER)) {
    options.tls = { rejectUnauthorized };
  }
}

function fromRedisUrl(
  redisUrl: string,
  base: QueueRedisConnectionOptions,
  rejectUnauthorized: boolean
): QueueRedisConnectionOptions | null {
  try {
    const parsed = new URL(redisUrl.trim());
    if ((parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') || !parsed.hostname) {
      return null;
    }
    const options: QueueRedisConnectionOptions = {
      ...base,
      host: parsed.hostname,
      port: parsePort(parsed.port),
    };
    applyRedisUrlCredentials(options, parsed, rejectUnauthorized);
    return options;
  } catch {
    // Malformed URL: fall back to discrete REDIS_HOST/REDIS_PORT env vars.
    return null;
  }
}

/** True when a TCP Redis endpoint (`redis://`, `rediss://`, or `REDIS_HOST`) is configured for BullMQ. */
export function hasTcpQueueRedisConfig(): boolean {
  return (
    isTcpRedisUrl(process.env.QUEUE_REDIS_URL) ||
    isTcpRedisUrl(process.env.REDIS_URL) ||
    Boolean(process.env.REDIS_HOST?.trim())
  );
}

function fromEnvVars(rejectUnauthorized: boolean): QueueRedisConnectionOptions {
  const host = process.env.REDIS_HOST?.trim() || 'localhost';
  const port = parsePort(process.env.REDIS_PORT);
  const options: QueueRedisConnectionOptions = {
    maxRetriesPerRequest: null,
    enableOfflineQueue: false,
    lazyConnect: true,
    host,
    port,
    password: process.env.REDIS_PASSWORD || '',
  };
  if (
    process.env.REDIS_TLS === 'true' ||
    host.includes(UPSTASH_HOST_MARKER) ||
    port === TLS_REDIS_PORT
  ) {
    options.tls = { rejectUnauthorized };
  }
  return options;
}

/** BullMQ connection options shared by workflow dispatch + job-status routes. */
export function getQueueRedisConnectionOptions(): QueueRedisConnectionOptions {
  const rejectUnauthorized = process.env.REDIS_TLS_INSECURE !== 'true';
  const base: QueueRedisConnectionOptions = {
    maxRetriesPerRequest: null,
    enableOfflineQueue: false,
    lazyConnect: true,
  };

  for (const candidate of [process.env.QUEUE_REDIS_URL, process.env.REDIS_URL]) {
    const fromUrl = candidate ? fromRedisUrl(candidate, base, rejectUnauthorized) : null;
    if (fromUrl) return fromUrl;
  }

  return fromEnvVars(rejectUnauthorized);
}

let workflowQueue: Queue | null = null;

/** Lazily-created singleton BullMQ queue; `null` when no TCP Redis is configured. */
export function getWorkflowQueue(): Queue | null {
  if (workflowQueue) return workflowQueue;
  if (hasTcpQueueRedisConfig()) {
    workflowQueue = new Queue(WORKFLOW_QUEUE_NAME, {
      connection: getQueueRedisConnectionOptions(),
    });
  }
  return workflowQueue;
}
