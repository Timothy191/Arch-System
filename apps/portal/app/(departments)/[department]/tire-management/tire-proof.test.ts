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
});
