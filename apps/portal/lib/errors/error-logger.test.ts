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

/* eslint-disable no-console */
import { logError, withErrorLogging, withServerActionLogging } from './error-logger';

const mockCaptureException = jest.fn();
jest.mock('@sentry/nextjs', () => ({
  captureException: (...args: unknown[]) => mockCaptureException(...args),
}));

describe('logError', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    mockCaptureException.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('logs a generic error without throwing', async () => {
    const err = new Error('something broke');
    await expect(logError(err)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });

  it('forwards generic errors (no statusCode) to Sentry', async () => {
    const err = new Error('generic 500');
    await logError(err);
    expect(mockCaptureException).toHaveBeenCalledTimes(1);
  });

  it('logs with optional context (url, method)', async () => {
    const err = new Error('route error');
    await expect(logError(err, { url: '/api/test', method: 'POST' })).resolves.toBeUndefined();
  });

  it('logs AppError with statusCode determining severity', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { ValidationError } = await import('@/lib/errors/error-classes');
    const err = new ValidationError('bad input', { field: 'email' });
    await logError(err, { url: '/api/users' });
    warnSpy.mockRestore();
  });

  it('uses warn for 4xx status codes', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { AuthError } = await import('@/lib/errors/error-classes');
    const err = new AuthError('Unauthorized');
    await logError(err);
    warnSpy.mockRestore();
  });

  it('does NOT forward 4xx AppErrors to Sentry', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { AuthError, ValidationError } = await import('@/lib/errors/error-classes');
    await logError(new AuthError('Unauthorized'));
    await logError(new ValidationError('bad input'));
    expect(mockCaptureException).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('forwards 5xx AppErrors to Sentry with extra context', async () => {
    const { DatabaseError } = await import('@/lib/errors/error-classes');
    const err = new DatabaseError('DB write failed', {
      operation: 'insert',
      table: 'machines',
    });
    await logError(err, { url: '/api/machines', method: 'POST' });
    expect(mockCaptureException).toHaveBeenCalledTimes(1);
    expect(mockCaptureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        extra: expect.objectContaining({
          code: 'DATABASE_ERROR',
          statusCode: 500,
          url: '/api/machines',
          method: 'POST',
        }),
      })
    );
  });

  it('preserves message and code from non-Error objects (Supabase PostgrestError)', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    // Supabase's PostgrestError is a plain object, not an Error instance.
    // String()-ing it would yield "[object Object]" and drop its `code`.
    const postgrestError = {
      message: 'duplicate key value violates unique constraint "hourly_loads_pkey"',
      code: '23505',
      details: 'Key already exists',
      hint: '',
    };
    await logError(postgrestError, { context: 'hourly_loads_update' });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [msg] = errorSpy.mock.calls[0] as [string, unknown];
    expect(msg).toContain('23505');
    expect(msg).toContain('duplicate key value');
    expect(msg).not.toContain('[object Object]');
    expect(msg).not.toContain('UNKNOWN');

    expect(mockCaptureException).toHaveBeenCalledTimes(1);
    expect(mockCaptureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        extra: expect.objectContaining({ code: '23505' }),
      })
    );
    errorSpy.mockRestore();
  });
});

describe('withErrorLogging', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('returns handler result when no error is thrown', async () => {
    const req = new Request('http://localhost/api/test', { method: 'GET' });
    const result = await withErrorLogging(req, async () => 'ok');
    expect(result).toBe('ok');
  });

  it('re-throws after logging when handler throws', async () => {
    const req = new Request('http://localhost/api/test', { method: 'POST' });
    await expect(
      withErrorLogging(req, async () => {
        throw new Error('handler failed');
      })
    ).rejects.toThrow('handler failed');
    expect(console.error).toHaveBeenCalled();
  });

  it('re-throws non-Error objects without calling logError', async () => {
    const req = new Request('http://localhost/api/test', { method: 'POST' });
    await expect(
      withErrorLogging(req, async () => {
        throw 'string error';
      })
    ).rejects.toBe('string error');
  });

  it('passes userId and sessionId to context', async () => {
    const req = new Request('http://localhost/api/test', { method: 'GET' });
    await expect(
      withErrorLogging(
        req,
        async () => {
          throw new Error('context error');
        },
        { userId: 'u-1', sessionId: 's-1' }
      )
    ).rejects.toThrow('context error');
  });
});

describe('withServerActionLogging', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('returns handler result on success', async () => {
    const result = await withServerActionLogging(async () => 42, 'createUser');
    expect(result).toBe(42);
  });

  it('re-throws and logs on error', async () => {
    await expect(
      withServerActionLogging(async () => {
        throw new Error('action failed');
      }, 'deleteRecord')
    ).rejects.toThrow('action failed');
    expect(console.error).toHaveBeenCalled();
  });

  it('re-throws non-Error without calling logError', async () => {
    await expect(
      withServerActionLogging(async () => {
        throw 'non-error thrown';
      }, 'someAction')
    ).rejects.toBe('non-error thrown');
  });
});
