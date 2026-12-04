'use server';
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

import { cacheInvalidateTags } from '@repo/redis';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';

const inputSchema = z.object({
  departmentId: z.uuid(),
  wroteDozerRolls: z.boolean().optional(),
  wroteDelayEntries: z.boolean().optional(),
});

/** Best-effort cache clear after a client-side machine_operations or delay_entries write. */
export async function invalidateShiftSheetCache(input: {
  departmentId: string;
  wroteDozerRolls?: boolean;
  wroteDelayEntries?: boolean;
}): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return;

  const tags = ['table:machine_operations', `dept:${parsed.data.departmentId}`];
  if (parsed.data.wroteDozerRolls) tags.push('table:dozer_rolls');
  if (parsed.data.wroteDelayEntries) tags.push('table:delay_entries');

  await cacheInvalidateTags(tags);
  revalidatePath('/');
}
