'use client';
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

import { cn } from '@repo/ui/lib/utils';
import { Suspense, useEffect, useRef, useState } from 'react';
import { INTRO_VIDEO_STATE_EVENT, isIntroVideoActive } from '@/lib/media/intro-video-state';

const BACKGROUND_VIDEO_SRC = '/background/global-background.mp4';

export interface RouteBackgroundProps {
  readonly className?: string;
  readonly veilClassName?: string;
}

/**
 * RouteBackgroundInner
 * Renders the single unified ambient background across Hub, Engineering, and all department pages.
 * Respects `prefers-reduced-motion`, pauses when hidden, and degrades gracefully to `--canvas-gradient`.
 */
function RouteBackgroundInner({ className, veilClassName }: RouteBackgroundProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || videoFailed) {
      return;
    }

    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    // Imperatively set defaultMuted + muted + playsInline before play() for browser autoplay policies
    videoEl.defaultMuted = true;
    videoEl.muted = true;
    videoEl.playsInline = true;

    const syncPlayback = () => {
      if (mediaQuery?.matches || document.visibilityState === 'hidden' || isIntroVideoActive()) {
        videoEl.pause();
        return;
      }
      videoEl.play().catch(() => {});
    };

    syncPlayback();

    document.addEventListener('visibilitychange', syncPlayback);
    window.addEventListener(INTRO_VIDEO_STATE_EVENT, syncPlayback);
    mediaQuery?.addEventListener('change', syncPlayback);
    return () => {
      document.removeEventListener('visibilitychange', syncPlayback);
      window.removeEventListener(INTRO_VIDEO_STATE_EVENT, syncPlayback);
      mediaQuery?.removeEventListener('change', syncPlayback);
    };
  }, [videoFailed]);

  return (
    <div
      data-testid="global-route-background"
      className={cn(
        'route-bg-video-container pointer-events-none fixed inset-0 z-route-bg',
        className
      )}
      aria-hidden="true"
    >
      {!videoFailed && (
        <video
          id="route-bg-light-video"
          ref={videoRef}
          src={BACKGROUND_VIDEO_SRC}
          className="route-bg-video h-full w-full object-cover object-center"
          autoPlay
          loop
          muted
          playsInline
          disablePictureInPicture
          preload="metadata"
          onError={() => setVideoFailed(true)}
        >
          <source src={BACKGROUND_VIDEO_SRC} type="video/mp4" />
        </video>
      )}
      <div
        data-testid="route-bg-contrast-veil"
        className={cn(
          'pointer-events-none absolute inset-0 bg-gradient-to-b from-white/35 via-white/20 to-white/40',
          veilClassName
        )}
        aria-hidden="true"
      />
    </div>
  );
}

/**
 * RouteBackground
 * Suspense-wrapped boundary to isolate background rendering from SSR prerender tree.
 */
export function RouteBackground(props: RouteBackgroundProps) {
  return (
    <Suspense fallback={null}>
      <RouteBackgroundInner {...props} />
    </Suspense>
  );
}
