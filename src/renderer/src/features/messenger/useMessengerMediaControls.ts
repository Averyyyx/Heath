import SimplePeer from 'simple-peer';
import type { MutableRefObject, Dispatch, SetStateAction } from 'react';
import type { CallState } from './useMessengerSocketEvents';

type Options = {
  callStateRef: MutableRefObject<CallState | null>;
  setCallState: Dispatch<SetStateAction<CallState | null>>;
  setCallError: (message: string) => void;
  videoInputId?: string;
};

export function useMessengerMediaControls({ callStateRef, setCallState, setCallError, videoInputId }: Options) {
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

  return { toggleCamera, shareScreen };
}
