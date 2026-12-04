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
import { revalidateTag } from 'next/cache';

export async function revalidateRSC(tags: string[]) {
  // Always validate the user at the top
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error('Unauthorized');
  }

  for (const tag of tags) {
    try {
      const nextCache = require('next/cache');
      if (typeof nextCache.updateTag === 'function') {
        nextCache.updateTag(tag);
      } else {
        (revalidateTag as (tag: string, profile?: string) => void)(tag, 'max');
      }
    } catch {
      // Outside request context
    }
  }

  try {
    await cacheInvalidateTags(tags);
  } catch {
    // Gracefully handle Redis offline
  }

  return { success: true };
}
