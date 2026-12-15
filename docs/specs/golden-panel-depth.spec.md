# Golden Panel — Border & Depth Specification

Status: implemented (`design/golden-panel-depth`)
Scope: every surface using `.gold-steel-border` / `.gold-steel-border-slim` plus the major
panel elevation utilities (`shadow-panel-*`).

## 1. Goals

1. One metallic-gold trim across all panel types (uniform stops, finish, and thickness).
2. Slightly thicker trims without disturbing content proportions.
3. Panels read as distinct, floating surfaces above the animated route background.
4. No continuous animation on every mounted panel; effects stay GPU-safe and reduced-motion safe.
5. Accessible by construction (contrast, focus rings, motion preferences).

## 2. Gold trim tokens

Defined in `packages/theme/src/css/variables.css` and consumed by
`packages/theme/src/css/cards.css`. Components must never hardcode gold stops.

| Token                        | Value       | Role                         |
| :--------------------------- | :---------- | :--------------------------- |
| `--gold-trim-shadow`         | `#5c4004`   | Deep edge shadow stop        |
| `--gold-trim-deep`           | `#7a5406`   | Lower mid-tone stop          |
| `--gold-trim-mid`            | `#a8760b`   | Upper mid-tone stop          |
| `--gold-trim-bright`         | `#e5bc4b`   | Highlight shoulder stop      |
| `--gold-trim-highlight`      | `#fff4c2`   | Specular center stop         |
| `--gold-trim-width`          | `2.75px`    | Default trim thickness       |
| `--gold-trim-width-slim`     | `2.1px`     | Slim trim (taskbar, chips)   |
| `--gold-trim-gradient`       | 115° linear | Canonical perimeter gradient |
| `--gold-trim-gradient-input` | 135° linear | Form-control border gradient |

Gradient geometry: `115deg`, `background-size: 280% 280%`, centered at
`background-position: 50% 50%` at rest. Rendered through the `::before` mask ring
(`padding` = trim width, `mask-composite: exclude`), with `-webkit-mask` /
`-webkit-mask-composite: xor` parity for Safari.

### Motion policy

- **At rest:** static gradient. No keyframes, no `will-change`.
- **Hover / focus-visible:** `gold-trim-sheen 1.8s ease-in-out infinite`
  (50% → 100% → 50% background position). Only the hovered/focused surface animates.
- **Reduced motion:** all trim and logo animations disabled; gradient pinned to
  `50% 50%`, transforms reset.
- This replaces the previous always-on `gold-trim-shine 4.2s` loop that ran on every
  bordered element (123+ on `/hub`), removing continuous compositor work at rest.

## 3. Panel elevation tokens

Defined in `packages/theme/tokens.json` (generated) and mirrored in
`packages/theme/src/css/variables.css`; exposed as Tailwind utilities through
`packages/theme/src/tailwind/preset.ts`.

| Utility              | Token                  | Use                                      |
| :------------------- | :--------------------- | :--------------------------------------- |
| `shadow-panel-sm`    | `--shadow-panel-sm`    | Taskbar pill, page headers, small chrome |
| `shadow-panel`       | `--shadow-panel`       | Default cards, tables, panels            |
| `shadow-panel-lg`    | `--shadow-panel-lg`    | Sidebars, dialogs, floating shells       |
| `shadow-panel-hover` | `--shadow-panel-hover` | Interactive lift (paired with translate) |

Each value is a four-layer stack: contact shadow → ambient shadow → warm gold
halo (`rgba(212, 175, 55, 0.06–0.18)`) → inset top highlight. The gold halo ties the
depth cue back to the brand trim without raising saturation above the industrial
10% ceiling.

`.gold-steel-border:not(.fixed, .absolute, .sticky)` also receives
`box-shadow: var(--shadow-panel)` as a baseline, so every trimmed panel floats even
when it does not carry an elevation utility.

The legacy `shadow-diffusion-*`, `shadow-card`, `shadow-elevated`, and
`shadow-window` tokens were updated to the same layered, warm-neutral family so
non-panel surfaces (popovers, menus, modals) stay visually consistent.

## 4. Applied surfaces

| Surface                   | Class change                                                              |
| :------------------------ | :------------------------------------------------------------------------ |
| `GoldenPanel` default     | `shadow-diffusion-sm` → `shadow-panel`                                    |
| `GoldenPanel` elevated    | `shadow-glass-depth` → `shadow-panel-lg`                                  |
| `GoldenPanel` interactive | `shadow-diffusion-sm/hover:card-hover` → `shadow-panel/hover:panel-hover` |
| `GoldenPanel` subtle      | `shadow-card` → `shadow-panel-sm`                                         |
| `GlassCard` base + hover  | `shadow-window` → `shadow-panel`; accent hover → `panel-hover`            |
| `ui/card`                 | `shadow-glass-depth*` → `shadow-panel*`                                   |
| `PageHeader`              | `shadow-2xs` → `shadow-panel-sm`                                          |
| `ui/data-table`           | `shadow-2xs` → `shadow-panel`                                             |
| Taskbar unified pill      | `shadow-diffusion-sm` → `shadow-panel-sm`                                 |
| Department sidebar        | `shadow-window` → `shadow-panel-lg`                                       |
| Hub `DepartmentCard`      | arbitrary shadow chain → `shadow-panel / hover:shadow-panel-hover`        |

## 5. Accessibility

- Trim is decorative (`::before`, `pointer-events: none`, `aria-hidden` by construction);
  no information is conveyed by border alone.
- Focus-visible rings remain on interactive panels/controls; contrast is unchanged.
- `prefers-reduced-motion: reduce` disables trim shine, logo glints, and lift transforms.
- Transitions move only `transform` / `box-shadow` (compositor-friendly).

## 6. Verification

```bash
pnpm audit:tokens          # 0 violations, approved shadows only
pnpm audit:tailwind        # ≤20 utilities per element
pnpm lint:css-perf         # ≤115 KB raw CSS
pnpm --filter @repo/ui type-check
pnpm --filter portal test -- --testPathPatterns="GlassCard|DepartmentLayout|CoreOperationalModules|TireFleetStatusPanel"
pnpm agent:verify          # full release gate
```

Live checks: computed `border`/`padding` on `.gold-steel-border::before` reads the
2.1px/2.75px widths, `box-shadow` reports the `shadow-panel*` stack, and the console has
no runtime errors on `/hub`.
