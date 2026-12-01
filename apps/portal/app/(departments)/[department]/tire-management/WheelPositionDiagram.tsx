'use client';

/* cspell:ignore Tyre Waterbowser */

import { cn } from '@repo/ui/lib/utils';
import { resolveVehicleLayout, TIRE_POSITIONS, type VehicleLayoutKey } from './tire-constants';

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

type WheelCoordMap = Readonly<
  Record<(typeof TIRE_POSITIONS)[number], { x: number; y: number; glyph: string }>
>;

const RDT_TOP_WHEELS: WheelCoordMap = {
  'Front Left': { x: 36, y: 54, glyph: 'FL' },
  'Front Right': { x: 204, y: 54, glyph: 'FR' },
  'Rear Outer Left': { x: 8, y: 190, glyph: 'OL' },
  'Rear Inner Left': { x: 64, y: 190, glyph: 'IL' },
  'Rear Inner Right': { x: 176, y: 190, glyph: 'IR' },
  'Rear Outer Right': { x: 232, y: 190, glyph: 'OR' },
};

const STACKED_TOP_WHEELS: WheelCoordMap = {
  'Front Left': { x: 36, y: 38, glyph: 'FL' },
  'Front Right': { x: 204, y: 38, glyph: 'FR' },
  'Rear Outer Left': { x: 36, y: 132, glyph: 'OL' },
  'Rear Outer Right': { x: 204, y: 132, glyph: 'OR' },
  'Rear Inner Left': { x: 36, y: 198, glyph: 'IL' },
  'Rear Inner Right': { x: 204, y: 198, glyph: 'IR' },
};

const SIDE_WHEELS: Readonly<Record<VehicleLayoutKey, readonly number[]>> = {
  ADT: [58, 204, 260],
  RDT: [64, 248],
  Grader: [58, 204, 260],
  FuelBowser: [58, 204, 260],
  Waterbowser: [58, 204, 260],
  Compactor: [64, 248],
};

const LAYOUT_COPY: Readonly<Record<VehicleLayoutKey, { title: string; detail: string }>> = {
  ADT: {
    title: 'ADT · Articulated Dump Truck',
    detail: '2 front tyres · 4 rear tyres in stacked tandem pairs (OL/OR above IL/IR)',
  },
  RDT: {
    title: 'RDT · Rigid Dump Truck',
    detail: '2 front tyres · 4 rear tyres in dual pairs, aligned in 2 side-view sets',
  },
  Grader: {
    title: 'Grader · Motor Grader',
    detail: '2 front tyres · 4 rear tyres in stacked tandem pairs (OL/OR above IL/IR)',
  },
  FuelBowser: {
    title: 'Fuel Bowser · Service & Fuel Truck',
    detail: '2 front tyres · 4 rear tyres in stacked tandem pairs (OL/OR above IL/IR)',
  },
  Waterbowser: {
    title: 'Waterbowser · Water Spray Truck',
    detail: '2 front tyres · 4 rear tyres in stacked tandem pairs (OL/OR above IL/IR)',
  },
  Compactor: {
    title: 'Compactor · Roller Compactor',
    detail: '2 front wheels · 4 rear wheels, aligned in 2 side-view sets',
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
  const isRdt = resolvedLayout === 'RDT';
  const topWheels = isRdt ? RDT_TOP_WHEELS : STACKED_TOP_WHEELS;

  const handleKeyDown = (event: React.KeyboardEvent<SVGGElement>, position: string) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onChange(position);
    }
  };

  return (
    <div className={cn('grid grid-cols-1 gap-4 md:grid-cols-2', className)}>
      <figure
        className={cn(
          'gold-steel-border gold-steel-border-slim rounded-xl border border-[var(--border-default)] bg-white p-3',
          className
        )}
      >
        <figcaption className="mb-2 font-semibold text-[11px] text-[var(--text-secondary)] uppercase tracking-wider">
          Plan view · select a wheel
        </figcaption>
        <svg
          viewBox="0 0 280 300"
          role="group"
          aria-label="Vehicle wheel position plan view"
          data-layout={resolvedLayout}
          className="mx-auto h-64 w-auto"
        >
          <text
            x="140"
            y={isRdt ? 24 : 22}
            textAnchor="middle"
            className="fill-[var(--text-muted)] font-semibold text-[11px]"
          >
            FRONT
          </text>
          {isRdt ? (
            <>
              <rect
                x="48"
                y="78"
                width="184"
                height="12"
                rx="3"
                className="fill-[var(--text-muted)]/40"
              />
              <rect
                x="20"
                y="214"
                width="240"
                height="12"
                rx="3"
                className="fill-[var(--text-muted)]/40"
              />
              <rect
                x="132"
                y="84"
                width="16"
                height="136"
                rx="6"
                className="fill-[var(--text-muted)]/25"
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
          {TIRE_POSITIONS.map((position) => {
            const wheel = topWheels[position];
            const isSelected = value === position;
            // Compactor renders plain wheel outlines with no tyre tread detailing
            return (
              <g
                key={position}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Select ${position} wheel position`}
                onClick={() => onChange(position)}
                onKeyDown={(event) => handleKeyDown(event, position)}
                className="cursor-pointer focus-visible:outline-none"
              >
                <rect
                  x={wheel.x}
                  y={wheel.y}
                  width={WHEEL_WIDTH}
                  height={WHEEL_HEIGHT}
                  rx="7"
                  className={cn(
                    'stroke-2 transition-colors',
                    isCompactor
                      ? isSelected
                        ? 'fill-[var(--accent-gold)] stroke-[var(--accent-gold-hover)]'
                        : 'fill-white stroke-[var(--accent-gold)]/60 hover:fill-[var(--bg-secondary)]'
                      : isSelected
                        ? 'fill-red-600 stroke-red-700'
                        : 'fill-[var(--text-heading)] stroke-[var(--text-secondary)] hover:fill-[var(--text-secondary)]'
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
            y={isRdt ? 286 : 282}
            textAnchor="middle"
            className="fill-[var(--text-muted)] font-semibold text-[11px]"
          >
            REAR
          </text>
        </svg>
      </figure>

      <figure
        className={cn(
          'gold-steel-border gold-steel-border-slim rounded-xl border border-[var(--border-default)] bg-white p-3',
          className
        )}
      >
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
            return (
              <g key={`${resolvedLayout}-side-${cx}`} data-testid="side-view-wheel">
                <circle
                  cx={cx}
                  cy="86"
                  r="16"
                  className={cn(
                    'stroke-2 transition-colors',
                    isCompactor
                      ? isHighlighted
                        ? 'fill-[var(--accent-gold)] stroke-[var(--accent-gold-hover)]'
                        : 'fill-white stroke-[var(--accent-gold)]/60'
                      : isHighlighted
                        ? 'fill-red-600 stroke-red-700'
                        : 'fill-[var(--text-heading)] stroke-[var(--text-secondary)]'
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
