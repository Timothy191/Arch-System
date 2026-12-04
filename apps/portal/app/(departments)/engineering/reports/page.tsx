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
import { EngineeringDashboardReportClient } from './EngineeringDashboardReportClient';
import {
  resolveEngineeringReportRange,
  resolveEngineeringReportTab,
} from './engineering-reports-model';
import { loadEngineeringReportsPayload } from './load-engineering-reports';

interface EngineeringReportsPageProps {
  readonly searchParams: Promise<{ tab?: string; range?: string }>;
}

export default async function EngineeringReportsPage({
  searchParams,
}: EngineeringReportsPageProps) {
  await connection();
  const { tab: rawTab, range: rawRange } = await searchParams;
  const resolvedTab = resolveEngineeringReportTab(rawTab);
  const range = resolveEngineeringReportRange(rawRange);

  if (resolvedTab === 'pdf-report') {
    redirect(`/engineering/reports/pdf?range=${range}`);
  }
  if (resolvedTab === 'whatsapp-report') {
    redirect(`/engineering/reports/whatsapp?range=${range}`);
  }

  const payload = await loadEngineeringReportsPayload({
    rawRange,
    initialTab: 'dashboard',
  });

  return <EngineeringDashboardReportClient payload={payload} />;
}
