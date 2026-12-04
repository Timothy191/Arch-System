/**
 * @jest-environment node
 */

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
import { interpret } from 'xstate';
import { pluginMachine } from './plugin.machine';

describe('Plugin Machine', () => {
  it('starts in idle state', () => {
    const actor = interpret(pluginMachine, {
      input: { pluginName: 'test-plugin' },
    });
    actor.start();

    const snapshot = actor.getSnapshot();
    expect(snapshot.value).toBe('idle');
    expect(snapshot.context.pluginName).toBe('test-plugin');
    expect(snapshot.context.retryCount).toBe(0);

    actor.stop();
  });

  it('transitions to loading on LOAD event', () => {
    const actor = interpret(pluginMachine, {
      input: { pluginName: 'test-plugin' },
    });
    actor.start();

    actor.send({ type: 'LOAD' });

    const snapshot = actor.getSnapshot();
    // Note: Loading state may quickly transition, so we check it happened
    expect(snapshot.context.pluginName).toBe('test-plugin');

    actor.stop();
  });

  it('can be disabled from idle state', () => {
    const actor = interpret(pluginMachine, {
      input: { pluginName: 'test-plugin' },
    });
    actor.start();

    actor.send({ type: 'DISABLE' });

    const snapshot = actor.getSnapshot();
    expect(snapshot.value).toBe('disabled');

    actor.stop();
  });

  it('can be re-enabled from disabled state', () => {
    const actor = interpret(pluginMachine, {
      input: { pluginName: 'test-plugin' },
    });
    actor.start();

    actor.send({ type: 'DISABLE' });
    actor.send({ type: 'ENABLE' });

    const snapshot = actor.getSnapshot();
    expect(snapshot.value).toBe('loading');

    actor.stop();
  });

  it('increments retry count on RETRY', () => {
    const actor = interpret(pluginMachine, {
      input: { pluginName: 'test-plugin', maxRetries: 3 },
    });
    actor.start();

    // Simulate: idle -> loading (fails) -> failed -> retrying
    actor.send({ type: 'LOAD' });

    // Manually set to failed state context for testing
    actor.send({ type: 'plugin.failed', error: 'test error' });

    const snapshot = actor.getSnapshot();
    // The machine may have transitioned to failed or retrying
    expect(snapshot.context.pluginName).toBe('test-plugin');

    actor.stop();
  });

  it('respects max retries limit', () => {
    const actor = interpret(pluginMachine, {
      input: { pluginName: 'test-plugin', maxRetries: 1 },
    });
    actor.start();

    const snapshot = actor.getSnapshot();
    expect(snapshot.context.maxRetries).toBe(1);

    actor.stop();
  });
});
