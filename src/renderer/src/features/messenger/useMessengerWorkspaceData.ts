import type { Dispatch, SetStateAction } from 'react';
import { apiFetch } from '../../lib/api';
import type { ChannelMessage, Conversation, Message, Server, User } from '../../types';
import type { MessageStore, ChannelMessageStore } from './useMessengerSocketEvents';
type Setter<T> = Dispatch<SetStateAction<T>>;
type WorkspaceDataOptions = {
  user: User; openConversationId: number | null; openServerId: number | null;
  activeConversationId: number | null; activeServerId: number | null;
  setConversations: Setter<Conversation[]>; setActiveConversationId: Setter<number | null>;
  setServers: Setter<Server[]>; setActiveServerId: Setter<number | null>;
  setMessageStore: Setter<MessageStore>; setLoadingMessages: Setter<boolean>;
  setChannelMessages: Setter<ChannelMessageStore>; setLoadingChannelMessages: Setter<boolean>;
};
export function useMessengerWorkspaceData({
  user, openConversationId, openServerId, activeConversationId, activeServerId,
  setConversations, setActiveConversationId, setServers, setActiveServerId,
  setMessageStore, setLoadingMessages, setChannelMessages, setLoadingChannelMessages
}: WorkspaceDataOptions) {
    async function fetchConversations() {
      try {
        const response = await apiFetch('/api/conversations');
        if (!response.ok) throw new Error('Failed to load conversations');
        const data = await response.json();
        setConversations(data.conversations || []);
        if (openConversationId && data.conversations?.some((item: Conversation) => item.id === openConversationId)) {
          setActiveConversationId(openConversationId);
        } else if (!activeConversationId && data.conversations?.length) {
          setActiveConversationId(data.conversations[0].id);
        }
      } catch (error) {
        console.error(error);
      }
    }
  
    async function fetchServers() {
      try {
        const response = await apiFetch('/api/servers');
        if (!response.ok) throw new Error('Failed to load servers');
        const data = await response.json();
        const next = (data.servers || []) as Server[];
        setServers(next);
        if (openServerId && next.some((server) => server.id === openServerId)) {
          setActiveServerId(openServerId);
        } else if (!activeServerId && next.length > 0) {
          setActiveServerId(next[0].id);
        }
      } catch (error) {
        console.error(error);
      }
    }
  
    async function loadMessages(conversationId: number) {
      setLoadingMessages(true);
      try {
        const response = await apiFetch(`/api/conversations/${conversationId}/messages`);
        if (!response.ok) throw new Error('Failed to load messages');
        const data = await response.json();
        setMessageStore((prev) => ({ ...prev, [conversationId]: data.messages || [] }));
        const incomingIds = (data.messages || []).filter((message: Message) => message.author.id !== user.id).map((message: Message) => message.id);
        if (incomingIds.length) {
          void apiFetch(`/api/conversations/${conversationId}/delivered`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messageIds: incomingIds })
          }).catch(() => {});
        }
      } catch (error) {
        console.error(error);
      } finally {
        setLoadingMessages(false);
      }
    }
  
    async function loadChannelMessages(serverId: number, channelId: number) {
      setLoadingChannelMessages(true);
      try {
        const response = await apiFetch(`/api/servers/${serverId}/channels/${channelId}/messages`);
        if (!response.ok) throw new Error('Failed to load channel messages');
        const data = await response.json();
        setChannelMessages((prev) => ({ ...prev, [channelId]: data.messages || [] }));
      } catch (error) {
        console.error(error);
      } finally {
        setLoadingChannelMessages(false);
      }
    }
  
  return { fetchConversations, fetchServers, loadMessages, loadChannelMessages };
}
