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

import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { PlantInventoryWorkspaceClient } from '~/features/departments/components/plant-inventory/PlantInventoryWorkspaceClient';
import {
  DOCUMENTS_ACTIONS,
  GoogleWorkspacePanel,
  type GoogleWorkspaceService,
  SCHEDULE_ACTIONS,
  type WorkspaceAction,
} from '~/features/departments/components/tools/GoogleWorkspacePanel';
import ToolsPageClient from '~/features/departments/components/tools/ToolsPageClient';
import { getDepartmentContext } from '~/lib/dept-context';
import { getSiteCalendarEmbedUrl, SITE_CALENDAR_EMBED_SRC } from '~/lib/google-workspace';
import { EXTERNAL_TOOLS } from '~/lib/tools';

interface WorkspaceTabConfig {
  readonly service: GoogleWorkspaceService;
  readonly actions: readonly WorkspaceAction[];
  readonly embedUrl: string | null;
}

/**
 * Productivity tabs that hand off to Google Workspace. The system menu and the
 * Tools dropdown link here with `?tab=documents` / `?tab=schedule`; before this
 * map existed the query string was ignored and every entry rendered the same
 * generic tools page.
 */
const GOOGLE_WORKSPACE_TABS: Readonly<Record<string, WorkspaceTabConfig>> = {
  documents: {
    service: 'docs',
    actions: DOCUMENTS_ACTIONS,
    embedUrl: null,
  },
  schedule: {
    service: 'calendar',
    actions: SCHEDULE_ACTIONS,
    embedUrl: getSiteCalendarEmbedUrl(SITE_CALENDAR_EMBED_SRC),
  },
};

export default async function ToolsPage({
  params,
  searchParams,
}: {
  params: Promise<{ department: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  await connection();
  const { department } = await params;
  if (
    department === 'plant-processing' ||
    department === 'production' ||
    department === 'drilling' ||
    department === 'engineering'
  ) {
    redirect(`/${department}`);
  }

  const { tab: rawTab } = await searchParams;
  const activeTab = typeof rawTab === 'string' ? rawTab : null;
  const workspaceTab = activeTab ? (GOOGLE_WORKSPACE_TABS[activeTab] ?? null) : null;

  if (workspaceTab) {
    return (
      <GoogleWorkspacePanel
        service={workspaceTab.service}
        actions={workspaceTab.actions}
        embedUrl={workspaceTab.embedUrl}
      />
    );
  }

  const { dept, today } = await getDepartmentContext({ department });
  if (department === 'plant-inventory') {
    return <PlantInventoryWorkspaceClient mode="history-of-used" today={today} />;
  }

  const initialTools = EXTERNAL_TOOLS.map((tool) => ({
    ...tool,
    status: 'unknown' as const,
  }));

  return <ToolsPageClient departmentName={dept.name} initialTools={initialTools} />;
}
