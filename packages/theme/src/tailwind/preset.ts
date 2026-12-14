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

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';

/**
 * MAINTAINABILITY BUDGET (S6) EXCEPTION:
 * Module LOC: ~500 (> 400 LOC limit).
 * Justification: Canonical Tailwind preset serving as the Single Source of Truth (SSOT)
 * for design tokens, OKLCH scales, animation keyframes, and multi-workspace globs.
 * Splitting introduces circular build-phase dependencies across Turborepo packages.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
// packages/theme/src/tailwind -> repo root is 4 levels up
const repoRoot = path.resolve(here, '../../../..');
const at = (p: string) => path.join(repoRoot, p);

const content = [
  at('apps/*/app/**/*.tsx'),
  at('apps/*/components/**/*.tsx'),
  at('apps/*/features/**/*.tsx'),
  at('apps/*/plugins/**/*.tsx'),
  at('packages/ui/src/**/*.tsx'),
  at('packages/theme/src/react/**/*.tsx'),
  at('libs/features/*/ui/src/**/*.tsx'),
  `!${at('**/node_modules/**/*')}`,
  `!${at('**/.next/**/*')}`,
  `!${at('**/.turbo/**/*')}`,
  `!${at('**/dist/**/*')}`,
  `!${at('**/coverage/**/*')}`,
  `!${at('**/storybook-static/**/*')}`,
  `!${at('**/*.d.ts')}`,
  `!${at('**/*.test.{ts,tsx}')}`,
  `!${at('**/*.spec.{ts,tsx}')}`,
  `!${at('**/*.stories.{ts,tsx}')}`,
  `!${at('**/__tests__/**/*')}`,
  `!${at('**/__mocks__/**/*')}`,
  `!${at('apps/portal/features/analytics/components/ReportTemplate.tsx')}`,
  `!${at('apps/portal/components/WebVitalsReporter.tsx')}`,
  `!${at('apps/portal/components/control-room/C66MachineOperatorScanner.tsx')}`,
];

/**
 * Wraps a CSS custom property so Tailwind opacity modifiers (`bg-dept-drilling/10`)
 * generate valid CSS. Plain token strings are opaque to Tailwind v3 — alpha
 * modifiers on them are silently dropped. color-mix keeps the token as the SSOT.
 */
const withAlpha = (token: string): string =>
  (({ opacityValue }: { opacityValue?: number | string }) =>
    opacityValue === undefined
      ? `var(${token})`
      : `color-mix(in srgb, var(${token}) calc(${opacityValue} * 100%), transparent)`) as unknown as string;

