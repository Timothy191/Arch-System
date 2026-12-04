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

import { useEffect, useRef } from 'react';

export interface ShortcutDefinition {
  /** Key combination string, e.g. 'ctrl+k', 'shift+?', 'alt+1', 'ctrl+shift+l' */
  shortcut: string;
  /** Action handler invoked when shortcut matches */
  handler: (event: KeyboardEvent) => void;
  /** Whether to trigger even if user is focused inside an input/textarea/select */
  allowInInputs?: boolean;
  /** Whether to prevent default browser behavior (default: true) */
  preventDefault?: boolean;
  /** Optional description for command palettes and help modals */
  description?: string;
}

export interface UseCommandScopeOptions {
  /** Array of shortcut definitions */
  shortcuts: ShortcutDefinition[];
  /** Whether the entire scope is enabled (default: true) */
  enabled?: boolean;
  /** Target HTML element or window to attach listener to */
  targetElement?: HTMLElement | Window | null;
}

function normalizeKey(key: string): string {
  return key.trim().toLowerCase();
}

function matchesShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const parts = shortcut.split('+').map(normalizeKey);
  const key = normalizeKey(event.key);

  const requireCtrl = parts.includes('ctrl') || parts.includes('control');
  const requireCmd = parts.includes('cmd') || parts.includes('meta');
  const requireAlt = parts.includes('alt');
  const requireShift = parts.includes('shift');

  // Filter out modifier names to isolate the target key
  const targetKeyParts = parts.filter(
    (p) => !['ctrl', 'control', 'cmd', 'meta', 'alt', 'shift'].includes(p)
  );

  const targetKey = targetKeyParts[0];

  const _ctrlMatches = requireCtrl ? event.ctrlKey : !event.ctrlKey || parts.includes('cmd');
  const _metaMatches = requireCmd ? event.metaKey : !event.metaKey || parts.includes('ctrl');
  const _altMatches = requireAlt ? event.altKey : !event.altKey;
  const _shiftMatches = requireShift ? event.shiftKey : !event.shiftKey;

  // Handle Ctrl or Meta interchangeably if specified as 'mod'
  if (parts.includes('mod')) {
    const hasMod = event.ctrlKey || event.metaKey;
    if (!hasMod) return false;
  } else {
    if (requireCtrl && !event.ctrlKey) return false;
    if (requireCmd && !event.metaKey) return false;
    if (requireAlt !== event.altKey) return false;
    if (requireShift !== event.shiftKey) return false;
  }

  if (!targetKey) return false;

  return key === targetKey || event.code.toLowerCase() === targetKey;
}

function isInputFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName.toLowerCase();
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    (active as HTMLElement).isContentEditable
  );
}

/**
 * useCommandScope
 *
 * Scoped keyboard shortcut manager for industrial control rooms and modal dialogs.
 * Safely guards against input-typing conflicts unless explicitly allowed.
 */
export function useCommandScope({
  shortcuts,
  enabled = true,
  targetElement,
}: UseCommandScopeOptions) {
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const target = targetElement ?? window;

    const handleKeyDown = (event: Event) => {
      const keyboardEvent = event as KeyboardEvent;
      const insideInput = isInputFocused();

      for (const item of shortcutsRef.current) {
        if (!item.allowInInputs && insideInput) {
          continue;
        }

        if (matchesShortcut(keyboardEvent, item.shortcut)) {
          if (item.preventDefault !== false) {
            keyboardEvent.preventDefault();
          }
          item.handler(keyboardEvent);
          break;
        }
      }
    };

    target.addEventListener('keydown', handleKeyDown);

    return () => {
      target.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled, targetElement]);
}
