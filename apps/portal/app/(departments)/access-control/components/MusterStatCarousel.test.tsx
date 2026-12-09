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
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Users } from 'lucide-react';
import { MusterStatCarousel, type MusterStatSlide } from './MusterStatCarousel';

const TONE = { frame: '', icon: '', dot: '', value: '' } as const;

const slides: MusterStatSlide[] = [
  { key: 'personnel', label: 'Personnel', unit: 'employees', value: 12, icon: Users, tone: TONE },
  {
    key: 'contractors',
    label: 'Contractors',
    unit: 'contractors',
    value: 4,
    icon: Users,
    tone: TONE,
  },
  { key: 'visitors', label: 'Visitors', unit: 'visitors', value: 2, icon: Users, tone: TONE },
  { key: 'fleet', label: 'Fleet / Trucks', unit: 'vehicles', value: 9, icon: Users, tone: TONE },
];

function isActive(key: string) {
  return screen.getByTestId(`muster-slide-${key}`).getAttribute('data-active') === 'true';
}

describe('MusterStatCarousel', () => {
  it('exposes carousel semantics and starts on the first stat', () => {
    render(<MusterStatCarousel slides={slides} />);

    const region = screen.getByRole('region', { name: /headcount by category/i });
    expect(region).toHaveAttribute('aria-roledescription', 'carousel');
    expect(isActive('personnel')).toBe(true);
    expect(isActive('contractors')).toBe(false);
    expect(screen.getByLabelText('Show Personnel')).toHaveAttribute('aria-current', 'true');
  });

  it('cycles through stats with next, previous, dots, and arrow keys', () => {
    render(<MusterStatCarousel slides={slides} />);
    const region = screen.getByRole('region', { name: /headcount by category/i });

    fireEvent.click(screen.getByLabelText('Next headcount stat'));
    expect(isActive('contractors')).toBe(true);

    fireEvent.click(screen.getByLabelText('Previous headcount stat'));
    expect(isActive('personnel')).toBe(true);

    fireEvent.click(screen.getByLabelText('Show Fleet / Trucks'));
    expect(isActive('fleet')).toBe(true);

    fireEvent.keyDown(region, { key: 'ArrowRight' });
    expect(isActive('personnel')).toBe(true);

    fireEvent.keyDown(region, { key: 'ArrowLeft' });
    expect(isActive('fleet')).toBe(true);
  });

  it('auto-advances, pauses on demand, and resumes', async () => {
    render(<MusterStatCarousel slides={slides} intervalMs={40} />);

    await waitFor(() => expect(isActive('contractors')).toBe(true), { timeout: 4000 });

    fireEvent.click(screen.getByLabelText('Pause headcount carousel'));
    const pausedOn = slides.findIndex((slide) => isActive(slide.key));
    await new Promise((resolve) => setTimeout(resolve, 160));
    expect(isActive(slides[pausedOn]!.key)).toBe(true);

    fireEvent.click(screen.getByLabelText('Play headcount carousel'));
    await waitFor(() => expect(isActive(slides[(pausedOn + 1) % slides.length]!.key)).toBe(true), {
      timeout: 4000,
    });
  });
});
