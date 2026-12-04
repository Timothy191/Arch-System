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

/**
 * Hub feature exports for the Portal app.
 *
 * Re-exports from @repo/hub/ui provide Hub-specific UI components:
 * - DepartmentCard, HeroRotator, AlertTicker, DepartmentReviews
 * - ProductionTrend, Sparkline, ToolBanner, HeroBackground
 *
 * CoreOperationalModules is the portal-specific interactive component
 * that composes these UI components with business logic hooks.
 *
 * This re-export pattern allows using @/features/hub as a single import
 * point while maintaining clear separation between library and app code.
 */
export * from '@repo/hub/ui';
export { CoreOperationalModules } from './components/CoreOperationalModules';
