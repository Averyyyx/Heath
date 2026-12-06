import type { MessengerMessageActionsOptions } from './useMessengerMessageActions';
import { createTypingAction } from './message-typing-actions';
import { createDirectMessageSendAction } from './direct-message-send-action';
import { createChannelMessageSendAction } from './channel-message-send-action';
import { createServerCreationAction } from './server-creation-action';

export function useMessengerSendActions(options: MessengerMessageActionsOptions) {
  const { sendTyping } = createTypingAction(options);
  return {
    ...createDirectMessageSendAction({ ...options, sendTyping }),
    ...createChannelMessageSendAction(options),
    ...createServerCreationAction(options),
    sendTyping
  };
}
