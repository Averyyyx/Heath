export type MotionDuration = 'fast' | 'normal' | 'slow' | 'enter';
export type MotionCurve = 'standard' | 'out' | 'spring';

type Bezier = [number, number, number, number];

const FALLBACK_CURVES: Record<MotionCurve, Bezier> = {
  standard: [0.2, 0.8, 0.2, 1],
  out: [0.16, 1, 0.3, 1],
  spring: [0.2, 0.8, 0.2, 1.12]
};

function readDuration(token: MotionDuration): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0.2;
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue(`--motion-${token}`).trim();
  const amount = Number.parseFloat(raw);
  if (!Number.isFinite(amount)) return 0.2;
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
