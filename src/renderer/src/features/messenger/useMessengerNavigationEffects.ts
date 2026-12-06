import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { Socket } from 'socket.io-client';
import type { ChannelMessage, Message, Server } from '../../types';
type WorkspaceMode = 'servers' | 'friends';
type ReplyTarget = { message: Message | ChannelMessage; kind: 'dm' | 'channel' } | null;
type Setter<T> = Dispatch<SetStateAction<T>>;
type Options = {
  openConversationId: number | null; openServerId: number | null; openChannelId: number | null;
  activeConversationId: number | null; activeServerId: number | null; activeChannelId: number | null;
  activeServer: Server | null; editingMessageId: number | null;
  fetchConversations: () => Promise<void>; fetchServers: () => Promise<void>;
  loadMessages: (conversationId: number) => Promise<void>; loadChannelMessages: (serverId: number, channelId: number) => Promise<void>;
  socketRef: MutableRefObject<Socket | null>; previousChannelRef: MutableRefObject<number | null>;
  setMode: Setter<WorkspaceMode>; setActiveConversationId: Setter<number | null>;
  setActiveServerId: Setter<number | null>; setActiveChannelId: Setter<number | null>;
  setEditingChannelMessageId: Setter<number | null>; setChannelComposer: Setter<string>;
  setReplyingTo: Setter<ReplyTarget>; setPinnedPanelOpen: Setter<boolean>;
  setPinnedMessages: Setter<Array<Message | ChannelMessage>>;
  setEditingMessageId: Setter<number | null>; setComposerText: Setter<string>; setUploadFile: Setter<File | null>;
};
export function useMessengerNavigationEffects({
  openConversationId, openServerId, openChannelId, activeConversationId, activeServerId,
  activeChannelId, activeServer, editingMessageId, fetchConversations, fetchServers,
  loadMessages, loadChannelMessages, socketRef, previousChannelRef, setMode,
  setActiveConversationId, setActiveServerId, setActiveChannelId, setEditingChannelMessageId,
  setChannelComposer, setReplyingTo, setPinnedPanelOpen, setPinnedMessages,
  setEditingMessageId, setComposerText, setUploadFile
}: Options) {
  useEffect(() => { fetchConversations(); fetchServers(); }, []);
  useEffect(() => {
    if (!openConversationId) return;
    setMode('friends'); setActiveConversationId(openConversationId); fetchConversations();
  }, [openConversationId]);
  useEffect(() => {
    if (!openServerId) return;
    setMode('servers'); setActiveServerId(openServerId);
  }, [openServerId]);
  useEffect(() => {
    if (!openChannelId) return;
    setMode('servers'); setActiveChannelId(openChannelId);
  }, [openChannelId]);
  useEffect(() => {
    if (!activeConversationId || !socketRef.current) return;
    socketRef.current.emit('conversation:join', activeConversationId);
    loadMessages(activeConversationId);
  }, [activeConversationId]);
  useEffect(() => {
    if (!activeServerId || !socketRef.current) return;
    socketRef.current.emit('server:join', activeServerId);
  }, [activeServerId]);
  useEffect(() => {
    if (!socketRef.current || !activeChannelId || !activeServerId) return;
    const socket = socketRef.current;
    socket.emit('channel:join', { serverId: activeServerId, channelId: activeChannelId });
    loadChannelMessages(activeServerId, activeChannelId);
    const previousChannel = previousChannelRef.current;
    previousChannelRef.current = activeChannelId;
    return () => { if (previousChannel) socket.emit('channel:leave', previousChannel); };
  }, [activeServerId, activeChannelId]);
  useEffect(() => {
    setEditingChannelMessageId(null); setChannelComposer(''); setReplyingTo(null);
    setPinnedPanelOpen(false); setPinnedMessages([]);
  }, [activeChannelId]);
  useEffect(() => {
    setReplyingTo(null); setPinnedPanelOpen(false); setPinnedMessages([]);
  }, [activeConversationId]);
  useEffect(() => {
    if (editingMessageId === null) return;
    setEditingMessageId(null); setComposerText(''); setUploadFile(null);
  }, [activeConversationId]);
  useEffect(() => {
    if (!activeServer) return;
    const channels = activeServer.channels || [];
    const currentExists = channels.some((channel) => channel.id === activeChannelId);
    if (currentExists) return;
    const firstText = channels.find((channel) => channel.type === 'text');
    setActiveChannelId(firstText?.id ?? null);
  }, [activeServer, activeChannelId, openChannelId]);
}
