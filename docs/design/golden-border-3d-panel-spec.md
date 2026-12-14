# Golden Border & 3D Floating Panel Visual Specification

## 1. Golden Metallic Border Tokens

Defined in `packages/theme/src/css/variables.css` and consumed by
`packages/theme/src/css/cards.css`; mirrored in `packages/theme/src/tokens/glass.ts`.
Components never hardcode gold stops.

- **Default panel trim (`--gold-trim-width`)**: `2.75px`
- **Slim panel / control trim (`--gold-trim-width-slim`)**: `2.1px`
- **Metallic finish gradient (`--gold-trim-gradient`)**: `115deg` brushed-gold multi-stop
  gradient (`#5c4004` → `#7a5406` → `#a8760b` → `#e5bc4b` → `#fff4c2` → `#e5bc4b` →
  `#a8760b` → `#7a5406` → `#5c4004`) with `280% 280%` background size.
- **Motion**: the trim is static at rest (`background-position: 50% 50%`). The
  `gold-trim-sheen` keyframe (`1.8s ease-in-out infinite`) runs only on
  `:hover` / `:focus-visible`, so hundreds of mounted panels no longer animate
  continuously. `prefers-reduced-motion: reduce` disables it entirely.

## 2. 3D Floating Elevation & Depth Cues

- **Resting `.uiverse-card` elevation**:
  - Top inner specular highlight: `inset 0 1.5px 0 0 rgba(255, 255, 255, 0.96)`
  - Bottom warm gold rim: `inset 0 -1px 0 0 rgba(168, 118, 11, 0.12)`
  - Contact shadow: `0 2px 4px rgba(15, 23, 42, 0.08)`
  - Mid elevation shadow: `0 12px 28px -6px rgba(15, 23, 42, 0.14)`
  - Ambient floating shadow: `0 24px 48px -12px rgba(15, 23, 42, 0.12)`
- **Hover lift**: `translateY(-4px) translateZ(0)` with `cubic-bezier(0.16, 1, 0.3, 1)`
  (`220ms`) and a deepened ambient/gold-tinted shadow.
- **Resting `.gold-steel-border` panels**: `box-shadow: var(--shadow-panel)` — the
  four-layer contact → ambient → gold halo → inset-highlight stack from
  `packages/theme/tokens.json`. Components that need a different elevation use the
  `shadow-panel-sm` / `shadow-panel` / `shadow-panel-lg` / `shadow-panel-hover`
  utilities, which override this base shadow.

## 3. Accessibility & Reduced Motion

- `@media (prefers-reduced-motion: reduce)` disables shimmer animations, hover lifts,
  and fixes `background-position: 50% 50%`.
- Focus-visible rings remain unobstructed (`z-index: 25`, `pointer-events: none` on
  `::before`).
- Trim is decorative; no information is conveyed by border alone.

See [`docs/specs/golden-panel-depth.spec.md`](../specs/golden-panel-depth.spec.md) for the
full token table, applied-surface matrix, and verification commands.
