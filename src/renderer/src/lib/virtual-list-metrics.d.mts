export function buildVirtualOffsets<T>(
  items: T[],
  getKey: (item: T) => number | string,
  measuredHeights: Map<string, number>,
  estimatedHeight: number,
  itemGap: number
): number[];
export function findVirtualIndex(offsets: number[], offset: number): number;
