'use client';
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

// AGENT-TRACE: error.tsx is intentionally kept dependency-light so the error
// boundary loads fast even when the rest of the app is broken. It avoids
// next/image (full image pipeline), @repo/ui (Radix slot), and the eager
// Sentry import from error-logger. Sentry is already initialized globally via
// sentry.client.config.ts, so unhandled errors are captured automatically; the
// structured logger is code-split so it never bloats this boundary's bundle.
import { useEffect } from 'react';
import { isAppError } from '@/lib/errors/error-classes';
import { getErrorMessage, getErrorTitle } from '@/lib/errors/error-display';

interface RootErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Get error context for debugging (only shown in development)
 */
function getErrorContext(error: Error): Record<string, unknown> | null {
  if (isAppError(error) && error.context) {
    return error.context;
  }
  return null;
}

export default function RootError({ error, reset }: RootErrorProps) {
  useEffect(() => {
    // Code-split the Sentry-backed structured logger so it never lands in the
    // error boundary's initial bundle. Sentry's global init still captures
    // unhandled errors automatically.
    Promise.all([
      import('@/lib/errors/error-logger')
        .then(({ logError }) => logError(error))
        .catch(() => {
          if (process.env.NODE_ENV === 'development') {
            // eslint-disable-next-line no-console
            console.error(error);
          }
        }),
      // Persist render-boundary errors to public.system_logs for admin review
      import('@/lib/logging/client-log-reporter')
        .then(({ reportClientLog }) =>
          reportClientLog({
            level: 'error',
            source: 'client',
            category: 'error-boundary',
            message: error.message,
            stack: error.stack,
            context: { digest: error.digest },
            url: window.location.pathname,
          })
        )
        .catch(() => {}),
    ]);
  }, [error]);

  const title = getErrorTitle(error, {
    notFoundTitle: 'Page not found',
    checkValidation: true,
  });
  const message = getErrorMessage(error);
  const context = getErrorContext(error);
  const isDev = process.env.NODE_ENV === 'development';
  const appError = isAppError(error) ? error : null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-transparent p-4">
      <div className="w-full max-w-md space-y-6 text-center">
        <div className="flex justify-center">
          <img
            src="/error-pages/404-error.svg"
            alt="Error Graphic"
            width={120}
            height={120}
            className="opacity-80 transition-opacity duration-200 hover:opacity-100"
          />
        </div>
        <div className="space-y-2" role="alert" aria-live="assertive">
          <h1 className="font-medium text-3xl text-[var(--text-heading)]">{title}</h1>
          <p className="text-[var(--text-muted)] text-sm">{message}</p>
        </div>

        {/* Show error code for AppErrors */}
        {appError && (
          <div className="font-mono text-[var(--text-muted)] text-xs">
            Error code: {appError.code}
            {appError.statusCode && ` (${appError.statusCode})`}
          </div>
        )}

        {/* Show context in development */}
        {isDev && context && (
          <details className="text-left">
            <summary className="cursor-pointer text-[var(--text-muted)] text-xs">
              Error details (dev only)
            </summary>
            <pre className="mt-2 overflow-auto rounded bg-[var(--bg-secondary)] p-3 text-[var(--text-muted)] text-xs">
              {JSON.stringify(context, null, 2)}
            </pre>
          </details>
        )}

        <button
          onClick={reset}
          className="rounded-full border border-[var(--border-default)] bg-white/80 px-6 py-2.5 font-medium text-[var(--text-heading)] text-sm transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)] focus-visible:ring-offset-2 disabled:opacity-50"
        >
          Try again
        </button>
      </div>
    </div>
  );
}
