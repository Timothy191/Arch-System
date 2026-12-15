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

import { act, fireEvent, render, screen } from '@testing-library/react';
import { INTRO_VIDEO_STORAGE_KEY, IntroVideoOverlay } from '../IntroVideoOverlay';

describe('IntroVideoOverlay', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    jest.useFakeTimers();
    window.sessionStorage.clear();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
  });

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: originalMatchMedia,
    });
  });

  it('renders the intro video overlay when not yet seen in the current session', () => {
    render(<IntroVideoOverlay />);

    const overlay = screen.getByTestId('intro-video-overlay');
    const video = screen.getByTestId('intro-video-player') as HTMLVideoElement;
    const skipBtn = screen.getByTestId('intro-video-skip');

    expect(overlay).toBeInTheDocument();
    expect(video).toHaveAttribute('src', '/video/intro.mp4');
    expect(video.muted).toBe(true);
    expect(skipBtn).toBeInTheDocument();
    expect(screen.queryByTestId('intro-video-mute-toggle')).not.toBeInTheDocument();
  });

  it('fades out and unmounts after video ends, persisting sessionStorage', () => {
    render(<IntroVideoOverlay />);

    const video = screen.getByTestId('intro-video-player');
    fireEvent.ended(video);

    expect(window.sessionStorage.getItem(INTRO_VIDEO_STORAGE_KEY)).toBe('1');
    expect(screen.getByTestId('intro-video-overlay').className).toContain('pointer-events-none');

    act(() => {
      jest.advanceTimersByTime(350);
    });

    expect(screen.queryByTestId('intro-video-overlay')).not.toBeInTheDocument();
  });

  it('dismisses when Skip Intro is clicked', () => {
    render(<IntroVideoOverlay />);

    fireEvent.click(screen.getByTestId('intro-video-skip'));

    expect(window.sessionStorage.getItem(INTRO_VIDEO_STORAGE_KEY)).toBe('1');

    act(() => {
      jest.advanceTimersByTime(350);
    });

    expect(screen.queryByTestId('intro-video-overlay')).not.toBeInTheDocument();
  });

  it('dismisses when Escape is pressed', () => {
    render(<IntroVideoOverlay />);

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(window.sessionStorage.getItem(INTRO_VIDEO_STORAGE_KEY)).toBe('1');

    act(() => {
      jest.advanceTimersByTime(350);
    });

    expect(screen.queryByTestId('intro-video-overlay')).not.toBeInTheDocument();
  });

  it('toggles mute and unmute on the video element when audio is available', () => {
    render(<IntroVideoOverlay hasAudio />);

    const video = screen.getByTestId('intro-video-player') as HTMLVideoElement;
    const muteBtn = screen.getByTestId('intro-video-mute-toggle');

    expect(video.muted).toBe(true);
    expect(muteBtn).toHaveAttribute('aria-label', 'Unmute intro video');

    fireEvent.click(muteBtn);
    expect(video.muted).toBe(false);
    expect(muteBtn).toHaveAttribute('aria-label', 'Mute intro video');

    fireEvent.click(muteBtn);
    expect(video.muted).toBe(true);
  });

  it('falls back through secondary sources on error and dismisses if all sources fail', () => {
    render(<IntroVideoOverlay src="/video/custom-intro.mp4" />);

    const video = screen.getByTestId('intro-video-player');
    expect(video).toHaveAttribute('src', '/video/custom-intro.mp4');

    fireEvent.error(video);
    expect(video).toHaveAttribute('src', '/video/intro.mp4');

    fireEvent.error(video);
    expect(video).toHaveAttribute('src', '/background/global-background.mp4');

    fireEvent.error(video);
    expect(window.sessionStorage.getItem(INTRO_VIDEO_STORAGE_KEY)).toBe('1');

    act(() => {
      jest.advanceTimersByTime(350);
    });
    expect(screen.queryByTestId('intro-video-overlay')).not.toBeInTheDocument();
  });

  it('auto-dismisses after maxDurationMs if playback stalls', () => {
    render(<IntroVideoOverlay maxDurationMs={5000} />);

    expect(screen.getByTestId('intro-video-overlay')).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(5000);
    });

    expect(window.sessionStorage.getItem(INTRO_VIDEO_STORAGE_KEY)).toBe('1');
    expect(screen.getByTestId('intro-video-overlay').className).toContain('pointer-events-none');

    act(() => {
      jest.advanceTimersByTime(350);
    });

    expect(screen.queryByTestId('intro-video-overlay')).not.toBeInTheDocument();
  });

  it('does not render when already seen in sessionStorage', () => {
    window.sessionStorage.setItem(INTRO_VIDEO_STORAGE_KEY, '1');

    render(<IntroVideoOverlay />);

    expect(screen.queryByTestId('intro-video-overlay')).not.toBeInTheDocument();
  });

  it('bypasses intro video when prefers-reduced-motion is enabled', () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });

    render(<IntroVideoOverlay />);

    expect(screen.queryByTestId('intro-video-overlay')).not.toBeInTheDocument();
  });

  it('dismisses and marks sessionStorage when autoplay is rejected', async () => {
    const originalPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = jest
      .fn()
      .mockRejectedValue(new DOMException('NotAllowedError', 'NotAllowedError'));

    try {
      render(<IntroVideoOverlay />);

      await act(async () => {
        await Promise.resolve();
      });

      expect(window.sessionStorage.getItem(INTRO_VIDEO_STORAGE_KEY)).toBe('1');
      expect(screen.getByTestId('intro-video-overlay').className).toContain('pointer-events-none');

      act(() => {
        jest.advanceTimersByTime(350);
      });
      expect(screen.queryByTestId('intro-video-overlay')).not.toBeInTheDocument();
    } finally {
      HTMLMediaElement.prototype.play = originalPlay;
    }
  });

  it('sets data-intro-video-active while playing and clears it when dismissed', () => {
    render(<IntroVideoOverlay />);

    expect(document.documentElement.getAttribute('data-intro-video-active')).toBe('true');

    fireEvent.click(screen.getByTestId('intro-video-skip'));

    expect(document.documentElement.getAttribute('data-intro-video-active')).toBeNull();
  });
});
