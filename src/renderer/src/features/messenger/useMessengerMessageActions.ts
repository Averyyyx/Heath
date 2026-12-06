import type { Dispatch, MutableRefObject, SetStateAction, MouseEvent as ReactMouseEvent } from 'react';
import type { Socket } from 'socket.io-client';
import type { Channel, ChannelMessage, Message, Server, User } from '../../types';
import { type MessageStore, type ChannelMessageStore } from './message-store';
import { useMessengerSendActions } from './useMessengerSendActions';
import { createMessagePinActions } from './message-pin-actions';
import { createMessageReactionActions } from './message-reaction-actions';
import { createMessageInteractionActions } from './message-interaction-actions';

type Setter<T> = Dispatch<SetStateAction<T>>;
type ReplyTarget = { message: Message | ChannelMessage; kind: 'dm' | 'channel' } | null;
type MessageContext = { x: number; y: number; message: Message | ChannelMessage; kind: 'dm' | 'channel' } | null;
export type ServerModalStatus = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };

export type MessengerMessageActionsOptions = {
  user: User; activeConversationId: number | null; activeServerId: number | null;
  activeChannelId: number | null; activeChannel: Channel | null; pinnedPanelOpen: boolean;
  composerText: string; editingMessageId: number | null; editingChannelMessageId: number | null;
  replyingTo: ReplyTarget; uploadFile: File | null; channelComposer: string; channelUpload: File | null;
  socketRef: MutableRefObject<Socket | null>; typingTimerRef: MutableRefObject<number | null>;
  lastTypingSentRef: MutableRefObject<number>; composerRef: MutableRefObject<HTMLTextAreaElement | null>;
  channelComposerRef: MutableRefObject<HTMLTextAreaElement | null>;
  setMessageStore: Setter<MessageStore>; setChannelMessages: Setter<ChannelMessageStore>;
  setPinnedMessages: Setter<Array<Message | ChannelMessage>>; setPinnedPanelOpen: Setter<boolean>;
  setMessageContext: Setter<MessageContext>; setMessageSearchOpen: Setter<boolean>; setReplyingTo: Setter<ReplyTarget>;
  setEditingMessageId: Setter<number | null>; setEditingChannelMessageId: Setter<number | null>;
  setChannelUpload: Setter<File | null>; setChannelComposer: Setter<string>;
  setUploadFile: Setter<File | null>; setComposerText: Setter<string>;
  setAnimatedMessageIds: Setter<string[]>; setServerModalStatus: Setter<ServerModalStatus>;
  setShowCreateServer: Setter<boolean>; setServers: Setter<Server[]>;
  setActiveServerId: Setter<number | null>;
};

export function useMessengerMessageActions(options: MessengerMessageActionsOptions) {
  return {
    ...useMessengerSendActions(options),
    ...createMessagePinActions(options),
    ...createMessageReactionActions(options),
    ...createMessageInteractionActions(options)
  };
} = options;
  const sendActions = useMessengerSendActions(options);
  return {
    ...sendActions,
    toggleMessagePin,
    togglePinnedPanel,
    toggleMessageReaction,
    deleteMessage,
    jumpToSearchResult,
    beginReplyMessage,
    beginEditMessage,
    openMessageMenu
  };
}
