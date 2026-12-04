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

import { createServerSupabaseClient } from '@repo/supabase/server';
import dynamic from 'next/dynamic';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { resolveRolesAccess } from '~/features/admin/lib/admin-auth';

const AIMetricsDashboard = dynamic(
  () => import('@/components/AIMetricsDashboard').then((m) => m.default),
  {
    loading: () => (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
          ))}
        </div>
      </div>
    ),
  }
);

export default async function AIMetricsPage() {
  await connection();
  const access = await resolveRolesAccess(['admin'], createServerSupabaseClient);
  if (access.status === 'unauthenticated') redirect('/login');
  if (access.status === 'forbidden') redirect('/');

  return (
    <div className="mx-auto w-full max-w-7xl p-4 lg:p-6">
      <ErrorBoundary context="AI Metrics Dashboard">
        <Suspense
          fallback={
            <div className="fixed inset-0 flex items-center justify-center bg-transparent">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--accent-blue)]/20 border-t-[var(--accent-blue)]" />
            </div>
          }
        >
          <AIMetricsDashboard />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
