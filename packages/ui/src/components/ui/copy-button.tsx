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

import { Check, Copy } from 'lucide-react';
import * as React from 'react';
import { cn } from '../../lib/utils';

export interface CopyButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  textToCopy: string;
  label?: string;
  size?: 'small' | 'medium' | 'large';
  timeout?: number;
}

export const CopyButton = React.forwardRef<HTMLButtonElement, CopyButtonProps>(
  (
    {
      textToCopy,
      label = 'copy text',
      size = 'medium',
      timeout = 2000,
      className,
      onClick,
      ...props
    },
    ref
  ) => {
    const [copied, setCopied] = React.useState(false);

    const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(e);
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(textToCopy);
          setCopied(true);
        }
      } catch (err) {
        console.error('Failed to copy text:', err);
      }
    };

    React.useEffect(() => {
      if (!copied) return;
      const timer = setTimeout(() => {
        setCopied(false);
      }, timeout);
      return () => clearTimeout(timer);
    }, [copied, timeout]);

    const sizeClasses =
      size === 'small'
        ? 'h-7 w-7 text-xs'
        : size === 'large'
          ? 'h-10 w-10 text-base'
          : 'h-8 w-8 text-sm';

    const iconSize = size === 'small' ? 'h-3.5 w-3.5' : size === 'large' ? 'h-5 w-5' : 'h-4 w-4';

    return (
      <button
        ref={ref}
        type="button"
        aria-label={copied ? 'Copied' : label}
        title={copied ? 'Copied' : label}
        onClick={handleCopy}
        className={cn(
          'inline-flex items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-600 transition-all duration-150 hover:bg-neutral-50 hover:text-neutral-900 active:scale-95',
          sizeClasses,
          copied && 'border-green-500/50 text-green-600',
          className
        )}
        {...props}
      >
        {copied ? (
          <Check className={cn(iconSize, 'zoom-in-50 animate-in stroke-[2.5] duration-150')} />
        ) : (
          <Copy className={iconSize} />
        )}
      </button>
    );
  }
);

CopyButton.displayName = 'CopyButton';
