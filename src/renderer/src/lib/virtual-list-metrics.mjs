export function buildVirtualOffsets(items, getKey, measuredHeights, estimatedHeight, itemGap) {
  const offsets = new Array(items.length + 1);
  offsets[0] = 0;
  for (let index = 0; index < items.length; index += 1) {
    const measured = measuredHeights.get(String(getKey(items[index])));
    offsets[index + 1] = offsets[index] + (measured || estimatedHeight) + itemGap;
  }
  return offsets;
}

export function findVirtualIndex(offsets, offset) {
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
