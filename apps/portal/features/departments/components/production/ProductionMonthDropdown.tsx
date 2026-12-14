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
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Calendar, Check, ChevronDown } from 'lucide-react';
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import type { ProductionMonthOption } from './production-types';

export interface ProductionMonthDropdownProps {
  options: ProductionMonthOption[];
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

interface FloatingPosition {
  top: number;
  left: number;
  minWidth: number;
  openUpward: boolean;
}

const TRIGGER_BASE_CLASS =
  'liquid-glass-light gold-steel-border gold-steel-border-slim inline-flex h-8 w-full items-center justify-between gap-2 rounded-lg';
const TRIGGER_STYLE_CLASS =
  'border border-white/25 bg-[var(--bg-secondary)] px-3 font-medium text-[var(--text-heading)] text-xs transition-colors hover:bg-[var(--bg-primary)]';
const TRIGGER_STATE_CLASS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)] disabled:pointer-events-none disabled:opacity-50 sm:w-auto';

const LISTBOX_SURFACE_CLASS =
  'liquid-glass-light gold-steel-border gold-steel-border-slim fixed z-50 max-h-72 overflow-y-auto rounded-xl';
const LISTBOX_STYLE_CLASS =
  'border border-white/25 bg-[var(--bg-primary)]/95 p-1 text-[var(--text-heading)] text-xs shadow-window backdrop-blur-md';

const OPTION_BASE_CLASS =
  'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors';

const STATUS_SUFFIX_REGEX = /\s*\((?:Current MTD|Passed Month)\)\s*$/i;
const VIEWPORT_PADDING = 12;
const MENU_OFFSET = 6;
const ESTIMATED_MENU_HEIGHT = 240;

export function formatMonthOptionTitle(label: string): string {
  const cleaned = label.replace(STATUS_SUFFIX_REGEX, '').trim();
  return cleaned || label;
}

function computeFloatingPosition(trigger: HTMLElement): FloatingPosition {
  const rect = trigger.getBoundingClientRect();
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 768;
  const minWidth = Math.min(Math.max(rect.width, 240), viewportWidth - VIEWPORT_PADDING * 2);

  const maxLeft = Math.max(VIEWPORT_PADDING, viewportWidth - minWidth - VIEWPORT_PADDING);
  const left = Math.min(Math.max(VIEWPORT_PADDING, rect.left), maxLeft);

  const spaceBelow = viewportHeight - rect.bottom - VIEWPORT_PADDING;
  const spaceAbove = rect.top - VIEWPORT_PADDING;
  const openUpward = spaceBelow < ESTIMATED_MENU_HEIGHT && spaceAbove > spaceBelow;
  const top = openUpward
    ? Math.max(VIEWPORT_PADDING, rect.top - MENU_OFFSET)
    : rect.bottom + MENU_OFFSET;

  return { top, left, minWidth, openUpward };
}

