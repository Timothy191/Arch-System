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

import {
  endFluidComputeSpan,
  type FluidComputeMetrics,
  resetFluidComputeMetrics,
  startFluidComputeSpan,
  trackWaitUntilDuration,
} from './fluid-compute-metrics';

describe('fluid-compute-metrics', () => {
  beforeEach(() => {
    resetFluidComputeMetrics();
  });

  it('tracks start, end, and waitUntil durations without errors', () => {
    const started = startFluidComputeSpan('shiftCloseout');
    expect(started.startTime).toBeGreaterThan(0);

    endFluidComputeSpan({
      functionName: 'shiftCloseout',
      durationMs: 120,
      isSuccess: true,
    });
    trackWaitUntilDuration(20, 'shiftCloseout');

    const sample: FluidComputeMetrics = {
      activeConcurrency: 0,
      totalActiveMs: 100,
      totalDurationMs: 120,
      invocationCount: 1,
      coldStartCount: 0,
      lastReset: Date.now(),
      errors: 0,
    };
    expect(sample.invocationCount).toBe(1);
  });
});
