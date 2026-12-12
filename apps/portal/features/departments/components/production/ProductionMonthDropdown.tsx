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
import { AnimatePresence, motion } from 'framer-motion';
import { Calendar, Check, ChevronDown } from 'lucide-react';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import type { ProductionMonthReportData } from './actions';

export interface ProductionMonthDropdownProps {
  options: ProductionMonthReportData['availableMonths'];
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  disabled?: boolean;
}

const TRIGGER_CLASS =
  'gold-steel-border gold-steel-border-slim inline-flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 text-xs font-medium text-[var(--text-heading)] transition-colors hover:bg-[var(--bg-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)] disabled:pointer-events-none disabled:opacity-50 sm:w-auto';

const LISTBOX_CLASS =
  'gold-steel-border gold-steel-border-slim absolute left-0 z-50 mt-1.5 min-w-[240px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-primary)] p-1 text-xs text-[var(--text-heading)] shadow-window backdrop-blur-md';

const OPTION_BASE_CLASS =
  'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors';

export function ProductionMonthDropdown({
  options,
  selectedMonth,
  onSelectMonth,
  disabled = false,
}: ProductionMonthDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === selectedMonth)
  );
  const [activeIndex, setActiveIndex] = useState(selectedIndex);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  useEffect(() => {
    setActiveIndex(selectedIndex);
  }, [selectedIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isOpen]);

  const currentOption = options[selectedIndex] ?? options[0];

  const selectOption = (value: string) => {
    onSelectMonth(value);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const moveActive = (delta: number) => {
    if (!isOpen) {
      setIsOpen(true);
      setActiveIndex(selectedIndex);
      return;
    }
    setActiveIndex((prev) => (prev + delta + options.length) % options.length);
  };

  const handleConfirmKey = () => {
    if (!isOpen) {
      setIsOpen(true);
      setActiveIndex(selectedIndex);
      return;
    }
    const target = options[activeIndex];
    if (target) selectOption(target.value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    if (options.length === 0) return;

    const handlers: Record<string, () => void> = {
      ArrowDown: () => moveActive(1),
      ArrowUp: () => moveActive(-1),
      Home: () => isOpen && setActiveIndex(0),
      End: () => isOpen && setActiveIndex(options.length - 1),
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

  const activeOption = options[activeIndex];
  const activeOptionId = activeOption ? `${listboxId}-option-${activeOption.value}` : undefined;

  return (
    <div ref={containerRef} className="relative w-full sm:w-auto" onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label="Select production report month"
        onClick={() => setIsOpen((prev) => !prev)}
        className={TRIGGER_CLASS}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
          <span className="truncate">{currentOption?.label ?? selectedMonth}</span>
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

      <AnimatePresence>
        {isOpen && (
          <motion.ul
            id={listboxId}
            role="listbox"
            tabIndex={-1}
            aria-label="Production report months"
            aria-activedescendant={activeOptionId}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className={LISTBOX_CLASS}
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
                    <span className="truncate">{option.label}</span>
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
      </AnimatePresence>
    </div>
  );
}
