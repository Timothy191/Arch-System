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

import { GlassCard } from '@repo/ui/GlassCard';
import { fireEvent, render, screen } from '@testing-library/react';

describe('GlassCard', () => {
  it('renders with default variant, liquid-glass-light transparency, and children', () => {
    const { container } = render(<GlassCard>Default Content</GlassCard>);
    expect(screen.getByText('Default Content')).toBeInTheDocument();
    expect(container.firstChild).toHaveClass(
      'liquid-glass-light',
      'border-white/20',
      'shadow-window',
      'gold-steel-border',
      'gold-steel-border-slim',
      'liquid-glass-interactive'
    );
  });

  it('strips neutral opaque surface overrides while preserving explicit !bg-white panels', () => {
    const { container, rerender } = render(
      <GlassCard className="border border-black/[0.06] bg-[var(--vibrancy-surface)] p-4">
        Transparent Panel
      </GlassCard>
    );
    expect(container.firstChild).toHaveClass('liquid-glass-light', 'border-white/20', 'p-4');
    expect(container.firstChild).not.toHaveClass(
      'bg-[var(--vibrancy-surface)]',
      'border-black/[0.06]'
    );

    rerender(
      <GlassCard className="!bg-white !bg-none border border-accent-gold/70 p-6">
        Explicit White Panel
      </GlassCard>
    );
    expect(container.firstChild).toHaveClass('!bg-white', '!bg-none');
  });

  it('renders with window variant and title', () => {
    render(
      <GlassCard variant="window" title="Test Window">
        Window Content
      </GlassCard>
    );
    expect(screen.getByText('Test Window')).toBeInTheDocument();
    expect(screen.getByText('Window Content')).toBeInTheDocument();
  });

  it('renders spotlight variant and handles mouse movement', () => {
    const { container } = render(<GlassCard variant="spotlight">Spotlight Content</GlassCard>);
    expect(screen.getByText('Spotlight Content')).toBeInTheDocument();

    const element = container.firstChild;
    expect(element).toBeInTheDocument();

    if (element) {
      fireEvent.mouseMove(element, { clientX: 100, clientY: 100 });
    }
  });

  it('renders glowborder variant with custom animation duration', () => {
    const { container } = render(
      <GlassCard variant="glowborder" animationDuration={10}>
        GlowBorder Content
      </GlassCard>
    );
    expect(screen.getByText('GlowBorder Content')).toBeInTheDocument();
    expect(container.firstChild).toBeInTheDocument();
  });

  it('renders liquid variant with background layer and sheen sweep layer', () => {
    const { container } = render(<GlassCard variant="liquid">Liquid Content</GlassCard>);
    expect(screen.getByText('Liquid Content')).toBeInTheDocument();

    const pane = container.querySelector('.liquid-glass-pane-rounded');
    expect(pane).toBeInTheDocument();

    const sheen = container.querySelector('.liquid-sheen-sweep');
    expect(sheen).toBeInTheDocument();
  });

  it('increments hoverCount and remounts the sheen element on hover', () => {
    const { container } = render(
      <GlassCard variant="liquid" hover>
        Liquid Content
      </GlassCard>
    );

    const card = container.firstChild;
    expect(card).toBeInTheDocument();

    const initialSheen = container.querySelector('.liquid-sheen-sweep');
    expect(initialSheen).toBeInTheDocument();

    if (card) {
      fireEvent.mouseEnter(card);
    }

    const nextSheen = container.querySelector('.liquid-sheen-sweep');
    expect(nextSheen).toBeInTheDocument();
    expect(nextSheen).not.toBe(initialSheen);
  });
});
