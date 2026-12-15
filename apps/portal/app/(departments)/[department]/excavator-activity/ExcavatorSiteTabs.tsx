'use client';
import { MapPin } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { useRef } from 'react';
import { SITE_FILTER_BAR_CLASS } from './excavator-activity-styles';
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

  const _handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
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
          Site
        </span>
        <span className="font-medium text-[11px] text-[var(--text-secondary)]">
          {totalExcavators} loading unit(s)
        </span>
      </div>

      <select
        aria-label="Excavator sites"
        data-testid="excavator-site-select"
        value={activeTabId ?? ''}
        onChange={(event) => onSelectTab(event.target.value)}
        className="gold-steel-border gold-steel-border-slim h-10 w-full rounded-xl border border-[var(--border-default)] bg-white px-3 font-medium text-[var(--text-heading)] text-sm focus:border-[var(--accent-blue)] focus:outline-none"
      >
        {tabs.map((tab) => (
          <option key={tab.id} value={tab.id}>
            {tab.label} ({tab.count}){tab.locked ? ' — Read-only' : ''}
          </option>
        ))}
      </select>
    </section>
  );
}
