# Golden Border & 3D Floating Panel Visual Specification

## 1. Golden Metallic Border Tokens

Defined in `packages/theme/src/css/cards.css` and mirrored in `packages/theme/src/tokens/glass.ts`:

- **Default panel border (`--gold-border-width`)**: `2.75px`
- **Slim panel / control border (`.gold-steel-border-slim`)**: `2.1px`
- **Metallic finish gradient**: `115deg` brushed-gold multi-stop gradient (`#5c4004` → `#7a5406` → `#a8760b` → `#e5bc4b` → `#fff4c2` → `#e5bc4b` → `#a8760b` → `#7a5406` → `#5c4004`) with `280% 280%` background size and `gold-trim-shine` (`4.2s ease-in-out infinite`) / `gold-shimmer` (`1.8s ease-in-out infinite` on hover/focus).

## 2. 3D Floating Elevation & Depth Cues

- **Resting `.uiverse-card` elevation**:
  - Top inner specular highlight: `inset 0 1.5px 0 0 rgba(255, 255, 255, 0.96)`
  - Bottom warm gold rim: `inset 0 -1px 0 0 rgba(168, 118, 11, 0.12)`
  - Contact shadow: `0 2px 4px rgba(15, 23, 42, 0.08)`
  - Mid elevation shadow: `0 12px 28px -6px rgba(15, 23, 42, 0.14)`
  - Ambient floating shadow: `0 24px 48px -12px rgba(15, 23, 42, 0.12)`
- **Hover lift**: `translateY(-4px) translateZ(0)` with `cubic-bezier(0.16, 1, 0.3, 1)` (`220ms`) and deepened ambient/gold-tinted shadow.
- **Resting `.gold-steel-border` panels**: `0 2px 6px rgba(15, 23, 42, 0.07)`, `0 12px 28px -8px rgba(15, 23, 42, 0.13)`, and `0 0 0 1px rgba(168, 118, 11, 0.16)`.

## 3. Accessibility & Reduced Motion

- `@media (prefers-reduced-motion: reduce)` disables shimmer animations and fixes `background-position: 50% 50%`.
- Focus-visible rings remain unobstructed (`z-index: 25`, `pointer-events: none` on `::before`).
