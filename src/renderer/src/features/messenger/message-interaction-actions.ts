import type { MouseEvent as ReactMouseEvent } from 'react';
import type { Message, ChannelMessage } from '../../types';
import type { MessengerMessageActionsOptions } from './useMessengerMessageActions';
type Options = Pick<MessengerMessageActionsOptions,
  'activeChannel' | 'user' | 'setMessageSearchOpen' | 'setReplyingTo' | 'setMessageContext' |
  'setEditingMessageId' | 'setEditingChannelMessageId' | 'setChannelUpload' |
  'setChannelComposer' | 'setUploadFile' | 'setComposerText' | 'composerRef' | 'channelComposerRef'
>;
export function createMessageInteractionActions(options: Options) {
  const { activeChannel, user, setMessageSearchOpen, setReplyingTo, setMessageContext,
    setEditingMessageId, setEditingChannelMessageId, setChannelUpload, setChannelComposer,
    setUploadFile, setComposerText, composerRef, channelComposerRef } = options;
  function jumpToSearchResult(messageId: number) {
    const prefix = activeChannel ? 'hr-channel-message-' : 'hr-message-';
    setMessageSearchOpen(false);
    window.requestAnimationFrame(() => {
      document.getElementById(prefix + messageId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
  
  function beginReplyMessage(message: Message | ChannelMessage, kind: 'dm' | 'channel') {
    setReplyingTo({ message, kind });
    setMessageContext(null);
    if (kind === 'dm') {
      setEditingMessageId(null);
      window.requestAnimationFrame(() => composerRef.current?.focus());
    } else {
      setEditingChannelMessageId(null);
      window.requestAnimationFrame(() => channelComposerRef.current?.focus());
    }
  }
  
  function beginEditMessage(message: Message | ChannelMessage) {
    if (message.author.id !== user.id || !message.content) return;
    setMessageContext(null);
    setReplyingTo(null);
    if ('channel_id' in message) {
      setEditingMessageId(null);
      setEditingChannelMessageId(message.id);
      setChannelUpload(null);
      setChannelComposer(message.content);
      window.requestAnimationFrame(() => channelComposerRef.current?.focus());
      return;
    }
    setEditingChannelMessageId(null);
    setUploadFile(null);
    setEditingMessageId(message.id);
    setComposerText(message.content);
    window.requestAnimationFrame(() => composerRef.current?.focus());
  }
  
  function openMessageMenu(event: ReactMouseEvent, message: Message | ChannelMessage, kind: 'dm' | 'channel') {
    event.preventDefault();
    setMessageContext({ x: event.clientX, y: event.clientY, message, kind });
  }
  

  return { jumpToSearchResult, beginReplyMessage, beginEditMessage, openMessageMenu };
}
