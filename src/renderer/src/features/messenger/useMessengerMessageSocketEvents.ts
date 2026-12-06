import { useEffect } from 'react';
import { getSocket } from '../../lib/socket';
import type { ChannelMessage, Conversation, Message, MessageDelivery, MessagePin, MessageReaction, User } from '../../types';
import { appendUniqueMessage, appendUniqueChannelMessage } from './message-store';
import type { MessengerSocketEventsOptions } from './useMessengerSocketEvents.types';
type Options = Pick<MessengerSocketEventsOptions,
  'user' | 'activeConversationId' | 'setConversations' | 'setMessageStore' |
  'setAnimatedMessageIds' | 'setTypingUser' | 'setPinnedMessages' |
  'setChannelMessages' | 'setActiveChannelId' | 'activeChannelId' | 'setServers'
>;
export function useMessengerMessageSocketEvents({
  user, activeConversationId, setConversations, setMessageStore,
  setAnimatedMessageIds, setTypingUser, setPinnedMessages,
  setChannelMessages, setActiveChannelId, activeChannelId, setServers
}: Options) {
  useEffect(() => {
    if (!user) return;
    const socket = getSocket();
const onConversationUpsert = ({ conversation }: { conversation: Conversation }) => {
setConversations((prev) => prev.some((item) => item.id === conversation.id)
? prev.map((item) => item.id === conversation.id ? conversation : item)
: [conversation, ...prev]);
};
const onMessageNew = ({ conversationId, message }: { conversationId: number; message: Message }) => {
setMessageStore((prev) => appendUniqueMessage(prev, conversationId, message));
if (message.author.id !== user.id) {
const key = `dm:${message.id}`;
setAnimatedMessageIds((current) => [...current.filter((item) => item !== key), key]);
window.setTimeout(() => setAnimatedMessageIds((current) => current.filter((item) => item !== key)), 850);
}
};
const onMessageAck = ({ conversationId, message }: { conversationId: number; message: Message }) =>
setMessageStore((prev) => appendUniqueMessage(prev, conversationId, message));
const onMessageDeliveryUpdate = ({ conversationId, messageId, delivery }: { conversationId: number; messageId: number; delivery: MessageDelivery }) =>
setMessageStore((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).map((item) => item.id === messageId ? { ...item, delivery } : item) }));
const onMessageUpdate = ({ conversationId, message }: { conversationId: number; message: Message }) =>
setMessageStore((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).map((item) => item.id === message.id ? message : item) }));
const onMessagePinUpdate = ({ conversationId, messageId, pin }: { conversationId: number; messageId: number; pin: MessagePin | null }) => {
setMessageStore((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).map((item) => item.id === messageId ? { ...item, pin } : item) }));
setPinnedMessages((prev) => pin ? prev : prev.filter((item) => item.id !== messageId));
};
const onMessageReactionsUpdate = ({ conversationId, messageId, reactions }: { conversationId: number; messageId: number; reactions: MessageReaction[] }) =>
setMessageStore((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).map((item) => item.id === messageId ? { ...item, reactions } : item) }));
const onMessageDelete = ({ conversationId, messageId }: { conversationId: number; messageId: number }) =>
setMessageStore((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).filter((message) => message.id !== messageId) }));
const onTyping = ({ conversationId, user: typing, isTyping }: { conversationId: number; user: User; isTyping: boolean }) => {
if (conversationId !== activeConversationId || typing?.id === user.id) return;
setTypingUser(isTyping ? typing : null);
};
const onServerMessageUpdate = ({ channelId, message }: { channelId: number; message: ChannelMessage }) => {
setChannelMessages((prev) => ({
...prev,
[channelId]: (prev[channelId] || []).map((item) => item.id === message.id ? message : item)
}));
};
const onChannelPinUpdate = ({ channelId, messageId, pin }: { channelId: number; messageId: number; pin: MessagePin | null }) => {
setChannelMessages((prev) => ({ ...prev, [channelId]: (prev[channelId] || []).map((item) => item.id === messageId ? { ...item, pin } : item) }));
setPinnedMessages((prev) => pin ? prev : prev.filter((item) => item.id !== messageId));
};
const onChannelReactionsUpdate = ({ channelId, messageId, reactions }: { channelId: number; messageId: number; reactions: MessageReaction[] }) =>
setChannelMessages((prev) => ({ ...prev, [channelId]: (prev[channelId] || []).map((item) => item.id === messageId ? { ...item, reactions } : item) }));
const onChannelReadUpdate = ({ channelId, userId, previousReadMessageId, lastReadMessageId }: {
channelId: number; userId: number; previousReadMessageId: number; lastReadMessageId: number
}) => {
setChannelMessages((prev) => ({
...prev,
[channelId]: (prev[channelId] || []).map((message) => {
if (message.author.id === userId || message.id <= previousReadMessageId || message.id > lastReadMessageId) return message;
const receipt = message.read_receipt || { read_count: 0, member_count: 0 };
return { ...message, read_receipt: {
...receipt,
read_count: Math.min(receipt.member_count, receipt.read_count + 1)
} };
})
}));
};
const onChannelMessage = ({ channelId, message }: { channelId: number; message: ChannelMessage }) => {
setChannelMessages((prev) => appendUniqueChannelMessage(prev, channelId, message));
if (message.author.id !== user.id) {
const key = `channel:${message.id}`;
setAnimatedMessageIds((current) => [...current.filter((item) => item !== key), key]);
window.setTimeout(() => setAnimatedMessageIds((current) => current.filter((item) => item !== key)), 850);
}
};
const onChannelMessageDelete = ({ channelId, messageId }: { channelId: number; messageId: number }) =>
setChannelMessages((prev) => ({ ...prev, [channelId]: (prev[channelId] || []).filter((message) => message.id !== messageId) }));
const onChannelDeleted = ({ serverId, channelId }: { serverId: number; channelId: number }) => {
setServers((prev) => prev.map((server) => server.id === serverId ? { ...server, channels: server.channels.filter((channel) => channel.id !== channelId) } : server));
if (activeChannelId === channelId) setActiveChannelId(null);
};
const onSocketError = (payload: { message?: string }) => console.warn('Socket error', payload);

