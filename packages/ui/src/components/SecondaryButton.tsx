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

import { Slot } from '@radix-ui/react-slot';
import { forwardRef } from 'react';
import { cn } from '../lib/utils';

interface SecondaryButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  size?: 'sm' | 'default';
  variant?: 'default' | 'rounded-lg';
  asChild?: boolean;
}

// UI Component: SecondaryButton
// ------------------------------------------------------------
// *Fitts's Law* - large hit area (`rounded-full` or `rounded-lg`) and
//  sufficient padding (`px-6 py-2.5`).
// *Von Restorff Effect* - visual distinction from the primary button via a
//  lighter background (`bg-white/80`).
// *Aesthetic-Usability* - uses the shared glass-morphism palette and smooth
//  transition on hover.
const SecondaryButton = forwardRef<HTMLButtonElement, SecondaryButtonProps>(
  (
    { size = 'default', variant = 'default', asChild = false, className, children, ...props },
    ref
  ) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        className={cn(
          variant === 'rounded-lg' ? 'rounded-lg' : 'rounded-full',
          size === 'sm' ? 'px-4 py-2' : 'px-6 py-2.5',
          'border border-[var(--border-default)] bg-white/80 font-medium text-[var(--text-heading)] text-sm transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)] focus-visible:ring-offset-2 disabled:opacity-50',
          className
        )}
        {...props}
      >
        {children}
      </Comp>
    );
  }
);
SecondaryButton.displayName = 'SecondaryButton';

export { SecondaryButton };
