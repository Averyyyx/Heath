import type { Server } from '../../types';

type VoiceTab = { id: string; kind: 'voice'; title: string; targetId: number; serverId: number; channelId: number };
import { askConfirm } from '../dialogs/dialogs';

type Options = {
  server: Server;
  channelId: number;
  inPersonalCall: boolean;
  activeVoiceChannelId?: number | null;
  openTab: (tab: VoiceTab) => void;
};

// Открывает вкладку голосового канала; если пользователь уже в звонке или другом канале, сначала спрашивает и выходит оттуда.
export function openVoiceChannelTab({ server, channelId, inPersonalCall, activeVoiceChannelId, openTab }: Options): boolean {
  const channel = server.channels.find((item) => item.id === channelId && item.type === 'voice');
  if (!channel) return false;
  const open = () => openTab({ id: `voice:${channel.id}`, kind: 'voice', title: `Голосовой · ${channel.name}`, targetId: channel.id, serverId: server.id, channelId: channel.id });
  const switchFrom = (question: string, leave: () => void, delay: number) => void askConfirm(question, { confirmLabel: 'Выйти и подключиться' }).then((ok) => {
    if (ok) { leave(); window.setTimeout(open, delay); }
  });
  if (inPersonalCall) {
    switchFrom('Выйти из личного звонка и подключиться к голосовому каналу?', () => window.dispatchEvent(new CustomEvent('hearth-end-call')), 180);
  } else if (activeVoiceChannelId && activeVoiceChannelId !== channelId) {
    switchFrom('Выйти из текущего голосового канала и подключиться к другому?', () => window.dispatchEvent(new CustomEvent('hearth-voice-action', { detail: { channelId: activeVoiceChannelId, action: 'leave' } })), 140);
  } else open();
  return true;
}
