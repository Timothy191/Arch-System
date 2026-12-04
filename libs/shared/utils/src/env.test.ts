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

import { createT3Env, env, resetEnv, serverEnvShape } from './env';

describe('shared env schema parity', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    resetEnv();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
    resetEnv();
  });

  it('parses newly registered Redis, Supabase, Blob, Databricks, and runtime vars without dropping them', () => {
    process.env.NODE_ENV = 'test';
    process.env.NEXT_PUBLIC_APP_URL = 'https://plantcorarch.app';
    process.env.NEXT_PUBLIC_API_URL = 'https://plantcorarch.app/api';
    process.env.NEXT_PUBLIC_SITE_URL = 'https://plantcorarch.app';
    process.env.SITE_URL = 'https://plantcorarch.app';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
    process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test';
    process.env.UPSTASH_REDIS_REST_URL = 'https://complete-oyster-324048.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'upstash-token';
    process.env.SERVERLESS_REDIS_URL = 'https://plantcor-redis-serverless.vercel.app';
    process.env.REDIS_AUTH_SECRET = 'redis-auth-secret';
    process.env.QUEUE_REDIS_URL = 'rediss://default:token@complete-oyster-324048.upstash.io:6379';
    process.env.USE_UPSTASH_IN_DEV = 'true';
    process.env.FUXA_URL = 'https://fuxa.plantcorarch.app';
    process.env.SHIFT_SIGNING_SECRET = 'shift-signing-secret-123456';
    process.env.INTERNAL_API_SECRET = 'internal-api-secret-123456';
    process.env.UPSTASH_BLOB_TOKEN = 'upstash-blob-token';
    process.env.BLOB_STORE_ID = 'store-123';
    process.env.BLOB_WEBHOOK_PUBLIC_KEY = 'pk-webhook-123';
    process.env.DATABRICKS_HOST = 'https://dbc-1234.cloud.databricks.com';
    process.env.DATABRICKS_WORKSPACE_ID = 'ws-1234';
    process.env.DATABRICKS_SHARING_ID = 'aws:us-east-2:share';
    process.env.DATABRICKS_TOKEN = 'databricks-token-test';
    process.env.GROQ_API_KEY = 'gsk_test';
    process.env.GROQ_MODEL = 'llama-3.3-70b-versatile';

    expect(env.NEXT_PUBLIC_APP_URL).toBe('https://plantcorarch.app');
    expect(env.NEXT_PUBLIC_API_URL).toBe('https://plantcorarch.app/api');
    expect(env.NEXT_PUBLIC_SITE_URL).toBe('https://plantcorarch.app');
    expect(env.SITE_URL).toBe('https://plantcorarch.app');
    expect(env.SUPABASE_PUBLISHABLE_KEY).toBe('sb_publishable_test');
    expect(env.SUPABASE_SECRET_KEY).toBe('sb_secret_test');
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBe('service-role-test');
    expect(env.UPSTASH_REDIS_REST_URL).toBe('https://complete-oyster-324048.upstash.io');
    expect(env.UPSTASH_REDIS_REST_TOKEN).toBe('upstash-token');
    expect(env.SERVERLESS_REDIS_URL).toBe('https://plantcor-redis-serverless.vercel.app');
    expect(env.REDIS_AUTH_SECRET).toBe('redis-auth-secret');
    expect(env.QUEUE_REDIS_URL).toBe(
      'rediss://default:token@complete-oyster-324048.upstash.io:6379'
    );
    expect(env.USE_UPSTASH_IN_DEV).toBe(true);
    expect(env.FUXA_URL).toBe('https://fuxa.plantcorarch.app');
    expect(env.SHIFT_SIGNING_SECRET).toBe('shift-signing-secret-123456');
    expect(env.INTERNAL_API_SECRET).toBe('internal-api-secret-123456');
    expect(env.UPSTASH_BLOB_TOKEN).toBe('upstash-blob-token');
    expect(env.BLOB_STORE_ID).toBe('store-123');
    expect(env.BLOB_WEBHOOK_PUBLIC_KEY).toBe('pk-webhook-123');
    expect(env.DATABRICKS_HOST).toBe('https://dbc-1234.cloud.databricks.com');
    expect(env.DATABRICKS_WORKSPACE_ID).toBe('ws-1234');
    expect(env.DATABRICKS_SHARING_ID).toBe('aws:us-east-2:share');
    expect(env.DATABRICKS_TOKEN).toBe('databricks-token-test');
    expect(env.GROQ_API_KEY).toBe('gsk_test');
    expect(env.GROQ_MODEL).toBe('llama-3.3-70b-versatile');

    const t3 = createT3Env(false);
    expect(t3.UPSTASH_REDIS_REST_URL).toBe('https://complete-oyster-324048.upstash.io');
    expect(t3.USE_UPSTASH_IN_DEV).toBe(true);
    expect(t3.SHIFT_SIGNING_SECRET).toBe('shift-signing-secret-123456');
  });

  it('defaults USE_UPSTASH_IN_DEV to false and keeps serverEnvShape keys aligned', () => {
    delete process.env.USE_UPSTASH_IN_DEV;
    expect(env.USE_UPSTASH_IN_DEV).toBe(false);
    expect(Object.keys(serverEnvShape)).toEqual(
      expect.arrayContaining([
        'UPSTASH_REDIS_REST_URL',
        'UPSTASH_REDIS_REST_TOKEN',
        'SERVERLESS_REDIS_URL',
        'REDIS_AUTH_SECRET',
        'QUEUE_REDIS_URL',
        'SUPABASE_SECRET_KEY',
        'SUPABASE_SERVICE_ROLE_KEY',
        'SUPABASE_PUBLISHABLE_KEY',
        'SITE_URL',
        'FUXA_URL',
        'SHIFT_SIGNING_SECRET',
        'INTERNAL_API_SECRET',
        'UPSTASH_BLOB_TOKEN',
      ])
    );
  });
});
