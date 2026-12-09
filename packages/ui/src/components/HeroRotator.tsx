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

import { m } from 'framer-motion';
import { memo, useCallback, useEffect, useRef, useState } from 'react';

import { cn } from '../lib/utils';
import { HeroCardContent } from './HeroCardContent';
import type { Panel } from './hero-types';
import { ARCH_LOGO_PATH, ARCH_LOGO_VIEWBOX } from './Logo';

export type { Panel } from './hero-types';

function ArchEmblemIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={ARCH_LOGO_VIEWBOX}
      className={cn('fill-current', className)}
      aria-hidden="true"
    >
      <path d={ARCH_LOGO_PATH} fillRule="evenodd" />
    </svg>
  );
}

export interface HeroRotatorProps {
  panels: Panel[];
  incidentCount?: number;
  breakdownCount?: number;
  offlineMachineCount?: number;
}

const DEFAULT_AUTO_ROTATE_MS = 6000;
const SWIPE_THRESHOLD_PX = 50;

const CONFIG = {
  autoRotateMs: DEFAULT_AUTO_ROTATE_MS,
  swipeThreshold: SWIPE_THRESHOLD_PX,
};

interface HeroSlideProps {
  panel: Panel;
  idx: number;
  activeIndex: number;
  total: number;
  isActive: boolean;
  isNext: boolean;
  failedImages: Set<string>;
  onImageError: (src: string) => void;
  onJumpTo: (idx: number) => void;
  incidentCount: number;
  breakdownCount: number;
  offlineMachineCount: number;
}

const HERO_SLIDE_SURFACE_CLASS = cn(
  'relative h-full w-full overflow-hidden rounded-2xl select-none',
  'liquid-glass-light gold-steel-border gold-steel-border-slim shadow-window border border-white/40 bg-white/60 backdrop-blur-xl',
  'transform-gpu transition-[box-shadow,transform] duration-500 ease-out',
  'focus-within:ring-accent-gold/50 focus-within:ring-2'
);

