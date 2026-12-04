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

import pino from 'pino';

// AGENT-TRACE: Disable pino-pretty worker thread transport in test environments (Jest/Vitest)
const isTest = process.env.NODE_ENV === 'test' || !!process.env.JEST_WORKER_ID;
const isDev = process.env.NODE_ENV !== 'production';
const isVercel = !!process.env.VERCEL;

const level = process.env.LOG_LEVEL ?? (isDev ? 'debug' : 'info');

const canUsePretty =
  isDev &&
  !isVercel &&
  !isTest &&
  process.env.NEXT_RUNTIME !== 'edge' &&
  process.env.ENABLE_PINO_PRETTY === 'true';

export function createLogger(name?: string) {
  return pino({
    name,
    level,
    ...(canUsePretty
      ? {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'HH:MM:ss.l',
              ignore: 'pid,hostname',
            },
          },
        }
      : {
          formatters: {
            level(label) {
              return { level: label };
            },
          },
        }),
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-api-key"]',
        'password',
        'token',
        'secret',
      ],
      censor: '[REDACTED]',
    },
  });
}

/**
 * Default application-wide logger instance.
 */
export const logger = createLogger('arch-portal');

/**
 * Create a child logger with additional bound context.
 */
export function createChildLogger(bindings: Record<string, unknown>, name?: string) {
  return (name ? createLogger(name) : logger).child(bindings);
}
