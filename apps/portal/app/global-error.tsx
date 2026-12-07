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

// AGENT-TRACE: global-error.tsx is intentionally self-contained with no @repo/ui
// imports. It renders outside any layout (Next.js wraps it in a minimal html/body),
// so it cannot inherit fonts, design tokens, or the layout chunk. Previously it
// re-imported RootError which pulled framer-motion + @repo/ui into a 1.26 MiB
// chunk. Inline styles ensure it works even if CSS fails to load.
import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      // eslint-disable-next-line no-console
      console.error('Global error:', error);
    }
    // Persist root-layout crashes to public.system_logs; code-split so the
    // minimal error shell stays small even when CSS/chunks failed to load.
    import('@/lib/logging/client-log-reporter')
      .then(({ reportClientLog }) =>
        reportClientLog({
          level: 'error',
          source: 'client',
          category: 'global-error',
          message: error.message,
          stack: error.stack,
          context: { digest: error.digest },
          url: typeof window === 'undefined' ? undefined : window.location.pathname,
        })
      )
      .catch(() => {});
  }, [error]);

  return (
    <html lang="en" data-theme="light" style={{ colorScheme: 'light' }}>
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, sans-serif',
          background: '#f3f4f6',
        }}
      >
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              maxWidth: '28rem',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <h1
                style={{
                  fontSize: '1.25rem',
                  fontWeight: 600,
                  color: '#111827',
                  margin: 0,
                }}
                role="alert"
                aria-live="assertive"
              >
                Something went wrong
              </h1>
              <p style={{ color: '#6b7280', margin: 0, fontSize: '0.875rem' }}>
                {process.env.NODE_ENV === 'development'
                  ? error.message
                  : 'An unexpected error occurred. Please try again.'}
              </p>
              {error.digest && (
                <p
                  style={{
                    color: '#9ca3af',
                    margin: 0,
                    fontSize: '0.75rem',
                    fontFamily: 'monospace',
                  }}
                >
                  Error ID: {error.digest}
                </p>
              )}
            </div>
            <button
              onClick={reset}
              style={{
                padding: '0.5rem 1.25rem',
                borderRadius: '0.5rem',
                border: '1px solid #d1d5db',
                background: '#ffffff',
                cursor: 'pointer',
                fontSize: '0.875rem',
                fontWeight: 500,
                color: '#374151',
                alignSelf: 'center',
              }}
            >
              Try again
            </button>
          </div>
          <footer
            role="contentinfo"
            aria-label="Ownership declaration"
            data-testid="global-error-ownership-notice"
            style={{
              marginTop: '2rem',
              maxWidth: '40rem',
              fontSize: '10px',
              lineHeight: 1.5,
              color: '#6b7280',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}
          >
            <p style={{ margin: 0, fontWeight: 600, color: '#374151' }}>
              Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
            </p>
            <p style={{ margin: 0 }}>
              This software and associated documentation files are the original work of Timothy
              Angelo O'Neil. Timothy Angelo O'Neil is the original creator and sole owner of this
              design and system.
            </p>
            <p style={{ margin: 0 }}>
              All patent rights associated with this work belong exclusively to Timothy Angelo
              O'Neil, independent of any corporate entity affiliation.
            </p>
            <p style={{ margin: 0 }}>
              THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY ANGELO
              O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC DISPLAY
              IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.
            </p>
          </footer>
        </div>
      </body>
    </html>
  );
}
