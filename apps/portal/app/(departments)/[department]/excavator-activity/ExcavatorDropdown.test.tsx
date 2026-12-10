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

import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { ReactNode } from 'react';
import { ExcavatorDropdown } from './ExcavatorDropdown';

jest.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => <>{children}</>,
  useReducedMotion: () => false,
  m: {
    ul: ({
      children,
      variants: _variants,
      initial: _initial,
      animate: _animate,
      exit: _exit,
      transition: _transition,
      ...rest
    }: Record<string, unknown> & { children?: ReactNode }) => <ul {...rest}>{children}</ul>,
  },
}));

describe('ExcavatorDropdown', () => {
  const options = [
    { value: '', label: 'Select block / area...' },
    { value: 'blk-1', label: 'Brakfontein Pit Bench A (BLK-BRAK-A)' },
    {
      value: 'blk-2',
      label: 'Extension Pit Very Long Bench Name That Should Truncate (BLK-EXT-B)',
    },
  ];

  it('displays placeholder or selected value, opens on click, and selects an option', () => {
    const onChange = jest.fn();
    render(
      <ExcavatorDropdown
        ariaLabel="Select Block"
        value=""
        options={options}
        placeholder="Select block / area..."
        onChange={onChange}
      />
    );

    const trigger = screen.getByRole('combobox', { name: 'Select Block' });
    expect(trigger).toHaveTextContent('Select block / area...');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const listbox = screen.getByRole('listbox', { name: 'Select Block' });
    expect(listbox).toBeInTheDocument();

    const opt = screen.getByRole('option', { name: /Brakfontein Pit Bench A/i });
    fireEvent.mouseDown(opt);

    expect(onChange).toHaveBeenCalledWith('blk-1');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('supports full keyboard navigation (ArrowDown, ArrowUp, Home, End, Enter, Escape, Tab)', () => {
    const onChange = jest.fn();
    render(
      <ExcavatorDropdown
        ariaLabel="Select Block"
        value="blk-1"
        options={options}
        onChange={onChange}
      />
    );

    const trigger = screen.getByRole('combobox', { name: 'Select Block' });
    trigger.focus();

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-activedescendant', expect.stringContaining('-option-1'));

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger).toHaveAttribute('aria-activedescendant', expect.stringContaining('-option-2'));

    fireEvent.keyDown(trigger, { key: 'Home' });
    expect(trigger).toHaveAttribute('aria-activedescendant', expect.stringContaining('-option-0'));

    fireEvent.keyDown(trigger, { key: 'End' });
    expect(trigger).toHaveAttribute('aria-activedescendant', expect.stringContaining('-option-2'));

    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    expect(trigger).toHaveAttribute('aria-activedescendant', expect.stringContaining('-option-1'));

    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith('blk-2');

    fireEvent.keyDown(trigger, { key: ' ' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'Tab' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('closes when clicking outside and handles empty options', () => {
    const onChange = jest.fn();
    render(
      <div>
        <button type="button">Outside</button>
        <ExcavatorDropdown
          ariaLabel="Empty Select"
          value=""
          options={[]}
          emptyLabel="Nothing here"
          onChange={onChange}
        />
      </div>
    );

    const trigger = screen.getByRole('combobox', { name: 'Empty Select' });
    fireEvent.click(trigger);
    expect(screen.getByText('Nothing here')).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
