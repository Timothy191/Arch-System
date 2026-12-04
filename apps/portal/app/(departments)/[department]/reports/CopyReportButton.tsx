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

import { SecondaryButton } from '@repo/ui/SecondaryButton';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

interface CopyReportButtonProps {
  csvContent: string;
}

export function CopyReportButton({ csvContent }: CopyReportButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(csvContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Failed to copy CSV data to clipboard:', err);
    }
  };

  return (
    <SecondaryButton
      variant="rounded-lg"
      size="sm"
      onClick={handleCopy}
      className="inline-flex min-w-[100px] items-center justify-center gap-1.5 transition-all duration-300"
    >
      {copied ? (
        <>
          <Check className="fade-in zoom-in-50 h-4 w-4 animate-in text-accent-green duration-200" />
          <span className="text-accent-green">Copied!</span>
        </>
      ) : (
        <>
          <Copy className="h-4 w-4 text-[var(--text-muted)]" />
          <span>Copy CSV</span>
        </>
      )}
    </SecondaryButton>
  );
}
