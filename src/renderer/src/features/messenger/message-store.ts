import type { ChannelMessage, Message } from '../../types';
export type MessageStore = Record<number, Message[]>;
export type ChannelMessageStore = Record<number, ChannelMessage[]>;
export function appendUniqueMessage(store: MessageStore, conversationId: number, message: Message): MessageStore {
  const current = store[conversationId] || [];
  if (current.some((item) => item.id === message.id)) return store;
  return { ...store, [conversationId]: [...current, message] };
}
export function appendUniqueChannelMessage(store: ChannelMessageStore, channelId: number, message: ChannelMessage): ChannelMessageStore {
  const current = store[channelId] || [];
  if (current.some((item) => item.id === message.id)) return store;
  return { ...store, [channelId]: [...current, message] };
}
