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

/* eslint-disable no-unused-vars */
export class AppError extends Error {
  public code?: string;
  public statusCode?: number;
  public context?: Record<string, unknown>;
  public cause?: unknown;
  public digest?: string;

  constructor(message: string, code?: string, statusCode?: number);
  constructor(
    message: string,
    options?: {
      code?: string;
      statusCode?: number;
      context?: Record<string, unknown>;
      cause?: unknown;
      [key: string]: unknown;
    }
  );
  constructor(
    message: string,
    codeOrOptions?:
      | string
      | {
          code?: string;
          statusCode?: number;
          context?: Record<string, unknown>;
          cause?: unknown;
          [key: string]: unknown;
        },
    statusCode?: number
  ) {
    super(message);
    this.name = 'AppError';

    if (typeof codeOrOptions === 'string') {
      this.code = codeOrOptions;
      this.statusCode = statusCode;
    } else if (codeOrOptions && typeof codeOrOptions === 'object') {
      this.code = codeOrOptions.code;
      this.statusCode = codeOrOptions.statusCode;
      this.context = codeOrOptions.context;
      this.cause = codeOrOptions.cause;
      // Capture extra parameters in context
      const { code, statusCode, context, cause, ...extra } = codeOrOptions;
      if (Object.keys(extra).length > 0) {
        this.context = {
          ...this.context,
          ...extra,
        };
      }
    }
  }
}

export class ValidationError extends AppError {
  constructor(
    message: string,
    options?: {
      field?: string;
      value?: unknown;
      context?: Record<string, unknown>;
      cause?: unknown;
      [key: string]: unknown;
    }
  ) {
    super(message, {
      code: 'VALIDATION_ERROR',
      statusCode: 400,
      cause: options?.cause,
      context: {
        ...options?.context,
        ...(options?.field && { field: options.field }),
        ...(options?.value !== undefined && { value: options.value }),
      },
    });
    this.name = 'ValidationError';
    if (options) {
      const { field, value, context, cause, ...extra } = options;
      if (Object.keys(extra).length > 0) {
        this.context = {
          ...this.context,
          ...extra,
        };
      }
    }
  }
}

export class AuthError extends AppError {
  constructor(
    message: string = 'Authentication failed',
    options?: {
      cause?: unknown;
      context?: Record<string, unknown>;
      [key: string]: unknown;
    }
  ) {
    super(message, {
      code: 'AUTH_ERROR',
      statusCode: 401,
      cause: options?.cause,
      context: options?.context,
    });
    this.name = 'AuthError';
    if (options) {
      const { cause, context, ...extra } = options;
      if (Object.keys(extra).length > 0) {
        this.context = {
          ...this.context,
          ...extra,
        };
      }
    }
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message: string = 'Access forbidden',
    options?: {
      cause?: unknown;
      context?: Record<string, unknown>;
      [key: string]: unknown;
    }
  ) {
    super(message, {
      code: 'FORBIDDEN_ERROR',
      statusCode: 403,
      cause: options?.cause,
      context: options?.context,
    });
    this.name = 'ForbiddenError';
    if (options) {
      const { cause, context, ...extra } = options;
      if (Object.keys(extra).length > 0) {
        this.context = {
          ...this.context,
          ...extra,
        };
      }
    }
  }
}

export class NotFoundError extends AppError {
  constructor(
    message: string = 'Resource not found',
    options?: {
      cause?: unknown;
      context?: Record<string, unknown>;
      [key: string]: unknown;
    }
  ) {
    super(message, {
      code: 'NOT_FOUND',
      statusCode: 404,
      cause: options?.cause,
      context: options?.context,
    });
    this.name = 'NotFoundError';
    if (options) {
      const { cause, context, ...extra } = options;
      if (Object.keys(extra).length > 0) {
        this.context = {
          ...this.context,
          ...extra,
        };
      }
    }
  }
}

export class ConflictError extends AppError {
  constructor(
    message: string = 'Resource conflict',
    options?: {
      cause?: unknown;
      context?: Record<string, unknown>;
      [key: string]: unknown;
    }
  ) {
    super(message, {
      code: 'CONFLICT_ERROR',
      statusCode: 409,
      cause: options?.cause,
      context: options?.context,
    });
    this.name = 'ConflictError';
    if (options) {
      const { cause, context, ...extra } = options;
      if (Object.keys(extra).length > 0) {
        this.context = {
          ...this.context,
          ...extra,
        };
      }
    }
  }
}

export class APIError extends AppError {
  public response?: Response;

