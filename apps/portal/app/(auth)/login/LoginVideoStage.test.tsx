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
import { act, fireEvent, render, screen } from '@testing-library/react';
import { setIntroVideoActive } from '@/lib/media/intro-video-state';
import { LoginVideoStage } from './LoginVideoStage';

describe('LoginVideoStage', () => {
  const originalPlay = HTMLMediaElement.prototype.play;
  const originalPause = HTMLMediaElement.prototype.pause;
  const originalMatchMedia = window.matchMedia;

  let playMock: jest.Mock;
  let pauseMock: jest.Mock;

  beforeEach(() => {
    playMock = jest.fn().mockResolvedValue(undefined);
    pauseMock = jest.fn();
    HTMLMediaElement.prototype.play = playMock;
    HTMLMediaElement.prototype.pause = pauseMock;
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }));
  });

  afterEach(() => {
    HTMLMediaElement.prototype.play = originalPlay;
    HTMLMediaElement.prototype.pause = originalPause;
    window.matchMedia = originalMatchMedia;
  });

  it('renders decorative stage with metadata preload, approved shadow tokens, and valid mp4 sources', () => {
    const { container } = render(<LoginVideoStage />);

    const stage = container.firstElementChild as HTMLElement;
    expect(stage).toHaveAttribute('aria-hidden', 'true');
    expect(container.innerHTML).not.toContain('shadow-sm');
    expect(container.innerHTML).toContain('shadow-2xs');

    const video = screen.getByTestId('login-aside-mining-video') as HTMLVideoElement;
    expect(video).toHaveAttribute('poster', '/images/departments/overview.webp');
    expect(video).toHaveAttribute('preload', 'metadata');
    expect(video.muted).toBe(true);
    expect(video.defaultMuted).toBe(true);
    expect(video.playsInline).toBe(true);
    expect(playMock).toHaveBeenCalled();

    const sources = Array.from(video.querySelectorAll('source')).map((s) => s.getAttribute('src'));
    expect(sources).toEqual([
      '/images/departments/drilling.mp4',
      '/images/departments/production.mp4',
      '/images/departments/overview.mp4',
      '/background/global-background.mp4',
    ]);
  });

  it('pauses playback when prefers-reduced-motion is enabled and reacts to live media query changes', () => {
    let changeHandler: (() => void) | undefined;
    let isReduced = true;

    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      get matches() {
        return query === '(prefers-reduced-motion: reduce)' && isReduced;
      },
      media: query,
      addEventListener: jest.fn((_event: string, cb: () => void) => {
        changeHandler = cb;
      }),
      removeEventListener: jest.fn(),
    }));

    render(<LoginVideoStage />);
    expect(pauseMock).toHaveBeenCalled();
    expect(playMock).not.toHaveBeenCalled();

    isReduced = false;
    act(() => {
      changeHandler?.();
    });
    expect(playMock).toHaveBeenCalled();
  });

  it('pauses when tab becomes hidden and resumes when visible', () => {
    render(<LoginVideoStage />);
    playMock.mockClear();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(pauseMock).toHaveBeenCalled();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(playMock).toHaveBeenCalled();
  });

  it('falls back to static poster surface when the final source or video element errors', () => {
    render(<LoginVideoStage />);
    const video = screen.getByTestId('login-aside-mining-video');
    const sources = video.querySelectorAll('source');

    // Non-terminal source error lets browser try next <source>
    fireEvent.error(sources[0]);
    expect(screen.getByTestId('login-aside-mining-video')).toBeInTheDocument();

    // Final <source> error triggers clean fallback to static poster
    fireEvent.error(sources[sources.length - 1]);
    expect(screen.queryByTestId('login-aside-mining-video')).not.toBeInTheDocument();
    expect(screen.getByTestId('login-aside-mining-poster-fallback')).toBeInTheDocument();
  });

  it('pauses while intro video is active and resumes when intro video finishes', () => {
    setIntroVideoActive(true);
    try {
      render(<LoginVideoStage />);
      expect(pauseMock).toHaveBeenCalled();
      expect(playMock).not.toHaveBeenCalled();

      act(() => {
        setIntroVideoActive(false);
      });
      expect(playMock).toHaveBeenCalled();
    } finally {
      setIntroVideoActive(false);
    }
  });
});
