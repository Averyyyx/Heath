import { Sparkles } from 'lucide-react';
import './plus-glow.css';

export function PlusChip({ compact = false }: { compact?: boolean }) {
  return <span className={compact ? 'hr-plus-chip compact' : 'hr-plus-chip'}><Sparkles size={compact ? 10 : 12} aria-hidden="true" />Plus</span>;
}
