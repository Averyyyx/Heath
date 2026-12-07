import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type SimplePeer from 'simple-peer';

type Options = {
  joinedRef: MutableRefObject<boolean>;
  localRef: MutableRefObject<MediaStream | null>;
  peers: MutableRefObject<Map<number, SimplePeer.Instance>>;
  setLocalStream: Dispatch<SetStateAction<MediaStream | null>>;
  setError: Dispatch<SetStateAction<string>>;
  audioInputId?: string;
  joinedAt: number | null;
};

// Смена микрофона во время разговора: новый трек подменяет старый у всех пиров.
export function useVoiceMicDevice({ joinedRef, localRef, peers, setLocalStream, setError, audioInputId, joinedAt }: Options) {
  useEffect(() => {
    if (!joinedRef.current || !localRef.current) return;
    let cancelled = false;
    void navigator.mediaDevices.getUserMedia({
      audio: audioInputId ? { deviceId: { exact: audioInputId }, echoCancellation: true, noiseSuppression: true } : { echoCancellation: true, noiseSuppression: true },
      video: false
    }).then((replacementStream) => {
      if (cancelled) { replacementStream.getTracks().forEach((track) => track.stop()); return; }
      const currentStream = localRef.current;
      const nextTrack = replacementStream.getAudioTracks()[0];
      const oldTrack = currentStream?.getAudioTracks()[0];
      if (!currentStream || !nextTrack) { replacementStream.getTracks().forEach((track) => track.stop()); return; }
      if (oldTrack) peers.current.forEach((peer) => { try { peer.replaceTrack(oldTrack, nextTrack, currentStream); } catch {} });
      if (oldTrack) { currentStream.removeTrack(oldTrack); oldTrack.stop(); }
      currentStream.addTrack(nextTrack);
      setLocalStream(new MediaStream(currentStream.getTracks()));
    }).catch((reason) => setError((reason as Error).message || 'Не удалось переключить микрофон.'));
    return () => { cancelled = true; };
  }, [audioInputId, joinedAt]);
}
