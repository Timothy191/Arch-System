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

export type SplitService = 'google-calendar' | 'google-sheets';

interface Tab {
  id: string;
  service: SplitService;
}

interface SplitWindowState {
  isOpen: boolean;
  tabs: Tab[];
  activeTabId: string | null;
  openTab: (_service: SplitService) => void;
  toggleTab: (_service: SplitService) => void;
  closeTab: (_id: string) => void;
  activateTab: (_id: string) => void;
  closeAll: () => void;
}

let tabCounter = 0;
function genTabId() {
  tabCounter += 1;
  return `tab-${tabCounter}-${Date.now()}`;
}

export const useSplitWindow = create<SplitWindowState>((set, get) => ({
  isOpen: false,
  tabs: [],
  activeTabId: null,

  openTab(service) {
    const { tabs } = get();
    const existing = tabs.find((t) => t.service === service);
    if (existing) {
      set({ isOpen: true, activeTabId: existing.id });
      return;
    }
    const newTab: Tab = { id: genTabId(), service };
    set({
      isOpen: true,
      tabs: [...tabs, newTab],
      activeTabId: newTab.id,
    });
  },

  toggleTab(service) {
    const { isOpen, tabs, activeTabId } = get();
    const existing = tabs.find((t) => t.service === service);
    if (existing && isOpen && activeTabId === existing.id) {
      set({ isOpen: false });
      return;
    }
    get().openTab(service);
  },

  closeTab(id) {
    const { tabs, activeTabId } = get();
    const filtered = tabs.filter((t) => t.id !== id);
    if (filtered.length === 0) {
      set({ isOpen: false, tabs: [], activeTabId: null });
      return;
    }
    const candidate = filtered[Math.max(0, tabs.findIndex((t) => t.id === id) - 1)];
    const nextActive =
      activeTabId === id ? (candidate?.id ?? filtered[0]?.id ?? null) : activeTabId;
    set({ tabs: filtered, activeTabId: nextActive });
  },

  activateTab(id) {
    set({ activeTabId: id, isOpen: true });
  },

  closeAll() {
    set({ isOpen: false, tabs: [], activeTabId: null });
  },
}));
