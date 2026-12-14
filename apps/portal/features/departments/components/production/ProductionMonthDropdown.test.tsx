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

import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { formatMonthOptionTitle, ProductionMonthDropdown } from './ProductionMonthDropdown';

const OPTIONS = [
  { value: '2026-12', label: 'December 2026 (Current MTD)', isPastMonth: false },
  { value: '2026-11', label: 'November 2026 (Passed Month)', isPastMonth: true },
  { value: '2026-10', label: 'October 2026', isPastMonth: true },
];

describe('formatMonthOptionTitle', () => {
  it('strips redundant Current MTD and Passed Month suffixes from option labels', () => {
    expect(formatMonthOptionTitle('December 2026 (Current MTD)')).toBe('December 2026');
    expect(formatMonthOptionTitle('November 2026 (Passed Month)')).toBe('November 2026');
    expect(formatMonthOptionTitle('October 2026')).toBe('October 2026');
  });
});

describe('ProductionMonthDropdown', () => {
  it('renders trigger with clean selected month title, status pill, and ARIA attributes', () => {
    render(
      <ProductionMonthDropdown
        options={OPTIONS}
        selectedMonth="2026-12"
        onSelectMonth={jest.fn()}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Select production report month' });
    expect(trigger).toHaveTextContent('December 2026');
    expect(trigger).toHaveTextContent('MTD');
    expect(trigger).not.toHaveTextContent('(Current MTD)');
    expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).not.toHaveAttribute('aria-controls');
    expect(trigger).not.toHaveAttribute('aria-activedescendant');
  });

  it('opens portaled listbox on click, indicates selected option, and calls onSelectMonth on item click', () => {
    const onSelectMonth = jest.fn();
    render(
      <ProductionMonthDropdown
        options={OPTIONS}
        selectedMonth="2026-12"
        onSelectMonth={onSelectMonth}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Select production report month' });
    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls');
    const listbox = screen.getByRole('listbox', { name: 'Production report months' });
    expect(listbox).toBeInTheDocument();
    expect(listbox.parentElement).toBe(document.body);

    const selectedOption = screen.getByRole('option', { name: /December 2026/i });
    expect(selectedOption).toHaveAttribute('aria-selected', 'true');

    const novOption = screen.getByRole('option', { name: /November 2026/i });
    fireEvent.mouseEnter(novOption);
    fireEvent.click(novOption);

    expect(onSelectMonth).toHaveBeenCalledWith('2026-11');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('supports full keyboard navigation (ArrowDown, ArrowUp, Home, End, Space, Enter, Escape, Tab)', () => {
    const onSelectMonth = jest.fn();
    render(
      <ProductionMonthDropdown
        options={OPTIONS}
        selectedMonth="2026-12"
        onSelectMonth={onSelectMonth}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Select production report month' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-activedescendant');

    // Move to second option (2026-11) and confirm with Enter
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Enter' });

    expect(onSelectMonth).toHaveBeenCalledWith('2026-11');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Open with Space, jump to End (2026-10), move up with ArrowUp (2026-11), jump to Home (2026-12)
    fireEvent.keyDown(trigger, { key: ' ' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(trigger, { key: 'End' });
    fireEvent.keyDown(trigger, { key: 'ArrowUp' });
    fireEvent.keyDown(trigger, { key: 'Home' });
    fireEvent.keyDown(trigger, { key: ' ' });
    expect(onSelectMonth).toHaveBeenLastCalledWith('2026-12');

    // Re-open and close with Escape
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    // Re-open and close with Tab
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(trigger, { key: 'Tab' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes on click or pointerdown outside', () => {
    render(
      <div>
        <div data-testid="outside">Outside</div>
        <ProductionMonthDropdown
          options={OPTIONS}
          selectedMonth="2026-12"
          onSelectMonth={jest.fn()}
        />
      </div>
    );

    const trigger = screen.getByRole('button', { name: 'Select production report month' });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.mouseDown(screen.getByTestId('outside'));
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('handles disabled state, empty options, custom ariaLabel, and unknown selectedMonth fallback', () => {
    const onSelectMonth = jest.fn();
    const { rerender } = render(
      <ProductionMonthDropdown
        options={OPTIONS}
        selectedMonth="2025-01"
        onSelectMonth={onSelectMonth}
        disabled
        ariaLabel="Select performance month"
      />
    );

    const trigger = screen.getByRole('button', { name: 'Select performance month' });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveTextContent('2025-01');
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    rerender(
      <ProductionMonthDropdown
        options={[]}
        selectedMonth="2026-12"
        onSelectMonth={onSelectMonth}
        ariaLabel="Select performance month"
      />
    );
    expect(screen.getByRole('button', { name: 'Select performance month' })).toBeDisabled();
  });
});
