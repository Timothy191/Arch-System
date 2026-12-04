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
 * Centralized event manager for Arch System custom events.
 * Provides type-safe event dispatching and reduces direct window.dispatchEvent calls.
 */

interface ActiveModuleChangeEvent {
  name: string;
  title: string;
}

interface SystemNotificationEvent {
  id: string;
  title: string;
  message: string;
  unread: boolean;
}

const ARCH_EVENTS = {
  ACTIVE_MODULE_CHANGE: 'arch:active-module-change',
  SYSTEM_NOTIFICATION: 'arch-system-notification',
} as const;

/**
 * Dispatches the active module change event.
 * Used when users navigate between departments or change filter views.
 */
export function dispatchActiveModuleChange(detail: ActiveModuleChangeEvent): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(ARCH_EVENTS.ACTIVE_MODULE_CHANGE, { detail }));
}

/**
 * Dispatches a system notification event.
 * Used for employee clearance notices and other system-wide alerts.
 */
export function dispatchSystemNotification(detail: SystemNotificationEvent): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(ARCH_EVENTS.SYSTEM_NOTIFICATION, { detail }));
}
