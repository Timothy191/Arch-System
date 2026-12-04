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

export type LimitFunction = <T>(taskFn: () => Promise<T>) => Promise<T>;

/**
 * Lightweight, zero-dependency async concurrency limiter.
 * Limits simultaneous in-flight promise execution to a fixed concurrency window.
 */
export function createConcurrencyLimiter(concurrency: number): LimitFunction {
  let activeCount = 0;
  const waitQueue: Array<() => void> = [];

  const processNext = () => {
    activeCount -= 1;
    if (waitQueue.length > 0) {
      const nextResolver = waitQueue.shift();
      if (nextResolver) nextResolver();
    }
  };

  return async <T>(taskFn: () => Promise<T>): Promise<T> => {
    if (activeCount >= concurrency) {
      await new Promise<void>((resolve) => waitQueue.push(resolve));
    }
    activeCount += 1;
    try {
      return await taskFn();
    } finally {
      processNext();
    }
  };
}
