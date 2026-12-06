import { useEffect, useMemo } from 'react';
import type { Channel, ChannelMessage, Message } from '../../types';
type Options = {
  isActive: boolean; messageSearchOpen: boolean; setMessageSearchOpen: (open: boolean) => void;
  messageSearchQuery: string; activeChannel: Channel | null; activeChannelMessages: ChannelMessage[];
  activeMessages: Message[]; openMessageId: number | null; mode: 'servers' | 'friends';
  activeConversationId: number | null; activeServerId: number | null; activeChannelId: number | null;
};
export function useMessengerSearch({
  isActive, messageSearchOpen, setMessageSearchOpen, messageSearchQuery,
  activeChannel, activeChannelMessages, activeMessages, openMessageId,
  mode, activeConversationId, activeServerId, activeChannelId
}: Options) {
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setMessageSearchOpen(true);
      }
      if (event.key === 'Escape' && messageSearchOpen) setMessageSearchOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, messageSearchOpen]);
  const messageSearchItems = useMemo(() => activeChannel ? activeChannelMessages : activeMessages, [activeChannel, activeChannelMessages, activeMessages]);
  const messageSearchResults = useMemo(() => {
    const query = messageSearchQuery.trim().toLocaleLowerCase('ru-RU');
    if (!query) return [];
    return messageSearchItems.filter((message) => `${message.author.display_name || message.author.username} ${message.content || ''}`.toLocaleLowerCase('ru-RU').includes(query)).slice(0, 20);
  }, [messageSearchItems, messageSearchQuery]);
  useEffect(() => {
    if (!openMessageId) return;
    const exists = activeMessages.some((message) => message.id === openMessageId) || activeChannelMessages.some((message) => message.id === openMessageId);
    if (!exists) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(mode === 'friends' ? `hr-message-${openMessageId}` : `hr-channel-message-${openMessageId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [openMessageId, activeMessages.length, activeChannelMessages.length, mode, activeConversationId, activeServerId, activeChannelId]);
  return { messageSearchResults };
}
