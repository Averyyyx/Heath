import { useEffect, type MutableRefObject, type Dispatch, type SetStateAction } from 'react';
import type { SignalData } from 'simple-peer';
import type { Socket } from 'socket.io-client';
import type { Conversation, User } from '../../types';
import type { CallState, IncomingCall } from './useMessengerSocketEvents';
import { useMessengerMediaControls } from './useMessengerMediaControls';
import { createGroupPeerManager } from './group-call-peer-manager';
import { startCallAction } from './call-start-action';
import { createIncomingCallActions } from './incoming-call-actions';
import { createEndCallAction } from './end-call-action';
import { loadIceServers } from '../../lib/iceServers';

export type MessengerCallsOptions = {
  user: User; conversations: Conversation[]; socketRef: MutableRefObject<Socket | null>;
  callState: CallState | null; setCallState: Dispatch<SetStateAction<CallState | null>>;
  callStateRef: MutableRefObject<CallState | null>; incomingCall: IncomingCall | null;
  setIncomingCall: Dispatch<SetStateAction<IncomingCall | null>>;
  pendingIncomingSignalRef: MutableRefObject<SignalData | null>;
  awaitingCallAcceptRef: MutableRefObject<number | null>; queuedCallSignalsRef: MutableRefObject<SignalData[]>;
  pendingGroupSignalsRef: MutableRefObject<Record<number, Array<{ from: number; payload: SignalData }>>>;
  setCallError: (message: string) => void; micMuted?: boolean; audioInputId?: string;
  videoInputId?: string; onIncomingCallHandled?: () => void;
};

export function useMessengerCalls(options: MessengerCallsOptions) {
  const { callState, callStateRef, setCallState, setCallError, videoInputId, micMuted = false } = options;
  const ensureGroupPeers = createGroupPeerManager(options);
  const endCall = createEndCallAction(options);
  const startCall = (conversationId: number, callOptions?: { initiator?: boolean; initialSignal?: SignalData }, mediaType?: 'audio' | 'video') => startCallAction({ ...options, micMuted, endCall }, conversationId, callOptions, mediaType);
  const incomingActions = createIncomingCallActions({ ...options, startCall });
  const { toggleCamera, shareScreen } = useMessengerMediaControls({ callStateRef, setCallState, setCallError, videoInputId });

  useEffect(() => {
    void loadIceServers(true);
    const refresh = window.setInterval(() => { void loadIceServers(true); }, 45 * 60 * 1000);
    return () => window.clearInterval(refresh);
  }, []);

  useEffect(() => {
    callState?.localStream?.getAudioTracks().forEach((track) => { track.enabled = !micMuted; });
  }, [callState, micMuted]);

  useEffect(() => {
    const onGlobalEndCall = () => { if (callStateRef.current) endCall(true); };
    window.addEventListener('hearth-end-call', onGlobalEndCall);
    return () => window.removeEventListener('hearth-end-call', onGlobalEndCall);
  }, []);

  return { ensureGroupPeers, startCall, ...incomingActions, endCall, toggleCamera, shareScreen };
}
