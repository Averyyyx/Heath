import { useEffect, type MutableRefObject } from 'react';
import { apiFetch } from '../../lib/api';
import type { ChannelMessage, Message } from '../../types';
type Options = {
  activeMessages: Message[]; activeConversationId: number | null; isActive: boolean;
  lastReadSentRef: MutableRefObject<Record<number, number>>;
  mode: 'servers' | 'friends'; activeServerId: number | null; activeChannelId: number | null;
  activeChannelMessages: ChannelMessage[]; lastChannelReadSentRef: MutableRefObject<Record<number, number>>;
};
export function useMessengerReadReceipts({
  activeMessages, activeConversationId, isActive, lastReadSentRef,
  mode, activeServerId, activeChannelId, activeChannelMessages, lastChannelReadSentRef
}: Options) {
  useEffect(() => {
    const latestMessage = activeMessages[activeMessages.length - 1];
    if (!activeConversationId || !isActive || !latestMessage) return;
    const previousReadId = lastReadSentRef.current[activeConversationId] || 0;
    if (latestMessage.id <= previousReadId) return;
    lastReadSentRef.current[activeConversationId] = latestMessage.id;
    void apiFetch(`/api/conversations/${activeConversationId}/read`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId: latestMessage.id })
    }).then((response) => {
      if (!response.ok && lastReadSentRef.current[activeConversationId] === latestMessage.id) lastReadSentRef.current[activeConversationId] = previousReadId;
    }).catch(() => {
      if (lastReadSentRef.current[activeConversationId] === latestMessage.id) lastReadSentRef.current[activeConversationId] = previousReadId;
    });
  }, [activeConversationId, activeMessages, isActive]);
  useEffect(() => {
    const latestMessage = activeChannelMessages[activeChannelMessages.length - 1];
    if (mode !== 'servers' || !activeServerId || !activeChannelId || !isActive || !latestMessage) return;
    const previousReadId = lastChannelReadSentRef.current[activeChannelId] || 0;
    if (latestMessage.id <= previousReadId) return;
    lastChannelReadSentRef.current[activeChannelId] = latestMessage.id;
    void apiFetch(`/api/servers/${activeServerId}/channels/${activeChannelId}/read`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId: latestMessage.id })
    }).then((response) => {
      if (!response.ok && lastChannelReadSentRef.current[activeChannelId] === latestMessage.id) lastChannelReadSentRef.current[activeChannelId] = previousReadId;
    }).catch(() => {
      if (lastChannelReadSentRef.current[activeChannelId] === latestMessage.id) lastChannelReadSentRef.current[activeChannelId] = previousReadId;
    });
  }, [mode, activeServerId, activeChannelId, activeChannelMessages, isActive]);
}
