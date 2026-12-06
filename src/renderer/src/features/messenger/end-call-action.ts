import { playHearthSound } from '../../lib/sounds';
import type { MessengerCallsOptions } from './useMessengerCalls';
type Options = Pick<MessengerCallsOptions,
  'callStateRef' | 'awaitingCallAcceptRef' | 'queuedCallSignalsRef' |
  'pendingGroupSignalsRef' | 'setCallState' | 'socketRef'
>;
export function createEndCallAction(options: Options) {
  const { callStateRef, awaitingCallAcceptRef, queuedCallSignalsRef,
    pendingGroupSignalsRef, setCallState, socketRef } = options;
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
    const groupPeers = current.group ? Object.values(current.peers || {}) : [];
    groupPeers.forEach((peer) => peer.destroy());
    current.localStream?.getTracks().forEach((track) => track.stop());
    current.remoteStream?.getTracks().forEach((track) => track.stop());
    Object.values(current.remoteStreams || {}).forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
  }
  

  return endCall;
}
