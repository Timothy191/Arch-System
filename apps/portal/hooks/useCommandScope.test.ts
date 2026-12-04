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

import { useCommandScope } from '@repo/shared/hooks';
import { act, renderHook } from '@testing-library/react';

describe('useCommandScope hook', () => {
  it('should trigger handler on matching shortcut', () => {
    const handler = jest.fn();

    renderHook(() =>
      useCommandScope({
        shortcuts: [
          {
            shortcut: 'ctrl+k',
            handler,
          },
        ],
      })
    );

    act(() => {
      const event = new KeyboardEvent('keydown', {
        key: 'k',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(event);
    });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('should not trigger if user is typing in an input unless allowed', () => {
    const handler = jest.fn();

    renderHook(() =>
      useCommandScope({
        shortcuts: [
          {
            shortcut: 'escape',
            handler,
            allowInInputs: false,
          },
        ],
      })
    );

    // Mock active element as an input
    const inputEl = document.createElement('input');
    document.body.appendChild(inputEl);
    inputEl.focus();

    act(() => {
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(event);
    });

    expect(handler).not.toHaveBeenCalled();

    document.body.removeChild(inputEl);
  });
});
