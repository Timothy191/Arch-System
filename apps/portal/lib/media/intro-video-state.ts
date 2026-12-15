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

export const INTRO_VIDEO_ACTIVE_ATTR = 'data-intro-video-active';
export const INTRO_VIDEO_STATE_EVENT = 'arch:intro-video-state';

/**
 * Returns true while the full-screen IntroVideoOverlay is actively playing.
 */
export function isIntroVideoActive(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.getAttribute(INTRO_VIDEO_ACTIVE_ATTR) === 'true'
  );
}

/**
 * Broadcasts whether IntroVideoOverlay is currently active so ambient background
 * videos can pause and avoid competing for bandwidth/decode threads.
 */
export function setIntroVideoActive(active: boolean): void {
  if (typeof document === 'undefined') {
    return;
  }

  if (active) {
    document.documentElement.setAttribute(INTRO_VIDEO_ACTIVE_ATTR, 'true');
  } else {
    document.documentElement.removeAttribute(INTRO_VIDEO_ACTIVE_ATTR);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(INTRO_VIDEO_STATE_EVENT));
  }
}