const HeroSlide = memo(function HeroSlide({
  panel,
  idx,
  activeIndex,
  total,
  isActive,
  isNext,
  failedImages,
  onImageError,
  onJumpTo,
  incidentCount,
  breakdownCount,
  offlineMachineCount,
}: HeroSlideProps) {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);

  // Calculate relative position (-1 is left, 1 is right, 0 is center)
  let diff = idx - activeIndex;
  if (diff > total / 2) diff -= total;
  if (diff < -total / 2) diff += total;

  const isCenter = isActive || diff === 0;
  const isLeft1 =
    diff === -1 || (diff < 0 && diff !== -1 && idx === 0 && activeIndex === total - 1);
  const isLeft2 =
    diff === -2 ||
    (diff < -1 && diff !== -2 && idx === 0 && activeIndex === total - 1) ||
    (diff === -(total - 1) && activeIndex === 1);
  const isRight1 = diff === 1 || (diff > 0 && diff !== 1 && idx === total - 1 && activeIndex === 0);
  const isRight2 =
    diff === 2 ||
    (diff > 1 && diff !== 2 && idx === total - 1 && activeIndex === 0) ||
    (diff === total - 1 && activeIndex === total - 2);

  let transform = 'translate3d(0, 0, -250px) scale(0.7)';
  let opacity = 0;
  let zIndex = 0;
  let pointerEvents: 'auto' | 'none' = 'none';
  let maskStyle: React.CSSProperties = {};
  let cursorClass = '';

  if (isCenter) {
    transform = 'translate3d(0%, 0, 0) rotateY(0deg) scale(1)';
    opacity = 1;
    zIndex = 30;
    pointerEvents = 'auto';
  } else if (isLeft1 || isRight1) {
    // Immediate left/right preview slides
    const isLeft = isLeft1;
    transform = isLeft
      ? 'translate3d(-58%, 0, -140px) rotateY(26deg) scale(0.86)'
      : 'translate3d(58%, 0, -140px) rotateY(-26deg) scale(0.86)';
    opacity = 0.78;
    zIndex = 20;
    pointerEvents = 'auto';
    cursorClass = 'cursor-pointer hover:opacity-95';
    maskStyle = {
      maskImage: isLeft
        ? 'linear-gradient(to right, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.88) 18%, black 32%)'
        : 'linear-gradient(to left, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.88) 18%, black 32%)',
      WebkitMaskImage: isLeft
        ? 'linear-gradient(to right, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.88) 18%, black 32%)'
        : 'linear-gradient(to left, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.88) 18%, black 32%)',
    };
  } else if (isLeft2 || isRight2) {
    // Secondary left/right preview slides
    const isLeft = isLeft2;
    transform = isLeft
      ? 'translate3d(-85%, 0, -200px) rotateY(18deg) scale(0.75)'
      : 'translate3d(85%, 0, -200px) rotateY(-18deg) scale(0.75)';
    opacity = 0.45;
    zIndex = 10;
    pointerEvents = 'auto';
    cursorClass = 'cursor-pointer hover:opacity-75';
    maskStyle = {
      maskImage: isLeft
        ? 'linear-gradient(to right, rgba(0,0,0,0.2) 0%, black 28%)'
        : 'linear-gradient(to left, rgba(0,0,0,0.2) 0%, black 28%)',
      WebkitMaskImage: isLeft
        ? 'linear-gradient(to right, rgba(0,0,0,0.2) 0%, black 28%)'
        : 'linear-gradient(to left, rgba(0,0,0,0.2) 0%, black 28%)',
    };
  } else {
    // Far slides - keep hidden
    transform =
      diff < 0
        ? 'translate3d(-100%, 0, -250px) rotateY(35deg) scale(0.7)'
        : 'translate3d(100%, 0, -250px) rotateY(-35deg) scale(0.7)';
    opacity = 0;
    zIndex = 0;
    pointerEvents = 'none';
  }

  const handleClick = () => {
    if (!isCenter && (isLeft1 || isLeft2 || isRight1 || isRight2)) {
      onJumpTo(idx);
    }
  };

  // rAF-driven 3D pointer tilt & specular sheen (zero React re-renders per mousemove = 60fps)
  const handleSurfacePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isCenter) return;
      if (
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ) {
        return;
      }
      const el = surfaceRef.current;
      if (!el) return;
      const clientX = e.clientX;
      const clientY = e.clientY;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const nx = (clientX - rect.left) / rect.width - 0.5; // -0.5 .. 0.5
        const ny = (clientY - rect.top) / rect.height - 0.5;
        const tiltX = (-ny * 6).toFixed(2); // deg
        const tiltY = (nx * 8).toFixed(2); // deg
        el.style.setProperty('--hero-tilt-x', tiltX);
        el.style.setProperty('--hero-tilt-y', tiltY);
        el.style.setProperty('--hero-lift', '-4px');
        el.style.setProperty('--hero-glare-x', `${((nx + 0.5) * 100).toFixed(1)}%`);
        el.style.setProperty('--hero-glare-y', `${((ny + 0.5) * 100).toFixed(1)}%`);
        el.style.setProperty('--hero-glare-opacity', '0.16');
      });
    },
    [isCenter]
  );

  const handleSurfacePointerLeave = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const el = surfaceRef.current;
    if (!el) return;
    el.style.setProperty('--hero-tilt-x', '0');
    el.style.setProperty('--hero-tilt-y', '0');
    el.style.setProperty('--hero-lift', '0px');
    el.style.setProperty('--hero-glare-opacity', '0');
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // PERF: far slides are fully transparent; skip mounting their heavy content
  // (SVG glow filters, scanlines, pulses, backdrop blurs) until they rotate in.
  const isInVisibleSlot = isCenter || isLeft1 || isLeft2 || isRight1 || isRight2;

  // Multi-layered physical shadow system: Ambient + Directional + Specular Rim
  const cardElevationShadow = isCenter
    ? [
        '0 34px 72px -18px color-mix(in oklch, var(--text-heading) 24%, transparent)',
        'calc(var(--hero-tilt-y, 0) * -2px) calc(16px + var(--hero-tilt-x, 0) * 1.5px) 32px -10px color-mix(in oklch, var(--text-heading) 16%, transparent)',
        '0 4px 12px -2px color-mix(in oklch, var(--text-heading) 8%, transparent)',
        'inset 0 1px 0 0 color-mix(in oklch, white 92%, transparent)',
      ].join(', ')
    : '0 14px 28px -8px color-mix(in oklch, var(--text-heading) 14%, transparent), inset 0 1px 0 0 color-mix(in oklch, white 65%, transparent)';

  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={`${idx + 1} of ${total}: ${panel.title}`}
      aria-hidden={!isCenter}
      onClick={handleClick}
      className={cn(
        'absolute inset-x-0 mx-auto h-full w-full max-w-[1260px] transform-gpu will-change-[transform,opacity]',
        cursorClass
      )}
      style={{
        transform,
        opacity,
        zIndex,
        pointerEvents,
        transformStyle: 'preserve-3d',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        transition:
          'transform 0.6s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.6s cubic-bezier(0.22, 1, 0.36, 1)',
        ...maskStyle,
      }}
    >
      {isInVisibleSlot && (
        <>
          {isCenter && (
            <div
              data-testid="hero-panel-contact-shadow"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 -bottom-3 h-6 rounded-full blur-xl transition-opacity duration-500"
              style={{
                background:
                  'radial-gradient(ellipse at center, color-mix(in oklch, var(--text-heading) 26%, transparent) 0%, transparent 72%)',
              }}
            />
          )}
          <div
            ref={surfaceRef}
            onPointerMove={handleSurfacePointerMove}
            onPointerLeave={handleSurfacePointerLeave}
            className={cn(HERO_SLIDE_SURFACE_CLASS, !isCenter && 'pointer-events-none')}
            style={{
              boxShadow: cardElevationShadow,
              transform: isCenter
                ? 'perspective(1400px) translate3d(0, var(--hero-lift, 0px), 12px) rotateX(calc(var(--hero-tilt-x, 0) * 1deg)) rotateY(calc(var(--hero-tilt-y, 0) * 1deg))'
                : undefined,
            }}
          >
            {isCenter && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 rounded-2xl transition-opacity duration-300"
                style={{
                  opacity: 'var(--hero-glare-opacity, 0)',
                  background:
                    'radial-gradient(circle at var(--hero-glare-x, 50%) var(--hero-glare-y, 50%), color-mix(in oklch, white 80%, transparent) 0%, transparent 55%)',
                }}
              />
            )}
            <HeroCardContent
              panel={panel}
              idx={idx}
              isActive={isCenter}
              isNext={isNext}
              failedImages={failedImages}
              onImageError={onImageError}
              incidentCount={incidentCount}
              breakdownCount={breakdownCount}
              offlineMachineCount={offlineMachineCount}
            />
          </div>
        </>
      )}
    </div>
  );
});

