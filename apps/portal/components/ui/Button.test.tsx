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

import { Button, ButtonLink, CustomButton } from '@repo/ui/components/ui/button';
import { render, screen } from '@testing-library/react';

describe('Geist Button Primitive', () => {
  it('renders with default variant and medium size', () => {
    render(<Button>Upload</Button>);
    const btn = screen.getByRole('button', { name: 'Upload' });
    expect(btn).toBeInTheDocument();
    expect(btn).toHaveClass('h-9', 'bg-primary');
  });

  it('renders different sizes (tiny, small, medium, large)', () => {
    const { rerender } = render(<Button size="tiny">Tiny</Button>);
    expect(screen.getByRole('button')).toHaveClass('h-6');

    rerender(<Button size="small">Small</Button>);
    expect(screen.getByRole('button')).toHaveClass('h-8');

    rerender(<Button size="medium">Medium</Button>);
    expect(screen.getByRole('button')).toHaveClass('h-9');

    rerender(<Button size="large">Large</Button>);
    expect(screen.getByRole('button')).toHaveClass('h-10');
  });

  it('renders Geist variants (secondary, ghost, destructive, outline)', () => {
    const { rerender } = render(<Button variant="secondary">Secondary</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-secondary');

    rerender(<Button variant="ghost">Tertiary</Button>);
    expect(screen.getByRole('button')).toHaveClass('hover:bg-accent');

    rerender(<Button variant="destructive">Error</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-destructive');

    rerender(<Button variant="outline">Outline</Button>);
    expect(screen.getByRole('button')).toHaveClass('border');
  });

  it('renders shapes (square, circle, rounded with shadow)', () => {
    const { rerender } = render(
      <Button shape="square" aria-label="Square Button" svgOnly>
        <span>■</span>
      </Button>
    );
    expect(screen.getByRole('button')).toHaveClass('aspect-square');

    rerender(
      <Button shape="circle" aria-label="Circle Button" svgOnly>
        <span>●</span>
      </Button>
    );
    expect(screen.getByRole('button')).toHaveClass('rounded-full', 'aspect-square');

    rerender(
      <Button shape="rounded" shadow variant="secondary">
        Rounded
      </Button>
    );
    expect(screen.getByRole('button')).toHaveClass('rounded-full', 'shadow-lg');
  });

  it('renders prefix and suffix elements with aria-hidden', () => {
    render(
      <Button
        prefix={<span data-testid="prefix-icon">&lt;</span>}
        suffix={<span data-testid="suffix-icon">&gt;</span>}
      >
        Upload
      </Button>
    );

    const prefix = screen.getByTestId('prefix-icon');
    const suffix = screen.getByTestId('suffix-icon');
    expect(prefix).toBeInTheDocument();
    expect(suffix).toBeInTheDocument();
    expect(prefix.closest("[aria-hidden='true']")).toBeInTheDocument();
    expect(suffix.closest("[aria-hidden='true']")).toBeInTheDocument();
  });

  it('renders loading state with spinner and aria-busy', () => {
    render(<Button loading>Upload</Button>);
    const btn = screen.getByRole('button');
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toBeDisabled();
    expect(btn.querySelector('.animate-spin')).toBeInTheDocument();
  });

  it('renders ButtonLink as an anchor element', () => {
    render(
      <ButtonLink href="/pricing" variant="default" size="small">
        Upgrade to Pro
      </ButtonLink>
    );

    const link = screen.getByRole('link', { name: 'Upgrade to Pro' });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute('href', '/pricing');
    expect(link).toHaveClass('h-8');
  });

  it('renders CustomButton with custom state overrides', () => {
    render(
      <CustomButton
        width={160}
        normal={{
          foreground: '#fff',
          background: '#006fee',
          border: '#006fee',
        }}
      >
        Upgrade
      </CustomButton>
    );

    const btn = screen.getByRole('button', { name: 'Upgrade' });
    expect(btn).toHaveStyle({
      width: '160px',
      backgroundColor: '#006fee',
      color: '#fff',
    });
  });
});
