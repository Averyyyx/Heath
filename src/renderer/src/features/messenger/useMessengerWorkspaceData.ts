import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { apiFetch } from '../../lib/api';
import type { ChannelMessage, Conversation, Message, Server, User } from '../../types';
import type { MessageStore, ChannelMessageStore } from './message-store';

type Setter<T> = Dispatch<SetStateAction<T>>;
export type MessagePageState = {
  hasMore: boolean;
  nextBeforeId: number | null;
  loadingOlder: boolean;
};

type WorkspaceDataOptions = {
  user: User;
  openConversationId: number | null;
  openServerId: number | null;
  activeConversationId: number | null;
  activeServerId: number | null;
  setConversations: Setter<Conversation[]>;
  setActiveConversationId: Setter<number | null>;
  setServers: Setter<Server[]>;
  setActiveServerId: Setter<number | null>;
  setMessageStore: Setter<MessageStore>;
  setLoadingMessages: Setter<boolean>;
  setChannelMessages: Setter<ChannelMessageStore>;
  setLoadingChannelMessages: Setter<boolean>;
};

const DIRECT_PAGE_SIZE = 40;
const CHANNEL_PAGE_SIZE = 50;

export function useMessengerWorkspaceData({
  user, openConversationId, openServerId, activeConversationId, activeServerId,
  setConversations, setActiveConversationId, setServers, setActiveServerId,
  setMessageStore, setLoadingMessages, setChannelMessages, setLoadingChannelMessages
}: WorkspaceDataOptions) {
  const [messagePages, setMessagePages] = useState<Record<number, MessagePageState>>({});
  const [channelPages, setChannelPages] = useState<Record<number, MessagePageState>>({});
  const messagePagesRef = useRef<Record<number, MessagePageState>>({});
  const channelPagesRef = useRef<Record<number, MessagePageState>>({});
  const loadingDmOlderRef = useRef(new Set<number>());
  const loadingChannelOlderRef = useRef(new Set<number>());

  function updateMessagePage(conversationId: number, page: MessagePageState) {
    messagePagesRef.current[conversationId] = page;
    setMessagePages((previous) => ({ ...previous, [conversationId]: page }));
  }

  function updateChannelPage(channelId: number, page: MessagePageState) {
    channelPagesRef.current[channelId] = page;
    setChannelPages((previous) => ({ ...previous, [channelId]: page }));
  }

  async function fetchConversations() {
    try {
      const response = await apiFetch('/api/conversations');
      if (!response.ok) throw new Error('Failed to load conversations');
      const data = await response.json();
      const items = Array.isArray(data.conversations) ? data.conversations as Conversation[] : [];
      setConversations(items);
      if (openConversationId && items.some((item) => item.id === openConversationId)) {
        setActiveConversationId(openConversationId);
      } else if (!activeConversationId && items.length) {
        setActiveConversationId(items[0].id);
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
      const next = (Array.isArray(data.servers) ? data.servers : []) as Server[];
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
      const response = await apiFetch(`/api/conversations/${conversationId}/messages?limit=${DIRECT_PAGE_SIZE}`);
      if (!response.ok) throw new Error('Failed to load messages');
      const data = await response.json();
      const messages = Array.isArray(data.messages) ? data.messages as Message[] : [];
      setMessageStore((previous) => ({ ...previous, [conversationId]: messages }));
      updateMessagePage(conversationId, {
        hasMore: data.hasMore === true,
        nextBeforeId: Number.isSafeInteger(data.nextBeforeId) ? data.nextBeforeId : messages[0]?.id ?? null,
        loadingOlder: false
      });
      const incomingIds = messages.filter((message) => message.author.id !== user.id).map((message) => message.id);
      if (incomingIds.length) {
        void apiFetch(`/api/conversations/${conversationId}/delivered`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messageIds: incomingIds })
        }).catch(() => {});
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoadingMessages(false);
    }
  }

  async function loadOlderMessages(conversationId: number): Promise<boolean> {
    const page = messagePagesRef.current[conversationId];
    if (!page?.hasMore || !page.nextBeforeId) return false;
    if (loadingDmOlderRef.current.has(conversationId)) return true;
    loadingDmOlderRef.current.add(conversationId);
    updateMessagePage(conversationId, { ...page, loadingOlder: true });
    try {
      const response = await apiFetch(`/api/conversations/${conversationId}/messages?limit=${DIRECT_PAGE_SIZE}&beforeId=${page.nextBeforeId}`);
      if (!response.ok) throw new Error('Failed to load older messages');
      const data = await response.json();
      const older = Array.isArray(data.messages) ? data.messages as Message[] : [];
      setMessageStore((previous) => {
        const current = previous[conversationId] || [];
        const known = new Set(current.map((message) => message.id));
        return { ...previous, [conversationId]: [...older.filter((message) => !known.has(message.id)), ...current] };
      });
      updateMessagePage(conversationId, {
        hasMore: data.hasMore === true,
        nextBeforeId: Number.isSafeInteger(data.nextBeforeId) ? data.nextBeforeId : older[0]?.id ?? null,
        loadingOlder: false
      });
      const incomingIds = older.filter((message) => message.author.id !== user.id).map((message) => message.id);
      if (incomingIds.length) {
        void apiFetch(`/api/conversations/${conversationId}/delivered`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messageIds: incomingIds })
        }).catch(() => {});
      }
      return older.length > 0;
    } catch (error) {
      console.error(error);
      updateMessagePage(conversationId, { ...page, loadingOlder: false });
      return false;
    } finally {
      loadingDmOlderRef.current.delete(conversationId);
    }
  }

  async function loadChannelMessages(serverId: number, channelId: number) {
    setLoadingChannelMessages(true);
    try {
      const response = await apiFetch(`/api/servers/${serverId}/channels/${channelId}/messages?limit=${CHANNEL_PAGE_SIZE}`);
      if (!response.ok) throw new Error('Failed to load channel messages');
      const data = await response.json();
      const messages = Array.isArray(data.messages) ? data.messages as ChannelMessage[] : [];
      setChannelMessages((previous) => ({ ...previous, [channelId]: messages }));
      updateChannelPage(channelId, {
        hasMore: data.hasMore === true,
        nextBeforeId: Number.isSafeInteger(data.nextBeforeId) ? data.nextBeforeId : messages[0]?.id ?? null,
        loadingOlder: false
      });
    } catch (error) {
      console.error(error);
    } finally {
      setLoadingChannelMessages(false);
    }
  }

  async function loadOlderChannelMessages(serverId: number, channelId: number): Promise<boolean> {
    const page = channelPagesRef.current[channelId];
    if (!page?.hasMore || !page.nextBeforeId) return false;
    if (loadingChannelOlderRef.current.has(channelId)) return true;
    loadingChannelOlderRef.current.add(channelId);
    updateChannelPage(channelId, { ...page, loadingOlder: true });
    try {
      const response = await apiFetch(`/api/servers/${serverId}/channels/${channelId}/messages?limit=${CHANNEL_PAGE_SIZE}&beforeId=${page.nextBeforeId}`);
      if (!response.ok) throw new Error('Failed to load older channel messages');
      const data = await response.json();
      const older = Array.isArray(data.messages) ? data.messages as ChannelMessage[] : [];
      setChannelMessages((previous) => {
        const current = previous[channelId] || [];
        const known = new Set(current.map((message) => message.id));
        return { ...previous, [channelId]: [...older.filter((message) => !known.has(message.id)), ...current] };
      });
      updateChannelPage(channelId, {
        hasMore: data.hasMore === true,
        nextBeforeId: Number.isSafeInteger(data.nextBeforeId) ? data.nextBeforeId : older[0]?.id ?? null,
        loadingOlder: false
      });
      return older.length > 0;
    } catch (error) {
      console.error(error);
      updateChannelPage(channelId, { ...page, loadingOlder: false });
      return false;
    } finally {
      loadingChannelOlderRef.current.delete(channelId);
    }
  }

  return {
    fetchConversations, fetchServers, loadMessages, loadOlderMessages,
    loadChannelMessages, loadOlderChannelMessages, messagePages, channelPages
  };
}
