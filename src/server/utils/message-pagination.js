'use strict';

function parseMessagePage(query, { defaultLimit, maxLimit }) {
  const rawLimit = Number(query.limit);
  const limit = Number.isSafeInteger(rawLimit) && rawLimit > 0
    ? Math.min(rawLimit, maxLimit)
    : defaultLimit;

  const hasCursor = query.beforeId !== undefined;
  const beforeId = hasCursor ? Number(query.beforeId) : null;
  if (hasCursor && (!Number.isSafeInteger(beforeId) || beforeId <= 0)) {
    return { error: 'Invalid message cursor.' };
  }

  const rawOffset = Number(query.offset);
  const offset = !hasCursor && Number.isSafeInteger(rawOffset) && rawOffset > 0
    ? Math.min(rawOffset, 10000000)
    : 0;

  return { limit, beforeId, offset };
}

module.exports = { parseMessagePage };
