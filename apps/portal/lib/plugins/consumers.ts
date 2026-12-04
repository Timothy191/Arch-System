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

import { logError } from '@/lib/errors/error-logger';
import { type PluginHooks, type PluginWidget } from './types';

/**
 * Failure-isolated entry points into the plugin orchestrator.
 *
 * Domain write paths (daily logs, breakdowns) call these fire-and-forget:
 * a crashing or slow plugin must never fail the underlying operation, so
 * every call is swallowed into structured error logging.
 */

type HookName = keyof PluginHooks;

export async function triggerPluginHook(hookName: HookName, payload: unknown): Promise<void> {
  try {
    const { pluginOrchestrator } = await import('./orchestrator');
    await pluginOrchestrator.triggerHook(hookName, payload);
  } catch (error) {
    logError(error, { context: 'plugin_hook_dispatch', hookName });
  }
}

export async function getPluginWidgets(): Promise<PluginWidget[]> {
  try {
    const { pluginOrchestrator } = await import('./orchestrator');
    return await pluginOrchestrator.getActiveWidgets();
  } catch (error) {
    logError(error, { context: 'plugin_widgets_fetch' });
    return [];
  }
}
