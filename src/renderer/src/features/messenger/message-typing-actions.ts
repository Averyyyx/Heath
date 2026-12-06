import type { MessengerMessageActionsOptions } from './useMessengerMessageActions';
type Options = Pick<MessengerMessageActionsOptions, 'activeConversationId' | 'socketRef' | 'typingTimerRef' | 'lastTypingSentRef'>;
export function createTypingAction(options: Options) {
  const { activeConversationId, socketRef, typingTimerRef, lastTypingSentRef } = options;
function sendTyping(isTyping: boolean) {
  if (!activeConversationId || !socketRef.current) return;
  if (isTyping) {
    const now = Date.now();
    if (now - lastTypingSentRef.current >= 1000) {
      socketRef.current.emit('typing', { conversationId: activeConversationId, isTyping: true });
      lastTypingSentRef.current = now;
    }
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      socketRef.current?.emit('typing', { conversationId: activeConversationId, isTyping: false });
      typingTimerRef.current = null;
    }, 2200);
  } else {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = null;
    socketRef.current.emit('typing', { conversationId: activeConversationId, isTyping: false });
  }
}


  return { sendTyping };
}
