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

import { cn } from '../lib/utils';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  variant?: 'default' | 'login';
}

export function Input({ variant = 'default', className, ...props }: InputProps) {
  return (
    <input
      className={cn(
        'w-full rounded-lg border text-[var(--text-heading)] transition-all duration-200 placeholder:text-[var(--text-muted)] focus:border-[var(--accent-blue)] focus:outline-none focus:ring-4 focus:ring-[var(--accent-blue)]/20',
        variant === 'default'
          ? 'border-[var(--border-emphasis)] bg-[var(--bg-secondary)]'
          : 'border-white/10 bg-white/5 backdrop-blur-md',
        className
      )}
      {...props}
    />
  );
}
