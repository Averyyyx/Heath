import { useEffect } from 'react';
import { getSocket } from '../../lib/socket';
import type { Server } from '../../types';
import type { MessengerSocketEventsOptions } from './useMessengerSocketEvents.types';
type Options = Pick<MessengerSocketEventsOptions,
  'user' | 'activeServerIdRef' | 'setServers' | 'setActiveServerId' |
  'setActiveChannelId' | 'setShowMembersPanel' | 'setMode'
>;
export function useMessengerServerSocketEvents({
  user, activeServerIdRef, setServers, setActiveServerId,
  setActiveChannelId, setShowMembersPanel, setMode
}: Options) {
  useEffect(() => {
    if (!user) return;
    const socket = getSocket();
const onServerUpsert = ({ server }: { server: Server }) => {
setServers((prev) => prev.some((item) => item.id === server.id)
? prev.map((item) => item.id === server.id ? server : item)
: [...prev, server]);
};
const onServerKick = ({ serverId }: { serverId: number }) => {
setServers((prev) => prev.filter((server) => server.id !== serverId));
if (activeServerIdRef.current === serverId) {
setActiveServerId(null);
setActiveChannelId(null);
setShowMembersPanel(false);
setMode('friends');
}
};

socket.on('server:upsert', onServerUpsert);
socket.on('server:kick', onServerKick);
    return () => {
      socket.off('server:upsert', onServerUpsert);
      socket.off('server:kick', onServerKick);
    };
  }, [user]);
}
