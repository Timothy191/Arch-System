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
import type { Transition, Variants } from 'framer-motion';

/**
 * Shared class constants & motion presets for the Control Room excavator activity log.
 * Light-mode only, semantic tokens only; each literal stays ≤ 20 utilities.
 */

/** Field labels: darker + bolder for readability on light glass. */
export const FIELD_LABEL_CLASS =
  'flex items-center gap-1 font-semibold text-[11px] text-[var(--text-heading)] tracking-wide';

/** Numbered section headers ("1. Location & Material", …). */
export const SECTION_HEADER_CLASS =
  'block font-bold text-[11px] text-[var(--text-heading)] uppercase tracking-wider';

/** Golden-bordered section container with hover glow. */
export const SECTION_BOX_CLASS = cn(
  'gold-steel-border gold-steel-border-slim border-accent-gold/55 space-y-2.5 rounded-xl border p-3',
  'bg-[var(--bg-secondary)]/60 shadow-2xs transition-shadow duration-200',
  'hover:shadow-diffusion-sm motion-reduce:transition-none'
);

/** Golden select / input / textarea with animated focus-ring glow. */
export const GOLD_FIELD_CLASS = cn(
  'border-accent-gold/55 w-full rounded-lg border bg-white px-2.5 py-1.5 shadow-2xs',
  'text-xs font-semibold text-[var(--text-heading)]',
  'transition-[border-color,box-shadow] duration-200 motion-reduce:transition-none',
  'hover:border-accent-gold focus:border-accent-gold focus:outline-none',
  'focus:shadow-diffusion-sm focus:ring-accent-gold/35 focus:ring-2'
);

/** Excavator card: gold border, layered 3D shadow, hover lift (reduced-motion safe). */
export const EXCAVATOR_CARD_CLASS = cn(
  'gold-steel-border gold-steel-border-slim relative flex flex-col gap-3 rounded-xl border p-4',
  'border-accent-gold/60 shadow-card bg-gradient-to-b from-white to-[var(--bg-secondary)]',
  'hover:shadow-card-hover transition-[transform,box-shadow] duration-300 hover:-translate-y-0.5',
  'motion-reduce:transform-none motion-reduce:transition-none'
);

/** Inner top highlight line giving the card its raised, bevelled edge. */
export const CARD_TOP_HIGHLIGHT_CLASS =
  'pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-accent-gold/80 to-transparent';

/** Segmented Waste / Coal / Plant / Other selector shell. */
export const MATERIAL_SEGMENT_SHELL_CLASS = cn(
  'flex shrink-0 flex-wrap items-center gap-0.5 rounded-full border p-0.5 shadow-2xs',
  'border-accent-gold/60 bg-[var(--bg-primary)]'
);

export const MATERIAL_SEGMENT_BUTTON_CLASS = cn(
  'relative cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold',
  'transition-colors duration-200 focus-visible:ring-2 focus-visible:outline-none',
  'focus-visible:ring-accent-gold/50 motion-reduce:transition-none'
);

export const MATERIAL_SEGMENT_IDLE_TEXT =
  'text-[var(--text-secondary)] hover:text-[var(--text-heading)]';

/** Selected pill: per-material fill with a clear gold ring border. */
export const MATERIAL_PILL_ACTIVE_STYLE = {
  Waste: 'bg-[var(--accent-blue)] ring-2 ring-accent-gold shadow-xs',
  Coal: 'bg-neutral-800 ring-2 ring-accent-gold shadow-xs',
  Plant: 'bg-accent-green ring-2 ring-accent-gold shadow-xs',
  Other: 'bg-accent-amber ring-2 ring-accent-gold shadow-xs',
} as const;

export const MATERIAL_PILL_PILL_CLASS = 'absolute inset-0 rounded-full';
export const MATERIAL_PILL_ACTIVE_TEXT = 'text-white';

/** Compact machine / loads table. */
export const LOAD_TABLE_CLASS = 'w-full border-collapse text-left text-[11px]';
export const LOAD_TABLE_CAPTION_CLASS = 'sr-only';
export const LOAD_TABLE_HEAD_CELL_CLASS =
  'border-accent-gold/40 border-b px-2 py-1 font-bold text-[var(--text-heading)] uppercase tracking-wide';
export const LOAD_TABLE_CELL_CLASS =
  'border-[var(--border-default)]/50 border-b px-2 py-1 font-medium text-[var(--text-heading)]';
export const LOAD_TABLE_NUM_CELL_CLASS = 'text-right font-mono tabular-nums';
export const LOAD_TABLE_FOOT_CELL_CLASS =
  'border-accent-gold/40 border-t px-2 py-1 font-bold text-[var(--text-heading)]';
export const LOAD_TABLE_WRAPPER_CLASS =
  'overflow-x-auto rounded-lg border border-accent-gold/45 bg-[var(--bg-primary)]';
