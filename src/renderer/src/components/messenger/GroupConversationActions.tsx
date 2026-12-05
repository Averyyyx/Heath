import { useState } from 'react';
import { Users } from 'lucide-react';
import { Button } from '../ui';
import type { Conversation } from '../../types';
import { GroupConversationSettings } from './GroupConversationSettings';

type Props = {
  conversation: Conversation;
  currentUserId: number;
  onUpdated: () => Promise<void>;
  onLeft: () => void;
};

export function GroupConversationActions({ conversation, currentUserId, onUpdated, onLeft }: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" variant="ghost" size="sm" className="chat-action" onClick={() => setOpen(true)}>
      <Users size={16} />Участники
    </Button>
    {open && <GroupConversationSettings conversation={conversation} currentUserId={currentUserId}
      onClose={() => setOpen(false)} onUpdated={onUpdated}
      onLeft={() => { setOpen(false); onLeft(); }} />}
  </>;
}
