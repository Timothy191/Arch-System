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

import { Logo } from '@repo/ui/Logo';
import { SkipForward, Volume2, VolumeX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { setIntroVideoActive } from '@/lib/media/intro-video-state';

export const INTRO_VIDEO_STORAGE_KEY = 'arch_intro_seen';

const DEFAULT_PRIMARY_VIDEO_SRC = '/video/intro.mp4';
const DEFAULT_FALLBACK_VIDEO_SRC = '/background/global-background.mp4';
const DEFAULT_POSTER_SRC = '/images/departments/overview.webp';
const FADE_DURATION_MS = 300;
const DEFAULT_MAX_DURATION_MS = 12_000;

const OVERLAY_CONTAINER_CLASS =
  'fixed inset-0 z-[120] flex flex-col justify-between overflow-hidden bg-zinc-50 transition-opacity duration-300';

const OVERLAY_VISIBLE_CLASS = `${OVERLAY_CONTAINER_CLASS} opacity-100`;

const OVERLAY_FADING_CLASS = `${OVERLAY_CONTAINER_CLASS} pointer-events-none opacity-0`;

const VIDEO_WRAPPER_CLASS = 'pointer-events-none absolute inset-0';

const VIDEO_ELEMENT_CLASS = 'h-full w-full object-cover object-center';

const VIDEO_VIGNETTE_CLASS =
  'pointer-events-none absolute inset-0 bg-gradient-to-t from-white/80 via-transparent to-white/40';

const TOP_BAR_CLASS = 'relative z-10 flex items-center justify-between p-6 md:p-8';

const BRAND_PILL_CLASS =
  'liquid-glass-light gold-steel-border gold-steel-border-slim inline-flex items-center gap-2.5 rounded-full border border-white/25 bg-[var(--material-ultra-thin)] px-4 py-2 shadow-diffusion-sm backdrop-blur-md';

const BRAND_TEXT_CLASS =
  'select-none font-display font-semibold text-[13px] text-zinc-900 tracking-tight';

const BOTTOM_BAR_CLASS = 'relative z-10 flex flex-wrap items-center justify-end gap-3 p-6 md:p-8';

const MUTE_BUTTON_CLASS =
  'liquid-glass-light gold-steel-border gold-steel-border-slim inline-flex min-h-11 items-center gap-2 rounded-full border border-white/25 bg-[var(--material-ultra-thin)] px-4 font-medium text-[13px] text-zinc-800 shadow-diffusion-sm backdrop-blur-md transition-transform hover:-translate-y-px';

const SKIP_BUTTON_CLASS =
  'gold-steel-border gold-steel-border-slim inline-flex min-h-11 items-center gap-2 rounded-full bg-amber-500 px-5 font-semibold text-[13px] text-zinc-950 shadow-diffusion-sm transition-transform hover:-translate-y-px hover:bg-amber-400';

type OverlayPhase = 'checking' | 'playing' | 'fading' | 'done';

export interface IntroVideoOverlayProps {
  /**
   * Custom intro video URL or public path (e.g. `/video/intro.mp4` or Supabase Storage URL).
   * Falls back to `NEXT_PUBLIC_INTRO_VIDEO_URL`, then `/video/intro.mp4`.
   */
  src?: string;
  poster?: string;
  storageKey?: string;
  maxDurationMs?: number;
  hasAudio?: boolean;
}

function readIntroSeen(storageKey: string): boolean {
  try {
    return window.sessionStorage.getItem(storageKey) === '1';
  } catch {
    return false;
  }
}

function markIntroSeen(storageKey: string): void {
  try {
    window.sessionStorage.setItem(storageKey, '1');
  } catch {
    // Ignore restricted storage contexts (e.g. strict privacy sandboxes).
  }
}

function prefersReducedMotion(): boolean {
  try {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
}

export function IntroVideoOverlay({
  src,
  poster = DEFAULT_POSTER_SRC,
  storageKey = INTRO_VIDEO_STORAGE_KEY,
  maxDurationMs = DEFAULT_MAX_DURATION_MS,
  hasAudio = false,
}: IntroVideoOverlayProps) {
  const [phase, setPhase] = useState<OverlayPhase>('checking');
  const [isMuted, setIsMuted] = useState(true);
  const [audioAvailable, setAudioAvailable] = useState(hasAudio);
  const [sourceIndex, setSourceIndex] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sources = useMemo(() => {
    const configured = (src ?? process.env.NEXT_PUBLIC_INTRO_VIDEO_URL ?? '').trim();
    const list = configured
      ? [configured, DEFAULT_PRIMARY_VIDEO_SRC, DEFAULT_FALLBACK_VIDEO_SRC]
      : [DEFAULT_PRIMARY_VIDEO_SRC, DEFAULT_FALLBACK_VIDEO_SRC];
    return Array.from(new Set(list));
  }, [src]);

  const handleComplete = useCallback(() => {
    markIntroSeen(storageKey);
    setPhase((current) => {
      if (current === 'fading' || current === 'done') return current;
      return 'fading';
    });
  }, [storageKey]);

  useEffect(() => {
    if (prefersReducedMotion() || readIntroSeen(storageKey)) {
      setPhase('done');
      return;
    }
    setPhase('playing');
  }, [storageKey]);

  useEffect(() => {
    if (hasAudio) {
      setAudioAvailable(true);
    }
  }, [hasAudio]);

  useEffect(() => {
    if (phase !== 'playing') {
      setIntroVideoActive(false);
      return undefined;
    }
    setIntroVideoActive(true);
    return () => {
      setIntroVideoActive(false);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'playing') return undefined;
    const videoEl = videoRef.current;
    if (!videoEl) return undefined;

    videoEl.defaultMuted = true;
    videoEl.muted = true;
    videoEl.playsInline = true;

    try {
      const playResult = videoEl.play?.();
      if (playResult && typeof playResult.catch === 'function') {
        void playResult.catch(() => {
          handleComplete();
        });
      }
    } catch {
      handleComplete();
    }
    return undefined;
  }, [phase, sourceIndex, handleComplete]);

  useEffect(() => {
    if (phase !== 'fading') return undefined;
    fadeTimerRef.current = setTimeout(() => {
      setPhase('done');
    }, FADE_DURATION_MS);
    return () => {
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'playing') return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleComplete();
      }
    };

    const safetyTimer = setTimeout(() => {
      handleComplete();
    }, maxDurationMs);

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(safetyTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [phase, maxDurationMs, handleComplete]);

  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current as
      | (HTMLVideoElement & { mozHasAudio?: boolean; audioTracks?: { length: number } })
      | null;
    if (!video) return;
    if (video.mozHasAudio === true || (video.audioTracks && video.audioTracks.length > 0)) {
      setAudioAvailable(true);
    }
  }, []);

  const handleVideoError = useCallback(() => {
    if (sourceIndex + 1 < sources.length) {
      setSourceIndex((idx) => idx + 1);
      return;
    }
    handleComplete();
  }, [sourceIndex, sources.length, handleComplete]);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (videoRef.current) {
        videoRef.current.muted = next;
      }
      return next;
    });
  }, []);

  if (phase === 'checking' || phase === 'done' || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <section
      data-testid="intro-video-overlay"
      aria-label="Portal introduction video"
      className={phase === 'fading' ? OVERLAY_FADING_CLASS : OVERLAY_VISIBLE_CLASS}
    >
      <div className={VIDEO_WRAPPER_CLASS}>
        <video
          ref={videoRef}
          data-testid="intro-video-player"
          src={sources[sourceIndex]}
          poster={poster}
          className={VIDEO_ELEMENT_CLASS}
          autoPlay
          muted={isMuted}
          playsInline
          disablePictureInPicture
          preload="auto"
          onEnded={handleComplete}
          onError={handleVideoError}
          onLoadedMetadata={handleLoadedMetadata}
        />
        <div className={VIDEO_VIGNETTE_CLASS} aria-hidden="true" />
      </div>

      <div className={TOP_BAR_CLASS}>
        <div className={BRAND_PILL_CLASS}>
          <Logo variant="official" className="h-5 w-5 shrink-0" />
          <span className={BRAND_TEXT_CLASS}>Arch Systems · Operations Portal</span>
        </div>
      </div>

      <div className={BOTTOM_BAR_CLASS}>
        {audioAvailable && (
          <button
            type="button"
            data-testid="intro-video-mute-toggle"
            onClick={handleToggleMute}
            aria-label={isMuted ? 'Unmute intro video' : 'Mute intro video'}
            className={MUTE_BUTTON_CLASS}
          >
            {isMuted ? (
              <VolumeX className="h-4 w-4 shrink-0 text-amber-800" />
            ) : (
              <Volume2 className="h-4 w-4 shrink-0 text-amber-800" />
            )}
            <span>{isMuted ? 'Unmute' : 'Mute'}</span>
          </button>
        )}

        <button
          type="button"
          data-testid="intro-video-skip"
          onClick={handleComplete}
          className={SKIP_BUTTON_CLASS}
        >
          <span>Skip Intro</span>
          <SkipForward className="h-4 w-4 shrink-0" />
        </button>
      </div>
    </section>,
    document.body
  );
}