const archTheme: Config = {
  content,
  safelist: [
    // Dynamic classNames constructed at runtime (badgeColor, availabilityClass, etc.)
    // must be safelisted or purged. Prefer static lookup maps long-term.
    {
      pattern:
        /^(bg|text|border)-(accent|arch|dept)-(blue|gold|red|green|amber|charcoal|emerald|mint|slate|neutral)/,
    },
    {
      pattern:
        /^(bg|text|border)-(accent|arch)-(blue|gold|red|green|amber)\/(5|10|15|20|25|30|40|50)$/,
    },
  ],
  future: {
    hoverOnlyWhenSupported: true,
  },
  prefix: '',
  theme: {
    container: {
      center: true,
      padding: {
        DEFAULT: '1rem', // 16px mobile
        lg: '1.5rem', // 24px desktop
      },
      screens: {
        '2xl': '1400px',
      },
    },
    extend: {
      spacing: {
        '0.5x': '2px',
        xs: '4px',
        sm: '8px',
        md: '16px',
        lg: '24px',
        xl: '32px',
        '2xl': '40px',
        '3xl': '48px',
        '4xl': '64px',
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'IBM Plex Sans', 'Arial', 'Helvetica', 'sans-serif'],
        mono: [
          'var(--font-mono)',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
        heading: [
          'var(--font-display)',
          'var(--font-sans)',
          'IBM Plex Sans',
          'Arial',
          'Helvetica',
          'sans-serif',
        ],
        anurati: ['var(--font-display)', 'var(--font-sans)', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Arch palette — direct CSS variable references
        arch0: 'var(--arch0)',
        arch1: 'var(--arch1)',
        arch2: 'var(--arch2)',
        arch3: 'var(--arch3)',
        arch4: 'var(--arch4)',
        arch5: 'var(--arch5)',
        arch6: 'var(--arch6)',
        arch7: 'var(--arch7)',
        arch8: 'var(--arch8)',
        arch9: 'var(--arch9)',
        arch10: 'var(--arch10)',
        arch11: 'var(--arch11)',
        arch12: 'var(--arch12)',
        arch13: 'var(--arch13)',
        arch14: 'var(--arch14)',
        arch15: 'var(--arch15)',

        // Semantic aliases
        'bg-primary': withAlpha('--bg-primary'),
        'bg-secondary': withAlpha('--bg-secondary'),
        'bg-tertiary': withAlpha('--bg-tertiary'),

        'overlay-dim': withAlpha('--overlay-dim'),
        'overlay-subtle': withAlpha('--overlay-subtle'),
        'overlay-medium': withAlpha('--overlay-medium'),

        'border-subtle': withAlpha('--border-subtle'),
        'border-default': withAlpha('--border-default'),
        'border-emphasis': withAlpha('--border-emphasis'),

        'text-muted': withAlpha('--text-muted'),
        'text-secondary': withAlpha('--text-secondary'),
        'text-body': withAlpha('--text-body'),
        'text-primary': withAlpha('--text-primary'),
        'text-heading': withAlpha('--text-heading'),

        // @deprecated Tier 3 aliases — removed after migration to accent-blue
        // accent-cyan, accent-indigo, accent-violet → use accent-blue
        // accent-alert → use accent-red

        // Corporate Brand Colors
        'brand-blue': withAlpha('--arch-brand-blue'),
        'brand-blue-hover': withAlpha('--arch-brand-blue-hover'),

        // macOS system & Arch metallic gold accent colors
        'accent-charcoal': withAlpha('--accent-charcoal'),
        'accent-blue': withAlpha('--accent-blue'),
        'accent-gold': withAlpha('--accent-gold'),
        'accent-gold-hover': withAlpha('--accent-gold-hover'),
        'accent-red': withAlpha('--accent-red'),
        'accent-green': withAlpha('--accent-green'),
        'accent-amber': withAlpha('--accent-amber'),
        'accent-emerald': withAlpha('--accent-green'),

        // macOS traffic light colors
        'mac-close': withAlpha('--mac-close'),
        'mac-minimize': withAlpha('--mac-minimize'),
        'mac-zoom': withAlpha('--mac-zoom'),

        // Glass / vibrancy surface colors
        'glass-surface': withAlpha('--glass-surface'),
        'glass-surface-hover': withAlpha('--glass-surface-hover'),
        'glass-surface-strong': withAlpha('--glass-surface-strong'),
        'glass-border': withAlpha('--glass-border'),
        'glass-video': withAlpha('--glass-video-surface'),
        'glass-video-hover': withAlpha('--glass-video-surface-hover'),

        'text-on-glass': withAlpha('--text-on-glass'),
        'text-on-glass-muted': withAlpha('--text-on-glass-muted'),
        'text-on-glass-video': withAlpha('--text-on-glass-video'),
        'text-on-glass-video-muted': withAlpha('--text-on-glass-video-muted'),

        vibrancy: withAlpha('--vibrancy-surface'),

        // Arch semantic namespace — for production-ready theme consistency
        arch: {
          surface: {
            primary: withAlpha('--bg-primary'), // --arch0 #ffffff
            secondary: withAlpha('--bg-secondary'), // --arch1 #ffffff
            tertiary: withAlpha('--bg-tertiary'), // --arch2 #e8e8ed
          },
          text: {
            primary: withAlpha('--text-heading'), // --arch11 #1d1d1f
            secondary: withAlpha('--text-body'), // --arch10 #3a3a3c
            tertiary: withAlpha('--text-muted'), // --arch8 #a1a1a6
          },
          border: {
            primary: withAlpha('--border-default'), // --arch5
            subtle: withAlpha('--border-subtle'), // --arch4
            emphasis: withAlpha('--border-emphasis'), // --arch6
          },
          accent: {
            charcoal: withAlpha('--accent-charcoal'), // --arch13 #1c1c1e
            blue: withAlpha('--accent-blue'), // deprecated alias → metallic gold
            gold: withAlpha('--accent-gold'), // canonical metallic gold #d4af37
            red: withAlpha('--accent-red'), // --arch12 #d22118
            green: withAlpha('--accent-green'), // --arch14 #34c759
          },
        },

        // DESIGN.md Color System Tokens (Phase I Promotion)
        'color-bg-base': withAlpha('--color-bg-base'),
        'color-bg-elevated': withAlpha('--color-bg-elevated'),
        'color-bg-sunken': withAlpha('--color-bg-sunken'),
        'color-border-subtle': withAlpha('--color-border-subtle'),
        'color-border-focus': withAlpha('--color-border-focus'),
        'color-text-primary': withAlpha('--color-text-primary'),
        'color-text-secondary': withAlpha('--color-text-secondary'),
        'color-text-tertiary': withAlpha('--color-text-tertiary'),
        'color-action-primary': withAlpha('--color-action-primary'),
        'color-action-primary-hover': withAlpha('--color-action-primary-hover'),
        'color-status-positive': withAlpha('--color-status-positive'),
        'color-status-warning': withAlpha('--color-status-warning'),
        'color-status-danger': withAlpha('--color-status-danger'),
        'color-accent-subtle': withAlpha('--color-accent-subtle'),

        // Backdrop token
        'backdrop-dim': withAlpha('--backdrop-dim'),

        // shadcn/ui HSL variable colors
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        success: {
          DEFAULT: withAlpha('--success'),
          foreground: 'hsl(var(--success-foreground))',
        },
        warning: {
          DEFAULT: withAlpha('--warning'),
          foreground: 'hsl(var(--warning-foreground))',
        },
        danger: {
          DEFAULT: withAlpha('--danger'),
          foreground: 'hsl(var(--danger-foreground))',
        },
        info: {
          DEFAULT: withAlpha('--info'),
          foreground: 'hsl(var(--info-foreground))',
        },

        // Tremor chart component colors
        tremor: {
          brand: {
            faint: 'hsl(var(--tremor-brand-faint))',
            muted: 'hsl(var(--tremor-brand-muted))',
            subtle: 'hsl(var(--tremor-brand-subtle))',
            DEFAULT: 'hsl(var(--tremor-brand-default))',
            emphasis: 'hsl(var(--tremor-brand-emphasis))',
            inverted: 'hsl(var(--tremor-brand-inverted))',
          },
          background: {
            muted: 'hsl(var(--tremor-background-muted))',
            subtle: 'hsl(var(--tremor-background-subtle))',
            DEFAULT: 'hsl(var(--tremor-background-default))',
            emphasis: 'hsl(var(--tremor-background-emphasis))',
          },
          border: {
            DEFAULT: 'hsl(var(--tremor-border-default))',
          },
          ring: {
            DEFAULT: 'hsl(var(--tremor-ring-default))',
          },
          content: {
            subtle: 'hsl(var(--tremor-content-subtle))',
            DEFAULT: 'hsl(var(--tremor-content-default))',
            emphasis: 'hsl(var(--tremor-content-emphasis))',
            strong: 'hsl(var(--tremor-content-strong))',
            inverted: 'hsl(var(--tremor-content-inverted))',
          },
        },
        hud: {
          DEFAULT: 'var(--color-bg-hud)',
          border: 'var(--color-border-hud)',
          'text-primary': 'var(--color-text-hud-primary)',
          'text-secondary': 'var(--color-text-hud-secondary)',
          'text-tertiary': 'var(--color-text-hud-tertiary)',
        },

        // Department-specific accent colors
        dept: {
          drilling: withAlpha('--dept-drilling'),
          production: withAlpha('--dept-production'),
          'access-control': withAlpha('--dept-access-control'),
          engineering: withAlpha('--dept-engineering'),
          'control-room': withAlpha('--dept-control-room'),
          admin: withAlpha('--dept-admin'),
        },
      },
      opacity: {
        'focus-dim': 'var(--opacity-focus-dim)',
        disabled: 'var(--opacity-disabled)',
        hover: 'var(--opacity-hover)',
      },
      cursor: {
        auto: 'var(--cursor-arch)',
        default: 'var(--cursor-arch)',
        pointer: 'var(--cursor-arch-pointer)',
        grab: 'var(--cursor-arch-pointer)',
        grabbing: 'var(--cursor-arch-pointer)',
        wait: 'var(--cursor-arch-wait)',
        progress: 'var(--cursor-arch-wait)',
      },
      blur: {
        'focus-dim': 'var(--blur-focus-dim)',
      },
      backdropBlur: {
        xl: '24px',
        'focus-dim': 'var(--blur-focus-dim)',
      },
      boxShadow: {
        sm: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        window: 'var(--shadow-window)',
        'glow-blue': 'var(--shadow-glow-blue)',
        'diffusion-sm': 'var(--shadow-diffusion-sm)',
        'diffusion-md': 'var(--shadow-diffusion-md)',
        'diffusion-lg': 'var(--shadow-diffusion-lg)',
        'diffusion-xl': 'var(--shadow-diffusion-xl)',
        'diffusion-cyan': '0 0 20px rgba(28, 28, 30, 0.18), 0 0 60px rgba(28, 28, 30, 0.06)',
        'panel-sm': 'var(--shadow-panel-sm)',
        panel: 'var(--shadow-panel)',
        'panel-lg': 'var(--shadow-panel-lg)',
        'panel-hover': 'var(--shadow-panel-hover)',
        card: 'var(--shadow-card)',
        'card-hover': 'var(--shadow-card-hover)',
        elevated: 'var(--shadow-elevated)',
        'glow-primary': 'var(--shadow-glow-primary)',
        'glow-electric': 'var(--shadow-glow-electric)',
        'glow-mint': 'var(--shadow-glow-mint)',
        // Tremor-compatible shadows
        'tremor-input': '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        'tremor-card': '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
        'tremor-dropdown': '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
        // Custom volumetric glass shadows
        'glass-depth':
          '0 1px 2px rgba(0,0,0,0.02), 0 4px 12px rgba(0,0,0,0.03), 0 12px 32px rgba(0,0,0,0.03), 0 20px 48px rgba(0,0,0,0.04), inset 0 0.5px 0 rgba(255,255,255,0.7)',
        'glass-depth-hover':
          '0 2px 4px rgba(0,0,0,0.02), 0 6px 16px rgba(0,0,0,0.04), 0 16px 40px rgba(0,0,0,0.04), 0 28px 64px rgba(0,0,0,0.05), inset 0 0.5px 0 rgba(255,255,255,0.7), inset 0 -0.5px 0 rgba(255,255,255,0.15)',
        'glass-depth-active':
          '0 1px 2px rgba(0,0,0,0.02), 0 2px 6px rgba(0,0,0,0.03), 0 6px 16px rgba(0,0,0,0.03), 0 10px 24px rgba(0,0,0,0.04), inset 0 0.5px 0 rgba(255,255,255,0.7), inset 0 -0.5px 0 rgba(255,255,255,0.15)',
        'liquid-depth-hover':
          '0 4px 6px -1px rgba(0,0,0,0.01), 0 24px 48px -8px rgba(0,0,0,0.03), 0 48px 96px -12px rgba(0,0,0,0.05)',
      },
      transitionTimingFunction: {
        glass: 'cubic-bezier(0.2, 0, 0, 1)',
        'liquid-inertia': 'cubic-bezier(0.25, 1.15, 0.45, 1)',
        'ease-out-smooth': 'cubic-bezier(0.16, 1, 0.3, 1)',
        'mac-standard': 'cubic-bezier(0.2, 0, 0, 1)',
        'mac-decelerate': 'cubic-bezier(0.16, 1, 0.3, 1)',
        'mac-accelerate': 'cubic-bezier(0.32, 0, 0.67, 0)',
        'mac-fluid': 'cubic-bezier(0.25, 1, 0.5, 1)',
      },
      fontSize: {
        '2xs': ['0.625rem', { lineHeight: '0.875rem' }],
        '3xs': ['0.5625rem', { lineHeight: '0.75rem' }],
        'tremor-label': ['0.75rem', { lineHeight: '1rem' }],
        'tremor-default': ['0.875rem', { lineHeight: '1.25rem' }],
        'tremor-title': ['1.125rem', { lineHeight: '1.75rem' }],
        'tremor-metric': ['1.875rem', { lineHeight: '2.25rem' }],

        // Fluid typography scaling (CSS clamp() smooth transitions from mobile to ultra-wide)
        'fluid-2xs': ['clamp(0.625rem, 0.58rem + 0.2vw, 0.6875rem)', { lineHeight: '1rem' }],
        'fluid-xs': ['clamp(0.7rem, 0.65rem + 0.25vw, 0.75rem)', { lineHeight: '1rem' }],
        'fluid-sm': ['clamp(0.8rem, 0.75rem + 0.25vw, 0.875rem)', { lineHeight: '1.25rem' }],
        'fluid-base': ['clamp(0.925rem, 0.875rem + 0.25vw, 1rem)', { lineHeight: '1.5rem' }],
        'fluid-lg': ['clamp(1.05rem, 0.95rem + 0.5vw, 1.125rem)', { lineHeight: '1.75rem' }],
        'fluid-xl': ['clamp(1.15rem, 1rem + 0.75vw, 1.25rem)', { lineHeight: '1.75rem' }],
        'fluid-2xl': ['clamp(1.35rem, 1.15rem + 1vw, 1.5rem)', { lineHeight: '2rem' }],
        'fluid-3xl': ['clamp(1.6rem, 1.35rem + 1.25vw, 1.875rem)', { lineHeight: '2.25rem' }],
        'fluid-4xl': ['clamp(1.9rem, 1.55rem + 1.75vw, 2.25rem)', { lineHeight: '2.5rem' }],
        'fluid-5xl': ['clamp(2.25rem, 1.75rem + 2.5vw, 3rem)', { lineHeight: '1.15' }],
        'fluid-6xl': ['clamp(2.75rem, 2rem + 3.75vw, 3.75rem)', { lineHeight: '1.1' }],
      },
      borderRadius: {
        xs: 'var(--radius-xs)',
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        card: 'var(--radius-card)',
        window: 'var(--radius-window)',
        full: 'var(--radius-full)',
      },
      keyframes: {
        marquee: {
          from: { transform: 'translateX(0)' },
          to: { transform: 'translateX(calc(-100% - var(--gap, 1rem)))' },
        },
        'marquee-vertical': {
          from: { transform: 'translateY(0)' },
          to: { transform: 'translateY(calc(-100% - var(--gap, 1rem)))' },
        },
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(16px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'float-slow': {
          '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
          '33%': { transform: 'translate(10%, 10%) scale(1.1)' },
          '66%': { transform: 'translate(-5%, 15%) scale(0.9)' },
        },
        'float-delayed': {
          '0%, 100%': { transform: 'translate(0, 0) scale(1.1)' },
          '33%': { transform: 'translate(-10%, -10%) scale(0.9)' },
          '66%': { transform: 'translate(5%, -15%) scale(1)' },
        },
        'grid-drift': {
          '0%': { backgroundPosition: '0 0' },
          '100%': { backgroundPosition: '40px 40px' },
        },
        'pulse-slow': {
          '0%, 100%': { opacity: '0.3', transform: 'scale(1)' },
          '50%': { opacity: '0.6', transform: 'scale(1.2)' },
        },
        'ken-burns': {
          '0%': { transform: 'scale(1) translate(0, 0)' },
          '50%': { transform: 'scale(1.08) translate(-1%, -1%)' },
          '100%': { transform: 'scale(1) translate(0, 0)' },
        },
        'window-open': {
          '0%': { transform: 'scale(0.96) translateY(4px)', opacity: '0' },
          '100%': { transform: 'scale(1) translateY(0)', opacity: '1' },
        },
        'sheet-reveal': {
          '0%': { transform: 'translateY(-8px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        'traffic-pulse': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.7' },
        },
        'gradient-shift': {
          '0%, 100%': { opacity: '0.2', transform: 'translateX(-5%)' },
          '50%': { opacity: '0.4', transform: 'translateX(5%)' },
        },
        'pulse-glow': {
          '0%, 100%': { opacity: '0.15', transform: 'scale(1)' },
          '50%': { opacity: '0.25', transform: 'scale(1.05)' },
        },
        float: {
          '0%, 100%': { transform: 'translate(0, 0)' },
          '25%': { transform: 'translate(10px, -20px)' },
          '50%': { transform: 'translate(-15px, -40px)' },
          '75%': { transform: 'translate(20px, -60px)' },
        },
        'liquid-swell': {
          '0%, 100%': { borderRadius: '20px' },
          '50%': { borderRadius: '24px 18px 26px 16px' },
        },
        'liquid-sheen': {
          '0%': { transform: 'translate3d(-100%, -100%, 0) rotate(25deg)' },
          '100%': { transform: 'translate3d(100%, 100%, 0) rotate(25deg)' },
        },
        'mercury-flow': {
          '0%, 100%': {
            transform: 'translate3d(0, 0, 0) scale(1)',
            filter: 'saturate(1)',
          },
          '50%': {
            transform: 'translate3d(1px, -2px, 0) scale(1.02)',
            filter: 'saturate(1.15)',
          },
        },
        'status-glow-pulse': {
          '0%, 100%': {
            boxShadow: '0 0 8px rgba(28, 28, 30, 0.2), inset 0 0 4px rgba(28, 28, 30, 0.1)',
          },
          '50%': {
            boxShadow: '0 0 20px rgba(28, 28, 30, 0.6), inset 0 0 10px rgba(28, 28, 30, 0.3)',
          },
        },
        shine: {
          '0%': { backgroundPosition: '0% 0%' },
          '50%': { backgroundPosition: '100% 100%' },
          to: { backgroundPosition: '0% 0%' },
        },
      },
      animation: {
        shine: 'shine var(--duration) infinite linear',
        marquee: 'marquee var(--duration, 40s) infinite linear',
        'marquee-vertical': 'marquee-vertical var(--duration, 40s) linear infinite',
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'fade-in': 'fade-in 0.8s ease-out 0.5s both',
        'float-slow': 'float-slow 20s infinite ease-in-out',
        'float-delayed': 'float-delayed 25s infinite ease-in-out',
        'grid-drift': 'grid-drift 10s linear infinite',
        'pulse-slow': 'pulse-slow 15s infinite ease-in-out',
        'ken-burns': 'ken-burns 20s ease-in-out infinite',
        'gradient-shift': 'gradient-shift 8s ease-in-out infinite',
        'pulse-glow': 'pulse-glow 6s ease-in-out infinite',
        float: 'float 15s ease-in-out infinite',
        'window-open': 'window-open 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'sheet-reveal': 'sheet-reveal 0.24s cubic-bezier(0.2, 0, 0, 1) forwards',
        'traffic-pulse': 'traffic-pulse 2s ease-in-out infinite',
        'liquid-swell': 'liquid-swell 8s ease-in-out infinite',
        'liquid-sheen': 'liquid-sheen 6s cubic-bezier(0.2, 0, 0, 1) infinite',
        'mercury-flow': 'mercury-flow 12s ease-in-out infinite',
        'status-glow': 'status-glow-pulse 3s ease-in-out infinite',
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default archTheme;
