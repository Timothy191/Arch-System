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

import { ADMIN_DEPARTMENT, getDepartmentTabs } from '@repo/departments/data-access';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { DepartmentLayout } from '@repo/ui/DepartmentLayout';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import type React from 'react';
import { ActiveDepartmentSetter } from '@/components/nav/ActiveDepartmentSetter';
import { resolveRolesAccess } from '~/features/admin/lib/admin-auth';

const REMOTE_SUPPORT_PATH_PREFIX = '/admin/support';

async function readSafePathname(): Promise<string> {
  try {
    const headerStore = await headers();
    return headerStore?.get?.('x-arch-pathname') ?? '';
  } catch {
    return '';
  }
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const pathname = await readSafePathname();
  const isSupportRoute =
    pathname === REMOTE_SUPPORT_PATH_PREFIX ||
    pathname.startsWith(`${REMOTE_SUPPORT_PATH_PREFIX}/`);

  const allowedRoles = isSupportRoute ? ['admin', 'supervisor'] : ['admin'];
  const access = await resolveRolesAccess(allowedRoles, createServerSupabaseClient);

  if (access.status === 'unauthenticated') {
    redirect('/login');
  }

  if (access.status === 'forbidden') {
    redirect('/');
  }

  const allAdminTabs = getDepartmentTabs('admin');
  const visibleTabs =
    access.role === 'supervisor'
      ? allAdminTabs.filter((tab) => tab.name === 'support')
      : allAdminTabs;

  return (
    <>
      <ActiveDepartmentSetter department="admin" />
      <DepartmentLayout department={ADMIN_DEPARTMENT} tabs={visibleTabs} defaultPinned>
        {children}
      </DepartmentLayout>
    </>
  );
}
