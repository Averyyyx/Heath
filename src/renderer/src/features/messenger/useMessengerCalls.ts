import { useEffect, type MutableRefObject, type Dispatch, type SetStateAction } from 'react';
import SimplePeer, { type SignalData } from 'simple-peer';
import type { Socket } from 'socket.io-client';
import { playHearthSound } from '../../lib/sounds';
import type { Conversation, User } from '../../types';
import type { CallState, IncomingCall } from './useMessengerSocketEvents';

type MessengerCallsOptions = {
  user: User;
  conversations: Conversation[];
  socketRef: MutableRefObject<Socket | null>;
  callState: CallState | null;
  setCallState: Dispatch<SetStateAction<CallState | null>>;
  callStateRef: MutableRefObject<CallState | null>;
  incomingCall: IncomingCall | null;
  setIncomingCall: Dispatch<SetStateAction<IncomingCall | null>>;
  pendingIncomingSignalRef: MutableRefObject<SignalData | null>;
  awaitingCallAcceptRef: MutableRefObject<number | null>;
  queuedCallSignalsRef: MutableRefObject<SignalData[]>;
  pendingGroupSignalsRef: MutableRefObject<Record<number, Array<{ from: number; payload: SignalData }>>>;
  setCallError: (message: string) => void;
  micMuted?: boolean;
  audioInputId?: string;
  videoInputId?: string;
  onIncomingCallHandled?: () => void;
};

