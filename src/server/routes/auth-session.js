'use strict';

const { readSessionIdentity } = require('../utils/session-auth');

function register(context) {
  const {
    app, githubReady, passport, sanitizeUser, session, selectActiveUserBan
  } = context;

app.post('/api/auth/logout', (req, res) => {
  req.logout((err) => {
    if (err) {
      return res.status(500).json({ message: 'Logout failed.' });
    }
    req.session.destroy(() => {
      res.clearCookie('connect.sid');
      res.json({ success: true });
    });
  });
});

app.get('/api/auth/providers', (_req, res) => {
  res.json({ github: githubReady });
});

app.get('/api/auth/session', (req, res) => {
  const identity = readSessionIdentity(req.session?.passport?.user);
  const ban = identity.valid ? selectActiveUserBan.get(identity.id) : null;
  res.json({
    user: sanitizeUser(req.user),
    banNotice: ban ? {
      reason: ban.reason,
      expiresAt: ban.expires_at || null,
      appeal: 'Если вы считаете блокировку ошибочной, обратитесь к команде Hearth через официальный канал поддержки.'
    } : null
  });
});

app.get('/api/auth/status', (req, res) => {
  res.json({ authenticated: !!req.user });
});

app.get('/api/auth/github', (req, res, next) => {
  if (!githubReady) {
    return res.status(503).json({ message: 'GitHub OAuth is not configured.' });
  }
  passport.authenticate('github')(req, res, next);
});

app.get(
  '/api/auth/github/callback',
  (req, res, next) => {
    if (!githubReady) {
      return res.redirect('/?error=github_not_configured');
    }
    next();
  },
  passport.authenticate('github', {
    failureRedirect: '/?error=github_failed'
  }),
  (req, res) => {
    res.redirect('/?auth=github_success');
  }
);
}

module.exports = { register };
