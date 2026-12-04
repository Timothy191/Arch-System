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

import type React from 'react';

export interface PluginMetadata {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  enabled: boolean;
}

export interface PluginEngine {
  /**
   * Run custom computations or statistical algorithms.
   * Can be invoked dynamically by the host application.
   */
  execute?: (_params?: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

export interface PluginHooks {
  /**
   * Lifecycle trigger executing when a daily log is created/synced.
   */
  onLogCreated?: (_log: unknown) => Promise<void> | void;

  /**
   * Lifecycle trigger executing when a machinery breakdown is reported.
   */
  onBreakdownAdded?: (_breakdown: unknown) => Promise<void> | void;
}

export interface PluginWidget {
  /**
   * Unique name of the visual widget card.
   */
  id: string;

  /**
   * Preferred grid span styling for dashboard placements (e.g. 'col-span-1', 'col-span-2').
   */
  gridSpan?: string;

  /**
   * React component reference representing the custom UI card.
   */
  component: React.ComponentType<{ departmentId: string }>;
}

export interface PluginWorkflow {
  /**
   * Whether this plugin can be used in visual workflow builder.
   */
  canBuildWorkflow: boolean;

  /**
   * Default node configuration for the workflow builder.
   */
  defaultNode?: {
    type: string;
    data: Record<string, unknown>;
  };
}

export interface ArchPlugin {
  metadata: PluginMetadata;
  engine?: PluginEngine;
  hooks?: PluginHooks;
  widgets?: PluginWidget[];
  workflow?: PluginWorkflow;
}
