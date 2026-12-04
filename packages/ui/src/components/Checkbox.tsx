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
import type * as React from 'react';

export { Checkbox, type CheckboxProps } from './ui/checkbox';

export interface ChecklistProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export function Checklist({ className, children, ...props }: ChecklistProps) {
  return (
    <div className={cn('cir-checks', className)} {...props}>
      {children}
    </div>
  );
}
