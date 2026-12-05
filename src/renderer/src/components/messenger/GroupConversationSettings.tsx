import { Crown, LogOut, UserMinus, UserPlus } from 'lucide-react';
import { Button, Input, Modal } from '../ui';
import type { Conversation } from '../../types';
import { useGroupConversationSettings } from './useGroupConversationSettings';
import './GroupConversationSettings.css';

type Props = {
  conversation: Conversation;
  currentUserId: number;
  onClose: () => void;
  onUpdated: () => Promise<void>;
  onLeft: () => void;
};

export function GroupConversationSettings({ conversation, currentUserId, onClose, onUpdated, onLeft }: Props) {
  const group = useGroupConversationSettings(conversation, currentUserId, onUpdated, onLeft);
  const busy = group.status.type === 'loading';
  const footer = <>
    <Button variant="danger" disabled={busy || !group.canLeave} onClick={() => void group.removeParticipant(currentUserId)}>
      <LogOut size={15} />Покинуть группу
    </Button>
    <Button variant="secondary" onClick={onClose}>Закрыть</Button>
  </>;

  return (
    <Modal title="Управление группой" onClose={onClose} width="wide" footer={footer}>
      <div className="hr-group-settings">
        <section>
          <h3>Название группы</h3>
          <div className="hr-group-title-edit">
            <Input value={group.title} maxLength={64} disabled={!group.isOwner || busy} onChange={(event) => group.setTitle(event.target.value)} />
            <Button variant="primary" disabled={!group.isOwner || busy || group.title === (conversation.title || '')} onClick={() => void group.saveTitle()}>Сохранить</Button>
          </div>
          {!group.isOwner && <small className="muted">Изменять название может только владелец группы.</small>}
        </section>
        <section>
          <h3>Участники · {conversation.participants.length}/10</h3>
          <div className="hr-group-member-list">
            {conversation.participants.map((participant) => {
              const isSelf = participant.id === currentUserId;
              const isOwner = participant.conversation_role === 'owner';
              return <div key={participant.id} className="hr-group-member-row">
                <div><strong>{participant.display_name || participant.username}</strong>{isOwner && <small><Crown size={12} />Владелец</small>}</div>
                {group.isOwner && !isSelf && <Button variant="danger" size="sm" disabled={busy} onClick={() => void group.removeParticipant(participant.id)}><UserMinus size={13} />Удалить</Button>}
              </div>;
            })}
          </div>
          {group.isOwner && <div className="hr-group-invite">
            <h3><UserPlus size={15} />Добавить друзей</h3>
            {group.friendsLoading && <p className="muted">Загружаем друзей…</p>}
            {!group.friendsLoading && !group.availableFriends.length && <p className="muted">Нет друзей, которых ещё можно добавить.</p>}
            {group.availableFriends.map((friend) => <label key={friend.user.id}>
              <Input type="checkbox" checked={group.selectedFriendIds.includes(friend.user.id)} disabled={busy || conversation.participants.length + group.selectedFriendIds.length >= 10 && !group.selectedFriendIds.includes(friend.user.id)} onChange={() => group.toggleFriend(friend.user.id)} />
              {friend.user.display_name || friend.user.username}
            </label>)}
            <Button variant="primary" disabled={busy || !group.selectedFriendIds.length} onClick={() => void group.addParticipants()}>Добавить выбранных</Button>
          </div>}
          {group.isOwner && !group.canLeave && <small className="muted">Чтобы покинуть группу, сначала добавьте другого участника — ему будет передано владение.</small>}
        </section>
        {group.status.message && <p className={`status ${group.status.type}`}>{group.status.message}</p>}
      </div>
    </Modal>
  );
}
