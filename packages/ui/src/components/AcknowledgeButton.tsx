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

import { cn } from '@repo/ui/lib/utils';
import { useState } from 'react';
import { toast } from 'sonner';

interface AcknowledgeButtonProps {
  onAcknowledge: () => void;
  onUndo?: () => void;
  className?: string;
  label?: string;
  confirmTitle?: string;
  confirmDescription?: string;
}

/**
 * A specialized button for acknowledging alarms/alerts with a toast undo gate.
 * Reduces accidental dismissals of critical system status notifications without blocking UI.
 */
export function AcknowledgeButton({
  onAcknowledge,
  onUndo,
  className,
  label = 'Acknowledge',
  confirmTitle = 'Alarm Acknowledged',
  confirmDescription = 'This action will mark the status as reviewed.',
}: AcknowledgeButtonProps) {
  const [acknowledged, setAcknowledged] = useState(false);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();

    // Optimistic UI updates
    setAcknowledged(true);
    onAcknowledge();

    toast.success(confirmTitle, {
      description: confirmDescription,
      action: onUndo
        ? {
            label: 'Undo',
            onClick: () => {
              setAcknowledged(false);
              onUndo();
            },
          }
        : undefined,
    });
  };

  if (acknowledged) return null;

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'rounded-lg border border-[var(--border-default)] bg-[var(--bg-primary)] px-3 py-1 text-[var(--text-muted)] text-xs transition-colors hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-heading)]',
        className
      )}
    >
      {label}
    </button>
  );
}
