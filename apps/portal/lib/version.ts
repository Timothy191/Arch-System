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

import packageJson from '../package.json';
import * as generated from './version.generated';

/**
 * Single Source of Truth for Portal Application Versioning.
 *
 * Values are baked at build time by tools/scripts/version-manager.mjs
 * and fall back to package.json and environment overrides gracefully.
 */
export const APP_VERSION: string =
  process.env.NEXT_PUBLIC_APP_VERSION ||
  process.env.PORTAL_VERSION ||
  generated.APP_VERSION ||
  packageJson.version ||
  '1.6.2';

export const GIT_COMMIT_SHA: string =
  (process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA)?.slice(
    0,
    7
  ) ||
  generated.GIT_COMMIT_SHA ||
  'dev';

export const GIT_COMMIT_FULL: string =
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
  generated.GIT_COMMIT_FULL ||
  'dev';

export const BUILD_TIMESTAMP: string = generated.BUILD_TIMESTAMP || new Date().toISOString();

export const GIT_BRANCH: string = generated.GIT_BRANCH || 'main';

export const RELEASE_NAME: string =
  generated.RELEASE_NAME || `Arch OS v${APP_VERSION} // Industrial Command`;

export const SYSTEM_CODENAME: string = generated.SYSTEM_CODENAME || 'Industrial Telemetry Bus';
