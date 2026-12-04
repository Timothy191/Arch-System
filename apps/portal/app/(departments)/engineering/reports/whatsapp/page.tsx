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

import { connection } from 'next/server';
import { EngineeringWhatsappReportClient } from '../EngineeringWhatsappReportClient';
import { loadEngineeringReportsPayload } from '../load-engineering-reports';

interface EngineeringWhatsappReportPageProps {
  readonly searchParams: Promise<{ range?: string }>;
}

export default async function EngineeringWhatsappReportPage({
  searchParams,
}: EngineeringWhatsappReportPageProps) {
  await connection();
  const { range: rawRange } = await searchParams;
  const payload = await loadEngineeringReportsPayload({
    rawRange,
    initialTab: 'whatsapp-report',
  });

  return <EngineeringWhatsappReportClient payload={payload} />;
}
