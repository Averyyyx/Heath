import { Button, Modal } from './ui';
import { WHATS_NEW } from '../content/whats-new';
import './WhatsNewModal.css';

type WhatsNewModalProps = {
  version: string;
  onClose: () => void;
};

export function WhatsNewModal({ version, onClose }: WhatsNewModalProps) {
  const release = WHATS_NEW.find((entry) => entry.version === version);
  if (!release) return null;

  return (
    <Modal title="Что нового" onClose={onClose} width="wide" footer={<Button variant="primary" onClick={onClose}>Понятно</Button>}>
      <div className="hr-whats-new">
        <section className="hr-whats-new-hero">
          <div className="hr-whats-new-hero-copy">
            <span className="hr-whats-new-version">HEARTH · {version}</span>
            <span className="hr-whats-new-banner-label">{release.bannerLabel}</span>
            <h2>{release.title}</h2>
            <p>{release.subtitle}</p>
          </div>
          <span className="hr-whats-new-hero-mark" aria-hidden="true">{release.emoji}</span>
        </section>
        <div className="hr-whats-new-items">
          {release.items.map((item) => (
            <article className="hr-whats-new-item" key={item.title}>
              <span className="hr-whats-new-item-emoji" aria-hidden="true">{item.emoji}</span>
              <div><h3>{item.title}</h3><p>{item.description}</p></div>
            </article>
          ))}
        </div>
      </div>
    </Modal>
  );
}
