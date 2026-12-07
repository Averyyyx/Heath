import type { Server } from '../../types';
import './ServerBadge.css';

const LABELS: Record<string, string> = { verified: 'Подтверждённый сервер', partner: 'Партнёр Hearth' };

export function ServerBadge({ badge }: { badge?: Server['badge'] }) {
  if (!badge || !LABELS[badge]) return null;
  return (
    <span className={`hr-server-badge ${badge}`} role="img" aria-label={LABELS[badge]} data-tooltip={LABELS[badge]}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M8 .8l1.9 1.3 2.3-.1.8 2.2 1.9 1.3-.7 2.2.7 2.2-1.9 1.3-.8 2.2-2.3-.1L8 15.2l-1.9-1.3-2.3.1-.8-2.2L1.1 10.5l.7-2.2-.7-2.2 1.9-1.3.8-2.2 2.3.1z" fill="currentColor" />
        <path d="M5.3 8.2l1.8 1.8 3.6-3.8" fill="none" stroke="var(--surface, #fff)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
