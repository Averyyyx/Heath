import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type SimplePeer from 'simple-peer';
import type { Socket } from 'socket.io-client';
import { apiFetch } from '../lib/api';

type VoiceMemberLike = { user: { id: number }; canSpeak?: boolean };

type ReconnectContext<M extends VoiceMemberLike> = {
  socket: Socket;
  isDisposed: () => boolean;
  joinedRef: MutableRefObject<boolean>;
  hasJoinedOnceRef: MutableRefObject<boolean>;
  reconnectInFlightRef: MutableRefObject<boolean>;
  peers: MutableRefObject<Map<number, SimplePeer.Instance>>;
  localRef: MutableRefObject<MediaStream | null>;
  setRemoteStreams: Dispatch<SetStateAction<Record<number, MediaStream>>>;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
  setParticipants: Dispatch<SetStateAction<M[]>>;
  serverId: number;
  channelId: number;
  micMuted: boolean;
  deafened: boolean;
  userId: number;
};

// Потеря сокета: закрываем пиры и глушим микрофон. Возврат: HTTP-вход заново, затем запрос списка пиров.
export function attachVoiceReconnect<M extends VoiceMemberLike>(context: ReconnectContext<M>): () => void {
  const { socket, isDisposed, joinedRef, hasJoinedOnceRef, reconnectInFlightRef, peers, localRef,
    setRemoteStreams, setBusy, setError, setParticipants, serverId, channelId, micMuted, deafened, userId } = context;
  let connectionVersion = 0;
  const onSocketDisconnect = () => {
    connectionVersion += 1;
    if (!joinedRef.current || isDisposed()) return;
    peers.current.forEach((peer) => {
      peer.removeAllListeners();
      peer.destroy();
    });
    peers.current.clear();
    // A transport loss must fail closed: do not keep capturing/sending audio
    // while the signaling channel is unavailable.
    localRef.current?.getAudioTracks().forEach((track) => { track.enabled = false; });
    setRemoteStreams({});
    setBusy(true);
    setError('Соединение потеряно. Восстанавливаем голосовой канал…');
  };
  const onSocketConnect = () => {
    if (isDisposed() || !joinedRef.current || !hasJoinedOnceRef.current || reconnectInFlightRef.current) return;
    setBusy(true);
    reconnectInFlightRef.current = true;
    const attemptVersion = connectionVersion;
    void (async () => {
      try {
        const response = await apiFetch(`/api/servers/${serverId}/channels/${channelId}/voice/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ muted: micMuted, deafened })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.message || 'Не удалось восстановить голосовое подключение.');
        if (isDisposed() || !joinedRef.current || !socket.connected) return;
        const restoredParticipants = payload.participants || [];
        setParticipants(restoredParticipants);
        const localCanSpeak = restoredParticipants.find((participant: M) => participant.user.id === userId)?.canSpeak !== false;
        localRef.current?.getAudioTracks().forEach((track) => { track.enabled = !micMuted && localCanSpeak; });
        setError('');
        socket.emit('channel:join', { serverId: serverId, channelId: channelId });
      } catch (reason) {
        if (!isDisposed() && joinedRef.current) {
          setError((reason as Error).message || 'Не удалось восстановить голосовое подключение.');
        }
      } finally {
        reconnectInFlightRef.current = false;
        if (!isDisposed()) setBusy(false);
        // A second disconnect/reconnect can happen while the HTTP join is in
        // flight. The newer connect event is coalesced; retry it here.
        if (!isDisposed() && socket.connected && attemptVersion !== connectionVersion) onSocketConnect();
      }
    })();
  };
  socket.on('disconnect', onSocketDisconnect);
  socket.on('connect', onSocketConnect);
  return () => {
    socket.off('disconnect', onSocketDisconnect);
    socket.off('connect', onSocketConnect);
  };
}
