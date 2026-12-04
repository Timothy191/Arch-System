/** @jest-environment jsdom */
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

import { act, renderHook } from '@testing-library/react';
import { useMainThreadYield, yieldToMain } from './useMainThreadYield';

describe('Given useMainThreadYield and yieldToMain (INP main-thread yielding)', () => {
  afterEach(() => {
    const globalObj = globalThis as unknown as { scheduler?: unknown };
    delete globalObj.scheduler;
  });

  it('When scheduler.yield is available, Then yieldToMain delegates to scheduler.yield()', async () => {
    const yieldSpy = jest.fn().mockResolvedValue(undefined);
    (globalThis as unknown as { scheduler: { yield: jest.Mock } }).scheduler = {
      yield: yieldSpy,
    };

    await yieldToMain();
    expect(yieldSpy).toHaveBeenCalledTimes(1);
  });

  it('When scheduler.yield is unavailable, Then yieldToMain falls back to macrotask timer and runAfterPaint executes the transition callback', async () => {
    const { result } = renderHook(() => useMainThreadYield());
    const taskSpy = jest.fn();

    await act(async () => {
      await result.current.runAfterPaint(taskSpy);
    });

    expect(taskSpy).toHaveBeenCalledTimes(1);
  });
});
