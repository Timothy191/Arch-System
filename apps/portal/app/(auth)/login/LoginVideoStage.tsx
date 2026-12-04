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

const VIDEO_STAGE_CONTAINER_CLASS = 'pointer-events-none absolute inset-0 z-0 overflow-hidden';

const VIDEO_ELEMENT_CLASS =
  'h-full w-full scale-105 object-cover object-center opacity-55 saturate-150 contrast-105 transition-transform duration-1000';

const VIDEO_COLOR_WASH_CLASS =
  'absolute inset-0 bg-gradient-to-br from-amber-500/20 via-white/55 to-emerald-500/20 backdrop-blur-[1px]';

const STRATA_GRID_CLASS =
  'absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_22%_28%,rgba(245,158,11,0.38),transparent_48%),radial-gradient(circle_at_78%_72%,rgba(16,185,129,0.28),transparent_52%)]';

const SCAN_LINE_CLASS =
  'absolute inset-x-0 top-1/3 h-px bg-gradient-to-r from-transparent via-amber-500/70 to-transparent animate-pulse';

const PREFERS_REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

export function LoginVideoStage() {
  return (
    <div className={VIDEO_STAGE_CONTAINER_CLASS} data-testid="login-video-stage">
      <video
        data-testid="login-aside-mining-video"
        poster="/images/departments/overview.webp"
        className={VIDEO_ELEMENT_CLASS}
        autoPlay
        loop
        muted
        playsInline
        disablePictureInPicture
        preload="metadata"
        onError={(e) => {
          const video = e.currentTarget as HTMLVideoElement;
          video.src = '/images/departments/overview.mp4';
        }}
        style={{ objectFit: 'cover' }}
      >
        <source src="/images/departments/drilling.mp4" type="video/mp4" />
        <source src="/images/departments/production.mp4" type="video/mp4" />
        <source src="/images/departments/overview.mp4" type="video/mp4" />
        <source src="/background/global-background.mp4" type="video/mp4" />
        <track kind="metadata" label="prefers-reduced-motion" />
      </video>
      <div
        className={VIDEO_COLOR_WASH_CLASS}
        aria-hidden="true"
        data-testid="login-video-color-wash"
      />
      <div className={STRATA_GRID_CLASS} aria-hidden="true" data-testid="login-video-strata-grid" />
      <div className={SCAN_LINE_CLASS} aria-hidden="true" data-testid="login-video-scan-line" />
      {/* Animated opencast pit bench beacons */}
      <div
        aria-hidden="true"
        className="absolute right-6 bottom-6 flex items-center gap-2 rounded-full border border-amber-500/35 bg-white/80 px-2.5 py-1 shadow-sm backdrop-blur-md"
        data-testid="login-video-beacon"
      >
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-600" />
        </span>
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
        </span>
        <span className="font-mono font-semibold text-[10px] text-amber-900 uppercase tracking-wider">
          Pit Feed Live
        </span>
      </div>
      {/* Reduced-motion fallback: static image when user prefers reduced motion */}
      {typeof window !== 'undefined' && !window.matchMedia(PREFERS_REDUCED_MOTION).matches && (
        <video
          muted
          loop
          playsInline
          autoPlay
          className="hidden sm:block"
          style={{ objectFit: 'cover' }}
          poster="/images/departments/overview.webp"
        >
          <source src="/images/departments/drilling.mp4" type="video/mp4" />
          <source src="/images/departments/production.mp4" type="video/mp4" />
          <source src="/images/departments/overview.mp4" type="video/mp4" />
          <source src="/background/global-background.mp4" type="video/mp4" />
        </video>
      )}
      {window.matchMedia(PREFERS_REDUCED_MOTION).matches && (
        <img
          src="/images/departments/overview.webp"
          alt="Login department overview"
          className="hidden sm:block"
          style={{ objectFit: 'cover', width: '100%', height: '100%' }}
          data-testid="login-video-stage-static-fallback"
        />
      )}
    </div>
  );
}
