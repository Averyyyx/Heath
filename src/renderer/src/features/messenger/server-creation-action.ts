import { apiFetch } from '../../lib/api';
import { createClientRequestId } from '../../lib/request-id';
import type { Server } from '../../types';
import type { MessengerMessageActionsOptions } from './useMessengerMessageActions';
type Options = Pick<MessengerMessageActionsOptions, 'setServerModalStatus' | 'setShowCreateServer' | 'setServers' | 'setActiveServerId'>;
export function createServerCreationAction(options: Options) {
  const { setServerModalStatus, setShowCreateServer, setServers, setActiveServerId } = options;
  let pendingRequest: { signature: string; id: string } | null = null;

async function handleCreateServer(payload: { name: string; description: string }) {
  const signature = JSON.stringify(payload);
  if (!pendingRequest || pendingRequest.signature !== signature) {
    pendingRequest = { signature, id: createClientRequestId() };
  }
  setServerModalStatus({ type: 'loading', message: 'Создаём пространство…' });
  try {
    const response = await apiFetch('/api/servers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, clientRequestId: pendingRequest.id })
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || 'Не удалось создать пространство');
    }
    const data = await response.json();
    pendingRequest = null;
    setServerModalStatus({ type: 'success', message: 'Сервер готов' });
    setShowCreateServer(false);
    setServers((prev) => {
      const next = [...prev, data.server as Server];
      return next.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    });
    setActiveServerId(data.server.id);
  } catch (error) {
    setServerModalStatus({ type: 'error', message: (error as Error).message });
  }
}


  return { handleCreateServer };
}