export const LOAD_TABLE_SMR_INPUT_CLASS =
  'h-5 w-16 rounded border border-accent-gold/50 bg-white px-1.5 text-right font-mono font-semibold text-[11px] text-[var(--text-heading)] focus:border-accent-gold focus:outline-none';
export const LOAD_TABLE_OPERATOR_SELECT_CLASS =
  'h-5 max-w-[120px] rounded border border-accent-gold/50 bg-white px-1 text-[10px] font-medium text-[var(--text-heading)] focus:border-accent-gold focus:outline-none';

/** Staggered fade-in for card sections. Opacity-only under reduced motion via MotionConfig. */
export const SECTION_STAGGER_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: (index: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: 'easeOut', delay: index * 0.07 },
  }),
};

export const PILL_SPRING: Transition = { type: 'spring', stiffness: 520, damping: 38 };
export const REDUCED_MOTION_TRANSITION: Transition = { duration: 0 };

/** Site filter bar & grouped filter chips. */
export const SITE_FILTER_BAR_CLASS = cn(
  'gold-steel-border gold-steel-border-slim border-accent-gold/45 mb-3.5 space-y-2.5',
  'rounded-xl border bg-[var(--bg-secondary)]/55 p-3 shadow-2xs'
);

export const SITE_FILTER_GROUP_CLASS = cn(
  'flex flex-col gap-1.5 rounded-lg border border-accent-gold/35',
  'bg-[var(--bg-primary)]/85 p-2 shadow-2xs'
);

export const SITE_FILTER_GROUP_HEADER_CLASS = cn(
  'inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-md px-2 py-0.5',
  'font-bold text-[10px] uppercase tracking-wider transition-colors',
  'focus-visible:ring-2 focus-visible:ring-accent-gold/50 focus-visible:outline-none'
);

export const SITE_FILTER_CHIP_CLASS = cn(
  'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1',
  'font-semibold text-[11px] transition-all duration-150 motion-reduce:transition-none',
  'focus-visible:ring-2 focus-visible:ring-accent-gold/50 focus-visible:outline-none'
);

export const SITE_FILTER_CHIP_ACTIVE_CLASS =
  'border-accent-gold bg-[var(--accent-blue)] text-white shadow-xs';

export const SITE_FILTER_CHIP_IDLE_CLASS =
  'border-accent-gold/45 bg-white text-[var(--text-heading)] hover:border-accent-gold hover:bg-accent-gold/10';

/** Custom accessible dropdown trigger, listbox menu, and option styles. */
export const DROPDOWN_TRIGGER_CLASS = cn(
  'border-accent-gold/55 flex w-full cursor-pointer items-center justify-between gap-2',
  'rounded-lg border bg-white px-2.5 py-1.5 text-left text-xs font-semibold',
  'text-[var(--text-heading)] shadow-2xs transition-[border-color,box-shadow] duration-200',
  'hover:border-accent-gold focus-visible:border-accent-gold focus-visible:outline-none',
  'focus-visible:ring-2 focus-visible:ring-accent-gold/35 disabled:cursor-not-allowed disabled:opacity-50'
);

export const DROPDOWN_MENU_CLASS = cn(
  'gold-steel-border gold-steel-border-slim border-accent-gold/60 absolute left-0 right-0 z-50 mt-1',
  'max-h-60 overflow-y-auto rounded-lg border bg-white p-1 shadow-lg',
  'focus:outline-none'
);

export const DROPDOWN_OPTION_CLASS = cn(
  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5',
  'text-left text-xs font-medium text-[var(--text-heading)] transition-colors select-none'
);

export const DROPDOWN_OPTION_ACTIVE_CLASS = 'bg-accent-gold/15 text-[var(--text-heading)]';
export const DROPDOWN_OPTION_SELECTED_CLASS =
  'bg-[var(--accent-blue)]/10 font-semibold text-[var(--accent-blue)]';

/** Collapsible card section trigger & content container. */
export const COLLAPSIBLE_TRIGGER_CLASS = cn(
  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg text-left',
  'transition-colors focus-visible:ring-2 focus-visible:ring-accent-gold/50 focus-visible:outline-none'
);

export const COLLAPSIBLE_SUMMARY_CLASS =
  'truncate font-medium text-[11px] text-[var(--text-secondary)]';

export const COLLAPSIBLE_CONTENT_CLASS = 'pt-2.5';

export const DROPDOWN_POPOVER_VARIANTS: Variants = {
  hidden: { opacity: 0, y: -4, scale: 0.98 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.14, ease: 'easeOut' } },
  exit: { opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.1, ease: 'easeIn' } },
};

export const COLLAPSIBLE_PANEL_VARIANTS: Variants = {
  hidden: { opacity: 0, height: 0 },
  visible: { opacity: 1, height: 'auto', transition: { duration: 0.2, ease: 'easeOut' } },
  exit: { opacity: 0, height: 0, transition: { duration: 0.15, ease: 'easeIn' } },
};