socket.on('conversation:upsert', onConversationUpsert);
socket.on('message:new', onMessageNew);
socket.on('message:ack', onMessageAck);
socket.on('message:delivery:update', onMessageDeliveryUpdate);
socket.on('message:update', onMessageUpdate);
socket.on('message:reactions:update', onMessageReactionsUpdate);
socket.on('message:pin:update', onMessagePinUpdate);
socket.on('message:delete', onMessageDelete);
socket.on('typing', onTyping);
socket.on('channel:message:new', onChannelMessage);
socket.on('channel:reactions:update', onChannelReactionsUpdate);
socket.on('channel:pin:update', onChannelPinUpdate);
socket.on('channel:read:update', onChannelReadUpdate);
socket.on('server:message:update', onServerMessageUpdate);
socket.on('channel:message:delete', onChannelMessageDelete);
socket.on('channel:deleted', onChannelDeleted);
socket.on('error', onSocketError);
    return () => {
      socket.off('conversation:upsert', onConversationUpsert);
      socket.off('message:new', onMessageNew);
      socket.off('message:ack', onMessageAck);
      socket.off('message:delivery:update', onMessageDeliveryUpdate);
      socket.off('message:update', onMessageUpdate);
      socket.off('message:reactions:update', onMessageReactionsUpdate);
      socket.off('message:pin:update', onMessagePinUpdate);
      socket.off('message:delete', onMessageDelete);
      socket.off('typing', onTyping);
      socket.off('channel:message:new', onChannelMessage);
      socket.off('channel:reactions:update', onChannelReactionsUpdate);
      socket.off('channel:pin:update', onChannelPinUpdate);
      socket.off('channel:read:update', onChannelReadUpdate);
      socket.off('server:message:update', onServerMessageUpdate);
      socket.off('channel:message:delete', onChannelMessageDelete);
      socket.off('channel:deleted', onChannelDeleted);
      socket.off('error', onSocketError);
    };
  }, [user, activeConversationId, activeChannelId]);
}
