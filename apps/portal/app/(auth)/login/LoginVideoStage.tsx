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

import { useEffect, useRef, useState } from 'react';
import { INTRO_VIDEO_STATE_EVENT, isIntroVideoActive } from '@/lib/media/intro-video-state';

const VIDEO_STAGE_CONTAINER_CLASS = 'pointer-events-none absolute inset-0 z-0 overflow-hidden';

const VIDEO_ELEMENT_CLASS =
  'h-full w-full scale-105 object-cover object-center opacity-55 saturate-150 contrast-105 transition-transform duration-1000 motion-reduce:transition-none';

const VIDEO_POSTER_FALLBACK_CLASS =
  'absolute inset-0 bg-[url("/images/departments/overview.webp")] bg-cover bg-center opacity-55 saturate-150 contrast-105';

const VIDEO_COLOR_WASH_CLASS =
  'absolute inset-0 bg-gradient-to-br from-amber-500/20 via-white/55 to-emerald-500/20 backdrop-blur-[1px]';

const STRATA_GRID_CLASS =
  'absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_22%_28%,rgba(245,158,11,0.38),transparent_48%),radial-gradient(circle_at_78%_72%,rgba(16,185,129,0.28),transparent_52%)]';

const SCAN_LINE_CLASS =
  'absolute inset-x-0 top-1/3 h-px bg-gradient-to-r from-transparent via-amber-500/70 to-transparent animate-pulse motion-reduce:animate-none';

const PIT_FEED_BADGE_CLASS =
  'absolute right-6 bottom-6 flex items-center gap-2 rounded-full border border-amber-500/35 bg-white/80 px-2.5 py-1 shadow-2xs backdrop-blur-md';

const VIDEO_SOURCES = [
  '/images/departments/drilling.mp4',
  '/images/departments/production.mp4',
  '/images/departments/overview.mp4',
  '/background/global-background.mp4',
] as const;

function shouldPauseStageVideo(mediaQuery: MediaQueryList | null): boolean {
  return Boolean(
    mediaQuery?.matches || document.visibilityState === 'hidden' || isIntroVideoActive()
  );
}

function PitFeedBeacon({ color }: { color: 'amber' | 'emerald' }) {
  const pingClass = color === 'amber' ? 'bg-amber-500' : 'bg-emerald-500';
  const dotClass = color === 'amber' ? 'bg-amber-600' : 'bg-emerald-600';
  return (
    <span className="relative flex h-2 w-2">
      <span
        className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 motion-reduce:animate-none ${pingClass}`}
      />
      <span className={`relative inline-flex h-2 w-2 rounded-full ${dotClass}`} />
    </span>
  );
}

function useStageVideoPlayback(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  videoFailed: boolean
) {
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || videoFailed) {
      return;
    }

    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    videoEl.defaultMuted = true;
    videoEl.muted = true;
    videoEl.playsInline = true;

    const syncPlayback = () => {
      if (shouldPauseStageVideo(mediaQuery)) {
        videoEl.pause();
        return;
      }
      try {
        void Promise.resolve(videoEl.play()).catch(() => {});
      } catch {
        // Restricted browsing contexts may not implement HTMLMediaElement.play().
      }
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
  }, [videoRef, videoFailed]);
}

function PitFeedBadge() {
  return (
    <div className={PIT_FEED_BADGE_CLASS} data-testid="login-video-beacon">
      <PitFeedBeacon color="amber" />
      <PitFeedBeacon color="emerald" />
      <span className="font-mono font-semibold text-[10px] text-amber-900 uppercase tracking-wider">
        Pit Feed Live
      </span>
    </div>
  );
}

export function LoginVideoStage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoFailed, setVideoFailed] = useState(false);

  useStageVideoPlayback(videoRef, videoFailed);

  return (
    <div className={VIDEO_STAGE_CONTAINER_CLASS} aria-hidden="true" data-testid="login-video-stage">
      {!videoFailed ? (
        <video
          ref={videoRef}
          data-testid="login-aside-mining-video"
          poster="/images/departments/overview.webp"
          className={VIDEO_ELEMENT_CLASS}
          autoPlay
          loop
          muted
          playsInline
          disablePictureInPicture
          preload="metadata"
          onError={() => {
            if (videoRef.current?.error) {
              setVideoFailed(true);
            }
          }}
        >
          {VIDEO_SOURCES.map((src, index) => (
            <source
              key={src}
              src={src}
              type="video/mp4"
              onError={index === VIDEO_SOURCES.length - 1 ? () => setVideoFailed(true) : undefined}
            />
          ))}
        </video>
      ) : (
        <div
          className={VIDEO_POSTER_FALLBACK_CLASS}
          data-testid="login-aside-mining-poster-fallback"
        />
      )}
      <div className={VIDEO_COLOR_WASH_CLASS} data-testid="login-video-color-wash" />
      <div className={STRATA_GRID_CLASS} data-testid="login-video-strata-grid" />
      <div className={SCAN_LINE_CLASS} data-testid="login-video-scan-line" />
      {/* Animated opencast pit bench beacons */}
      <PitFeedBadge />
    </div>
  );
}
