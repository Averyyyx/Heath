import SimplePeer, { type SignalData } from 'simple-peer';
import { getIceConfig, loadIceServers } from '../../lib/iceServers';
import { askConfirm } from '../dialogs/dialogs';
import type { MessengerCallsOptions } from './useMessengerCalls';
import type { CallState } from './useMessengerSocketEvents';

type Options = Pick<MessengerCallsOptions,
  'user' | 'conversations' | 'socketRef' | 'callStateRef' | 'setCallState' |
  'setCallError' | 'awaitingCallAcceptRef' | 'queuedCallSignalsRef' |
  'micMuted' | 'audioInputId' | 'videoInputId'
> & { endCall: (notifyRemote?: boolean) => void };

async function leaveActiveVoiceChannel(): Promise<boolean> {
  if (document.documentElement.dataset.hearthVoiceActive !== 'true') return true;
  if (!(await askConfirm('Выйти из голосового канала и начать личный звонок?', { confirmLabel: 'Выйти и позвонить' }))) return false;
  const channelId = Number(document.documentElement.dataset.hearthVoiceChannelId);
  if (Number.isInteger(channelId)) window.dispatchEvent(new CustomEvent('hearth-voice-action', { detail: { channelId, action: 'leave' } }));
  await new Promise((resolve) => window.setTimeout(resolve, 180));
  return true;
}

function getCallStartErrorMessage(error: unknown): string {
  const mediaError = error as DOMException;
  if (mediaError?.name === 'NotAllowedError') return 'Разрешите Hearth доступ к микрофону и камере в настройках Windows.';
  if (mediaError?.name === 'NotFoundError') return 'Не найдено подходящее аудиоустройство. Проверьте подключение микрофона.';
  if (mediaError?.name === 'NotReadableError') return 'Устройство уже используется другим приложением.';
  return mediaError?.message || 'Не удалось начать звонок.';
}

export async function startCallAction(
  dependencies: Options,
  conversationId: number,
  callOptions?: { initiator?: boolean; initialSignal?: SignalData },
  mediaType: 'audio' | 'video' = 'audio'
): Promise<boolean> {
  const { user, conversations, socketRef, callStateRef, setCallState,
    setCallError, awaitingCallAcceptRef, queuedCallSignalsRef, micMuted = false,
    audioInputId, videoInputId, endCall } = dependencies;
      if (!socketRef.current) return false;
      if (!(await leaveActiveVoiceChannel())) return false;
      await loadIceServers();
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
            peers: {}, remoteStreams: {}, acceptedUserIds: callOptions?.initiator === false ? [] : [user.id],
            group: true, isScreenSharing: false, initiator: callOptions?.initiator ?? true,
            mediaType, startedAt: Date.now()
          };
          callStateRef.current = state;
          setCallState(state);
          if (callOptions?.initiator !== false) socketRef.current.emit('call:ring', { conversationId, mediaType });
          return true;
        }
        const peerUserId = conversation?.participants?.find((participant) => participant.id !== user.id)?.id ?? conversation?.counterpart?.id;
        const peer = new SimplePeer({
          initiator: callOptions?.initiator ?? true,
          trickle: false,
          config: getIceConfig(),
          stream: mediaStream
        });
        if (callOptions?.initiator !== false) {
          awaitingCallAcceptRef.current = conversationId;
          queuedCallSignalsRef.current = [];
        }
        const state: CallState = {
          conversationId, peer, peerUserId, localStream: mediaStream, remoteStream: null,
          isScreenSharing: false, initiator: callOptions?.initiator ?? true,
          mediaType, startedAt: Date.now()
        };
        callStateRef.current = state;
        setCallState(state);
        if (callOptions?.initiator !== false) socketRef.current.emit('call:ring', { conversationId, mediaType });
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
        if (callOptions?.initialSignal) peer.signal(callOptions.initialSignal);
        return true;
      } catch (error) {
        mediaStream?.getTracks().forEach((track) => track.stop());
        setCallError(getCallStartErrorMessage(error));
        console.error('Failed to start call', error);
        return false;
      }
    }
