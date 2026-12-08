import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import SimplePeer from 'simple-peer';
import type { Socket } from 'socket.io-client';
import { getIceConfig } from '../../lib/iceServers';

type Options = {
  channelId: number;
  userId: number;
  peers: MutableRefObject<Map<number, SimplePeer.Instance>>;
  localRef: MutableRefObject<MediaStream | null>;
  screenRef: MutableRefObject<MediaStream | null>;
  cameraRef: MutableRefObject<MediaStream | null>;
  joinedRef: MutableRefObject<boolean>;
  setRemoteStreams: Dispatch<SetStateAction<Record<number, MediaStream>>>;
  setError: Dispatch<SetStateAction<string>>;
  getSocketConnected: (socket: Socket) => boolean;
};

// Пиры голосового канала и их восстановление: до 3 попыток ICE-рестарта, предложение отправляет участник с меньшим ID.
export function useVoicePeerRecovery({ channelId, userId, peers, localRef, screenRef, cameraRef, joinedRef, setRemoteStreams, setError, getSocketConnected }: Options) {
  const channel = { id: channelId };
  const user = { id: userId };
  type VoiceSocket = Socket;
  const peerRecoveryTimers = useRef(new Map<number, number>());
  const peerRecoveryAttempts = useRef(new Map<number, number>());
  const peerRecoveryInFlight = useRef(new Set<number>());
  const restartPeerRef = useRef<(peerId: number, socket: VoiceSocket) => void>(() => {});

  const closePeer = useCallback((peerId: number, preserveRecovery = false) => {
    const timer = peerRecoveryTimers.current.get(peerId);
    if (timer !== undefined) window.clearTimeout(timer);
    peerRecoveryTimers.current.delete(peerId);
    if (!preserveRecovery) {
      peerRecoveryInFlight.current.delete(peerId);
      peerRecoveryAttempts.current.delete(peerId);
    }
    const peer = peers.current.get(peerId);
    if (peer) {
      peer.removeAllListeners();
      peer.destroy();
      peers.current.delete(peerId);
    }
    setRemoteStreams((current) => {
      const next = { ...current };
      delete next[peerId];
      return next;
    });
  }, []);

  const createPeer = useCallback((peerId: number, initiator: boolean, socket: VoiceSocket) => {
    const existing = peers.current.get(peerId);
    if (existing) return existing;
    const stream = localRef.current;
    if (!stream) return null;
    const peer = new SimplePeer({ initiator, trickle: true, stream, config: getIceConfig() });
    peers.current.set(peerId, peer);
    const clearRecovery = () => {
      const timer = peerRecoveryTimers.current.get(peerId);
      if (timer !== undefined) window.clearTimeout(timer);
      peerRecoveryTimers.current.delete(peerId);
      peerRecoveryAttempts.current.delete(peerId);
      peerRecoveryInFlight.current.delete(peerId);
    };
    peer.on('signal', (payload) => socket.emit('voice:signal', { channelId: channel.id, to: peerId, payload }));
    peer.on('stream', (remote) => setRemoteStreams((current) => ({ ...current, [peerId]: remote })));
    peer.on('connect', clearRecovery);
    peer.on('iceStateChange', (state) => {
      if (state === 'connected' || state === 'completed') {
        clearRecovery();
        setError('');
      } else if (state === 'disconnected' && !peerRecoveryTimers.current.has(peerId)) {
        const timer = window.setTimeout(() => {
          peerRecoveryTimers.current.delete(peerId);
          peerRecoveryInFlight.current.delete(peerId);
          restartPeerRef.current(peerId, socket);
        }, 5000);
        peerRecoveryTimers.current.set(peerId, timer);
      } else if (state === 'failed' || state === 'closed') {
        peerRecoveryInFlight.current.delete(peerId);
        restartPeerRef.current(peerId, socket);
      }
    });
    peer.on('close', () => {
      closePeer(peerId, true);
      peerRecoveryInFlight.current.delete(peerId);
      restartPeerRef.current(peerId, socket);
    });
    peer.on('error', (reason) => {
      setError(reason.message || 'Ошибка голосового соединения. Восстанавливаем связь…');
      closePeer(peerId, true);
      peerRecoveryInFlight.current.delete(peerId);
      restartPeerRef.current(peerId, socket);
    });
    const display = screenRef.current;
    if (display) display.getVideoTracks().forEach((track) => peer.addTrack(track, display));
    const camera = cameraRef.current;
    if (camera) camera.getVideoTracks().forEach((track) => peer.addTrack(track, camera));
    return peer;
  }, [channel.id, closePeer]);

  const restartPeer = useCallback((peerId: number, socket: VoiceSocket) => {
    if (!joinedRef.current || !getSocketConnected(socket) || peerRecoveryInFlight.current.has(peerId)) return;
    const attempts = (peerRecoveryAttempts.current.get(peerId) || 0) + 1;
    if (attempts > 3) {
      peerRecoveryInFlight.current.delete(peerId);
      setError('Не удалось восстановить соединение с участником. Попробуйте переподключиться к голосовому каналу.');
      return;
    }
    peerRecoveryAttempts.current.set(peerId, attempts);
    peerRecoveryInFlight.current.add(peerId);
    const timer = peerRecoveryTimers.current.get(peerId);
    if (timer !== undefined) window.clearTimeout(timer);
    peerRecoveryTimers.current.delete(peerId);
    closePeer(peerId, true);
    socket.emit('voice:peer-restart', { channelId: channel.id, to: peerId });
    // The lower user ID is the sole offerer during a restart, avoiding glare
    // when both sides detect an ICE failure at nearly the same time.
    if (user.id < peerId) createPeer(peerId, true, socket);
    setError('Восстанавливаем голосовое соединение…');
  }, [channel.id, closePeer, createPeer, user.id]);

  useEffect(() => {
    restartPeerRef.current = restartPeer;
    return () => {
      restartPeerRef.current = () => {};
      peerRecoveryTimers.current.forEach((timer) => window.clearTimeout(timer));
      peerRecoveryTimers.current.clear();
      peerRecoveryAttempts.current.clear();
      peerRecoveryInFlight.current.clear();
    };
  }, [restartPeer]);

  return { closePeer, createPeer, restartPeer, peerRecoveryTimers, peerRecoveryAttempts, peerRecoveryInFlight };
}