  constructor(message: string, response?: Response);
  constructor(
    message: string,
    options?: {
      statusCode?: number;
      context?: Record<string, unknown>;
      cause?: unknown;
      [key: string]: unknown;
    }
  );
  constructor(
    message: string,
    responseOrOptions?:
      | Response
      | {
          statusCode?: number;
          context?: Record<string, unknown>;
          cause?: unknown;
          [key: string]: unknown;
        }
  ) {
    let statusCode: number | undefined;
    let response: Response | undefined;
    let context: Record<string, unknown> | undefined;
    let cause: unknown;
    let extra: Record<string, unknown> = {};

    if (responseOrOptions) {
      if (
        (typeof Response !== 'undefined' && responseOrOptions instanceof Response) ||
        ('status' in responseOrOptions && typeof responseOrOptions.status === 'number')
      ) {
        response = responseOrOptions as Response;
        statusCode = response.status;
      } else {
        const meta = responseOrOptions as {
          statusCode?: number;
          context?: Record<string, unknown>;
          cause?: unknown;
          [key: string]: unknown;
        };
        statusCode = meta.statusCode;
        context = meta.context;
        cause = meta.cause;
        const { statusCode: _, context: __, cause: ___, ...rest } = meta;
        extra = rest;
      }
    }
    super(message, 'API_ERROR', statusCode ?? 500);
    this.response = response;
    this.name = 'APIError';
    if (context) this.context = context;
    if (cause !== undefined) this.cause = cause;
    if (Object.keys(extra).length > 0) {
      this.context = {
        ...this.context,
        ...extra,
      };
    }
  }
}

export class DatabaseError extends AppError {
  constructor(
    message: string,
    options?: {
      cause?: unknown;
      context?: Record<string, unknown>;
      [key: string]: unknown;
    }
  ) {
    super(message, {
      code: 'DATABASE_ERROR',
      statusCode: 500,
      cause: options?.cause,
      context: options?.context,
    });
    this.name = 'DatabaseError';
    if (options) {
      const { cause, context, ...extra } = options;
      if (Object.keys(extra).length > 0) {
        this.context = {
          ...this.context,
          ...extra,
        };
      }
    }
  }
}

export class RateLimitError extends AppError {
  constructor(
    message: string,
    options?: {
      cause?: unknown;
      context?: Record<string, unknown>;
      [key: string]: unknown;
    }
  ) {
    super(message, {
      code: 'RATE_LIMIT_ERROR',
      statusCode: 429,
      cause: options?.cause,
      context: options?.context,
    });
    this.name = 'RateLimitError';
    if (options) {
      const { cause, context, ...extra } = options;
      if (Object.keys(extra).length > 0) {
        this.context = {
          ...this.context,
          ...extra,
        };
      }
    }
  }
}

export class FetchTimeoutError extends APIError {
  constructor(
    message: string = 'Request timed out',
    options?: {
      timeoutMs?: number;
      url?: string;
      method?: string;
      cause?: unknown;
      context?: Record<string, unknown>;
      [key: string]: unknown;
    }
  ) {
    const { timeoutMs, url, method, cause, context, ...extra } = options || {};
    super(message, {
      statusCode: 504,
      cause,
      context: {
        ...context,
        ...(timeoutMs !== undefined && { timeoutMs }),
        ...(url && { url }),
        ...(method && { method }),
        ...extra,
      },
    });
    this.name = 'FetchTimeoutError';
    this.code = 'FETCH_TIMEOUT';
  }
}

export class NetworkError extends APIError {
  constructor(
    message: string = 'Network request failed',
    options?: {
      url?: string;
      method?: string;
      cause?: unknown;
      context?: Record<string, unknown>;
      [key: string]: unknown;
    }
  ) {
    const { url, method, cause, context, ...extra } = options || {};
    super(message, {
      statusCode: 503,
      cause,
      context: {
        ...context,
        ...(url && { url }),
        ...(method && { method }),
        ...extra,
      },
    });
    this.name = 'NetworkError';
    this.code = 'NETWORK_ERROR';
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function isValidationError(error: unknown): error is ValidationError {
  return error instanceof ValidationError;
}

export function isAuthError(error: unknown): error is AuthError {
  return error instanceof AuthError;
}

export function isNotFoundError(error: unknown): error is NotFoundError {
  return error instanceof NotFoundError;
}

export function isFetchTimeoutError(error: unknown): error is FetchTimeoutError {
  return error instanceof FetchTimeoutError;
}

export function isNetworkError(error: unknown): error is NetworkError {
  return error instanceof NetworkError;
}
