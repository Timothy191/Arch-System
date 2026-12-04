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

import { Inngest } from 'inngest';

export const inngest = new Inngest({
  id: 'arch-portal',
  eventKey: process.env.INNGEST_EVENT_KEY,
});

export const syncPlaybackEvent = 'sync/playback';
export const generateReportEvent = 'reports/generate';
export const processImportEvent = 'imports/process';
export const aiSummarizeEvent = 'ai/summarize';
export const aiGenerateEmbeddingEvent = 'ai/generate-embedding';
export const aiMemoryPersistEvent = 'ai/memory-persist';
export const shiftRolloverNotificationEvent = 'notifications/shift-rollover';
export const dailyPdfReportEvent = 'reports/daily-pdf';
export const machineBreakdownEvent = 'engineering/breakdown.logged';
export const shiftCloseoutReportEvent = 'reports/shift-closeout';
