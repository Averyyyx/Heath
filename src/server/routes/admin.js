'use strict';

function register(context) {
  const { app, ensureAuthenticated, ensureDeveloper, selectAdminOverview, listAdminUsers, countAdminUsers } = context;

  app.get('/api/admin/overview', ensureAuthenticated, ensureDeveloper, (_req, res) => {
    const overview = selectAdminOverview.get() || {};
    return res.json({
      overview: {
        total_users: Number(overview.total_users) || 0,
        total_servers: Number(overview.total_servers) || 0,
        total_conversations: Number(overview.total_conversations) || 0,
        active_voice_sessions: Number(overview.active_voice_sessions) || 0,
        active_subscriptions: Number(overview.active_subscriptions) || 0
      }
    });
  });

  app.get('/api/admin/users', ensureAuthenticated, ensureDeveloper, (req, res) => {
    const search = typeof req.query?.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const limit = req.query?.limit === undefined ? 25 : Number(req.query.limit);
    const offset = req.query?.offset === undefined ? 0 : Number(req.query.offset);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50 ||
        !Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) {
      return res.status(400).json({ message: 'Некорректные параметры списка пользователей.' });
    }
    const pattern = search ? `%${search}%` : '%%';
    const params = [search, pattern, pattern, pattern];
    const users = listAdminUsers.all(...params, limit, offset).map((account) => ({
      id: account.id,
      username: account.username,
      display_name: account.display_name,
      email: account.email,
      created_at: account.created_at,
      badges: account.is_developer ? ['dev'] : []
    }));
    const total = Number(countAdminUsers.get(...params)?.count) || 0;
    return res.json({ users, total, limit, offset });
  });
}

module.exports = { register };
