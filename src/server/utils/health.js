'use strict';

function createHealthHandlers({ db, redisClient, useSQLiteSession, isShuttingDown = () => false, logger = console }) {
  function liveness(_req, res) {
    if (isShuttingDown()) return res.status(503).json({ status: 'shutting_down' });
    return res.status(200).json({ status: 'ok' });
  }

  function readiness(_req, res) {
    const shuttingDown = Boolean(isShuttingDown());
    const checks = {
      database: false,
      sessionStore: useSQLiteSession ? true : Boolean(redisClient?.isReady),
      shuttingDown
    };

    try {
      checks.database = db.prepare('SELECT 1 AS ok').get()?.ok === 1;
    } catch (error) {
      logger.error('Readiness database check failed:', error.message);
    }

    const ready = checks.database && checks.sessionStore && !checks.shuttingDown;
    return res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not_ready',
      checks
    });
  }

  return { liveness, readiness };
}

module.exports = { createHealthHandlers };
