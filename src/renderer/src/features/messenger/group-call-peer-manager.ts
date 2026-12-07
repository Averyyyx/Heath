import SimplePeer from 'simple-peer';
import { getIceConfig } from '../../lib/iceServers';
import type { MessengerCallsOptions } from './useMessengerCalls';
type Options = Pick<MessengerCallsOptions, 'user' | 'callStateRef' | 'setCallState' | 'socketRef' | 'pendingGroupSignalsRef'>;
export function createGroupPeerManager(options: Options) {
  const { user, callStateRef, setCallState, socketRef, pendingGroupSignalsRef } = options;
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
        config: getIceConfig(),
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
  

  return ensureGroupPeers;
}
