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

import {
  captureClientDiagnostics,
  clearClientDiagnosticErrors,
  recordClientDiagnosticError,
  redactDiagnosticText,
} from './diagnostics';

describe('diagnostics redaction and capture', () => {
  beforeEach(() => {
    clearClientDiagnosticErrors();
  });

  it('redacts bearer tokens, JWTs, query secrets, and emails', () => {
    const raw =
      'Auth failed for ops@plantcor.com Bearer secretToken123 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig123456 ?token=abc999';
    const sanitized = redactDiagnosticText(raw);

    expect(sanitized).not.toContain('ops@plantcor.com');
    expect(sanitized).not.toContain('secretToken123');
    expect(sanitized).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(sanitized).not.toContain('abc999');
    expect(sanitized).toContain('[EMAIL_REDACTED]');
    expect(sanitized).toContain('Bearer [REDACTED]');
    expect(sanitized).toContain('[JWT_REDACTED]');
    expect(sanitized).toContain('?token=[REDACTED]');
  });

  it('records and returns recent redacted errors in snapshot', () => {
    recordClientDiagnosticError('Failed for admin@plantcor.com');
    const snapshot = captureClientDiagnostics(2);
    expect(snapshot.offlineQueueCount).toBe(2);
    expect(snapshot.recentErrors).toEqual(['Failed for [EMAIL_REDACTED]']);
  });
});
