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

import { ImageResponse } from 'next/og';

/**
 * Route-level Open Graph card for the whole portal.
 *
 * Why this exists despite `robots: { index: false }`: operators share links into
 * WhatsApp / Slack / Teams (`SplitWindowWhatsAppView`), and a missing OG card
 * renders as a bare, unattributed URL. No file is fetched at request time — Next
 * prerenders this at build, so it costs nothing per-hit.
 *
 * Styling is restricted to the flexbox subset Satori supports: no CSS variables,
 * no Tailwind classes, every multi-child container needs an explicit `display`.
 */
const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;
const PANEL_PADDING_PX = 64;
const CANVAS_COLOR = '#f3f4f6';
const PANEL_COLOR = '#ffffff';
const BORDER_COLOR = 'rgba(17, 24, 39, 0.08)';
const INK_COLOR = '#111827';
const MUTED_COLOR = '#4b5563';
const ACCENT_COLOR = '#1793d1';

const MODULES = [
  'Control Room',
  'Drilling',
  'Production',
  'Engineering',
  'Access Control',
  'Database',
];

export const alt = 'Arch-Systems — Arch OS industrial operations portal';
export const size = { width: OG_IMAGE_WIDTH, height: OG_IMAGE_HEIGHT };
export const contentType = 'image/png';

export default function OpengraphImage(): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        background: CANVAS_COLOR,
        padding: PANEL_PADDING_PX,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          height: '100%',
          background: PANEL_COLOR,
          border: `1px solid ${BORDER_COLOR}`,
          borderRadius: 28,
          padding: PANEL_PADDING_PX,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: '100%',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="22.75 16.625 166.16 166.19"
              width={44}
              height={44}
            >
              <path
                fill={ACCENT_COLOR}
                fillRule="evenodd"
                d="m 105.8125,16.625 c -7.39687,18.135158 -11.858304,29.997682 -20.09375,47.59375 5.04936,5.35232 11.247211,11.585364 21.3125,18.625 C 96.210077,78.390904 88.828713,73.920352 83.3125,69.28125 72.7727,91.274163 56.259864,122.60209 22.75,182.8125 49.087628,167.60733 69.504089,158.23318 88.53125,154.65625 87.714216,151.1422 87.2497,147.34107 87.28125,143.375 l 0.03125,-0.84375 c 0.417917,-16.87382 9.195665,-29.84979 19.59375,-28.96875 10.39809,0.88104 18.48041,15.28242 18.0625,32.15625 -0.0786,3.17512 -0.43674,6.22955 -1.0625,9.0625 18.82058,3.68164 39.01873,13.03179 65,28.03125 -5.123,-9.4318 -9.69572,-17.93388 -14.0625,-26.03125 -6.87839,-5.33121 -14.05289,-12.2698 -28.6875,-19.78125 10.05899,2.61375 17.2611,5.62932 22.875,9 C 124.63297,63.338161 121.03766,52.354109 105.8125,16.625 z"
              />
            </svg>
            <div
              style={{
                display: 'flex',
                fontSize: 30,
                fontWeight: 700,
                letterSpacing: 6,
                color: INK_COLOR,
              }}
            >
              ARCH OS
            </div>
          </div>
          <div style={{ display: 'flex', fontSize: 22, color: MUTED_COLOR }}>
            Industrial Operations
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            marginTop: 56,
            gap: 20,
          }}
        >
          <div
            style={{
              display: 'flex',
              fontSize: 66,
              fontWeight: 700,
              lineHeight: 1.1,
              color: INK_COLOR,
            }}
          >
            Arch-Systems
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 30,
              lineHeight: 1.35,
              color: MUTED_COLOR,
              maxWidth: 880,
            }}
          >
            Multi-departmental mining operations portal — SCADA telemetry, shift closeout, and fleet
            availability in one audited surface.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            marginTop: 'auto',
            gap: 12,
          }}
        >
          {MODULES.map((module) => (
            <div
              key={module}
              style={{
                display: 'flex',
                padding: '10px 20px',
                borderRadius: 999,
                border: `1px solid ${BORDER_COLOR}`,
                background: CANVAS_COLOR,
                fontSize: 20,
                color: MUTED_COLOR,
              }}
            >
              {module}
            </div>
          ))}
        </div>
      </div>
    </div>,
    { ...size }
  );
}
