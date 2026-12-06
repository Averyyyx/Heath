import { useEffect, useRef, type MutableRefObject, type Dispatch, type SetStateAction } from 'react';
import type { Socket } from 'socket.io-client';
import type { SignalData } from 'simple-peer';
import { playHearthSound, startHearthOutgoingTone, startHearthRingtone } from '../../lib/sounds';
import type { Conversation } from '../../types';
import type { CallState, IncomingCall } from './useMessengerSocketEvents';
type Options = {
  callState: CallState | null; callStateRef: MutableRefObject<CallState | null>;
  conversations: Conversation[]; pendingIncomingCall: IncomingCall | null; openConversationId: number | null;
  incomingCall: IncomingCall | null; setIncomingCall: Dispatch<SetStateAction<IncomingCall | null>>;
  pendingIncomingSignalRef: MutableRefObject<SignalData | null>; socketRef: MutableRefObject<Socket | null>;
  onIncomingCallHandled?: () => void; ringtoneMuted: boolean;
  setCallError: (message: string) => void; endCall: (notifyRemote?: boolean) => void;
};
export function useMessengerCallEffects({
  callState, callStateRef, conversations, pendingIncomingCall, openConversationId,
  incomingCall, setIncomingCall, pendingIncomingSignalRef, socketRef,
  onIncomingCallHandled, ringtoneMuted, setCallError, endCall
}: Options) {
  useEffect(() => { callStateRef.current = callState; }, [callState]);
  const callWasActiveRef = useRef(false);
  useEffect(() => {
    if (callState) {
      callWasActiveRef.current = true;
      const conversation = conversations.find((item) => item.id === callState.conversationId);
      const isGroupCall = Boolean(callState.group || conversation?.type === 'group' || (conversation?.participants?.length || 0) > 2);
      window.dispatchEvent(new CustomEvent('hearth-call-state', { detail: {
        active: true, conversationId: callState.conversationId,
        title: isGroupCall ? conversation?.title || 'Групповой звонок' : conversation?.counterpart?.display_name || conversation?.counterpart?.username || 'Личный звонок',
        group: isGroupCall, startedAt: callState.startedAt
      } }));
    } else if (callWasActiveRef.current) {
      callWasActiveRef.current = false;
      window.dispatchEvent(new CustomEvent('hearth-call-state', { detail: { active: false } }));
    }
  }, [callState, conversations]);
  useEffect(() => {
    if (!pendingIncomingCall || pendingIncomingCall.conversationId !== openConversationId) return;
    setIncomingCall(pendingIncomingCall);
    pendingIncomingSignalRef.current = null;
  }, [pendingIncomingCall, openConversationId]);
  useEffect(() => {
    if (!incomingCall) return;
    const conversationId = incomingCall.conversationId;
    const timeout = window.setTimeout(() => {
      socketRef.current?.emit('call:timeout', { conversationId });
      pendingIncomingSignalRef.current = null;
      setIncomingCall((current) => current?.conversationId === conversationId ? null : current);
      playHearthSound('call-ended');
      onIncomingCallHandled?.();
    }, 45000);
    return () => window.clearTimeout(timeout);
  }, [incomingCall?.conversationId]);
  useEffect(() => {
    if (!callState?.initiator || callState.remoteStream) return;
    const conversationId = callState.conversationId;
    const timeout = window.setTimeout(() => {
      const current = callStateRef.current;
      if (!current || current.conversationId !== conversationId || current.remoteStream) return;
      socketRef.current?.emit('call:timeout', { conversationId });
      setCallError('Нет ответа');
      endCall(false);
    }, 45000);
    return () => window.clearTimeout(timeout);
  }, [callState?.conversationId, callState?.initiator, Boolean(callState?.remoteStream)]);
  useEffect(() => {
    if (!incomingCall || ringtoneMuted) return;
    return startHearthRingtone();
  }, [incomingCall, ringtoneMuted]);
  useEffect(() => {
    if (!callState?.initiator || callState.remoteStream) return;
    return startHearthOutgoingTone();
  }, [callState?.conversationId, callState?.initiator, Boolean(callState?.remoteStream)]);
}
