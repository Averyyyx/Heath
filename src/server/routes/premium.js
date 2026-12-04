'use strict';

function register(context) {
  const {
    PREMIUM_BALANCE_TOKEN, PREMIUM_BRAND, app, ensureAuthenticated,
    normalizeBadges, selectActiveSubscription, selectPremiumBalance, selectPremiumPlans
  } = context;

  app.get('/api/premium/plans', ensureAuthenticated, (_req, res) => {
    const plans = selectPremiumPlans.all().map((plan) => ({
      id: plan.id,
      slug: plan.slug,
      name: plan.name,
      description: plan.description,
      price_cents: plan.price_cents,
      currency: plan.currency,
      perks: normalizeBadges(plan.perks)
    }));
    res.json({ brand: PREMIUM_BRAND, plans });
  });

  app.get('/api/premium/status', ensureAuthenticated, (req, res) => {
    const active = selectActiveSubscription.get(req.user.id);
    res.json({
      active: Boolean(active),
      plan: active ? { id: active.plan_id, name: active.plan_name } : null,
      renews_at: active ? active.renews_at : null
    });
  });

  // Checkout remains unavailable until a real payment provider and verified webhook are configured.
  // A client request must never be able to mark its own transaction as paid.
  const paymentsUnavailable = (_req, res) => res.status(503).json({
    message: 'Hearth Plus payments are not configured yet.'
  });

  app.post('/api/premium/checkout', ensureAuthenticated, paymentsUnavailable);
  app.post('/api/premium/confirm', ensureAuthenticated, paymentsUnavailable);

  app.get('/api/admin/premium/balance', (req, res) => {
    if (!PREMIUM_BALANCE_TOKEN || req.headers['x-admin-token'] !== PREMIUM_BALANCE_TOKEN) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const totals = selectPremiumBalance.get();
    res.json({
      brand: PREMIUM_BRAND,
      balance: {
        available_cents: totals?.available_cents || 0,
        pending_cents: totals?.pending_cents || 0,
        currency: 'USD'
      }
    });
  });
}

module.exports = { register };
