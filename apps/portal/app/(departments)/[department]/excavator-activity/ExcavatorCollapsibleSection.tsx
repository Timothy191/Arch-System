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
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';
import {
  COLLAPSIBLE_CONTENT_CLASS,
  COLLAPSIBLE_PANEL_VARIANTS,
  COLLAPSIBLE_SUMMARY_CLASS,
  COLLAPSIBLE_TRIGGER_CLASS,
  REDUCED_MOTION_TRANSITION,
  SECTION_BOX_CLASS,
  SECTION_HEADER_CLASS,
  SECTION_STAGGER_VARIANTS,
} from './excavator-activity-styles';

interface ExcavatorCollapsibleSectionProps {
  readonly id: string;
  readonly title: string;
  readonly summary?: string;
  readonly badge?: ReactNode;
  readonly icon?: ReactNode;
  readonly defaultOpen?: boolean;
  readonly staggerIndex?: number;
  readonly testId?: string;
  readonly children: ReactNode;
}

/**
 * Collapsible section wrapper for Excavator Activity card sections.
 * Displays a compact trigger header with live selected-value summary and expands smoothly.
 */
export function ExcavatorCollapsibleSection({
  id,
  title,
  summary,
  badge,
  icon,
  defaultOpen = false,
  staggerIndex = 0,
  testId,
  children,
}: ExcavatorCollapsibleSectionProps) {
  const prefersReducedMotion = useReducedMotion();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const triggerId = `${id}-trigger`;
  const panelId = `${id}-panel`;

  const handlePanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && isOpen) {
      event.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
    }
  };

  return (
    <m.div
      data-testid={testId}
      className={SECTION_BOX_CLASS}
      variants={SECTION_STAGGER_VARIANTS}
      initial="hidden"
      animate="visible"
      custom={staggerIndex}
    >
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen((prev) => !prev)}
        className={COLLAPSIBLE_TRIGGER_CLASS}
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5">
            {icon}
            <span className={SECTION_HEADER_CLASS}>{title}</span>
          </div>
          {!isOpen && summary && (
            <p className={COLLAPSIBLE_SUMMARY_CLASS} title={summary}>
              {summary}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {badge}
          <ChevronDown
            className={cn(
              'h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-200',
              isOpen && 'rotate-180'
            )}
            aria-hidden="true"
          />
        </div>
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <m.div
            id={panelId}
            role="region"
            aria-labelledby={triggerId}
            variants={COLLAPSIBLE_PANEL_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            transition={prefersReducedMotion ? REDUCED_MOTION_TRANSITION : undefined}
            onKeyDown={handlePanelKeyDown}
            className={COLLAPSIBLE_CONTENT_CLASS}
          >
            {children}
          </m.div>
        )}
      </AnimatePresence>
    </m.div>
  );
}
