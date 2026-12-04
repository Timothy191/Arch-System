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

import { createContext, type ReactNode, useContext, useEffect } from 'react';

interface ArchThemeContextType {
  theme: 'light';
  resolvedTheme: 'light';
}
const ArchThemeContext = createContext<ArchThemeContextType | undefined>(undefined);

const LIGHT_THEME = {
  theme: 'light' as const,
  resolvedTheme: 'light' as const,
};

/**
 * ArchThemeProvider — Light-only theme provider for the Arch System.
 *
 * Sets `data-theme="light"` and `<meta name="theme-color">` on mount.
 * No dark mode; no next-themes dependency.
 */
export function ArchThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', 'light');
    root.style.colorScheme = 'light';

    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', '#f3f4f6');
    }
  }, []);

  return <ArchThemeContext.Provider value={LIGHT_THEME}>{children}</ArchThemeContext.Provider>;
}

export function useArchTheme() {
  const ctx = useContext(ArchThemeContext);
  if (!ctx) {
    throw new Error('useArchTheme must be used within an ArchThemeProvider');
  }
  return ctx;
}
