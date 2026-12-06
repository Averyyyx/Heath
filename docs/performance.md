# Message history and renderer performance

## Cursor-based history pages

Direct-message history loads in pages of 40; channel history loads in pages of 50. The message endpoints accept a positive `beforeId` cursor and return `hasMore` plus `nextBeforeId`. The cursor is the oldest message in the returned ascending page, so new messages arriving while the user reads older history do not shift the pagination boundary. SQLite has composite descending indexes on `(conversation_id, id)` and `(channel_id, id)` to support the corresponding cursor scans.

Legacy `offset` requests remain supported for compatibility. Cursor values are validated and invalid cursors receive HTTP 400. Page limits are bounded by the route (100 for direct messages, 200 for channels).

## Variable-height virtualization

Both chat views use `useVirtualizedList`. It keeps a small visible window plus eight rows of overscan on each side, estimates unseen row heights, and updates those estimates with `ResizeObserver` measurements. Message IDs are stable keys, so measurements survive prepending older pages and row re-renders.

The virtual list only schedules a React render when the visible window changes, rather than for every scroll pixel. Row refs are stable to avoid repeatedly detaching and reattaching observers. The list preserves the visible anchor when older messages are prepended and opens a newly selected conversation/channel at the latest messages. Measured row heights are cleared when the active conversation or channel changes, so estimates from another history cannot distort the new list. Search is available in both direct messages and server channels and currently filters the messages already loaded in the active history; selecting a result first moves the virtual window to that row. Pinned messages, reply previews, and notification deep links can request older cursor pages until their target row is mounted.

The virtualizer has no additional runtime dependency. Its offset and binary-search calculations are covered by `tests/virtual-list-metrics.test.js`.

## Performance acceptance check

`scripts/e2e-ui.js` seeds a direct conversation with 5,000 messages, opens it in Chromium, requests an older cursor page, and samples scrolling. The acceptance budget is:

- No more than 60 message-row DOM nodes mounted at once
- Average animation-frame rate of at least 30 FPS during the sampling window
- No more than five long tasks, with no individual long task over 200 ms
- After 200 chat-tab mount/unmount cycles, exactly one message stream remains mounted and (when Chromium exposes heap metrics) retained heap growth stays below 64 MiB

The Playwright run also verifies that a message from the older page is mounted after scrolling to the history boundary. Run the existing E2E script against a disposable test database and server; it creates temporary accounts and fixtures. These thresholds are a regression budget, not a claim that the benchmark has already passed on every target PC.
