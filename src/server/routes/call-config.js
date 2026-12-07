'use strict';

function register(context) {
  const { app, ensureAuthenticated } = context;
  const { buildIceServers } = require('../services/ice-servers');
  app.get('/api/calls/ice-servers', ensureAuthenticated, (_req, res) => {
    res.set('Cache-Control', 'no-store');
    return res.json({ iceServers: buildIceServers() });
  });
}

module.exports = { register };
