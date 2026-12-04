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

/* cspell:ignore Tyre Waterbowser */

import { cn } from '@repo/ui/lib/utils';
import {
  getPositionsForLayout,
  resolveVehicleLayout,
  type TIRE_POSITIONS,
  type VehicleLayoutKey,
} from './tire-constants';

export interface WheelPositionDiagramProps {
  readonly layout?: VehicleLayoutKey;
  readonly machineType?: string | null;
  readonly machineName?: string | null;
  readonly value: string;
  readonly onChange: (position: string) => void;
  readonly className?: string;
}

const WHEEL_WIDTH = 40;
const WHEEL_HEIGHT = 48;
const FIGURE_CARD_CLASS =
  'gold-steel-border gold-steel-border-slim rounded-xl border border-[var(--border-default)] bg-white p-3';

type WheelCoordMap = Readonly<
  Record<(typeof TIRE_POSITIONS)[number], { x: number; y: number; glyph: string }>
>;

const STACKED_TOP_WHEELS: WheelCoordMap = {
  'Front Left': { x: 36, y: 38, glyph: 'FL' },
  'Front Right': { x: 204, y: 38, glyph: 'FR' },
  'Rear Outer Left': { x: 36, y: 132, glyph: 'OL' },
  'Rear Outer Right': { x: 204, y: 132, glyph: 'OR' },
  'Rear Inner Left': { x: 36, y: 198, glyph: 'IL' },
  'Rear Inner Right': { x: 204, y: 198, glyph: 'IR' },
};

const LOADER_TOP_WHEELS: Readonly<Record<string, { x: number; y: number; glyph: string }>> = {
  'Front Left': { x: 36, y: 66, glyph: 'FL' },
  'Front Right': { x: 204, y: 66, glyph: 'FR' },
  'Rear Outer Left': { x: 36, y: 192, glyph: 'RL' },
  'Rear Outer Right': { x: 204, y: 192, glyph: 'RR' },
};

const COMPACTOR_TOP_WHEELS: Readonly<Record<string, { x: number; y: number; glyph: string }>> = {
  'Rear Outer Left': { x: 36, y: 188, glyph: 'RL' },
  'Rear Outer Right': { x: 204, y: 188, glyph: 'RR' },
};

const SIDE_WHEELS: Readonly<Record<VehicleLayoutKey, readonly number[]>> = {
  ADT: [58, 204, 260],
  RDT: [58, 204, 260],
  Grader: [58, 204, 260],
  FuelBowser: [58, 204, 260],
  Waterbowser: [58, 204, 260],
  Loader: [64, 248],
  Compactor: [64, 248],
};

const LAYOUT_COPY: Readonly<Record<VehicleLayoutKey, { title: string; detail: string }>> = {
  ADT: {
    title: 'ADT · Articulated Dump Truck',
    detail: '2 front tyres · 4 rear tyres in stacked tandem pairs (OL/OR ahead of IL/IR)',
  },
  RDT: {
    title: 'RDT · Rigid Dump Truck',
    detail:
      '2 front tyres · 4 rear tyres (OL/OR ahead of IL/IR), 1 front + 2 rear sets in side view',
  },
  Grader: {
    title: 'Grader · Motor Grader',
    detail: '2 front tyres · 4 rear tyres in stacked tandem pairs (OL/OR ahead of IL/IR)',
  },
  FuelBowser: {
    title: 'Fuel Bowser · Service & Fuel Truck',
    detail: '2 front tyres · 4 rear tyres in stacked tandem pairs (OL/OR ahead of IL/IR)',
  },
  Waterbowser: {
    title: 'Waterbowser · Water Spray Truck',
    detail: '2 front tyres · 4 rear tyres in stacked tandem pairs (OL/OR ahead of IL/IR)',
  },
  Loader: {
    title: 'Loader · Front V Wheel Loader',
    detail: 'Front V configuration · 4 tyres total (2 front · 2 rear)',
  },
  Compactor: {
    title: 'Compactor · Roller Compactor',
    detail: 'Front roller drum · 2 rear tyres, aligned in 2 side-view sets',
  },
};

