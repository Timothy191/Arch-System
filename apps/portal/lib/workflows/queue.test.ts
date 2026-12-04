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
const mockQueueCtor = jest.fn();

jest.mock('bullmq', () => ({
  Queue: jest.fn((name: string, options: unknown) => {
    mockQueueCtor(name, options);
    return { name, options };
  }),
}));

const ENV_KEYS = [
  'QUEUE_REDIS_URL',
  'REDIS_URL',
  'REDIS_HOST',
  'REDIS_PORT',
  'REDIS_PASSWORD',
  'REDIS_TLS',
  'REDIS_TLS_INSECURE',
  'VERCEL',
] as const;

describe('workflow BullMQ queue TCP Redis guards', () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  async function loadQueueModule() {
    return await import('./queue');
  }

  it('returns null without instantiating Queue when no Redis config is present', async () => {
    const { hasTcpQueueRedisConfig, getWorkflowQueue } = await loadQueueModule();

    expect(hasTcpQueueRedisConfig()).toBe(false);
    expect(getWorkflowQueue()).toBeNull();
    expect(mockQueueCtor).not.toHaveBeenCalled();
  });

  it('rejects https:// Upstash REST REDIS_URL and never falls back to localhost:6379 on Vercel', async () => {
    process.env.VERCEL = '1';
    process.env.REDIS_URL = 'https://complete-oyster-324048.upstash.io';

    const { hasTcpQueueRedisConfig, getWorkflowQueue } = await loadQueueModule();

    expect(hasTcpQueueRedisConfig()).toBe(false);
    expect(getWorkflowQueue()).toBeNull();
    expect(mockQueueCtor).not.toHaveBeenCalled();
  });

  it('rejects http:// QUEUE_REDIS_URL and malformed URLs', async () => {
    process.env.QUEUE_REDIS_URL = 'http://localhost:8080';

    const { hasTcpQueueRedisConfig, getWorkflowQueue } = await loadQueueModule();

    expect(hasTcpQueueRedisConfig()).toBe(false);
    expect(getWorkflowQueue()).toBeNull();
    expect(mockQueueCtor).not.toHaveBeenCalled();
  });

  it('connects using rediss:// QUEUE_REDIS_URL with TLS and credentials', async () => {
    process.env.QUEUE_REDIS_URL =
      'rediss://default:secret%21pass@complete-oyster-324048.upstash.io:6379';
    process.env.REDIS_URL = 'https://complete-oyster-324048.upstash.io';

    const { hasTcpQueueRedisConfig, getWorkflowQueue, WORKFLOW_QUEUE_NAME } =
      await loadQueueModule();

    expect(hasTcpQueueRedisConfig()).toBe(true);
    const queue = getWorkflowQueue();
    expect(queue).not.toBeNull();
    expect(mockQueueCtor).toHaveBeenCalledTimes(1);
    expect(mockQueueCtor).toHaveBeenCalledWith(WORKFLOW_QUEUE_NAME, {
      connection: {
        maxRetriesPerRequest: null,
        enableOfflineQueue: false,
        lazyConnect: true,
        host: 'complete-oyster-324048.upstash.io',
        port: 6379,
        password: 'secret!pass',
        tls: { rejectUnauthorized: true },
      },
    });
    // Subsequent calls return the cached singleton.
    expect(getWorkflowQueue()).toBe(queue);
    expect(mockQueueCtor).toHaveBeenCalledTimes(1);
  });

  it('falls through from non-TCP QUEUE_REDIS_URL to valid TCP REDIS_URL', async () => {
    process.env.QUEUE_REDIS_URL = 'https://complete-oyster-324048.upstash.io';
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';

    const { hasTcpQueueRedisConfig, getQueueRedisConnectionOptions, getWorkflowQueue } =
      await loadQueueModule();

    expect(hasTcpQueueRedisConfig()).toBe(true);
    expect(getQueueRedisConnectionOptions()).toEqual({
      maxRetriesPerRequest: null,
      enableOfflineQueue: false,
      lazyConnect: true,
      host: '127.0.0.1',
      port: 6379,
    });
    expect(getWorkflowQueue()).not.toBeNull();
    expect(mockQueueCtor).toHaveBeenCalledTimes(1);
  });

  it('instantiates Queue when discrete REDIS_HOST is explicitly configured', async () => {
    process.env.REDIS_HOST = 'redis.internal';
    process.env.REDIS_PORT = '6380';
    process.env.REDIS_PASSWORD = 'pw';

    const { hasTcpQueueRedisConfig, getWorkflowQueue, WORKFLOW_QUEUE_NAME } =
      await loadQueueModule();

    expect(hasTcpQueueRedisConfig()).toBe(true);
    expect(getWorkflowQueue()).not.toBeNull();
    expect(mockQueueCtor).toHaveBeenCalledWith(WORKFLOW_QUEUE_NAME, {
      connection: {
        maxRetriesPerRequest: null,
        enableOfflineQueue: false,
        lazyConnect: true,
        host: 'redis.internal',
        port: 6380,
        password: 'pw',
        tls: { rejectUnauthorized: true },
      },
    });
  });
});
