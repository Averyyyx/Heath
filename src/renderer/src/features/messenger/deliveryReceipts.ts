import { apiFetch } from '../../lib/api';

const acknowledged = new Map<number, Set<number>>();

export function acknowledgeDelivered(conversationId: number, messageIds: number[]) {
  let seen = acknowledged.get(conversationId);
  if (!seen) {
    seen = new Set();
    acknowledged.set(conversationId, seen);
  }
  const fresh = [...new Set(messageIds)].filter((id) => !seen!.has(id)).slice(0, 100);
  if (!fresh.length) return;
  fresh.forEach((id) => seen!.add(id));
  void apiFetch(`/api/conversations/${conversationId}/delivered`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messageIds: fresh })
  }).catch(() => {
    fresh.forEach((id) => seen!.delete(id));
  });
}