export function ProductionMonthDropdown({
  options,
  selectedMonth,
  onSelectMonth,
  disabled = false,
  ariaLabel = 'Select production report month',
}: ProductionMonthDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<FloatingPosition | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const rawSelectedIndex = options.findIndex((opt) => opt.value === selectedMonth);
  const effectiveIndex = rawSelectedIndex >= 0 ? rawSelectedIndex : 0;
  const [activeIndex, setActiveIndex] = useState(effectiveIndex);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();

  useEffect(() => {
    setActiveIndex(effectiveIndex);
  }, [effectiveIndex]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    setPosition(computeFloatingPosition(triggerRef.current));
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideEvent = (event: Event) => {
      const target = event.target as Node | null;
      if (!target) return;
      const inTrigger = containerRef.current?.contains(target) ?? false;
      const inListbox = listboxRef.current?.contains(target) ?? false;
      if (!inTrigger && !inListbox) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutsideEvent);
    document.addEventListener('mousedown', handleOutsideEvent);
    return () => {
      document.removeEventListener('pointerdown', handleOutsideEvent);
      document.removeEventListener('mousedown', handleOutsideEvent);
    };
  }, [isOpen]);

  const activeOption = options[activeIndex];
  const activeOptionId = activeOption ? `${listboxId}-option-${activeOption.value}` : undefined;

  useEffect(() => {
    if (!isOpen || !activeOptionId || !listboxRef.current) return;
    const el = listboxRef.current.querySelector<HTMLElement>(`[id="${activeOptionId}"]`);
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen, activeOptionId]);

  const currentOption = rawSelectedIndex >= 0 ? options[rawSelectedIndex] : undefined;
  const triggerTitle = currentOption ? formatMonthOptionTitle(currentOption.label) : selectedMonth;
  const isDisabled = disabled || options.length === 0;

  const selectOption = (value: string) => {
    onSelectMonth(value);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const moveActive = (delta: number) => {
    if (!isOpen) {
      setIsOpen(true);
      setActiveIndex(effectiveIndex);
      return;
    }
    setActiveIndex((prev) => (prev + delta + options.length) % options.length);
  };

  const handleConfirmKey = () => {
    if (!isOpen) {
      setIsOpen(true);
      setActiveIndex(effectiveIndex);
      return;
    }
    const target = options[activeIndex];
    if (target) selectOption(target.value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (isDisabled) return;

    const handlers: Record<string, () => void> = {
      ArrowDown: () => moveActive(1),
      ArrowUp: () => moveActive(-1),
      Home: () => {
        if (isOpen) setActiveIndex(0);
      },
      End: () => {
        if (isOpen) setActiveIndex(options.length - 1);
      },
      Enter: handleConfirmKey,
      ' ': handleConfirmKey,
      Escape: () => {
        if (!isOpen) return;
        setIsOpen(false);
        triggerRef.current?.focus();
      },
    };

    const action = handlers[event.key];
    if (action) {
      event.preventDefault();
      action();
      return;
    }
    if (event.key === 'Tab') setIsOpen(false);
  };

  const menuPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {isOpen && position && (
              <motion.ul
                ref={listboxRef}
                id={listboxId}
                role="listbox"
                tabIndex={-1}
                aria-label="Production report months"
                initial={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { opacity: 0, y: position.openUpward ? 4 : -4, scale: 0.98 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: position.openUpward ? 4 : -4, scale: 0.98 }
                }
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.16,
                  ease: [0.16, 1, 0.3, 1],
                }}
                style={{
                  top: position.top,
                  left: position.left,
                  minWidth: position.minWidth,
                  maxWidth: 'calc(100vw - 1.5rem)',
                  transform: position.openUpward ? 'translateY(-100%)' : undefined,
                }}
                className={cn(LISTBOX_SURFACE_CLASS, LISTBOX_STYLE_CLASS)}
                onKeyDown={handleKeyDown}
              >
                {options.map((option, index) => {
                  const isSelected = option.value === selectedMonth;
                  const isActive = index === activeIndex;
                  return (
                    <li
                      key={option.value}
                      id={`${listboxId}-option-${option.value}`}
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectOption(option.value)}
                      className={cn(
                        OPTION_BASE_CLASS,
                        isSelected && 'bg-[var(--accent-blue)]/10 font-semibold',
                        !isSelected && isActive && 'bg-[var(--bg-secondary)]'
                      )}
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{formatMonthOptionTitle(option.label)}</span>
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          {option.isPastMonth ? 'Passed Month' : 'Current MTD'}
                        </span>
                      </span>
                      {isSelected && (
                        <Check
                          className="h-3.5 w-3.5 shrink-0 text-[var(--accent-blue)]"
                          aria-hidden="true"
                        />
                      )}
                    </li>
                  );
                })}
              </motion.ul>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div ref={containerRef} className="relative w-full sm:w-auto" onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        disabled={isDisabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-activedescendant={isOpen ? activeOptionId : undefined}
        aria-label={ariaLabel}
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(TRIGGER_BASE_CLASS, TRIGGER_STYLE_CLASS, TRIGGER_STATE_CLASS)}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
          <span className="truncate">{triggerTitle}</span>
          {currentOption && (
            <span className="shrink-0 rounded-full bg-[var(--bg-primary)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
              {currentOption.isPastMonth ? 'Passed' : 'MTD'}
            </span>
          )}
        </span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-150',
            isOpen && 'rotate-180'
          )}
          aria-hidden="true"
        />
      </button>
      {menuPortal}
    </div>
  );
}
