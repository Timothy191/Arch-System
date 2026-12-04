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

import { useCallback, useEffect, useRef } from 'react';

interface AutoSaveOptions<T> {
  key: string;
  onLoad?: (data: T) => void;
  debounceMs?: number;
}

/**
 * A hook to automatically save state to localStorage with debouncing.
 * Useful for preventing data loss in forms like shift closeout notes.
 */
// AGENT-TRACE: Use onLoadRef to break callback dependency cycles when inline onLoad functions are passed, eliminating "Maximum update depth exceeded" errors.
export function useAutoSave<T>(data: T, { key, onLoad, debounceMs = 1000 }: AutoSaveOptions<T>) {
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFirstRender = useRef(true);
  const onLoadRef = useRef(onLoad);

  useEffect(() => {
    onLoadRef.current = onLoad;
  }, [onLoad]);

  // Load data on mount / key change
  useEffect(() => {
    const saved = localStorage.getItem(key);
    if (saved && onLoadRef.current) {
      try {
        const parsed = JSON.parse(saved);
        onLoadRef.current(parsed);
      } catch (e) {
        console.error('Failed to parse auto-saved data', e);
      }
    }
    isFirstRender.current = false;
  }, [key]);

  // Save data on change with debounce
  useEffect(() => {
    if (isFirstRender.current) return;

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = setTimeout(() => {
      localStorage.setItem(key, JSON.stringify(data));
    }, debounceMs);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [data, key, debounceMs]);

  const clear = useCallback(() => {
    localStorage.removeItem(key);
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
  }, [key]);

  return { clear };
}
