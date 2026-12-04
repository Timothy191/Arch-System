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

import { cacheLife, cacheTag, tagDepartment } from '@/lib/server-cache';
import { ErrorBoundary } from '~/components/ErrorBoundary';
import { PresentationWorkspaceClient } from '~/features/departments/components/presentation/PresentationWorkspaceClient';
import { loadPresentationSnapshot } from '~/features/departments/components/presentation/presentation-data';

export default async function PresentationPage() {
  'use cache';
  cacheLife('minutes');
  cacheTag(tagDepartment('presentation', 'deck'));
  cacheTag('table:departments');
  cacheTag('table:machines');
  cacheTag('table:breakdowns');
  cacheTag('table:tires');

  const snapshot = await loadPresentationSnapshot();

  return (
    <ErrorBoundary context="Department Dashboard: presentation">
      <PresentationWorkspaceClient mode="deck" snapshot={snapshot} />
    </ErrorBoundary>
  );
}
