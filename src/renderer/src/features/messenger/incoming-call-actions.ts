import type { SignalData } from 'simple-peer';
import { playHearthSound } from '../../lib/sounds';
import type { MessengerCallsOptions } from './useMessengerCalls';
type StartCall = (conversationId: number, options?: { initiator?: boolean; initialSignal?: SignalData }, mediaType?: 'audio' | 'video') => Promise<boolean>;
type Options = Pick<MessengerCallsOptions,
  'incomingCall' | 'pendingIncomingSignalRef' | 'setIncomingCall' |
  'socketRef' | 'onIncomingCallHandled'
> & { startCall: StartCall };
export function createIncomingCallActions(options: Options) {
  const { incomingCall, pendingIncomingSignalRef, setIncomingCall,
    socketRef, onIncomingCallHandled, startCall } = options;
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
  

  return { acceptIncomingCall, rejectIncomingCall };
}
