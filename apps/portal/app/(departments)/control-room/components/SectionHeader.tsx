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

import { Logo } from '@repo/ui/Logo';
import type { ReactNode } from 'react';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
}

export function SectionHeader({ title, subtitle, icon }: SectionHeaderProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2.5">
        <Logo className="h-6 w-6 text-accent-gold" />
        {icon && <span className="text-accent-gold">{icon}</span>}
        <h1 className="font-bold text-[var(--text-heading)] text-xl tracking-tight sm:text-2xl">
          {title}
        </h1>
      </div>
      {subtitle && <p className="text-[var(--text-secondary)] text-sm">{subtitle}</p>}
      <div className="h-px w-full bg-[var(--border-default)]" />
    </div>
  );
}
