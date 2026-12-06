import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';

type VirtualListResult = {
  startIndex: number;
  endIndex: number;
  topPadding: number;
  bottomPadding: number;
  getRowRef: (key: number | string) => (node: HTMLDivElement | null) => void;
  syncScroll: () => void;
};

function findIndexAtOffset(offsets: number[], offset: number): number {
  if (offsets.length <= 1) return 0;
  let low = 0;
  let high = offsets.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (offsets[middle + 1] <= offset) low = middle + 1;
    else high = middle;
  }
  return Math.min(low, offsets.length - 2);
}

export function useVirtualizedList<T>(
  items: T[],
  containerRef: RefObject<HTMLDivElement | null>,
  getKey: (item: T) => number | string,
  estimatedHeight = 112,
  overscan = 8,
  itemGap = 2
): VirtualListResult {
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(640);
  const [measurementVersion, setMeasurementVersion] = useState(0);
  const measuredHeightsRef = useRef(new Map<string, number>());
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

  const offsets = useMemo(() => {
    const result = new Array<number>(items.length + 1);
    result[0] = 0;
    for (let index = 0; index < items.length; index += 1) {
      const measured = measuredHeightsRef.current.get(String(getKey(items[index])));
      result[index + 1] = result[index] + (measured || estimatedHeight) + itemGap;
    }
    return result;
  }, [items, getKey, estimatedHeight, itemGap, measurementVersion]);

  const offsetsRef = useRef(offsets);
  const itemsLengthRef = useRef(items.length);
  const viewportHeightRef = useRef(viewportHeight);
  offsetsRef.current = offsets;
  itemsLengthRef.current = items.length;
  viewportHeightRef.current = viewportHeight;

  const firstVisible = findIndexAtOffset(offsets, scrollTop);
  const lastVisible = findIndexAtOffset(offsets, scrollTop + viewportHeight);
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
    const currentFirst = findIndexAtOffset(currentOffsets, currentScrollTop);
    const currentLast = findIndexAtOffset(currentOffsets, currentScrollTop + viewportHeightRef.current);
    const nextStart = Math.max(0, currentFirst - overscan);
    const nextEnd = Math.min(itemsLengthRef.current, currentLast + overscan + 1);
    firstVisibleIndexRef.current = currentFirst;
    if (nextStart !== rangeRef.current.startIndex || nextEnd !== rangeRef.current.endIndex) {
      rangeRef.current = { startIndex: nextStart, endIndex: nextEnd };
      setScrollTop(currentScrollTop);
    }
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

  const getRowRef = useCallback((key: number | string) => {
    const id = String(key);
    let callback = rowCallbacksRef.current.get(id);
    if (!callback) {
      callback = (node) => registerRow(id, node);
      rowCallbacksRef.current.set(id, callback);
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
  }, [containerRef, updateRangeFromContainer]);

  return {
    startIndex,
    endIndex,
    topPadding: offsets[startIndex] || 0,
    bottomPadding: Math.max(0, offsets[items.length] - (offsets[endIndex] || 0)),
    getRowRef,
    syncScroll
  };
}
