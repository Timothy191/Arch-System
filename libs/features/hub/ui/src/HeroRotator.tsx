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

import type { Department } from '@repo/departments/data-access';
import type { Panel } from '@repo/ui/HeroRotator';
import { HeroRotator as GenericHeroRotator } from '@repo/ui/HeroRotator';
import { Logo } from '@repo/ui/Logo';
import { ArrowUpRight } from 'lucide-react';
import { memo, useMemo } from 'react';
import { toTitleCase } from './DepartmentCard';

const ARROW_UP_RIGHT_ICON = <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />;
const GOLD_LOGO_ICON = <Logo variant="gold" className="h-4 w-4 text-accent-gold" />;

export interface HeroRotatorProps {
  defaultTitle: string;
  defaultDescription: string;
  primaryHref: string;
  primaryLabel: string;
  secondaryHref: string;
  secondaryLabel: string;
  departments: Department[];
  incidentCount?: number;
  breakdownCount?: number;
  offlineMachineCount?: number;
}

export const HeroRotator = memo(function HeroRotator({
  defaultTitle,
  defaultDescription,
  primaryHref,
  primaryLabel,
  secondaryHref,
  secondaryLabel,
  departments,
  incidentCount = 0,
  breakdownCount = 0,
  offlineMachineCount = 0,
}: HeroRotatorProps) {
  const panels = useMemo<Panel[]>(() => {
    const overviewPanel: Panel = {
      id: 'central-command',
      name: 'central-command',
      title: defaultTitle,
      description: defaultDescription,
      category: 'Central Command',
      image: '/images/departments/overview.webp',
      video: '/images/departments/overview.mp4',
      icon: GOLD_LOGO_ICON,
      iconBgColor: 'bg-accent-gold/10',
      primary: { href: primaryHref, label: primaryLabel, icon: ARROW_UP_RIGHT_ICON },
      secondary: { href: secondaryHref, label: secondaryLabel, icon: ARROW_UP_RIGHT_ICON },
    };

    const buildEngineeringPanels = (dept: Department): Panel[] => [
      {
        id: 'tyre-management',
        name: 'tyre-management',
        title: 'Tyre Management',
        description:
          'OTR tyre lifecycle tracking, wheel position monitoring, tread wear logs, repairs & fleet swaps',
        category: 'Fleet Tyre Lifecycle',
        image: '/images/departments/engineering.webp',
        video: '/images/departments/engineering.mp4',
        stats: dept.stats ? { label: 'Fleet Readiness', value: dept.stats.value } : undefined,
        trend: dept.trend,
        status: 'active',
        icon: GOLD_LOGO_ICON,
        iconBgColor: 'bg-accent-gold/10',
        primary: {
          href: '/engineering/tire-management',
          label: 'Tyre Management',
          icon: ARROW_UP_RIGHT_ICON,
        },
        secondary: {
          href: '/engineering/reports',
          label: 'Tyre Reports',
          icon: ARROW_UP_RIGHT_ICON,
        },
      },
      {
        id: 'breakdowns',
        name: 'breakdowns',
        title: 'Breakdowns',
        description:
          'Real-time machine breakdown logging, fault diagnostics, downtime tracking & repair dispatch',
        category: 'Maintenance & Reliability',
        image: '/images/departments/engineering.webp',
        video: '/images/departments/engineering.mp4',
        stats: { label: 'Active Breakdowns', value: String(breakdownCount) },
        trend: dept.trend,
        status: breakdownCount > 0 ? 'maintenance' : 'active',
        icon: GOLD_LOGO_ICON,
        iconBgColor: 'bg-accent-gold/10',
        primary: {
          href: '/engineering/breakdowns',
          label: 'View Breakdowns',
          icon: ARROW_UP_RIGHT_ICON,
        },
        secondary: {
          href: '/engineering/daily-log',
          label: 'Maintenance Log',
          icon: ARROW_UP_RIGHT_ICON,
        },
      },
    ];

    const deptPanels = departments.flatMap((dept): Panel[] => {
      if (dept.name === 'engineering') {
        return buildEngineeringPanels(dept);
      }

      return [
        {
          id: dept.name,
          name: dept.name,
          title: toTitleCase(dept.displayName),
          description: dept.description,
          category: dept.type === 'control_room' ? 'SCADA & Telemetry' : 'Field Operations',
          image:
            dept.name === 'reports'
              ? '/images/departments/control-room.webp'
              : dept.name === 'executive' ||
                  dept.name === 'office' ||
                  dept.name === 'presentation' ||
                  dept.name === 'audit-equipment'
                ? '/images/departments/overview.webp'
                : `/images/departments/${dept.name}.webp`,
          video:
            dept.name === 'reports'
              ? '/images/departments/control-room.mp4'
              : dept.name === 'executive' ||
                  dept.name === 'office' ||
                  dept.name === 'presentation' ||
                  dept.name === 'audit-equipment'
                ? '/images/departments/overview.mp4'
                : `/images/departments/${dept.name}.mp4`,
          stats: dept.stats,
          trend: dept.trend,
          status: dept.status,
          icon: GOLD_LOGO_ICON,
          iconBgColor: 'bg-accent-gold/10',
          primary: dept.actions?.[0]
            ? {
                href: dept.actions[0].href,
                label: dept.actions[0].label,
                icon: ARROW_UP_RIGHT_ICON,
              }
            : {
                href: dept.route || `/${dept.name}`,
                label: `Launch ${dept.displayName}`,
                icon: ARROW_UP_RIGHT_ICON,
              },
          secondary: dept.actions?.[1]
            ? {
                href: dept.actions[1].href,
                label: dept.actions[1].label,
                icon: ARROW_UP_RIGHT_ICON,
              }
            : undefined,
        },
      ];
    });

    return [overviewPanel, ...deptPanels];
  }, [
    defaultTitle,
    defaultDescription,
    primaryHref,
    primaryLabel,
    secondaryHref,
    secondaryLabel,
    departments,
    breakdownCount,
  ]);

  return (
    <GenericHeroRotator
      panels={panels}
      incidentCount={incidentCount}
      breakdownCount={breakdownCount}
      offlineMachineCount={offlineMachineCount}
    />
  );
});
