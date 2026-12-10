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
import { Lock, MapPin } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { useRef } from 'react';
import {
  SITE_FILTER_BAR_CLASS,
  SITE_FILTER_CHIP_ACTIVE_CLASS,
  SITE_FILTER_CHIP_CLASS,
  SITE_FILTER_CHIP_IDLE_CLASS,
} from './excavator-activity-styles';
import {
  groupSitesForFilter,
  type SiteFilterOption,
  UNASSIGNED_SITE_FILTER_ID,
} from './excavator-shift-helpers';

export interface ExcavatorSiteTab {
  readonly id: string;
  readonly label: string;
  readonly count: number;
  /** True when the current user may not write data on this site. */
  readonly locked: boolean;
}

interface ExcavatorSiteTabsProps {
  readonly tabs: readonly ExcavatorSiteTab[];
  readonly activeTabId: string | null;
  readonly totalExcavators: number;
  readonly onSelectTab: (siteId: string) => void;
}

/** One tab per site, ordered Brakfontein → Extension → Other → Unassigned. */
export function buildSiteTabs(options: {
  readonly sites: readonly SiteFilterOption[];
  readonly countsBySiteId: Readonly<Record<string, number>>;
  readonly canWriteSite: (siteId: string | null) => boolean;
}): ExcavatorSiteTab[] {
  const tabs: ExcavatorSiteTab[] = [];
  for (const group of groupSitesForFilter(options.sites)) {
    for (const site of group.sites) {
      tabs.push({
        id: site.id,
        label: site.name,
        count: options.countsBySiteId[site.id] ?? 0,
        locked: !options.canWriteSite(site.id),
      });
    }
  }
  const unassignedCount = options.countsBySiteId[UNASSIGNED_SITE_FILTER_ID] ?? 0;
  if (unassignedCount > 0) {
    tabs.push({
      id: UNASSIGNED_SITE_FILTER_ID,
      label: 'Unassigned',
      count: unassignedCount,
      locked: !options.canWriteSite(null),
    });
  }
  return tabs;
}

/** Opens on the first tab that currently holds excavators, else the first tab. */
export function pickInitialSiteTab(tabs: readonly ExcavatorSiteTab[]): string | null {
  return tabs.find((tab) => tab.count > 0)?.id ?? tabs[0]?.id ?? null;
}

/**
 * Top-level site navigation for the excavator activity log. Each tab regroups the
 * excavators currently assigned to that site; activity rows keep their historical
 * site, so reassigning a machine moves its whole log to the new site tab untouched.
 */
export function ExcavatorSiteTabs({
  tabs,
  activeTabId,
  totalExcavators,
  onSelectTab,
}: ExcavatorSiteTabsProps) {
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());

  if (tabs.length === 0) {
    return null;
  }

  const focusTab = (siteId: string) => {
    onSelectTab(siteId);
    tabRefs.current.get(siteId)?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const targetIndexByKey: Record<string, number> = {
      ArrowRight: (index + 1) % tabs.length,
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const nextIndex = targetIndexByKey[event.key];
    if (nextIndex === undefined) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (nextTab) focusTab(nextTab.id);
  };

  return (
    <section
      aria-label="Excavator sites"
      data-testid="excavator-site-tabs"
      className={SITE_FILTER_BAR_CLASS}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-bold text-[11px] text-[var(--text-heading)] uppercase tracking-wider">
          <MapPin className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
          Site Tabs
        </span>
        <span className="font-medium text-[11px] text-[var(--text-secondary)]">
          {totalExcavators} loading unit(s)
        </span>
      </div>

      <div role="tablist" aria-label="Excavator sites" className="flex flex-wrap gap-1.5">
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeTabId;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                if (element) tabRefs.current.set(tab.id, element);
                else tabRefs.current.delete(tab.id);
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls="excavator-site-tabpanel"
              tabIndex={isActive ? 0 : -1}
              data-testid={`site-tab-${tab.id}`}
              onClick={() => onSelectTab(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              title={tab.locked ? `${tab.label} — read-only for your account` : tab.label}
              className={cn(
                SITE_FILTER_CHIP_CLASS,
                isActive ? SITE_FILTER_CHIP_ACTIVE_CLASS : SITE_FILTER_CHIP_IDLE_CLASS
              )}
            >
              {tab.locked && (
                <Lock className="h-3 w-3 shrink-0" aria-label="Read-only" data-icon="lock" />
              )}
              <span>{tab.label}</span>
              <span className="font-mono text-[10px] opacity-80">{tab.count}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
