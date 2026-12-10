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
import { Filter, X } from 'lucide-react';
import { useMemo } from 'react';
import {
  SITE_FILTER_BAR_CLASS,
  SITE_FILTER_CHIP_ACTIVE_CLASS,
  SITE_FILTER_CHIP_CLASS,
  SITE_FILTER_CHIP_IDLE_CLASS,
  SITE_FILTER_GROUP_CLASS,
  SITE_FILTER_GROUP_HEADER_CLASS,
} from './excavator-activity-styles';
import {
  groupSitesForFilter,
  type SiteFilterOption,
  UNASSIGNED_SITE_FILTER_ID,
} from './excavator-shift-helpers';

interface ExcavatorSiteFilterBarProps {
  readonly sites: readonly SiteFilterOption[];
  readonly selectedSiteIds: ReadonlySet<string>;
  readonly countsBySiteId: Readonly<Record<string, number>>;
  readonly totalExcavators: number;
  readonly visibleExcavators: number;
  readonly onToggleSite: (siteId: string) => void;
  readonly onToggleGroup: (siteIds: readonly string[]) => void;
  readonly onClearFilters: () => void;
}

/**
 * Dedicated Site Filter section for the Excavator Activity tab form.
 * Displays all sites as distinct filter options grouped into Brakfontein, Extension, and Other Sites.
 */
export function ExcavatorSiteFilterBar({
  sites,
  selectedSiteIds,
  countsBySiteId,
  totalExcavators,
  visibleExcavators,
  onToggleSite,
  onToggleGroup,
  onClearFilters,
}: ExcavatorSiteFilterBarProps) {
  const siteGroups = useMemo(() => groupSitesForFilter(sites), [sites]);
  const unassignedCount = countsBySiteId[UNASSIGNED_SITE_FILTER_ID] ?? 0;
  const hasActiveFilters = selectedSiteIds.size > 0;

  if (sites.length === 0 && unassignedCount === 0) {
    return null;
  }

  return (
    <section
      aria-label="Filter excavators by site"
      data-testid="excavator-site-filter-section"
      className={SITE_FILTER_BAR_CLASS}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-[11px] text-[var(--text-heading)] uppercase tracking-wider">
            <Filter className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
            Site Filter
          </span>
          <button
            type="button"
            aria-pressed={!hasActiveFilters}
            onClick={onClearFilters}
            className={cn(
              SITE_FILTER_CHIP_CLASS,
              !hasActiveFilters ? SITE_FILTER_CHIP_ACTIVE_CLASS : SITE_FILTER_CHIP_IDLE_CLASS
            )}
          >
            All Sites
            <span className="font-mono text-[10px] opacity-80">({totalExcavators})</span>
          </button>
          {hasActiveFilters && (
            <span
              data-testid="site-filter-visible-count"
              className="font-medium text-[11px] text-[var(--text-secondary)]"
            >
              Showing {visibleExcavators} of {totalExcavators}
            </span>
          )}
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            data-testid="clear-site-filters-btn"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 font-semibold text-[11px] text-[var(--accent-blue)] transition-colors hover:bg-[var(--accent-blue)]/10"
          >
            <X className="h-3 w-3" aria-hidden="true" />
            Clear Filters
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {siteGroups.map((group) => {
          const groupSiteIds = group.sites.map((s) => s.id);
          const allSelected =
            groupSiteIds.length > 0 && groupSiteIds.every((id) => selectedSiteIds.has(id));
          const someSelected = groupSiteIds.some((id) => selectedSiteIds.has(id));

          return (
            <div
              key={group.key}
              role="group"
              aria-label={`${group.label} sites filter`}
              data-testid={`site-filter-group-${group.key}`}
              className={SITE_FILTER_GROUP_CLASS}
            >
              <button
                type="button"
                aria-pressed={allSelected}
                onClick={() => onToggleGroup(groupSiteIds)}
                className={cn(
                  SITE_FILTER_GROUP_HEADER_CLASS,
                  allSelected
                    ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
                    : someSelected
                      ? 'bg-accent-gold/15 text-[var(--text-heading)]'
                      : 'text-[var(--text-secondary)] hover:bg-black/[0.04] hover:text-[var(--text-heading)]'
                )}
              >
                <span>{group.label}</span>
              </button>

              <div className="flex flex-wrap gap-1.5">
                {group.sites.map((site) => {
                  const isSelected = selectedSiteIds.has(site.id);
                  const count = countsBySiteId[site.id] ?? 0;
                  return (
                    <button
                      key={site.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => onToggleSite(site.id)}
                      className={cn(
                        SITE_FILTER_CHIP_CLASS,
                        isSelected ? SITE_FILTER_CHIP_ACTIVE_CLASS : SITE_FILTER_CHIP_IDLE_CLASS
                      )}
                    >
                      <span>{site.name}</span>
                      <span className="font-mono text-[10px] opacity-80">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {unassignedCount > 0 && (
          <div
            role="group"
            aria-label="Unassigned site filter"
            data-testid="site-filter-group-unassigned"
            className={SITE_FILTER_GROUP_CLASS}
          >
            <span
              className={cn(
                SITE_FILTER_GROUP_HEADER_CLASS,
                'cursor-default text-[var(--text-secondary)]'
              )}
            >
              Unassigned
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={selectedSiteIds.has(UNASSIGNED_SITE_FILTER_ID)}
                onClick={() => onToggleSite(UNASSIGNED_SITE_FILTER_ID)}
                className={cn(
                  SITE_FILTER_CHIP_CLASS,
                  selectedSiteIds.has(UNASSIGNED_SITE_FILTER_ID)
                    ? SITE_FILTER_CHIP_ACTIVE_CLASS
                    : SITE_FILTER_CHIP_IDLE_CLASS
                )}
              >
                <span>No Site</span>
                <span className="font-mono text-[10px] opacity-80">{unassignedCount}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