export function WheelPositionDiagram({
  layout,
  machineType,
  machineName,
  value,
  onChange,
  className,
}: WheelPositionDiagramProps) {
  const resolvedLayout =
    layout || resolveVehicleLayout({ machine_type: machineType, name: machineName });
  const highlightFront = value.startsWith('Front');
  const highlightRear = value.startsWith('Rear');
  const sideWheels = SIDE_WHEELS[resolvedLayout] ?? SIDE_WHEELS.RDT;
  const copy = LAYOUT_COPY[resolvedLayout] ?? LAYOUT_COPY.RDT;
  const isCompactor = resolvedLayout === 'Compactor';
  const isLoader = resolvedLayout === 'Loader';
  const positions = getPositionsForLayout(resolvedLayout);
  const topWheels = isLoader
    ? LOADER_TOP_WHEELS
    : isCompactor
      ? COMPACTOR_TOP_WHEELS
      : STACKED_TOP_WHEELS;

  const handleKeyDown = (event: React.KeyboardEvent<SVGGElement>, position: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onChange(position);
    }
  };

  return (
    <div className={cn('grid grid-cols-1 gap-4 md:grid-cols-2', className)}>
      <figure className={FIGURE_CARD_CLASS}>
        <figcaption className="mb-2 flex items-center justify-between gap-2 font-semibold text-[11px] text-[var(--text-secondary)] uppercase tracking-wider">
          <span>Plan view · select a wheel</span>
          <span
            data-testid="plan-layout-badge"
            className="rounded border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-heading)]"
          >
            {isLoader
              ? `Loader · Front V (${positions.length} tyres)`
              : isCompactor
                ? `Compactor (1 roller · ${positions.length} tyres)`
                : `${resolvedLayout} (${positions.length} tyres)`}
          </span>
        </figcaption>
        <svg
          viewBox="0 0 280 300"
          role="group"
          aria-label="Vehicle wheel position plan view"
          data-layout={resolvedLayout}
          data-variant={isLoader ? 'front-v' : 'standard'}
          className="mx-auto h-64 w-auto"
        >
          <text
            x="140"
            y="22"
            textAnchor="middle"
            className="fill-[var(--text-muted)] font-semibold text-[11px]"
          >
            FRONT
          </text>
          {isLoader ? (
            <>
              <path
                data-testid="loader-front-v"
                d="M 56 36 L 140 54 L 224 36"
                fill="none"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="stroke-[var(--accent-gold)]"
              />
              <line
                data-testid="plan-rear-divider"
                x1="20"
                y1="146"
                x2="260"
                y2="146"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                className="stroke-[var(--accent-gold)]/60"
              />
              <rect
                x="48"
                y="84"
                width="184"
                height="12"
                rx="3"
                className="fill-[var(--text-muted)]/40"
              />
              <rect
                x="48"
                y="210"
                width="184"
                height="12"
                rx="3"
                className="fill-[var(--text-muted)]/40"
              />
              <rect
                x="132"
                y="90"
                width="16"
                height="126"
                rx="6"
                className="fill-[var(--text-muted)]/25"
              />
            </>
          ) : isCompactor ? (
            <>
              <g data-testid="compactor-front-roller">
                <rect
                  x="100"
                  y="36"
                  width="80"
                  height="60"
                  rx="6"
                  className="fill-[var(--bg-secondary)] stroke-2 stroke-black"
                />
                <text
                  x="140"
                  y="70"
                  textAnchor="middle"
                  className="pointer-events-none fill-[var(--text-heading)] font-semibold text-[10px] tracking-wider"
                >
                  ROLLER
                </text>
              </g>
              <line
                data-testid="plan-rear-divider"
                x1="20"
                y1="130"
                x2="260"
                y2="130"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                className="stroke-[var(--accent-gold)]/60"
              />
              <rect
                x="132"
                y="96"
                width="16"
                height="116"
                rx="6"
                className="fill-[var(--text-muted)]/25"
              />
              <rect
                x="48"
                y="206"
                width="184"
                height="12"
                rx="3"
                className="fill-[var(--text-muted)]/40"
              />
            </>
          ) : (
            <>
              <line
                data-testid="plan-rear-divider"
                x1="20"
                y1="110"
                x2="260"
                y2="110"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                className="stroke-[var(--accent-gold)]/60"
              />
              <rect
                x="48"
                y="56"
                width="184"
                height="12"
                rx="3"
                className="fill-[var(--text-muted)]/40"
              />
              <rect
                x="48"
                y="150"
                width="184"
                height="12"
                rx="3"
                className="fill-[var(--text-muted)]/40"
              />
              <rect
                x="48"
                y="216"
                width="184"
                height="12"
                rx="3"
                className="fill-[var(--text-muted)]/40"
              />
              <rect
                x="132"
                y="62"
                width="16"
                height="160"
                rx="6"
                className="fill-[var(--text-muted)]/25"
              />
            </>
          )}
          {positions.map((position) => {
            const wheel = topWheels[position as keyof typeof topWheels];
            if (!wheel) return null;
            const isSelected = value === position;
            // Compactor renders plain wheel outlines with no tyre tread detailing
            return (
              <g
                key={position}
                data-testid="plan-view-wheel"
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Select ${position} wheel position`}
                onClick={() => onChange(position)}
                onKeyDown={(event) => handleKeyDown(event, position)}
                className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--accent-gold)] focus-visible:outline-offset-2"
              >
                <rect
                  x={wheel.x}
                  y={wheel.y}
                  width={WHEEL_WIDTH}
                  height={WHEEL_HEIGHT}
                  rx="7"
                  className={cn(
                    'stroke-2 stroke-black transition-colors',
                    isCompactor
                      ? isSelected
                        ? 'fill-[var(--accent-gold)]'
                        : 'fill-white hover:fill-[var(--bg-secondary)]'
                      : isSelected
                        ? 'fill-red-600'
                        : 'fill-[var(--text-heading)] hover:fill-[var(--text-secondary)]'
                  )}
                />
                <text
                  x={wheel.x + WHEEL_WIDTH / 2}
                  y={wheel.y + WHEEL_HEIGHT / 2 + 4}
                  textAnchor="middle"
                  className={cn(
                    'pointer-events-none font-semibold text-[11px]',
                    isCompactor ? 'fill-[var(--text-heading)]' : 'fill-white'
                  )}
                >
                  {wheel.glyph}
                </text>
              </g>
            );
          })}
          <text
            x="140"
            y="282"
            textAnchor="middle"
            className="fill-[var(--text-muted)] font-semibold text-[11px]"
          >
            REAR
          </text>
        </svg>
      </figure>

      <figure className={FIGURE_CARD_CLASS}>
        <figcaption className="mb-2 font-semibold text-[11px] text-[var(--text-secondary)] uppercase tracking-wider">
          Side view · {resolvedLayout}
        </figcaption>
        <svg
          viewBox="0 0 320 120"
          role="img"
          aria-label={`${copy.title} side view suspension and wheel layout`}
          data-layout={resolvedLayout}
          className="mx-auto h-40 w-full"
        >
          <rect
            x="18"
            y="62"
            width="284"
            height="12"
            rx="3"
            className="fill-[var(--text-muted)]/40"
          />
          {sideWheels.map((cx, index) => {
            const isFrontAxle = index === 0;
            const isHighlighted = isFrontAxle ? highlightFront : highlightRear;
            if (isCompactor && isFrontAxle) {
              return (
                <g key={`${resolvedLayout}-side-${cx}`} data-testid="side-view-wheel">
                  <rect
                    x={cx - 22}
                    y="68"
                    width="44"
                    height="32"
                    rx="6"
                    className="fill-[var(--bg-secondary)] stroke-2 stroke-black"
                  />
                </g>
              );
            }
            return (
              <g key={`${resolvedLayout}-side-${cx}`} data-testid="side-view-wheel">
                <circle
                  cx={cx}
                  cy="86"
                  r="16"
                  className={cn(
                    'stroke-2 stroke-black transition-colors',
                    isCompactor
                      ? isHighlighted
                        ? 'fill-[var(--accent-gold)]'
                        : 'fill-white'
                      : isHighlighted
                        ? 'fill-red-600'
                        : 'fill-[var(--text-heading)]'
                  )}
                />
                <circle cx={cx} cy="86" r="6" className="fill-[var(--bg-secondary)]" />
              </g>
            );
          })}
          <text x="18" y="114" className="fill-[var(--text-muted)] text-[10px]">
            Suspension bars span front and rear axle groups
          </text>
        </svg>
        <p className="mt-2 text-[11px] text-[var(--text-muted)] leading-relaxed">{copy.detail}</p>
      </figure>
    </div>
  );
}
