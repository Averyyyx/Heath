'use strict';

function register(context) {
  const { app, ensureAuthenticated, buildIceServers } = context;
  app.get('/api/calls/ice-servers', ensureAuthenticated, (_req, res) => {
    res.set('Cache-Control', 'no-store');
    return res.json({ iceServers: buildIceServers() });
  });
}

module.exports = { register };
