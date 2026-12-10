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
import { Check, ChevronDown } from 'lucide-react';
import { type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  DROPDOWN_MENU_CLASS,
  DROPDOWN_OPTION_ACTIVE_CLASS,
  DROPDOWN_OPTION_CLASS,
  DROPDOWN_OPTION_SELECTED_CLASS,
  DROPDOWN_POPOVER_VARIANTS,
  DROPDOWN_TRIGGER_CLASS,
  REDUCED_MOTION_TRANSITION,
} from './excavator-activity-styles';

export interface ExcavatorDropdownOption {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
}

interface ExcavatorDropdownProps {
  readonly id?: string;
  readonly ariaLabel: string;
  readonly value: string;
  readonly options: readonly ExcavatorDropdownOption[];
  readonly placeholder?: string;
  readonly emptyLabel?: string;
  readonly disabled?: boolean;
  readonly onChange: (value: string) => void;
  readonly className?: string;
  readonly testId?: string;
}

/**
 * Accessible custom dropdown (combobox + listbox) with full keyboard navigation,
 * outside-click dismissal, smooth open/close animations, and long-text truncation.
 */
export function ExcavatorDropdown({
  id,
  ariaLabel,
  value,
  options,
  placeholder = 'Select...',
  emptyLabel = 'No options available',
  disabled = false,
  onChange,
  className,
  testId,
}: ExcavatorDropdownProps) {
  const generatedId = useId();
  const baseId = id || generatedId;
  const listboxId = `${baseId}-listbox`;
  const prefersReducedMotion = useReducedMotion();

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLLIElement | null)[]>([]);

  const selectedIndex = options.findIndex((opt) => opt.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const displayLabel = selectedOption?.label ?? placeholder;

  const getOptionId = useCallback((index: number) => `${baseId}-option-${index}`, [baseId]);

  const closeMenu = useCallback((restoreFocus = false) => {
    setIsOpen(false);
    setActiveIndex(-1);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    setIsOpen(true);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : options.length > 0 ? 0 : -1);
  }, [disabled, options.length, selectedIndex]);

  const selectOption = useCallback(
    (option: ExcavatorDropdownOption) => {
      onChange(option.value);
      closeMenu(true);
    },
    [onChange, closeMenu]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        closeMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [isOpen, closeMenu]);

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen, activeIndex]);

  const moveActiveIndex = (delta: 1 | -1) => {
    if (!isOpen) {
      openMenu();
      return;
    }
    if (options.length === 0) return;
    setActiveIndex((prev) =>
      delta === 1 ? (prev + 1) % options.length : prev <= 0 ? options.length - 1 : prev - 1
    );
  };

  const handleSelectKey = () => {
    if (!isOpen) {
      openMenu();
      return;
    }
    const activeOption = options[activeIndex];
    if (activeIndex >= 0 && activeOption) {
      selectOption(activeOption);
      return;
    }
    closeMenu(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    const keyHandlers: Record<string, () => void> = {
      ArrowDown: () => {
        event.preventDefault();
        moveActiveIndex(1);
      },
      ArrowUp: () => {
        event.preventDefault();
        moveActiveIndex(-1);
      },
      Home: () => {
        if (!isOpen || options.length === 0) return;
        event.preventDefault();
        setActiveIndex(0);
      },
      End: () => {
        if (!isOpen || options.length === 0) return;
        event.preventDefault();
        setActiveIndex(options.length - 1);
      },
      Enter: () => {
        event.preventDefault();
        handleSelectKey();
      },
      ' ': () => {
        event.preventDefault();
        handleSelectKey();
      },
      Escape: () => {
        if (!isOpen) return;
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
      },
      Tab: () => {
        if (isOpen) closeMenu(false);
      },
    };

    keyHandlers[event.key]?.();
  };

  return (
    <div ref={containerRef} className={cn('relative w-full', className)} data-testid={testId}>
      <button
        ref={triggerRef}
        id={baseId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={isOpen && activeIndex >= 0 ? getOptionId(activeIndex) : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        title={displayLabel}
        onClick={() => (isOpen ? closeMenu(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={DROPDOWN_TRIGGER_CLASS}
      >
        <span
          className={cn(
            'min-w-0 flex-1 truncate',
            !selectedOption && 'text-[var(--text-secondary)]'
          )}
        >
          {displayLabel}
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
          <m.ul
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            variants={DROPDOWN_POPOVER_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            transition={prefersReducedMotion ? REDUCED_MOTION_TRANSITION : undefined}
            className={DROPDOWN_MENU_CLASS}
          >
            {options.length === 0 ? (
              <li className="px-2.5 py-2 text-center text-[var(--text-muted)] text-xs">
                {emptyLabel}
              </li>
            ) : (
              options.map((option, index) => {
                const isSelected = option.value === value;
                const isActive = index === activeIndex;
                return (
                  <li
                    key={option.value || `__empty_${index}`}
                    ref={(el) => {
                      optionRefs.current[index] = el;
                    }}
                    id={getOptionId(index)}
                    role="option"
                    aria-selected={isSelected}
                    title={option.label}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectOption(option);
                    }}
                    className={cn(
                      DROPDOWN_OPTION_CLASS,
                      isActive && DROPDOWN_OPTION_ACTIVE_CLASS,
                      isSelected && DROPDOWN_OPTION_SELECTED_CLASS
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{option.label}</span>
                    {isSelected && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-[var(--accent-blue)]"
                        aria-hidden="true"
                      />
                    )}
                  </li>
                );
              })
            )}
          </m.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
