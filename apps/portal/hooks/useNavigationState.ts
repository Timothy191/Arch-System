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

import { create } from 'zustand';

interface NavigationState {
  scrollY: number;
  activeSection: 'function' | 'content';
  hoveredElement: string | null;
  activeDepartment: string | null;
  previousDepartment: string | null;
  departmentHistory: string[];
  setScrollY: (_y: number) => void;
  setActiveSection: (_section: 'function' | 'content') => void;
  setHoveredElement: (_element: string | null) => void;
  setActiveDepartment: (_dept: string | null) => void;
}

const MAX_HISTORY_LENGTH = 20;

export const useNavigationState = create<NavigationState>((set) => ({
  scrollY: 0,
  activeSection: 'function',
  hoveredElement: null,
  activeDepartment: null,
  previousDepartment: null,
  departmentHistory: [],
  setScrollY: (y) => set({ scrollY: y }),
  setActiveSection: (section) => set({ activeSection: section }),
  setHoveredElement: (element) => set({ hoveredElement: element }),
  setActiveDepartment: (dept) =>
    set((state) => {
      if (state.activeDepartment === dept) return state;
      const newHistory = dept
        ? [...state.departmentHistory, dept].slice(-MAX_HISTORY_LENGTH)
        : state.departmentHistory;
      return {
        activeDepartment: dept,
        previousDepartment: state.activeDepartment,
        departmentHistory: newHistory,
      };
    }),
}));
