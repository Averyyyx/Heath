import { useEffect, useState } from 'react';
import type { MutableRefObject } from 'react';
import type SimplePeer from 'simple-peer';

type PeerWithConnection = SimplePeer.Instance & { _pc?: RTCPeerConnection };

export function useVoicePeerLatency(peers: MutableRefObject<Map<number, SimplePeer.Instance>>, active: boolean) {
  const [latency, setLatency] = useState<Record<number, number>>({});

  useEffect(() => {
    if (!active) {
      setLatency({});
      return;
    }
    let cancelled = false;
    const measure = async () => {
      const next: Record<number, number> = {};
      await Promise.all([...peers.current.entries()].map(async ([peerId, peer]) => {
        const connection = (peer as PeerWithConnection)._pc;
        if (!connection || connection.connectionState === 'closed') return;
        try {
          const reports = await connection.getStats();
          let selectedPairId: string | undefined;
          reports.forEach((report) => {
            if (report.type === 'transport' && 'selectedCandidatePairId' in report) {
              selectedPairId = String(report.selectedCandidatePairId);
            }
          });
          const selected = selectedPairId ? reports.get(selectedPairId) : undefined;
          const fallback = [...reports.values()].find((report) =>
            report.type === 'candidate-pair' && report.state === 'succeeded' && 'nominated' in report && report.nominated
          );
          const pair = (selected || fallback) as (RTCIceCandidatePairStats & { currentRoundTripTime?: number }) | undefined;
          if (typeof pair?.currentRoundTripTime === 'number' && Number.isFinite(pair.currentRoundTripTime)) {
            next[peerId] = Math.max(0, pair.currentRoundTripTime * 1000);
          }
        } catch {
          // A peer may close while Chromium is collecting its connection statistics.
        }
      }));
      if (!cancelled) setLatency(next);
    };
    void measure();
    const timer = window.setInterval(() => { void measure(); }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [active, peers]);

  return latency;
}
