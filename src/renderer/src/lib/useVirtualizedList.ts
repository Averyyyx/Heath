import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { buildVirtualOffsets, findVirtualIndex } from './virtual-list-metrics.mjs';

const MAX_CACHED_ROWS = 10000;

type VirtualListResult = {
  startIndex: number;
  endIndex: number;
  topPadding: number;
  bottomPadding: number;
  getRowRef: (key: number | string) => (node: HTMLDivElement | null) => void;
  syncScroll: () => void;
  scrollToIndex: (index: number) => void;
};

export function useVirtualizedList<T>(
  items: T[],
  containerRef: RefObject<HTMLDivElement | null>,
  getKey: (item: T) => number | string,
  estimatedHeight = 112,
  overscan = 8,
  itemGap = 2,
  mountKey: number | string | null = null
): VirtualListResult {
  const [, setRangeVersion] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(640);
  const scrollTopRef = useRef(0);
  const [measurementVersion, setMeasurementVersion] = useState(0);
  const measuredHeightsRef = useRef(new Map<string, number>());
  const previousMountKeyRef = useRef(mountKey);
  if (previousMountKeyRef.current !== mountKey) {
    // Message IDs are only unique inside their conversation/channel. Never reuse
    // measured heights from a different history when the view changes scope.
    measuredHeightsRef.current.clear();
    scrollTopRef.current = 0;
    previousMountKeyRef.current = mountKey;
  }
  const rowNodesRef = useRef(new Map<string, HTMLDivElement>());
  const rowCallbacksRef = useRef(new Map<string, (node: HTMLDivElement | null) => void>());
  const observerRef = useRef<ResizeObserver | null>(null);
  const firstVisibleIndexRef = useRef(0);
  const indexByKeyRef = useRef(new Map<string, number>());

  const indexByKey = useMemo(() => {
    const result = new Map<string, number>();
    items.forEach((item, index) => result.set(String(getKey(item)), index));
    return result;
  }, [items, getKey]);
  indexByKeyRef.current = indexByKey;

  const offsets = useMemo(
    () => buildVirtualOffsets(items, getKey, measuredHeightsRef.current, estimatedHeight, itemGap),
    [items, getKey, estimatedHeight, itemGap, measurementVersion]
  );

  const offsetsRef = useRef(offsets);
  const itemsLengthRef = useRef(items.length);
  const viewportHeightRef = useRef(viewportHeight);
  offsetsRef.current = offsets;
  itemsLengthRef.current = items.length;
  viewportHeightRef.current = viewportHeight;

  const firstVisible = findVirtualIndex(offsets, scrollTopRef.current);
  const lastVisible = findVirtualIndex(offsets, scrollTopRef.current + viewportHeight);
  const startIndex = Math.max(0, firstVisible - overscan);
  const endIndex = Math.min(items.length, lastVisible + overscan + 1);
  const rangeRef = useRef({ startIndex, endIndex });
  rangeRef.current = { startIndex, endIndex };
  firstVisibleIndexRef.current = firstVisible;

  const updateRangeFromContainer = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const currentScrollTop = container.scrollTop;
    const currentOffsets = offsetsRef.current;
    const currentFirst = findVirtualIndex(currentOffsets, currentScrollTop);
    const currentLast = findVirtualIndex(currentOffsets, currentScrollTop + viewportHeightRef.current);
    const nextStart = Math.max(0, currentFirst - overscan);
    const nextEnd = Math.min(itemsLengthRef.current, currentLast + overscan + 1);
    firstVisibleIndexRef.current = currentFirst;
    if (nextStart !== rangeRef.current.startIndex || nextEnd !== rangeRef.current.endIndex) {
      rangeRef.current = { startIndex: nextStart, endIndex: nextEnd };
      setRangeVersion((version) => version + 1);
    }
    scrollTopRef.current = currentScrollTop;
  }, [containerRef, overscan]);

  const registerRow = useCallback((key: number | string, node: HTMLDivElement | null) => {
    const id = String(key);
    const previous = rowNodesRef.current.get(id);
    if (previous === node) return;
    if (previous) observerRef.current?.unobserve(previous);
    if (!node) {
      rowNodesRef.current.delete(id);
      return;
    }
    rowNodesRef.current.set(id, node);
    observerRef.current?.observe(node);
  }, []);

  const syncScroll = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const nextHeight = container.clientHeight || 640;
    setViewportHeight((current) => current === nextHeight ? current : nextHeight);
    updateRangeFromContainer();
  }, [containerRef, updateRangeFromContainer]);

  const scrollToIndex = useCallback((index: number) => {
    const container = containerRef.current;
    if (!container || !itemsLengthRef.current) return;
    const safeIndex = Math.max(0, Math.min(index, itemsLengthRef.current - 1));
    container.scrollTop = offsetsRef.current[safeIndex] || 0;
    syncScroll();
  }, [containerRef, syncScroll]);

  const getRowRef = useCallback((key: number | string) => {
    const id = String(key);
    let callback = rowCallbacksRef.current.get(id);
    if (!callback) {
      callback = (node) => registerRow(id, node);
      rowCallbacksRef.current.set(id, callback);
      if (rowCallbacksRef.current.size > MAX_CACHED_ROWS) {
        for (const cachedKey of rowCallbacksRef.current.keys()) {
          if (!rowNodesRef.current.has(cachedKey)) {
            rowCallbacksRef.current.delete(cachedKey);
            break;
          }
        }
      }
    }
    return callback;
  }, [registerRow]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let frame = 0;
    const updateViewport = () => {
      const nextHeight = container.clientHeight || 640;
      setViewportHeight((current) => current === nextHeight ? current : nextHeight);
      updateRangeFromContainer();
    };
    const onScroll = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(updateRangeFromContainer);
    };

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((entries) => {
      let changed = false;
      let scrollAdjustment = 0;
      for (const entry of entries) {
        if (entry.target === container) {
          setViewportHeight(container.clientHeight || 640);
          continue;
        }
        const row = entry.target as HTMLDivElement;
        const id = row.dataset.virtualKey;
        if (!id) continue;
        const nextHeight = Math.max(1, entry.contentRect.height);
        const previousHeight = measuredHeightsRef.current.get(id) || estimatedHeight;
        const difference = nextHeight - previousHeight;
        if (Math.abs(difference) < 0.5) continue;
        measuredHeightsRef.current.set(id, nextHeight);
        if (measuredHeightsRef.current.size > MAX_CACHED_ROWS) {
          for (const cachedKey of measuredHeightsRef.current.keys()) {
            if (!rowNodesRef.current.has(cachedKey)) {
              measuredHeightsRef.current.delete(cachedKey);
              break;
            }
          }
        }
        const index = indexByKeyRef.current.get(id);
        if (index !== undefined && index < firstVisibleIndexRef.current) scrollAdjustment += difference;
        changed = true;
      }
      if (scrollAdjustment) container.scrollTop += scrollAdjustment;
      if (changed) setMeasurementVersion((version) => version + 1);
    });

    observerRef.current = observer;
    observer?.observe(container);
    rowNodesRef.current.forEach((node) => observer?.observe(node));
    container.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', updateViewport);
    updateViewport();

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      container.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', updateViewport);
      observer?.disconnect();
      observerRef.current = null;
    };
  }, [containerRef, estimatedHeight, updateRangeFromContainer, mountKey]);

  return {
    startIndex,
    endIndex,
    topPadding: offsets[startIndex] || 0,
    bottomPadding: Math.max(0, offsets[items.length] - (offsets[endIndex] || 0)),
    getRowRef,
    syncScroll,
    scrollToIndex
  };
}
