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

const mockConnect = jest.fn(async () => undefined);
const mockQuit = jest.fn(async () => undefined);
const mockDisconnect = jest.fn(async () => undefined);
const mockOn = jest.fn();

const mockCreateClient = jest.fn((_options?: unknown) => ({
  isOpen: true,
  connect: mockConnect,
  quit: mockQuit,
  disconnect: mockDisconnect,
  on: mockOn,
}));

const mockServerlessCtor = jest.fn((_config?: unknown) => ({
  flushPending: jest.fn(async () => undefined),
  ping: jest.fn(async () => 'PONG'),
}));

jest.mock('redis', () => ({
  createClient: (options: unknown) => mockCreateClient(options),
}));

jest.mock('../src/serverless-client', () => ({
  ServerlessRedisClient: function MockServerlessRedisClient(config: unknown) {
    return mockServerlessCtor(config);
  },
}));

import { closeRedis, getRedisClient, isServerlessRedis } from '../src/client';

const ENV_KEYS = [
  'NODE_ENV',
  'VERCEL',
  'REDIS_URL',
  'SERVERLESS_REDIS_URL',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
  'REDIS_AUTH_SECRET',
  'USE_UPSTASH_IN_DEV',
] as const;

describe('getRedisClient routing (dev TCP vs Vercel/prod REST)', () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(async () => {
    await closeRedis();
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it('uses local TCP Redis in development when REDIS_URL points to localhost even if Upstash REST is set', async () => {
    process.env.NODE_ENV = 'development';
    process.env.REDIS_URL = 'redis://localhost:6379';
    process.env.UPSTASH_REDIS_REST_URL = 'https://complete-oyster-324048.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-upstash-token';

    await getRedisClient();

    expect(isServerlessRedis()).toBe(false);
    expect(mockServerlessCtor).not.toHaveBeenCalled();
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockCreateClient.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({ url: 'redis://localhost:6379' })
    );
  });

  it('uses local TCP Redis in development when REDIS_URL points to 127.0.0.1 even if Upstash REST is set', async () => {
    process.env.NODE_ENV = 'development';
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';
    process.env.UPSTASH_REDIS_REST_URL = 'https://complete-oyster-324048.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-upstash-token';

    await getRedisClient();

    expect(isServerlessRedis()).toBe(false);
    expect(mockServerlessCtor).not.toHaveBeenCalled();
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockCreateClient.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({ url: 'redis://127.0.0.1:6379' })
    );
  });

  it('defaults to local TCP Redis in development when REDIS_URL is unset and USE_UPSTASH_IN_DEV is not enabled', async () => {
    process.env.NODE_ENV = 'development';
    process.env.UPSTASH_REDIS_REST_URL = 'https://complete-oyster-324048.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-upstash-token';

    await getRedisClient();

    expect(isServerlessRedis()).toBe(false);
    expect(mockServerlessCtor).not.toHaveBeenCalled();
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
    expect(mockCreateClient.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({ url: 'redis://localhost:6379' })
    );
  });

  it('routes to Upstash REST in development when USE_UPSTASH_IN_DEV=true and REDIS_URL is unset', async () => {
    process.env.NODE_ENV = 'development';
    process.env.USE_UPSTASH_IN_DEV = 'true';
    process.env.UPSTASH_REDIS_REST_URL = 'https://complete-oyster-324048.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-upstash-token';

    await getRedisClient();

    expect(isServerlessRedis()).toBe(true);
    expect(mockCreateClient).not.toHaveBeenCalled();
    expect(mockServerlessCtor).toHaveBeenCalledWith({
      baseUrl: 'https://complete-oyster-324048.upstash.io',
      token: 'test-upstash-token',
    });
  });

  it('routes to Upstash REST in production when REDIS_URL is unset', async () => {
    process.env.NODE_ENV = 'production';
    process.env.UPSTASH_REDIS_REST_URL = 'https://complete-oyster-324048.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'prod-token';

    await getRedisClient();

    expect(isServerlessRedis()).toBe(true);
    expect(mockCreateClient).not.toHaveBeenCalled();
    expect(mockServerlessCtor).toHaveBeenCalledWith({
      baseUrl: 'https://complete-oyster-324048.upstash.io',
      token: 'prod-token',
    });
  });

  it('routes to Upstash REST on Vercel when REDIS_URL is unset', async () => {
    process.env.NODE_ENV = 'development';
    process.env.VERCEL = '1';
    process.env.UPSTASH_REDIS_REST_URL = 'https://complete-oyster-324048.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'vercel-token';

    await getRedisClient();

    expect(isServerlessRedis()).toBe(true);
    expect(mockCreateClient).not.toHaveBeenCalled();
    expect(mockServerlessCtor).toHaveBeenCalledWith({
      baseUrl: 'https://complete-oyster-324048.upstash.io',
      token: 'vercel-token',
    });
  });

  it('routes to Upstash REST whenever REDIS_URL is an explicit https:// endpoint', async () => {
    process.env.NODE_ENV = 'development';
    process.env.REDIS_URL = 'https://complete-oyster-324048.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'explicit-http-token';

    await getRedisClient();

    expect(isServerlessRedis()).toBe(true);
    expect(mockCreateClient).not.toHaveBeenCalled();
    expect(mockServerlessCtor).toHaveBeenCalledWith({
      baseUrl: 'https://complete-oyster-324048.upstash.io',
      token: 'explicit-http-token',
    });
  });

  it('throws fast on Vercel when REDIS_URL points to localhost or 127.0.0.1', async () => {
    process.env.VERCEL = '1';
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';

    await expect(getRedisClient()).rejects.toThrow(
      'Redis is not configured in this Vercel environment.'
    );
    expect(mockCreateClient).not.toHaveBeenCalled();
  });
});
