import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { Conversation, FriendRecord } from '../../types';

type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };

export function useGroupConversationSettings(
  conversation: Conversation,
  currentUserId: number,
  onUpdated: () => Promise<void>,
  onLeft: () => void
) {
  const [title, setTitle] = useState(conversation.title || '');
  const [friends, setFriends] = useState<FriendRecord[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(true);
  const [selectedFriendIds, setSelectedFriendIds] = useState<number[]>([]);
  const [status, setStatus] = useState<Status>({ type: 'idle' });
  const isOwner = conversation.participants.find((item) => item.id === currentUserId)?.conversation_role === 'owner';
  const canLeave = !isOwner || conversation.participants.length > 1;
  const availableFriends = friends.filter((friend) =>
    !conversation.participants.some((participant) => participant.id === friend.user.id)
  );

  useEffect(() => {
    setTitle(conversation.title || '');
  }, [conversation.id, conversation.title]);

  useEffect(() => {
    let cancelled = false;
    setFriendsLoading(true);
    apiFetch('/api/friends')
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить список друзей.');
        if (!cancelled) setFriends(payload.friends || []);
      })
      .catch((error) => {
        if (!cancelled) setStatus({ type: 'error', message: (error as Error).message });
      })
      .finally(() => { if (!cancelled) setFriendsLoading(false); });
    return () => { cancelled = true; };
  }, [conversation.id]);

  function toggleFriend(userId: number) {
    setSelectedFriendIds((current) => current.includes(userId)
      ? current.filter((id) => id !== userId)
      : [...current, userId]);
  }

  async function saveTitle() {
    setStatus({ type: 'loading', message: 'Сохраняем название…' });
    try {
      const response = await apiFetch(`/api/conversations/${conversation.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось изменить название группы.');
      await onUpdated();
      setStatus({ type: 'success', message: 'Название группы обновлено' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function addParticipants() {
    if (!selectedFriendIds.length) return;
    setStatus({ type: 'loading', message: 'Добавляем участников…' });
    try {
      const response = await apiFetch(`/api/conversations/${conversation.id}/participants`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userIds: selectedFriendIds })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось добавить участников.');
      setSelectedFriendIds([]);
      await onUpdated();
      setStatus({ type: 'success', message: 'Участники добавлены' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function removeParticipant(userId: number) {
    const leaving = userId === currentUserId;
    setStatus({ type: 'loading', message: leaving ? 'Выходим из группы…' : 'Удаляем участника…' });
    try {
      const response = await apiFetch(`/api/conversations/${conversation.id}/participants/${userId}`, { method: 'DELETE' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось изменить состав группы.');
      if (leaving) {
        onLeft();
        return;
      }
      await onUpdated();
      setStatus({ type: 'success', message: 'Участник удалён' });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    }
  }

  return {
    title, setTitle, friends, friendsLoading, selectedFriendIds, status, isOwner, canLeave,
    availableFriends, toggleFriend, saveTitle, addParticipants, removeParticipant
  };
}
