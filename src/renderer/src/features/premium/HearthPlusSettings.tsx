import { Check } from 'lucide-react';

export type PremiumPlan = {
  id: number;
  slug: string;
  name: string;
  description: string;
  price_cents: number;
  currency: string;
  perks: string[];
};

export type PremiumResponse = {
  brand: string;
  plans: PremiumPlan[];
};

export type PremiumStatus = {
  active: boolean;
  plan: { id: number; name: string } | null;
  renews_at: string | null;
};

type HearthPlusSettingsProps = {
  premium: PremiumResponse | null;
  subscription: PremiumStatus | null;
};

export function HearthPlusSettings({ premium, subscription }: HearthPlusSettingsProps) {
    if (!premium) {
      return <p className="muted">Загружаем Hearth Plus…</p>;
    }

    const activePlan = premium.plans[0];
    const formatPrice = (plan: PremiumPlan) => new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: plan.currency || 'USD'
    }).format(plan.price_cents / 100);

    return (
      <div className="settings-section">
        <header className="settings-section-header">
          <div>
            <p className="eyebrow">ПОДПИСКА HEARTH</p>
            <h2>Hearth Plus</h2>
            <p className="muted">
              Больше возможностей для персонализации и поддержки сообществ.
            </p>
          </div>
          <span className={`premium-status-pill ${subscription?.active ? 'is-active' : ''}`}>
            {subscription?.active ? 'Подписка активна' : 'Базовый аккаунт'}
          </span>
        </header>

        <section className="premium-overview">
          <div>
            <h3>Твой Hearth. Твои правила.</h3>
            <p className="muted">
              Hearth Plus открывает дополнительные варианты оформления и расширенные возможности
              для повседневной работы с сообществами.
            </p>
          </div>
          <div className="premium-overview-mark" aria-hidden="true">H+</div>
        </section>

        {subscription?.active && (
          <p className="status success">
            Подписка активна{subscription.plan ? ` · ${subscription.plan.name}` : ''}
            {subscription.renews_at ? ` · до ${subscription.renews_at.slice(0, 10)}` : ''}
          </p>
        )}

        <div className="premium-benefit-grid">
          <article className="premium-benefit">
            <strong>Больше тем</strong>
            <p className="muted">Дополнительные минималистичные палитры и мягкие градиентные акценты в светлом и тёмном вариантах.</p>
          </article>
          <article className="premium-benefit">
            <strong>Персонализация</strong>
            <p className="muted">Расширенные варианты оформления профиля и рабочего пространства.</p>
          </article>
          <article className="premium-benefit">
            <strong>Поддержка Hearth</strong>
            <p className="muted">Помощь в развитии независимого пространства для разработчиков.</p>
          </article>
        </div>

        {activePlan && (
          <article className="premium-card premium-plan-card">
            <div className="premium-plan-heading">
              <div>
                <p className="eyebrow">ПЛАН ПОДПИСКИ</p>
                <h3>Hearth Plus</h3>
                <p className="muted">{activePlan.description}</p>
              </div>
              <div className="premium-price">
                <strong>{formatPrice(activePlan)}</strong>
                <span className="muted"> / месяц</span>
              </div>
            </div>
            <ul>
              {activePlan.perks.map((perk) => (
                <li key={perk}>
                  <Check size={16} />
                  {perk}
                </li>
              ))}
            </ul>
            <button className="primary" type="button" disabled>
              {subscription?.active ? 'Управление подпиской скоро появится' : 'Покупка скоро станет доступна'}
            </button>
            <p className="premium-soon">
              Платёжный провайдер ещё не подключён. Мы не будем принимать оплату или активировать
              подписку, пока подтверждение платежа не будет работать безопасно.
            </p>
          </article>
        )}
      </div>
    );
}
