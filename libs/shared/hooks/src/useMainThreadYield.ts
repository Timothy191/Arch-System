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

import { useCallback, useTransition } from 'react';

interface GlobalScheduler {
  yield?: () => Promise<void>;
}

/**
 * Yields control back to the browser main thread so pending input events and
 * visual frame paints complete before heavy JavaScript work continues.
 * Uses the native Prioritized Task Scheduling API (`scheduler.yield()`) when
 * available, falling back to `setTimeout(..., 0)`.
 */
export async function yieldToMain(): Promise<void> {
  const globalWithScheduler = globalThis as unknown as {
    scheduler?: GlobalScheduler;
  };
  if (typeof globalWithScheduler.scheduler?.yield === 'function') {
    await globalWithScheduler.scheduler.yield();
    return;
  }
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

export interface UseMainThreadYieldReturn {
  isPending: boolean;
  runAfterPaint: (task: () => void) => Promise<void>;
}

/**
 * React 19 INP optimization hook (<200ms target).
 * Yields to the browser main thread so urgent visual feedback paints first,
 * then schedules the non-urgent state update inside `startTransition`.
 */
export function useMainThreadYield(): UseMainThreadYieldReturn {
  const [isPending, startTransition] = useTransition();

  const runAfterPaint = useCallback(async (task: () => void): Promise<void> => {
    await yieldToMain();
    startTransition(() => {
      task();
    });
  }, []);

  return {
    isPending,
    runAfterPaint,
  };
}
