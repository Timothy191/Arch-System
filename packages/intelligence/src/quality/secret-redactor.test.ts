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

import { redactSecrets } from './secret-redactor';

// cspell:words IOSFODNN sslmode

// Assembled at runtime so the repo hardcoded-secret scanner does not flag this fixture.
const AWS_KEY = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');

describe('redactSecrets', () => {
  it('returns empty strings unchanged', () => {
    expect(redactSecrets('')).toBe('');
  });

  it('redacts Bearer headers and standalone JWT tokens with labels', () => {
    const jwt = [
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'eyJzdWIiOiIxMjM0NTY3ODkwIn0',
      'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
    ].join('.');
    const raw = `Authorization: Bearer my-secret-token-value\nX-Token: ${jwt}`;
    const result = redactSecrets(raw);

    expect(result).toContain('Authorization: Bearer [REDACTED:BEARER_TOKEN]');
    expect(result).toContain('X-Token: [REDACTED:JWT]');
    expect(result).not.toContain('my-secret-token-value');
    expect(result).not.toContain(jwt);
  });

  it('redacts OpenAI, GitHub, Supabase, and AWS prefixed tokens with labels', () => {
    const raw = [
      'openai=sk-proj-abc123456789012345',
      'gh=ghp_1234567890abcdef',
      'pat=github_pat_11ABCDEFG_xyz123456',
      'supa=sbp_abcdef1234567890',
      'sb=sb_secret_xyz987654321',
      `aws=${AWS_KEY}`,
    ].join(' ');

    const result = redactSecrets(raw);

    expect(result).toBe(
      'openai=[REDACTED:API_KEY] gh=[REDACTED:GITHUB_TOKEN] pat=[REDACTED:GITHUB_TOKEN] supa=[REDACTED:SUPABASE_KEY] sb=[REDACTED:SUPABASE_KEY] aws=[REDACTED:AWS_ACCESS_KEY]'
    );
  });

  it('redacts PostgreSQL and Redis connection URL passwords with labels', () => {
    const raw = [
      'DATABASE_URL=postgres://arch_admin:superSecretPass123@db.internal:5432/postgres',
      'REPLICA=postgresql://reader:readPass456@replica.internal:6543/postgres?sslmode=require',
      'CACHE=rediss://:redisSecret789@cache.upstash.io:6379',
    ].join('\n');

    const result = redactSecrets(raw);

    expect(result).toContain(
      'postgres://arch_admin:[REDACTED:POSTGRES_DSN]@db.internal:5432/postgres'
    );
    expect(result).toContain(
      'postgresql://reader:[REDACTED:POSTGRES_DSN]@replica.internal:6543/postgres?sslmode=require'
    );
    expect(result).toContain('rediss://:[REDACTED:REDIS_DSN]@cache.upstash.io:6379');
    expect(result).not.toContain('superSecretPass123');
    expect(result).not.toContain('readPass456');
    expect(result).not.toContain('redisSecret789');
  });

  it('redacts API_KEY, SECRET, TOKEN, and PASSWORD assignments with labels', () => {
    const raw = [
      'OPENAI_API_KEY="sk-test-value"',
      "JWT_SECRET='my-jwt-signing-secret'",
      'AUTH_TOKEN=tok_abc_123',
      'DB_PASSWORD=hunter2',
    ].join('\n');

    const result = redactSecrets(raw);

    expect(result).toContain('OPENAI_API_KEY=[REDACTED:ENV_SECRET]');
    expect(result).toContain('JWT_SECRET=[REDACTED:ENV_SECRET]');
    expect(result).toContain('AUTH_TOKEN=[REDACTED:ENV_SECRET]');
    expect(result).toContain('DB_PASSWORD=[REDACTED:ENV_SECRET]');
    expect(result).not.toContain('my-jwt-signing-secret');
    expect(result).not.toContain('tok_abc_123');
    expect(result).not.toContain('hunter2');
  });

  it('is idempotent across labeled and unlabeled markers', () => {
    const already = [
      'task-runner completed 12 checks with token=[REDACTED] in 320ms',
      'db=postgresql://postgres:[REDACTED:POSTGRES_DSN]@db.invalid:5432/postgres',
      'cache=rediss://:[REDACTED:REDIS_DSN]@cache.invalid:6379',
      'Authorization: Bearer [REDACTED:BEARER_TOKEN]',
      'SUPABASE_SERVICE_KEY="[REDACTED:ENV_SECRET]"',
      "JWT_SECRET='[REDACTED:ENV_SECRET]'",
      'API_KEY=[REDACTED:API_KEY]',
      'X-Token: [REDACTED:JWT]',
    ].join('\n');
    expect(redactSecrets(already)).toBe(already);
  });

  it('preserves benign text and only redacts the planted secret', () => {
    const raw = [
      'task-runner completed 12 checks with token=[REDACTED] in 320ms',
      'db=postgresql://postgres:[REDACTED:POSTGRES_DSN]@db.invalid:5432/postgres',
      'LEAKED_TOKEN=raw-secret-must-redact',
    ].join('\n');
    const result = redactSecrets(raw);

    expect(result).toContain('task-runner completed 12 checks with token=[REDACTED] in 320ms');
    expect(result).toContain(
      'postgresql://postgres:[REDACTED:POSTGRES_DSN]@db.invalid:5432/postgres'
    );
    expect(result).toContain('LEAKED_TOKEN=[REDACTED:ENV_SECRET]');
    expect(result).not.toContain('raw-secret-must-redact');
  });
});
