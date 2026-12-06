import type { MutableRefObject } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { motionTransition } from '../../lib/motion';
import { Monitor, Phone, PhoneOff } from 'lucide-react';
import { Avatar } from '../../components/Avatar';
import type { CallState, IncomingCall } from './useMessengerSocketEvents';
type IncomingCallModalProps = {
  incomingCall: IncomingCall | null; callState: CallState | null; ringtoneMuted: boolean;
  setRingtoneMuted: (value: boolean | ((current: boolean) => boolean)) => void;
  backdropRef: MutableRefObject<HTMLDivElement | null>; onReject: () => void;
  onAccept: (mediaType?: 'audio' | 'video') => Promise<void>;
};
export function IncomingCallModal({
  incomingCall, callState, ringtoneMuted, setRingtoneMuted, backdropRef, onReject, onAccept
}: IncomingCallModalProps) {
  return (
    <AnimatePresence>
      {incomingCall && <motion.div ref={backdropRef} className="incoming-call-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={motionTransition('normal', 'out')}>
      <motion.section className="incoming-call-card" role="dialog" aria-modal="true" aria-label="Входящий звонок"
        drag dragMomentum={false} dragElastic={0.04} dragConstraints={backdropRef}
        initial={{ opacity: 0, y: 18, scale: .92 }} animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: .96 }} transition={motionTransition('enter', 'spring')}>
        <div className="incoming-call-avatar">
          <span className="incoming-call-pulse" />
          <Avatar user={incomingCall.user} size={88} showStatus />
        </div>
        <div className="incoming-call-copy">
          <strong>{incomingCall.user.display_name || incomingCall.user.username}</strong>
          <p>{incomingCall.groupTitle ? `${incomingCall.user.display_name || incomingCall.user.username} приглашает в звонок` : incomingCall.mediaType === 'video' ? 'Входящий видеозвонок' : 'Входящий голосовой звонок'}</p>
        </div>
        {incomingCall.mediaType === 'video' && <span className="incoming-call-video-label"><Monitor size={14} /> Видеозвонок</span>}
        {callState && <p className="incoming-call-busy-note">Вы уже в звонке. Принятие завершит текущий вызов.</p>}
        <button type="button" className="ringtone-toggle" onClick={() => setRingtoneMuted((value) => !value)}>
          {ringtoneMuted ? 'Включить звук звонка' : 'Отключить звук звонка'}
        </button>
        <div className="incoming-call-actions">
          <button type="button" className="call-reject" onClick={onReject} aria-label="Отклонить звонок" data-tooltip="Отклонить"><PhoneOff size={18} /><span>Отклонить</span></button>
          {incomingCall.mediaType === 'video' && <button type="button" className="call-accept call-accept-audio" onClick={() => void onAccept('audio')} aria-label="Принять без видео" data-tooltip="Принять без видео"><Phone size={18} /><span>Без видео</span></button>}
          <button type="button" className="call-accept" onClick={() => void onAccept()} aria-label="Принять звонок" data-tooltip={callState ? 'Принять и завершить текущий' : 'Принять'}><Phone size={18} /><span>Принять</span></button>
        </div>
      </motion.section>
      </motion.div>}
    </AnimatePresence>
  );
}
