import { useEffect, type Dispatch, type SetStateAction } from 'react';
import type { Channel, ChannelMessage } from '../../types';

type ChannelMessageStore = Record<number, ChannelMessage[]>;

export function useActiveChannelAccess(
  serverId: number | null,
  channelId: number | null,
  channel: Channel | null,
  setActiveChannelId: Dispatch<SetStateAction<number | null>>,
  setChannelMessages: Dispatch<SetStateAction<ChannelMessageStore>>
) {
  useEffect(() => {
    if (!channelId || !serverId || channel) return;
    setActiveChannelId(null);
    setChannelMessages((current) => {
      const next = { ...current };
      delete next[channelId];
      return next;
    });
  }, [channel, channelId, serverId, setActiveChannelId, setChannelMessages]);
}