export function useMessengerCalls({
  user,
  conversations,
  socketRef,
  callState,
  setCallState,
  callStateRef,
  incomingCall,
  setIncomingCall,
  pendingIncomingSignalRef,
  awaitingCallAcceptRef,
  queuedCallSignalsRef,
  pendingGroupSignalsRef,
  setCallError,
  micMuted = false,
  audioInputId,
  videoInputId,
  onIncomingCallHandled
}: MessengerCallsOptions) {
    function ensureGroupPeers(conversationId: number, acceptedUserIds: number[]) {
      const current = callStateRef.current;
      if (!current || current.conversationId !== conversationId || !current.group || !current.localStream) return;
      const peers = { ...(current.peers || {}) };
      const remoteStreams = { ...(current.remoteStreams || {}) };
      let changed = false;
      for (const remoteId of acceptedUserIds) {
        if (remoteId === user.id || peers[remoteId]) continue;
        const peer = new SimplePeer({
          initiator: user.id < remoteId,
          trickle: false,
          stream: current.localStream
        });
        peers[remoteId] = peer;
        changed = true;
        peer.on('signal', (payload) => {
          socketRef.current?.emit('call:signal', { conversationId, to: remoteId, payload });
        });
        peer.on('stream', (stream) => {
          const latest = callStateRef.current;
          if (!latest || latest.conversationId !== conversationId || !latest.group) return;
          const nextStreams = { ...(latest.remoteStreams || {}), [remoteId]: stream };
          const nextPeers = latest.peers || {};
          const next = { ...latest, remoteStreams: nextStreams, remoteStream: latest.remoteStream || stream, peers: nextPeers };
          callStateRef.current = next;
          setCallState(next);
        });
        peer.on('close', () => {
          const latest = callStateRef.current;
          if (!latest || latest.conversationId !== conversationId || !latest.group) return;
          const nextPeers = { ...(latest.peers || {}) };
          const nextStreams = { ...(latest.remoteStreams || {}) };
          delete nextPeers[remoteId];
          delete nextStreams[remoteId];
          const firstStream = Object.values(nextStreams)[0] || null;
          const next = { ...latest, peers: nextPeers, remoteStreams: nextStreams, remoteStream: firstStream };
          callStateRef.current = next;
          setCallState(next);
        });
        peer.on('error', (error) => {
          console.error('Group call peer failed', remoteId, error);
          peer.destroy();
        });
        const queued = pendingGroupSignalsRef.current[conversationId] || [];
        const matchingSignals = queued.filter((signal) => signal.from === remoteId);
        if (matchingSignals.length) {
          pendingGroupSignalsRef.current[conversationId] = queued.filter((signal) => signal.from !== remoteId);
          matchingSignals.forEach((signal) => peer.signal(signal.payload));
        }
      }
      if (changed || acceptedUserIds.join(',') !== (current.acceptedUserIds || []).join(',')) {
        const next = { ...current, peers, remoteStreams, acceptedUserIds: [...new Set(acceptedUserIds)] };
        callStateRef.current = next;
        setCallState(next);
      }
    }
  
    async function startCall(conversationId: number, options?: { initiator?: boolean; initialSignal?: SignalData }, mediaType: 'audio' | 'video' = 'audio'): Promise<boolean> {
      if (!socketRef.current) return false;
      if (document.documentElement.dataset.hearthVoiceActive === 'true') {
        if (!window.confirm('Выйти из голосового канала и начать личный звонок?')) return false;
        const channelId = Number(document.documentElement.dataset.hearthVoiceChannelId);
        if (Number.isInteger(channelId)) window.dispatchEvent(new CustomEvent('hearth-voice-action', { detail: { channelId, action: 'leave' } }));
        await new Promise((resolve) => window.setTimeout(resolve, 180));
      }
      setCallError('');
      let mediaStream: MediaStream | null = null;
      try {
        const audioConstraint: MediaTrackConstraints | boolean = audioInputId ? { deviceId: { exact: audioInputId } } : true;
        const videoConstraint: MediaTrackConstraints | boolean = mediaType === 'video' ? (videoInputId ? { deviceId: { exact: videoInputId } } : true) : false;
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: videoConstraint });
        mediaStream.getAudioTracks().forEach((track) => { track.enabled = !micMuted; });
        const conversation = conversations.find((item) => item.id === conversationId);
        const isGroup = conversation?.type === 'group' || (conversation?.participants?.length || 0) > 2;
        if (isGroup) {
          const state: CallState = {
            conversationId, peer: null, localStream: mediaStream, remoteStream: null,
            peers: {}, remoteStreams: {}, acceptedUserIds: options?.initiator === false ? [] : [user.id],
            group: true, isScreenSharing: false, initiator: options?.initiator ?? true,
            mediaType, startedAt: Date.now()
          };
          callStateRef.current = state;
          setCallState(state);
          if (options?.initiator !== false) socketRef.current.emit('call:ring', { conversationId, mediaType });
          return true;
        }
        const peerUserId = conversation?.participants?.find((participant) => participant.id !== user.id)?.id ?? conversation?.counterpart?.id;
        const peer = new SimplePeer({
          initiator: options?.initiator ?? true,
          trickle: false,
          stream: mediaStream
        });
        if (options?.initiator !== false) {
          awaitingCallAcceptRef.current = conversationId;
          queuedCallSignalsRef.current = [];
        }
        const state: CallState = {
          conversationId, peer, peerUserId, localStream: mediaStream, remoteStream: null,
          isScreenSharing: false, initiator: options?.initiator ?? true,
          mediaType, startedAt: Date.now()
        };
        callStateRef.current = state;
        setCallState(state);
        if (options?.initiator !== false) socketRef.current.emit('call:ring', { conversationId, mediaType });
        peer.on('signal', (payload) => {
          if (awaitingCallAcceptRef.current === conversationId) {
            queuedCallSignalsRef.current.push(payload);
            return;
          }
          socketRef.current?.emit('call:signal', { conversationId, to: peerUserId, payload });
        });
        peer.on('stream', (remoteStream) => {
          callStateRef.current = callStateRef.current ? { ...callStateRef.current, remoteStream } : null;
          setCallState((prev) => (prev ? { ...prev, remoteStream } : prev));
        });
        peer.on('close', () => endCall());
        peer.on('error', (error) => {
          console.error(error);
          endCall();
        });
        if (options?.initialSignal) peer.signal(options.initialSignal);
        return true;
      } catch (error) {
        mediaStream?.getTracks().forEach((track) => track.stop());
        const mediaError = error as DOMException;
        const message = mediaError?.name === 'NotAllowedError'
          ? 'Разрешите Hearth доступ к микрофону и камере в настройках Windows.'
          : mediaError?.name === 'NotFoundError'
            ? 'Не найдено подходящее аудиоустройство. Проверьте подключение микрофона.'
            : mediaError?.name === 'NotReadableError'
              ? 'Устройство уже используется другим приложением.'
              : (mediaError?.message || 'Не удалось начать звонок.');
        setCallError(message);
        console.error('Failed to start call', error);
        return false;
      }
    }
  
    async function acceptIncomingCall(acceptedMediaType?: 'audio' | 'video') {
      if (!incomingCall) return;
      const call = incomingCall;
      pendingIncomingSignalRef.current = null;
      setIncomingCall(null);
      const started = await startCall(call.conversationId, { initiator: false }, acceptedMediaType || call.mediaType);
      if (!started) {
        socketRef.current?.emit('call:decline', { conversationId: call.conversationId });
        onIncomingCallHandled?.();
        return;
      }
      socketRef.current?.emit('call:accept', { conversationId: call.conversationId, mediaType: acceptedMediaType || call.mediaType });
      playHearthSound('call-accepted');
      onIncomingCallHandled?.();
    }
  
    function rejectIncomingCall() {
      if (!incomingCall) return;
      socketRef.current?.emit('call:decline', { conversationId: incomingCall.conversationId });
      pendingIncomingSignalRef.current = null;
      setIncomingCall(null);
      playHearthSound('call-ended');
      onIncomingCallHandled?.();
    }
  
    useEffect(() => {
      callState?.localStream?.getAudioTracks().forEach((track) => { track.enabled = !micMuted; });
    }, [callState, micMuted]);
  
    useEffect(() => {
      const onGlobalEndCall = () => { if (callStateRef.current) endCall(true); };
      window.addEventListener('hearth-end-call', onGlobalEndCall);
      return () => window.removeEventListener('hearth-end-call', onGlobalEndCall);
    }, []);
  
    function endCall(notifyRemote = true) {
      const current = callStateRef.current;
      if (!current) return;
      if (awaitingCallAcceptRef.current === current.conversationId) awaitingCallAcceptRef.current = null;
      queuedCallSignalsRef.current = [];
      delete pendingGroupSignalsRef.current[current.conversationId];
      callStateRef.current = null;
      setCallState(null);
      if (notifyRemote) socketRef.current?.emit('call:end', { conversationId: current.conversationId });
      playHearthSound('call-ended');
      current.peer?.destroy();
      Object.values(current.peers || {}).forEach((peer) => peer.destroy());
      current.localStream?.getTracks().forEach((track) => track.stop());
      current.remoteStream?.getTracks().forEach((track) => track.stop());
      Object.values(current.remoteStreams || {}).forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    }
  
    async function toggleCamera() {
      const current = callStateRef.current;
      if (!current || current.isScreenSharing || !current.localStream) return;
      const existingTrack = current.localStream.getVideoTracks()[0];
      if (existingTrack) {
        existingTrack.enabled = !existingTrack.enabled;
        setCallState({ ...current });
        return;
      }
      try {
        const camera = await navigator.mediaDevices.getUserMedia({
          video: videoInputId ? { deviceId: { exact: videoInputId } } : true,
          audio: false
        });
        const track = camera.getVideoTracks()[0];
        if (!track || callStateRef.current !== current) {
          camera.getTracks().forEach((item) => item.stop());
          return;
        }
        current.localStream.addTrack(track);
        const peers = current.group ? Object.values(current.peers || {}) : current.peer ? [current.peer] : [];
        peers.forEach((peer) => peer.addTrack(track, current.localStream!));
        track.addEventListener('ended', () => {
          if (current.localStream?.getTracks().includes(track)) current.localStream.removeTrack(track);
          setCallState((state) => state ? { ...state } : state);
        }, { once: true });
        setCallState({ ...current });
      } catch (error) {
        setCallError((error as Error).message || 'Не удалось включить камеру.');
      }
    }
  
    async function shareScreen() {
      const current = callStateRef.current;
      if (!current?.localStream || current.isScreenSharing) return;
      try {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        const screenTrack = screenStream.getVideoTracks()[0];
        if (!screenTrack) return;
        const localStream = current.localStream;
        const currentVideo = localStream.getVideoTracks()[0] || null;
        const peers = current.group ? Object.values(current.peers || {}) : current.peer ? [current.peer] : [];
        const replaceTrack = (peer: SimplePeer.Instance, oldTrack: MediaStreamTrack, newTrack: MediaStreamTrack) => {
          const compatible = peer as SimplePeer.Instance & {
            replaceTrack?: (previousTrack: MediaStreamTrack, nextTrack: MediaStreamTrack, stream: MediaStream) => void;
          };
          compatible.replaceTrack?.(oldTrack, newTrack, localStream);
        };
        if (currentVideo) {
          localStream.removeTrack(currentVideo);
          localStream.addTrack(screenTrack);
          peers.forEach((peer) => replaceTrack(peer, currentVideo, screenTrack));
        } else {
          localStream.addTrack(screenTrack);
          peers.forEach((peer) => peer.addTrack(screenTrack, localStream));
        }
        setCallState((prev) => (prev ? { ...prev, isScreenSharing: true } : prev));
        screenTrack.onended = () => {
          if (localStream.getTracks().includes(screenTrack)) localStream.removeTrack(screenTrack);
          if (currentVideo) {
            localStream.addTrack(currentVideo);
            peers.forEach((peer) => replaceTrack(peer, screenTrack, currentVideo));
          } else {
            peers.forEach((peer) => { try { peer.removeTrack(screenTrack, localStream); } catch {} });
          }
          setCallState((prev) => (prev ? { ...prev, isScreenSharing: false } : prev));
        };
      } catch (error) {
        setCallError((error as Error).message || 'Не удалось начать демонстрацию экрана.');
      }
    }
  return {
    ensureGroupPeers,
    startCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endCall,
    toggleCamera,
    shareScreen
  };
}
