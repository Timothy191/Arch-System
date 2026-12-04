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

import { createServerSupabaseClient, getUserSafely } from '@repo/supabase/server';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { BottomNav } from '@/components/nav/BottomNav';
import { getAccessibleDepartmentNames } from '@/lib/hub-departments';

async function HubBottomNav() {
  await connection();
  const supabase = await createServerSupabaseClient();
  const user = await getUserSafely(supabase);

  if (!user?.id) {
    redirect('/login');
  }

  const accessibleDepartments = await getAccessibleDepartmentNames(user.id);
  return <BottomNav accessibleDepartments={accessibleDepartments} />;
}

export default function HubLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[calc(100vh-28px)] text-[var(--text-heading)]">
      <div className="relative z-10">
        {/* Full-width responsive Hub Content Container */}
        <div className="w-full px-3 pt-3 pb-20 sm:px-5 md:pb-10 lg:px-6">{children}</div>

        {/* Mobile bottom navigation (hidden on md+) */}
        <Suspense fallback={null}>
          <HubBottomNav />
        </Suspense>
      </div>
    </div>
  );
}
