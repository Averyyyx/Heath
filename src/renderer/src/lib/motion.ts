export type MotionDuration = 'press' | 'fast' | 'normal' | 'slow' | 'enter' | 'stagger' | 'delay' | 'glow' | 'intro' | 'call' | 'pulse';
export type MotionCurve = 'standard' | 'out' | 'in-out' | 'smooth' | 'linear' | 'spring';

type Bezier = [number, number, number, number];

const FALLBACK_DURATIONS: Record<MotionDuration, number> = {
  press: 0.08,
  fast: 0.12,
  normal: 0.2,
  slow: 0.32,
  enter: 0.28,
  stagger: 0.35,
  delay: 0.4,
  glow: 0.65,
  intro: 0.9,
  call: 1.2,
  pulse: 1.8
};

const FALLBACK_CURVES: Record<MotionCurve, Bezier> = {
  standard: [0.2, 0.8, 0.2, 1],
  out: [0.16, 1, 0.3, 1],
  'in-out': [0.42, 0, 0.58, 1],
  smooth: [0.2, 0.8, 0.2, 1],
  linear: [0, 0, 1, 1],
  spring: [0.2, 0.8, 0.2, 1.12]
};

function readDuration(token: MotionDuration): number {
  const fallback = FALLBACK_DURATIONS[token];
  if (typeof window === 'undefined' || typeof document === 'undefined') return fallback;
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue(`--motion-${token}`).trim();
  const amount = Number.parseFloat(raw);
  if (!Number.isFinite(amount)) return fallback;
  return raw.endsWith('ms') ? amount / 1000 : amount;
}

function readCurve(token: MotionCurve): Bezier {
  if (typeof window === 'undefined' || typeof document === 'undefined') return FALLBACK_CURVES[token];
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue(`--ease-${token}`).trim();
  const match = raw.match(/^cubic-bezier\(([^)]+)\)$/);
  if (!match) return FALLBACK_CURVES[token];
  const values = match[1].split(',').map((value) => Number(value.trim()));
  if (values.length !== 4 || values.some((value) => !Number.isFinite(value))) return FALLBACK_CURVES[token];
  return values as Bezier;
}

export function motionTransition(duration: MotionDuration = 'normal', curve: MotionCurve = 'standard') {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return {
    duration: reduced ? 0.01 : readDuration(duration),
    ease: readCurve(curve)
  };
}
