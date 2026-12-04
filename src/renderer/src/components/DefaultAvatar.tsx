import type { CSSProperties } from 'react';

const BACKGROUNDS = [
  '#C96442', '#5F8A7E', '#7D779D', '#B38A5A', '#5E7C9B', '#B56D75',
  '#6F9072', '#8D7A64', '#4F8A8F', '#9A758F', '#8C9462', '#6C7B9A'
];

// Simple filled shapes: they stay legible at 28-40 px, unlike thin line art.
const MOTIFS = [
  <path key="flame" d="M24 5c2 8 11 12 11 22a11 11 0 0 1-22 0c0-5 3-9 6-12 0 4 2 6 4 6-1-5-1-10 1-16Z" />,
  <path key="leaf" d="M9 39C9 21 21 9 39 9c0 18-12 30-30 30Z" />,
  <path key="mountain" d="M3 39 17 13l9 14 5-8 14 20H3Z" />,
  <path key="moon" d="M30 7a17 17 0 1 0 11 30A14 14 0 0 1 30 7Z" />,
  <g key="sun"><circle cx="24" cy="24" r="8" /><path d="M24 5v6M24 37v6M5 24h6M37 24h6M10.6 10.6l4.2 4.2M33.2 33.2l4.2 4.2M37.4 10.6l-4.2 4.2M14.8 33.2l-4.2 4.2" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></g>,
  <path key="spark" d="M24 4c1.5 11 5 15 16 16.5C29 22 25.5 26 24 44c-1.5-18-5-22-16-23.5C19 19 22.5 15 24 4Z" />,
  <path key="drop" d="M24 5c9 11 13 17 13 23a13 13 0 0 1-26 0c0-6 4-12 13-23Z" />,
  <path key="wave" d="M5 20c5-8 9-8 14 0s9 8 14 0 7-6 10-3v9c-3-3-5-3-10 3s-9 8-14 0-9-8-14 0Z" />,
  <path key="heart" d="M24 41S7 31 7 19a8.5 8.5 0 0 1 17-3 8.5 8.5 0 0 1 17 3c0 12-17 22-17 22Z" />,
  <path key="gem" d="M24 5 41 17 24 43 7 17 24 5Z" />,
  <path key="bolt" d="M28 3 9 27h13l-3 18 20-26H26L28 3Z" />,
  <g key="cup"><path d="M8 17h27v7a13.5 13.5 0 0 1-27 0v-7Z" /><path d="M35 20h3a5 5 0 0 1 0 10h-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></g>
];

export function DefaultAvatar({ preset = 0, size = 36 }: { preset?: number | null; size?: number }) {
  const index = Number.isInteger(preset) ? Math.abs(Number(preset)) % MOTIFS.length : 0;
  const style: CSSProperties = { width: size, height: size, minWidth: size, background: BACKGROUNDS[index] };
  return <span className="hr-default-avatar" style={style} aria-hidden="true">
    <svg viewBox="0 0 48 48" width={size * .58} height={size * .58} fill="currentColor" stroke="none">
      {MOTIFS[index]}
    </svg>
  </span>;
}
