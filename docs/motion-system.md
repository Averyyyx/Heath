# Motion system

Hearth uses a shared motion vocabulary so interface movement stays consistent across light/dark themes and feature areas.

## Tokens

The canonical CSS values live in `src/renderer/src/styles/tokens.css`:

- `--motion-fast` — 120 ms for hover, focus and small control feedback.
- `--motion-normal` — 200 ms for ordinary state changes.
- `--motion-slow` — 320 ms for larger surfaces and panel transitions.
- `--motion-enter` — 280 ms for panel entry.
- `--motion-press` — 80 ms for pressed feedback.
- `--motion-stagger`, `--motion-delay`, `--motion-glow`, `--motion-intro`, `--motion-call`, and `--motion-pulse` are reserved for the corresponding staged and ambient effects.

Use the shared `--ease-standard`, `--ease-out`, `--ease-in-out`, `--ease-smooth`, and `--ease-spring` curves. Do not introduce one-off duration or easing values in CSS transitions and keyframe animation shorthands.

## Framer Motion

Use `src/renderer/src/lib/motion.ts` for Framer Motion transitions. It reads the CSS custom properties at runtime, converts CSS durations and cubic-bezier curves into Framer Motion values, and reduces JavaScript-driven motion when `prefers-reduced-motion: reduce` is active.

The create-space modal uses coordinated parent/child variants so both the backdrop and panel animate on entry and exit. The loading screen, tabs, command palette, welcome overlay, authentication/profile forms, friend lists, settings sections, both space-creation dialogs, channel dialogs, incoming-call modal, and call overlay all use the shared motion tokens. Apply the same token-backed pattern to future modal and panel surfaces.

## Accessibility

`src/renderer/src/styles/base.css` already reduces CSS animation and transition durations for users who request reduced motion. JavaScript-driven transitions must use `motionTransition()`, which applies the same preference. Keep essential state changes understandable without animation.
