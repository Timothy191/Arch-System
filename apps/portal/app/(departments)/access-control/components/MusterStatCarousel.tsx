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

import type { LucideIcon } from 'lucide-react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

export interface MusterStatSlide {
  readonly key: string;
  readonly label: string;
  readonly unit: string;
  readonly value: number;
  readonly icon: LucideIcon;
  readonly tone: {
    readonly frame: string;
    readonly icon: string;
    readonly dot: string;
    readonly value: string;
  };
}

interface MusterStatCarouselProps {
  readonly slides: readonly MusterStatSlide[];
  readonly intervalMs?: number;
  readonly transitionMs?: number;
}

const SLIDE_LAYER_BASE =
  'absolute inset-0 flex items-center justify-between gap-4 rounded-2xl border px-4 py-3 transition-[opacity,transform] ease-out will-change-[opacity,transform] motion-reduce:transition-none';
const CONTROL_BUTTON =
  'inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-secondary)]/70 hover:text-[var(--text-heading)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]';
const DOT_BASE =
  'h-1.5 rounded-full transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]';

export function MusterStatCarousel({
  slides,
  intervalMs = 4500,
  transitionMs = 500,
}: MusterStatCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [playing, setPlaying] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [pageHidden, setPageHidden] = useState(false);

  const count = slides.length;
  const paused = !playing || hovered || pageHidden;

  const step = useCallback(
    (delta: 1 | -1) => {
      setDirection(delta);
      setActiveIndex((prev) => (prev + delta + count) % count);
    },
    [count]
  );

  const goTo = useCallback(
    (next: number) => {
      setDirection(next > activeIndex ? 1 : -1);
      setActiveIndex(next);
    },
    [activeIndex]
  );

  useEffect(() => {
    const onVisibilityChange = () => setPageHidden(document.visibilityState === 'hidden');
    onVisibilityChange();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    if (paused || count < 2) return;
    const timer = window.setInterval(() => {
      setDirection(1);
      setActiveIndex((prev) => (prev + 1) % count);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [paused, count, intervalMs]);

  return (
    <section
      aria-label="Live site headcount by category"
      aria-roledescription="carousel"
      className="flex w-full flex-col rounded-2xl"
      data-testid="muster-stat-carousel"
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          step(1);
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          step(-1);
        }
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        aria-atomic="true"
        aria-live={paused ? 'off' : 'polite'}
        className="relative h-[76px] w-full"
      >
        {slides.map((slide, index) => {
          const isActive = index === activeIndex;
          const offsetClass = isActive
            ? 'translate-x-0 opacity-100'
            : direction === 1
              ? 'translate-x-6 opacity-0'
              : '-translate-x-6 opacity-0';

          return (
            <div
              key={slide.key}
              aria-hidden={!isActive}
              className={`${SLIDE_LAYER_BASE} ${slide.tone.frame} ${offsetClass} ${
                isActive ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
              data-active={isActive}
              data-testid={`muster-slide-${slide.key}`}
              style={{ transitionDuration: `${transitionMs}ms` }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${slide.tone.icon}`}
                >
                  <slide.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-[11px] text-[var(--text-muted)] uppercase tracking-[0.14em]">
                    {slide.label}
                  </span>
                  <span className="flex items-baseline gap-2">
                    <span
                      className={`font-extrabold font-mono text-3xl leading-none ${slide.tone.value}`}
                    >
                      {slide.value}
                    </span>
                    <span className="truncate text-[var(--text-muted)] text-xs">{slide.unit}</span>
                  </span>
                </span>
              </div>
              <span className="hidden shrink-0 font-mono text-[10px] text-[var(--text-muted)] sm:inline">
                {index + 1}/{count}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5" role="group" aria-label="Headcount categories">
          {slides.map((slide, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={slide.key}
                type="button"
                aria-current={isActive ? 'true' : undefined}
                aria-label={`Show ${slide.label}`}
                className={`${DOT_BASE} ${isActive ? `w-5 ${slide.tone.dot}` : 'w-1.5 bg-[var(--border-default)]'}`}
                onClick={() => goTo(index)}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous headcount stat"
            className={CONTROL_BUTTON}
            onClick={() => step(-1)}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={playing ? 'Pause headcount carousel' : 'Play headcount carousel'}
            aria-pressed={!playing}
            className={CONTROL_BUTTON}
            onClick={() => setPlaying((prev) => !prev)}
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            aria-label="Next headcount stat"
            className={CONTROL_BUTTON}
            onClick={() => step(1)}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
