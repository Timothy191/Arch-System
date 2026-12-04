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

import { connection } from 'next/server';
import { getActivePortalSettings } from '@/features/admin/actions/card-templates';
import { PortalNoticeAndIdleClient } from './PortalNoticeAndIdleClient';

/**
 * Server Component boundary reading global portal settings (Operational Notice Banner,
 * shift window metadata, and session idle warning threshold) for all signed-in routes.
 */
export async function PortalRuntimeSettingsBanner() {
  // Portal settings depend on the signed-in session and are never part of the
  // static prerender shell — await connection() so Next 16 renders this island
  // at request time instead of flagging unstable wall-clock values that are
  // touched anywhere during hydration of the idle-warning client client.
  await connection();
  const settings = await getActivePortalSettings();
  return <PortalNoticeAndIdleClient settings={settings} />;
}
