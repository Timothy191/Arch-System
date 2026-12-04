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

import { dispatchActiveModuleChange, dispatchSystemNotification } from './event-manager';

describe('event-manager', () => {
  let dispatchEventSpy: jest.SpyInstance;

  beforeEach(() => {
    dispatchEventSpy = jest.spyOn(window, 'dispatchEvent');
  });

  afterEach(() => {
    dispatchEventSpy.mockRestore();
  });

  it('dispatches arch:active-module-change CustomEvent with module detail', () => {
    const detail = { name: 'mining', title: 'Mining Operations' };

    dispatchActiveModuleChange(detail);

    expect(dispatchEventSpy).toHaveBeenCalledTimes(1);
    const dispatchedEvent = dispatchEventSpy.mock.calls[0][0] as CustomEvent;
    expect(dispatchedEvent.type).toBe('arch:active-module-change');
    expect(dispatchedEvent.detail).toEqual(detail);
  });

  it('dispatches arch-system-notification CustomEvent with notification detail', () => {
    const detail = {
      id: 'notif-1',
      title: 'Clearance Updated',
      message: 'Access granted to Control Room',
      unread: true,
    };

    dispatchSystemNotification(detail);

    expect(dispatchEventSpy).toHaveBeenCalledTimes(1);
    const dispatchedEvent = dispatchEventSpy.mock.calls[0][0] as CustomEvent;
    expect(dispatchedEvent.type).toBe('arch-system-notification');
    expect(dispatchedEvent.detail).toEqual(detail);
  });
});
