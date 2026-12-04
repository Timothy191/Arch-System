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

import { inngest } from '@repo/utils/inngest';
import { serve } from 'inngest/next';
import { dailyPdfReportGenerationFn } from '@/lib/jobs/daily-pdf-report-generation';
import { generateEmbeddingFn } from '@/lib/jobs/embedding-generation';
import { machineBreakdownNotificationFn } from '@/lib/jobs/machine-breakdown-notification';
import { memoryPersistFn } from '@/lib/jobs/memory-persist';
import { orphanedRecordDetectionFn } from '@/lib/jobs/orphaned-record-detection';
import { outboxDrainFn } from '@/lib/jobs/outbox-drain';
import { generateReportFn } from '@/lib/jobs/report-generation';
import { shiftCloseoutReportFn } from '@/lib/jobs/shift-closeout-report';
import { shiftCompletenessCheckFn } from '@/lib/jobs/shift-completeness-check';
import { shiftRolloverNotificationFn } from '@/lib/jobs/shift-rollover-notification';
import { syncPlaybackFn } from '@/lib/jobs/sync-playback';
import { shiftIntegrityReportFn } from '@/lib/reports/shift-integrity';

export const maxDuration = 60;

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    syncPlaybackFn,
    outboxDrainFn,
    generateReportFn,
    generateEmbeddingFn,
    memoryPersistFn,
    shiftCompletenessCheckFn,
    orphanedRecordDetectionFn,
    shiftIntegrityReportFn,
    shiftCloseoutReportFn,
    shiftRolloverNotificationFn,
    dailyPdfReportGenerationFn,
    machineBreakdownNotificationFn,
  ],
});
