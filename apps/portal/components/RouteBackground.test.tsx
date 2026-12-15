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
import { RouteBackground } from './RouteBackground';

describe('RouteBackground', () => {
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

  it('renders unified fixed background container, video, and contrast veil', () => {
    render(<RouteBackground />);

    const container = screen.getByTestId('global-route-background');
    expect(container).toHaveAttribute('aria-hidden', 'true');
    expect(container).toHaveClass(
      'route-bg-video-container',
      'pointer-events-none',
      'fixed',
      'inset-0',
      'z-route-bg'
    );

    const video = container.querySelector('#route-bg-light-video') as HTMLVideoElement;
    expect(video).toBeInTheDocument();
    expect(video).toHaveAttribute('src', '/background/global-background.mp4');
    expect(video).toHaveAttribute('preload', 'metadata');
    expect(video.muted).toBe(true);
    expect(video.playsInline).toBe(true);
    expect(playMock).toHaveBeenCalled();

    expect(screen.getByTestId('route-bg-contrast-veil')).toBeInTheDocument();
  });

  it('pauses when tab is hidden and resumes when visible', () => {
    render(<RouteBackground />);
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

  it('pauses playback when prefers-reduced-motion is enabled', () => {
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }));

    render(<RouteBackground />);
    expect(pauseMock).toHaveBeenCalled();
    expect(playMock).not.toHaveBeenCalled();
  });

  it('unmounts video gracefully on error while preserving fallback container and veil', () => {
    render(<RouteBackground />);
    const container = screen.getByTestId('global-route-background');
    const video = container.querySelector('#route-bg-light-video') as HTMLVideoElement;

    fireEvent.error(video);

    expect(container.querySelector('#route-bg-light-video')).toBeNull();
    expect(screen.getByTestId('route-bg-contrast-veil')).toBeInTheDocument();
  });

  it('pauses while intro video is active and resumes when intro video finishes', () => {
    setIntroVideoActive(true);
    try {
      render(<RouteBackground />);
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
