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
import { cva, type VariantProps } from 'class-variance-authority';
import { type HTMLMotionProps, m } from 'framer-motion';
import * as React from 'react';

const animatedButtonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]/50 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--accent-blue)] text-black hover:bg-[var(--accent-blue)]/90 active:bg-[var(--accent-blue)]/80',
        accent:
          'bg-[var(--accent-blue)] text-white hover:bg-[var(--accent-blue)]/90 active:bg-[var(--accent-blue)]/80',
        destructive:
          'bg-[var(--accent-red)] text-white hover:bg-[var(--accent-red)]/90 active:bg-[var(--accent-red)]/80',
        outline:
          'border border-[var(--border-default)] bg-transparent hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-heading)] active:bg-[var(--bg-secondary)]',
        secondary:
          'bg-[var(--bg-tertiary)] text-[var(--text-body)] hover:bg-[var(--bg-tertiary)]/80 active:bg-[var(--bg-tertiary)]/60',
        ghost:
          'hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-heading)] active:bg-[var(--bg-secondary)]',
        link: 'text-[var(--accent-blue)] underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 gap-1.5 rounded-md px-3 text-xs',
        lg: 'h-11 rounded-md px-6',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

interface AnimatedButtonProps
  extends Omit<HTMLMotionProps<'button'>, 'size'>,
    VariantProps<typeof animatedButtonVariants> {
  hoverScale?: number;
  tapScale?: number;
}

export const AnimatedButton = React.forwardRef<HTMLButtonElement, AnimatedButtonProps>(
  ({ className, variant, size, hoverScale = 1.02, tapScale = 0.97, children, ...props }, ref) => {
    const isUiverse = variant === 'default' || variant === 'accent' || !variant;
    const hasCustomBg = className && (className.includes('bg-') || className.includes('bg-['));

    if (isUiverse && !hasCustomBg) {
      const sizeClass =
        size === 'sm'
          ? 'button-sm'
          : size === 'lg'
            ? 'button-lg'
            : size === 'icon'
              ? 'button-sm p-1 w-10 h-10'
              : 'button-md';

      return (
        <m.button
          ref={ref}
          whileHover={{ scale: hoverScale }}
          whileTap={{ scale: tapScale }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          className={cn('button', sizeClass, className)}
          {...props}
        >
          <span className="blob1" />
          <span className="inner">{children as React.ReactNode}</span>
        </m.button>
      );
    }

    return (
      <m.button
        ref={ref}
        whileHover={{ scale: hoverScale }}
        whileTap={{ scale: tapScale }}
        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        className={cn(animatedButtonVariants({ variant, size, className }))}
        {...props}
      >
        {children}
      </m.button>
    );
  }
);

AnimatedButton.displayName = 'AnimatedButton';
