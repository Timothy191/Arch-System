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

import type { AnyActorRef } from 'xstate';
import type { ArchPlugin } from '../types';

// =============================================================================
// Plugin Machine Types
// =============================================================================

export interface PluginContext {
  pluginName: string;
  plugin?: ArchPlugin;
  error?: string;
  retryCount: number;
  maxRetries: number;
  lastLoadedAt?: number;
}

export type PluginEvent =
  | { type: 'LOAD' }
  | { type: 'RETRY' }
  | { type: 'DISABLE' }
  | { type: 'ENABLE' }
  | { type: 'UNLOAD' }
  | { type: 'plugin.loaded'; plugin: ArchPlugin }
  | { type: 'plugin.failed'; error: string }
  | { type: 'plugin.validated' }
  | { type: 'plugin.invalid'; error: string };

// =============================================================================
// Orchestrator Machine Types
// =============================================================================

export interface OrchestratorContext {
  plugins: Map<string, PluginActor>;
  pluginConfigs: string[];
  isInitialized: boolean;
  healthReport: HealthReport;
}

export interface HealthReport {
  activeCount: number;
  failedCount: number;
  disabledCount: number;
  loadingCount: number;
  activePlugins: string[];
  failedPlugins: Array<{ name: string; error: string; at: string }>;
}

export type OrchestratorEvent =
  | { type: 'INITIALIZE' }
  | { type: 'LOAD_PLUGINS' }
  | { type: 'RETRY_PLUGIN'; pluginName: string }
  | { type: 'DISABLE_PLUGIN'; pluginName: string }
  | { type: 'ENABLE_PLUGIN'; pluginName: string }
  | { type: 'UNLOAD_ALL' }
  | { type: 'HEALTH_CHECK' }
  | { type: 'plugin.spawned'; name: string; ref: PluginActor }
  | { type: 'plugin.stateChanged'; name: string; state: string }
  | { type: 'system.error'; error: string };

export function isRetryableError(error: string): boolean {
  const retryablePatterns = [
    'network',
    'timeout',
    'ECONNREFUSED',
    'ENOTFOUND',
    'rate limit',
    'temporarily unavailable',
  ];
  return retryablePatterns.some((pattern) => error.toLowerCase().includes(pattern));
}

export type PluginActor = AnyActorRef;
