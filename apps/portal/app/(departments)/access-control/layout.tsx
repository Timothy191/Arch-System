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

import { DEPARTMENTS, getDepartmentTabs } from '@repo/departments/data-access';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { DepartmentLayout } from '@repo/ui/DepartmentLayout';
import { notFound, redirect } from 'next/navigation';
import { ActiveDepartmentSetter } from '@/components/nav/ActiveDepartmentSetter';
import { getDeptId } from '@/lib/dept-registry';
import { hasAccessControlDepartmentPermission } from './actions/shared';

export default async function AccessControlLayout({ children }: { children: React.ReactNode }) {
  const dept = DEPARTMENTS.find((d) => d.name === 'access-control');
  if (!dept) notFound();

  const supabase = await createServerSupabaseClient();
  const [principal, accessControlDeptId] = await Promise.all([
    getAuthenticatedEmployee(supabase),
    getDeptId('access-control'),
  ]);

  if (!principal?.user) {
    redirect('/login');
  }
  if (
    !principal.employee ||
    !hasAccessControlDepartmentPermission(principal.employee, accessControlDeptId)
  ) {
    redirect('/hub');
  }

  const tabs = getDepartmentTabs('access-control');

  return (
    <>
      <ActiveDepartmentSetter department="access-control" />
      <DepartmentLayout department={dept} tabs={tabs}>
        {children}
      </DepartmentLayout>
    </>
  );
}