export function HeroRotator({
  panels,
  incidentCount = 0,
  breakdownCount = 0,
  offlineMachineCount = 0,
}: HeroRotatorProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovering, setIsHovering] = useState(false);
  const [isManuallyPaused, setIsManuallyPaused] = useState(false);
  const [isDocumentHidden, setIsDocumentHidden] = useState(false);
  const [failedImages, setFailedImages] = useState(new Set<string>());
  const touchStartX = useRef<number | null>(null);

  const total = panels.length;
  const nextIndex = total > 1 ? (activeIndex + 1) % total : -1;
  const activeImage = panels[activeIndex]?.image;

  const nextSlide = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % total);
  }, [total]);

  const prevSlide = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + total) % total);
  }, [total]);

  const jumpToSlide = useCallback((targetIdx: number) => {
    setActiveIndex(targetIdx);
  }, []);

  const handleImageError = useCallback((src: string) => {
    setFailedImages((prev) => {
      if (prev.has(src)) return prev;
      const next = new Set(prev);
      next.add(src);
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      setIsDocumentHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  useEffect(() => {
    if (total <= 1 || isHovering || isManuallyPaused || isDocumentHidden) return;
    const id = setInterval(nextSlide, CONFIG.autoRotateMs);
    return () => clearInterval(id);
  }, [total, isHovering, isManuallyPaused, isDocumentHidden, nextSlide]);

  useEffect(() => {
    const activePanel = panels[activeIndex];
    if (!activePanel || typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('arch:active-module-change', {
        detail: {
          name: activePanel.name,
          title: activePanel.title,
          category: activePanel.category,
        },
      })
    );
  }, [activeIndex, panels]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (total <= 1) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        nextSlide();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prevSlide();
      } else if (e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        setIsManuallyPaused((p) => !p);
      }
    },
    [total, nextSlide, prevSlide]
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches?.[0]) {
      touchStartX.current = e.touches[0].clientX;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const clientX = e.changedTouches?.[0]?.clientX;
    if (typeof clientX === 'number') {
      const diff = clientX - touchStartX.current;
      if (diff < -CONFIG.swipeThreshold) {
        nextSlide();
      } else if (diff > CONFIG.swipeThreshold) {
        prevSlide();
      }
    }
    touchStartX.current = null;
  };

  return (
    <div
      className="relative w-full select-none rounded-2xl py-2 outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]/40"
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      onKeyDown={handleKeyDown}
      role="region"
      aria-roledescription="carousel"
      aria-label="Department Hero Highlights"
    >
      <div
        className="relative w-full overflow-visible"
        style={{
          perspective: '1400px',
          WebkitPerspective: '1400px',
          transformStyle: 'preserve-3d',
        }}
      >
        <m.div
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.2}
          onDragEnd={(_e, { offset, velocity }) => {
            const swipe = offset.x;
            if (swipe < -CONFIG.swipeThreshold || velocity.x < -500) {
              nextSlide();
            } else if (swipe > CONFIG.swipeThreshold || velocity.x > 500) {
              prevSlide();
            }
          }}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="relative h-[600px] w-full cursor-grab touch-pan-y overflow-visible active:cursor-grabbing sm:h-[620px] md:h-[440px] lg:h-[440px]"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {panels.map((panel, idx) => (
            <HeroSlide
              key={panel.id}
              panel={panel}
              idx={idx}
              activeIndex={activeIndex}
              total={total}
              isActive={idx === activeIndex}
              isNext={idx === nextIndex && panel.image !== activeImage}
              failedImages={failedImages}
              onImageError={handleImageError}
              onJumpTo={jumpToSlide}
              incidentCount={incidentCount}
              breakdownCount={breakdownCount}
              offlineMachineCount={offlineMachineCount}
            />
          ))}
        </m.div>

        {total > 1 && (
          <div className="pointer-events-none absolute inset-x-0 inset-y-0 z-40 w-full">
            <button
              type="button"
              onClick={prevSlide}
              aria-label="Previous highlight"
              className="pointer-events-auto absolute top-1/2 -left-2 -translate-y-1/2 border-0 bg-transparent p-1.5 text-accent-gold shadow-none transition-all duration-300 hover:scale-110 hover:text-accent-gold-hover active:scale-95 sm:left-2 sm:p-4 lg:-left-3"
              style={{
                filter: 'drop-shadow(0 2px 6px rgba(15,23,42,0.22))',
              }}
            >
              <ArchEmblemIcon className="h-6 w-6 -rotate-90 transition-transform duration-300 sm:h-10 sm:w-10" />
            </button>
            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next highlight"
              className="pointer-events-auto absolute top-1/2 -right-2 -translate-y-1/2 border-0 bg-transparent p-1.5 text-accent-gold shadow-none transition-all duration-300 hover:scale-110 hover:text-accent-gold-hover active:scale-95 sm:right-2 sm:p-4 lg:-right-3"
              style={{
                filter: 'drop-shadow(0 2px 6px rgba(15,23,42,0.22))',
              }}
            >
              <ArchEmblemIcon className="h-6 w-6 rotate-90 transition-transform duration-300 sm:h-10 sm:w-10" />
            </button>
          </div>
        )}
      </div>

      {total > 1 && (
        <div className="mt-4 flex items-center justify-center px-1 sm:mt-5">
          <div className="flex items-center gap-1.5 sm:gap-2">
            {panels.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => jumpToSlide(idx)}
                aria-label={`Jump to ${p.title}`}
                className={cn(
                  'group/ind flex items-center justify-center rounded-md p-1 transition-all duration-300 ease-out focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)] active:scale-90',
                  idx === activeIndex
                    ? 'visible -translate-y-0.5 scale-120 text-accent-gold opacity-100 brightness-110 drop-shadow-[0_0_8px_rgba(212,175,55,0.75)]'
                    : 'pointer-events-none invisible text-accent-gold/80 opacity-0'
                )}
              >
                <ArchEmblemIcon
                  className={cn(
                    'transition-all duration-300 ease-out',
                    idx === activeIndex
                      ? 'visible h-5.5 w-5.5 opacity-100 motion-safe:animate-pulse sm:h-6 sm:w-6'
                      : 'invisible h-4 w-4 opacity-0 sm:h-5 sm:w-5'
                  )}
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Golden Separator between Hero Card selection and Bottom Core Operational Modules panel */}
      <div
        data-testid="hero-bottom-golden-separator"
        aria-hidden="true"
        className="mt-4 flex w-full items-center justify-center gap-3"
      >
        <span className="h-[2px] flex-1 rounded-full bg-gradient-to-r from-transparent via-accent-gold/55 to-accent-gold motion-safe:animate-pulse" />
        <span className="h-2 w-2 rotate-45 rounded-[1px] border border-accent-gold/80 bg-accent-gold/35" />
        <span className="gold-steel-border gold-steel-border-slim flex h-6 w-6 items-center justify-center rounded-full border border-accent-gold/45 bg-white/95 text-accent-gold shadow-xs sm:h-7 sm:w-7">
          <ArchEmblemIcon className="h-3.5 w-3.5 text-accent-gold motion-safe:animate-pulse sm:h-4 sm:w-4" />
        </span>
        <span className="h-2 w-2 rotate-45 rounded-[1px] border border-accent-gold/80 bg-accent-gold/35" />
        <span className="h-[2px] flex-1 rounded-full bg-gradient-to-l from-transparent via-accent-gold/55 to-accent-gold motion-safe:animate-pulse" />
      </div>
    </div>
  );
}
