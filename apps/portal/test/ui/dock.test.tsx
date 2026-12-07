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

import { Dock, DockIcon } from '@repo/ui/dock';
import { fireEvent, render, screen } from '@testing-library/react';
import * as framerMotion from 'framer-motion';

describe('Dock magnification', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('updates mouseX on mouseMove, resets to Infinity on mouseLeave, and forwards caller handlers', () => {
    const setSpy = jest.fn();
    const realUseMotionValue = framerMotion.useMotionValue;
    jest.spyOn(framerMotion, 'useMotionValue').mockImplementation((initial: number) => {
      const mv = realUseMotionValue(initial);
      const originalSet = mv.set.bind(mv);
      mv.set = (val: number) => {
        setSpy(val);
        originalSet(val);
      };
      return mv;
    });

    const callerMove = jest.fn();
    const callerLeave = jest.fn();

    render(
      <Dock data-testid="dock" onMouseMove={callerMove} onMouseLeave={callerLeave}>
        <DockIcon data-testid="dock-icon">A</DockIcon>
      </Dock>
    );

    const dock = screen.getByTestId('dock');
    const moveEvent = new MouseEvent('mousemove', { bubbles: true });
    Object.defineProperty(moveEvent, 'pageX', { value: 180 });
    fireEvent(dock, moveEvent);

    expect(setSpy).toHaveBeenCalledWith(180);
    expect(callerMove).toHaveBeenCalledTimes(1);

    fireEvent.mouseLeave(dock);
    expect(setSpy).toHaveBeenCalledWith(Infinity);
    expect(callerLeave).toHaveBeenCalledTimes(1);
  });

  it('does not update mouseX on mouseMove when disableMagnification is true', () => {
    const setSpy = jest.fn();
    const realUseMotionValue = framerMotion.useMotionValue;
    jest.spyOn(framerMotion, 'useMotionValue').mockImplementation((initial: number) => {
      const mv = realUseMotionValue(initial);
      const originalSet = mv.set.bind(mv);
      mv.set = (val: number) => {
        setSpy(val);
        originalSet(val);
      };
      return mv;
    });

    render(
      <Dock data-testid="dock-disabled" disableMagnification>
        <DockIcon>A</DockIcon>
      </Dock>
    );

    const dock = screen.getByTestId('dock-disabled');
    const moveEvent = new MouseEvent('mousemove', { bubbles: true });
    Object.defineProperty(moveEvent, 'pageX', { value: 220 });
    fireEvent(dock, moveEvent);

    expect(setSpy).not.toHaveBeenCalled();
  });
});
