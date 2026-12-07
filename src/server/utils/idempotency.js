'use strict';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{16,100}$/;
const RETENTION_HOURS = 48;

function beginIdempotencyRequest(db, userId, scope, rawRequestId) {
  if (rawRequestId === undefined || rawRequestId === null || rawRequestId === '') return { kind: 'disabled' };
  if (typeof rawRequestId !== 'string' || !REQUEST_ID_PATTERN.test(rawRequestId)) return { kind: 'invalid' };
  db.prepare("DELETE FROM request_idempotency WHERE created_at < datetime('now', ?)").run('-' + RETENTION_HOURS + ' hours');
  const inserted = db.prepare(`INSERT OR IGNORE INTO request_idempotency (user_id, scope, request_id) VALUES (?, ?, ?)`).run(Number(userId), scope, rawRequestId);
  if (inserted.changes === 1) return { kind: 'new', userId: Number(userId), scope, requestId: rawRequestId };
  const existing = db.prepare('SELECT status_code, response_json FROM request_idempotency WHERE user_id = ? AND scope = ? AND request_id = ?').get(Number(userId), scope, rawRequestId);
  if (existing?.response_json) {
    try { return { kind: 'replay', statusCode: Number(existing.status_code) || 200, payload: JSON.parse(existing.response_json) }; }
    catch { return { kind: 'pending', userId: Number(userId), scope, requestId: rawRequestId }; }
  }
  return { kind: 'pending', userId: Number(userId), scope, requestId: rawRequestId };
}

function completeIdempotencyRequest(db, claim, statusCode, payload) {
  if (!claim || claim.kind !== 'new') return;
  db.prepare('UPDATE request_idempotency SET status_code = ?, response_json = ? WHERE user_id = ? AND scope = ? AND request_id = ? AND response_json IS NULL')
    .run(statusCode, JSON.stringify(payload), claim.userId, claim.scope, claim.requestId);
}

function releaseIdempotencyRequest(db, claim) {
  if (!claim || claim.kind !== 'new') return;
  db.prepare('DELETE FROM request_idempotency WHERE user_id = ? AND scope = ? AND request_id = ? AND response_json IS NULL')
    .run(claim.userId, claim.scope, claim.requestId);
}

module.exports = { REQUEST_ID_PATTERN, beginIdempotencyRequest, completeIdempotencyRequest, releaseIdempotencyRequest };
