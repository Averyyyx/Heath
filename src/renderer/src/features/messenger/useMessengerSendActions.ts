import { useRef } from 'react';
import type { MessengerMessageActionsOptions } from './useMessengerMessageActions';
import { createTypingAction } from './message-typing-actions';
import { createDirectMessageSendAction } from './direct-message-send-action';
import { createChannelMessageSendAction } from './channel-message-send-action';
import { createServerCreationAction } from './server-creation-action';

export function useMessengerSendActions(options: MessengerMessageActionsOptions) {
  const serverCreateRequestRef = useRef<{ signature: string; id: string } | null>(null);
  const { sendTyping } = createTypingAction(options);
  return {
    ...createDirectMessageSendAction({ ...options, sendTyping }),
    ...createChannelMessageSendAction(options),
    ...createServerCreationAction({ ...options, requestRef: serverCreateRequestRef }),
    sendTyping
  };
}
