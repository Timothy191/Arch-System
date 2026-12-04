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

import { formatFileSize, TIRE_PROOF_MAX_BYTES, validateTireProofFile } from './tire-constants';

describe('tire proof file validation', () => {
  it('accepts PDFs by MIME type or extension', () => {
    expect(
      validateTireProofFile({ name: 'proof.pdf', size: 2048, type: 'application/pdf' })
    ).toBeNull();
    expect(validateTireProofFile({ name: 'Proof.PDF', size: 2048, type: '' })).toBeNull();
  });

  it('rejects non-PDF documents', () => {
    expect(validateTireProofFile({ name: 'photo.png', size: 2048, type: 'image/png' })).toBe(
      'Only PDF documents are accepted.'
    );
  });

  it('rejects empty and oversize files', () => {
    expect(validateTireProofFile({ name: 'empty.pdf', size: 0, type: 'application/pdf' })).toBe(
      'This file is empty.'
    );
    expect(
      validateTireProofFile({
        name: 'huge.pdf',
        size: TIRE_PROOF_MAX_BYTES + 1,
        type: 'application/pdf',
      })
    ).toContain('limit');
  });

  it('formats file sizes for display', () => {
    expect(formatFileSize(0)).toBe('0 KB');
    expect(formatFileSize(1536)).toBe('2 KB');
    expect(formatFileSize(TIRE_PROOF_MAX_BYTES)).toBe('4.0 MB');
  });

  it('resolves machine name and position from structured activity notes', () => {
    const { resolveMachineNameFromNote, resolvePositionFromNote } = require('./tire-constants');
    expect(
      resolveMachineNameFromNote(
        '[REPAIR] Machine: DT-79 | Serial: N070324 | Reason: Workshop repair'
      )
    ).toBe('DT-79');
    expect(resolveMachineNameFromNote('[REPAIR] Machine: Unassigned | Serial: X')).toBeNull();
    expect(
      resolvePositionFromNote('[REPLACEMENT] Machine: WB-004 | Position: Rear Outer Right')
    ).toBe('Rear Outer Right');
  });
});
