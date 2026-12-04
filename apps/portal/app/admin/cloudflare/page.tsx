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
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { CloudflareInfrastructureConsole } from '@/components/cloudflare/CloudflareInfrastructureConsole';
import { resolveRolesAccess } from '~/features/admin/lib/admin-auth';

export default async function AdminCloudflarePage() {
  await connection();
  const access = await resolveRolesAccess(['admin'], createServerSupabaseClient);
  if (access.status === 'unauthenticated') redirect('/login');
  if (access.status === 'forbidden') redirect('/');

  return <CloudflareInfrastructureConsole />;
}
