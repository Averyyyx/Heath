import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Palette,
  RefreshCw,
  UserCircle,
  Upload,
  Star,
  Users,
  Check,
  Hash,
  Volume2,
  Save,
  LogOut,
  Keyboard,
  X
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { getHearthSoundPreferences, HEARTH_SOUND_EVENTS, playHearthSound, saveHearthSoundPreferences, type HearthSoundPreferences } from '../lib/sounds';
import { Avatar } from './Avatar';
import { Field, Input, Select, Textarea, Switch, Slider, Button } from './ui';
import type { User, UserStatus } from '../types';
import { applyTheme, isThemeChoice } from '../lib/theme';
import { t } from '../lib/strings';
import { hasServerPermission, SERVER_PERMISSION } from '../lib/server-permissions';
import { RoleEditor } from '../features/server-settings/RoleEditor';
import { MemberRoleManager } from '../features/server-settings/MemberRoleManager';
import type { Channel, Server, ServerRole } from '../types';

type SettingsSection = 'account' | 'profile' | 'appearance' | 'notifications' | 'voice' | 'hotkeys' | 'accessibility' | 'premium' | 'servers' | 'updates';

type SettingsPanelProps = {
  user: User;
  onUserUpdate?: (user: User) => void;
  initialSection?: SettingsSection;
  onClose: () => void;
  onLogout?: () => void;
  appVersion?: string;
  onCheckUpdates?: () => Promise<{ status: string; version?: string; message: string; releaseNotes?: string }>;
  onShowWhatsNew?: () => void;
  audioInputId?: string;
  audioOutputId?: string;
  videoInputId?: string;
  onVideoInputChange?: (id: string) => void;
  onAudioInputChange?: (id: string) => void;
  onAudioOutputChange?: (id: string) => void;
};

type UserSettings = {
  theme: string;
  accent: string;
  background_url: string;
  reduce_motion: boolean;
  badges: string[];
};

type PremiumPlan = {
  id: number;
  slug: string;
  name: string;
  description: string;
  price_cents: number;
  currency: string;
  perks: string[];
};

type PremiumResponse = {
  brand: string;
  plans: PremiumPlan[];
};

type PremiumStatus = {
  active: boolean;
  plan: { id: number; name: string } | null;
  renews_at: string | null;
};

type Status = { type: 'idle' | 'loading' | 'success' | 'error'; message?: string };

const themeOptions = ['light', 'dark', 'system'] as const;
const themeLabels: Record<(typeof themeOptions)[number], string> = {
  light: t('themeLight'),
  dark: t('themeDark'),
  system: t('themeSystem')
};
const soundscapeThemes = ['', 'Aurora Pulse', 'Neon Drift', 'Forest Bloom', 'Retro Wave'];
const CHANNEL_OVERRIDE_FLAGS = [
  { label: 'Просмотр', value: 1 << 4 },
  { label: 'Сообщения', value: 1 << 5 },
  { label: 'Вход в голос', value: 1 << 7 },
  { label: 'Говорить', value: 1 << 8 }
];

export function SettingsPanel({ user, onUserUpdate, initialSection = 'account', onClose, onLogout, appVersion = '0.0.9-alpha', onCheckUpdates, onShowWhatsNew, audioInputId = '', audioOutputId = '', videoInputId = '', onVideoInputChange, onAudioInputChange, onAudioOutputChange }: SettingsPanelProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [soundPreferences, setSoundPreferences] = useState<HearthSoundPreferences>(() => getHearthSoundPreferences());
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [accountName, setAccountName] = useState(user.display_name || '');
  const [accountHandle, setAccountHandle] = useState(user.username || '');
  const [profileBio, setProfileBio] = useState(user.bio || '');
  const [profileStatusChoice, setProfileStatusChoice] = useState<UserStatus>(user.status || 'online');
  const [profileCustomStatus, setProfileCustomStatus] = useState(user.custom_status || '');
  const [presenceBusy, setPresenceBusy] = useState(false);
  const [presenceStatus, setPresenceStatus] = useState<Status>({ type: 'idle' });
  const [profileColor, setProfileColor] = useState(user.avatar_color || '#D97757');
  const [profileAvatarPreset, setProfileAvatarPreset] = useState(user.avatar_preset ?? 0);
  const [handleState, setHandleState] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [handleHint, setHandleHint] = useState('Логин можно менять раз в 14 дней.');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileStatus, setProfileStatus] = useState<Status>({ type: 'idle' });
  const [passwordDraft, setPasswordDraft] = useState({ current: '', next: '', confirm: '' });
  const [passwordStatus, setPasswordStatus] = useState<Status>({ type: 'idle' });
  const [twoFactorQr, setTwoFactorQr] = useState('');
  const [twoFactorToken, setTwoFactorToken] = useState('');
  const [twoFactorStatus, setTwoFactorStatus] = useState<Status>({ type: 'idle' });
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<Status>({ type: 'idle' });
  const [servers, setServers] = useState<Server[]>([]);
  const [activeServerId, setActiveServerId] = useState<number | null>(null);
  const [serverDetail, setServerDetail] = useState<Server | null>(null);
  const [profileDraft, setProfileDraft] = useState({ name: '', description: '', icon: '' });
  const [roleDrafts, setRoleDrafts] = useState<Record<number, ServerRole>>({});
  const [channelDrafts, setChannelDrafts] = useState<Record<number, Channel>>({});
  const [serverStatus, setServerStatus] = useState<Status>({ type: 'idle' });
  const [roleStatus, setRoleStatus] = useState<Status>({ type: 'idle' });
  const [roleEditorOpen, setRoleEditorOpen] = useState(false);
  const [channelStatus, setChannelStatus] = useState<Status>({ type: 'idle' });
  const [newChannel, setNewChannel] = useState({ name: '', type: 'text' as 'text' | 'voice' | 'category', topic: '', category_id: '' as number | '' });
  const [premium, setPremium] = useState<PremiumResponse | null>(null);
  const [updateStatus, setUpdateStatus] = useState<Status>({ type: 'idle' });
  const [autoDownloadUpdates, setAutoDownloadUpdates] = useState(true);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [releaseNotes, setReleaseNotes] = useState('');
  const [subscription, setSubscription] = useState<PremiumStatus | null>(null);
  const [overrideDrafts, setOverrideDrafts] = useState<
    Record<number, { roleId: number | ''; allow: number; deny: number }>
  >({});

  useEffect(() => {
    const refreshDevices = () => {
      void navigator.mediaDevices?.enumerateDevices?.().then((devices) => {
        setAudioInputs(devices.filter((device) => device.kind === 'audioinput'));
        setAudioOutputs(devices.filter((device) => device.kind === 'audiooutput'));
        setVideoInputs(devices.filter((device) => device.kind === 'videoinput'));
      }).catch(() => {});
    };
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
  }, []);

  useEffect(() => {
    if (settings?.reduce_motion) document.documentElement.dataset.reduceMotion = 'true';
    else delete document.documentElement.dataset.reduceMotion;
    return () => { delete document.documentElement.dataset.reduceMotion; };
  }, [settings?.reduce_motion]);

  useEffect(() => {
    window.hearthAPI?.getUpdatePreferences?.()
      .then((preferences) => setAutoDownloadUpdates(preferences.autoDownload !== false))
      .catch(() => {});
    const unsubscribe = window.hearthAPI?.onUpdateStatus?.((payload) => {
      if (Number.isFinite(payload.percent)) setUpdateProgress(payload.percent as number);
      if (payload.releaseNotes) setReleaseNotes(payload.releaseNotes);
      if (payload.status === 'checking' || payload.status === 'downloading' || payload.status === 'installing') {
        setUpdateStatus({ type: 'loading', message: payload.message || 'Проверяем обновление…' });
      } else if (payload.status === 'error') {
        setUpdateStatus({ type: 'error', message: payload.message || 'Не удалось выполнить обновление.' });
      } else if (payload.message) {
        setUpdateStatus({ type: 'success', message: payload.message });
      }
    });
    return () => { if (typeof unsubscribe === 'function') unsubscribe(); };
  }, []);

  useEffect(() => {
    const syncSoundPreferences = (event: Event) => {
      const next = (event as CustomEvent<HearthSoundPreferences>).detail;
      if (next) setSoundPreferences(next);
    };
    window.addEventListener('hearth-sound-preferences-updated', syncSoundPreferences);
    return () => window.removeEventListener('hearth-sound-preferences-updated', syncSoundPreferences);
  }, []);

  function changeSoundPreference<K extends keyof HearthSoundPreferences>(key: K, value: HearthSoundPreferences[K]) {
    setSoundPreferences((current) => {
      const next = { ...current, [key]: value };
      saveHearthSoundPreferences(next);
      return next;
    });
  }

  async function changeAutoDownload(value: boolean) {
    setAutoDownloadUpdates(value);
    try { window.hearthAPI?.setUpdatePreferences?.({ autoDownload: value }); }
    catch { setAutoDownloadUpdates(!value); }
  }

  useEffect(() => {
    setAccountName(user.display_name || '');
    setAccountHandle(user.username || '');
    setProfileBio(user.bio || '');
    setProfileColor(user.avatar_color || '#D97757');
    setProfileAvatarPreset(user.avatar_preset ?? 0);
  }, [user]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    async function bootstrap() {
      try {
        const response = await apiFetch('/api/settings/me');
        if (!response.ok) throw new Error('Не удалось загрузить настройки');
        const payload = await response.json();
        setSettings(payload.settings);
      } catch (error) {
        console.error(error);
      }
      await refreshServers();
      try {
        const response = await apiFetch('/api/premium/plans');
        if (response.ok) {
          const payload = (await response.json()) as PremiumResponse;
          setPremium(payload);
        }
        const statusResponse = await apiFetch('/api/premium/status');
        if (statusResponse.ok) {
          setSubscription((await statusResponse.json()) as PremiumStatus);
        }
      } catch (error) {
        console.error(error);
      }
    }
    bootstrap();
  }, []);

  useEffect(() => {
    if (!serverDetail) return;
    setProfileDraft({
      name: serverDetail.name,
      description: serverDetail.description,
      icon: serverDetail.icon
    });
    const nextRoles: Record<number, ServerRole> = {};
    serverDetail.roles.forEach((role) => (nextRoles[role.id] = { ...role }));
    const nextChannels: Record<number, Channel> = {};
    serverDetail.channels.forEach((channel) => (nextChannels[channel.id] = { ...channel }));
    setRoleDrafts(nextRoles);
    setChannelDrafts(nextChannels);
    const nextOverrides: Record<number, { roleId: number | ''; allow: number; deny: number }> = {};
    serverDetail.channels.forEach((channel) => {
      nextOverrides[channel.id] = { roleId: '', allow: 0, deny: 0 };
    });
    setOverrideDrafts(nextOverrides);
  }, [serverDetail]);

  async function refreshServers() {
    try {
      const response = await apiFetch('/api/servers');
      if (!response.ok) throw new Error('Не удалось загрузить пространства');
      const payload = await response.json();
      const items = (payload.servers || []) as Server[];
      setServers(items);
      if (!items.length) {
        setServerDetail(null);
        setActiveServerId(null);
        return;
      }
      const id = activeServerId ?? items[0].id;
      setActiveServerId(id);
      await loadServer(id);
    } catch (error) {
      console.error(error);
    }
  }

  async function loadServer(serverId: number) {
    try {
      const response = await apiFetch(`/api/servers/${serverId}`);
      if (!response.ok) throw new Error('Не удалось загрузить пространство');
      const payload = await response.json();
      setServerDetail(payload.server);
      setProfileDraft({
        name: payload.server.name || '',
        description: payload.server.description || '',
        icon: payload.server.icon || ''
      });
    } catch (error) {
      console.error(error);
      setServerDetail(null);
    }
  }

  async function saveAppearance(next: Partial<UserSettings>) {
    if (!settings) return;
    setSaving(true);
    setStatus({ type: 'idle' });
    try {
      const response = await apiFetch('/api/settings/me', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...settings, ...next })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Ошибка сохранения');
      }
      const data = await response.json();
      setSettings(data.settings);
      const savedTheme = data.settings?.theme;
      if (isThemeChoice(savedTheme)) {
        applyTheme(savedTheme);
      }
      setStatus({ type: 'success', message: t('settingsSaved') });
    } catch (error) {
      setStatus({ type: 'error', message: (error as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function updateServerProfile() {
    if (!serverDetail) return;
    setServerStatus({ type: 'loading', message: 'Сохраняем профиль...' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profileDraft)
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось обновить профиль');
      }
      const payload = await response.json();
      if (payload.server) {
        setServerDetail(payload.server);
        setProfileDraft({
          name: payload.server.name || '',
          description: payload.server.description || '',
          icon: payload.server.icon || ''
        });
      }
      await refreshServers();
      setServerStatus({ type: 'success', message: 'Профиль обновлён' });
    } catch (error) {
      setServerStatus({ type: 'error', message: (error as Error).message });
    }
  }

  function togglePermission(roleId: number, flag: number) {
    setRoleDrafts((prev) => {
      const role = prev[roleId];
      if (!role) return prev;
      return {
        ...prev,
        [roleId]: { ...role, permissions: role.permissions ^ flag }
      };
    });
  }

  async function saveRole(roleId: number) {
    if (!serverDetail) return;
    const draft = roleDrafts[roleId];
    if (!draft) return;
    setRoleStatus({ type: 'loading', message: 'Обновляем роль...' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/roles/${roleId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: draft.name,
          color: draft.color,
          permissions: draft.permissions,
          position: draft.position,
          is_default: draft.is_default
        })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось обновить роль');
      }
      await refreshServers();
      setRoleStatus({ type: 'success', message: 'Роль сохранена' });
    } catch (error) {
      setRoleStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function deleteRole(roleId: number) {
    if (!serverDetail) return;
    setRoleStatus({ type: 'loading', message: 'Удаляем роль...' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/roles/${roleId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' }
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось удалить роль');
      }
      await refreshServers();
      setRoleStatus({ type: 'success', message: 'Роль удалена' });
    } catch (error) {
      setRoleStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function createRole() {
    if (!serverDetail) return;
    setRoleStatus({ type: 'loading', message: 'Создаём роль...' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/roles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Новая роль', color: '#8b5cf6', permissions: 0 })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось создать роль');
      }
      await refreshServers();
      setRoleStatus({ type: 'success', message: 'Роль создана' });
    } catch (error) {
      setRoleStatus({ type: 'error', message: (error as Error).message });
    }
  }

  function updateChannelDraft(channelId: number, patch: Partial<Channel>) {
    setChannelDrafts((prev) => ({
      ...prev,
      [channelId]: prev[channelId] ? { ...prev[channelId], ...patch } : prev[channelId]
    }));
  }

  function updateOverrideDraft(channelId: number, patch: Partial<{ roleId: number | ''; allow: number; deny: number }>) {
    setOverrideDrafts((prev) => ({
      ...prev,
      [channelId]: prev[channelId] ? { ...prev[channelId], ...patch } : { roleId: '', allow: 0, deny: 0, ...patch }
    }));
  }

  async function applyOverride(channelId: number) {
    if (!serverDetail) return;
    const draft = overrideDrafts[channelId];
    if (!draft || !draft.roleId) {
      setChannelStatus({ type: 'error', message: 'Выберите роль для override.' });
      return;
    }
    setChannelStatus({ type: 'loading', message: 'Обновляем права...' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/channels/${channelId}/permissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'role',
          targetId: draft.roleId,
          allow: draft.allow,
          deny: draft.deny
        })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось обновить права');
      }
      await refreshServers();
      updateOverrideDraft(channelId, { allow: 0, deny: 0 });
      setChannelStatus({ type: 'success', message: 'Права обновлены' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function removeOverride(channelId: number, targetId: number) {
    if (!serverDetail) return;
    setChannelStatus({ type: 'loading', message: 'Сбрасываем override...' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/channels/${channelId}/permissions`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: 'role', targetId })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось удалить override');
      }
      await refreshServers();
      setChannelStatus({ type: 'success', message: 'Override удалён' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function createChannel() {
    if (!serverDetail) return;
    const name = newChannel.name.trim();
    if (name.length < 3 || name.length > 32) {
      setChannelStatus({ type: 'error', message: 'Название канала должно содержать от 3 до 32 символов.' });
      return;
    }
    setChannelStatus({ type: 'loading', message: 'Создаём канал…' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/channels`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, type: newChannel.type, topic: newChannel.topic, category_id: newChannel.type === 'category' ? null : newChannel.category_id || null })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось создать канал');
      }
      setNewChannel({ name: '', type: 'text', topic: '', category_id: '' });
      await refreshServers();
      setChannelStatus({ type: 'success', message: 'Канал создан' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function deleteChannel(channel: Channel) {
    if (!serverDetail || !window.confirm(`Удалить ${channel.type === 'category' ? 'категорию' : 'канал'} «${channel.name}»? Это действие нельзя отменить.`)) return;
    setChannelStatus({ type: 'loading', message: 'Удаляем канал…' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/channels/${channel.id}`, { method: 'DELETE' });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось удалить канал');
      }
      await refreshServers();
      setChannelStatus({ type: 'success', message: 'Канал удалён' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function reorderChannel(channelId: number, direction: -1 | 1) {
    if (!serverDetail) return;
    const ordered = [...serverDetail.channels].sort((a, b) => a.position - b.position || a.id - b.id);
    const current = ordered.find((channel) => channel.id === channelId);
    if (!current) return;
    const siblings = ordered.filter((channel) => current.type === 'category'
      ? channel.type === 'category'
      : channel.type !== 'category' && (channel.category_id ?? null) === (current.category_id ?? null));
    const currentIndex = siblings.findIndex((channel) => channel.id === channelId);
    const targetIndex = currentIndex + direction;
    if (targetIndex < 0 || targetIndex >= siblings.length) return;
    const target = siblings[targetIndex];
    const currentOrderIndex = ordered.findIndex((channel) => channel.id === current.id);
    const targetOrderIndex = ordered.findIndex((channel) => channel.id === target.id);
    [ordered[currentOrderIndex], ordered[targetOrderIndex]] = [ordered[targetOrderIndex], ordered[currentOrderIndex]];
    setChannelStatus({ type: 'loading', message: 'Меняем порядок каналов…' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/channels/reorder`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelIds: ordered.map((channel) => channel.id) })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось изменить порядок каналов');
      }
      await refreshServers();
      setChannelStatus({ type: 'success', message: 'Порядок каналов обновлён' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function saveChannel(channelId: number) {
    if (!serverDetail) return;
    const draft = channelDrafts[channelId];
    if (!draft) return;
    setChannelStatus({ type: 'loading', message: 'Сохраняем канал...' });
    try {
      const response = await apiFetch(`/api/servers/${serverDetail.id}/channels/${channelId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: draft.name,
          topic: draft.topic,
          slow_mode_seconds: draft.slow_mode_seconds,
          is_nsfw: draft.is_nsfw,
          bitrate: draft.bitrate,
          user_limit: draft.user_limit,
          soundscape: draft.soundscape,
          category_id: draft.category_id ?? null
        })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || 'Не удалось обновить канал');
      }
      await refreshServers();
      setChannelStatus({ type: 'success', message: 'Канал обновлён' });
    } catch (error) {
      setChannelStatus({ type: 'error', message: (error as Error).message });
    }
  }

  function renderAppearance() {
    if (!settings) {
      return <p className="muted">Загружаем…</p>;
    }
    return (
      <div className="settings-section">
        <h2>Оформление</h2>
        <p className="muted">Тема интерфейса: светлая, тёмная или как в системе.</p>
        <div className="settings-group">
          <h3>Тема</h3>
          <div className="option-grid">
            {themeOptions.map((theme) => (
              <button
                key={theme}
                className={`option-card ${settings.theme === theme ? 'selected' : ''}`}
                onClick={() => saveAppearance({ theme })}
                disabled={saving}
              >
                <span className="swatch" data-theme={theme} />
                <strong>{themeLabels[theme]}</strong>
              </button>
            ))}
          </div>
        </div>
        <div className="settings-group">
          <label>
            <span>Фоновое изображение</span>
            <Input
              type="url"
              placeholder="https://example.com/wallpaper.png"
              value={settings.background_url}
              onChange={(event) =>
                setSettings((prev) => (prev ? { ...prev, background_url: event.target.value } : prev))
              }
              onBlur={() => saveAppearance({ background_url: settings.background_url })}
              disabled={saving}
            />
          </label>
        </div>
        <label className="toggle">
          <Input
            type="checkbox"
            checked={settings.reduce_motion}
            onChange={(event) => saveAppearance({ reduce_motion: event.target.checked })}
            disabled={saving}
          />
          <span>Уменьшить анимации</span>
        </label>
        {status.message && <p className={`status ${status.type}`}>{status.message}</p>}
      </div>
    );
  }

  function renderPremium() {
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
            <p className="muted">Дополнительные минималистичные палитры в светлом и тёмном вариантах.</p>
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

  function renderRoles() {
    const server = serverDetail;
    if (!server || !hasServerPermission(server.current_permissions || 0, SERVER_PERMISSION.MANAGE_ROLES)) return null;
    return <>
      <button className="ghost" type="button" onClick={() => setRoleEditorOpen(true)}>Открыть редактор ролей</button>
      {roleEditorOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setRoleEditorOpen(false); }}>
        <motion.div className="modal-panel role-editor-window" role="dialog" aria-modal="true" aria-label="Редактор ролей"
          initial={{ opacity: 0, scale: .98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .98 }}>
          <RoleEditor server={server} roleDrafts={roleDrafts} status={roleStatus}
            onCreate={createRole}
            onDraftChange={(roleId, patch) => setRoleDrafts((prev) => ({ ...prev, [roleId]: { ...(prev[roleId] || server.roles.find((role) => role.id === roleId)!), ...patch } }))}
            onTogglePermission={togglePermission} onSave={saveRole} onDelete={deleteRole}
            onClose={() => setRoleEditorOpen(false)} />
        </motion.div>
      </div>}
      <MemberRoleManager server={server} />
    </>;
  }

  function renderChannels() {
    if (!serverDetail || !hasServerPermission(serverDetail.current_permissions || 0, SERVER_PERMISSION.MANAGE_CHANNELS)) return null;
    return (
      <section className="manager-card">
        <header>
          <Hash size={18} />
          <div>
            <h3>Каналы</h3>
            <p className="muted">Обновляйте slowmode, NSFW и уникальные Soundscapes.</p>
          </div>
        </header>
        <div className="hr-channel-create-panel">
          <h4>Создать канал или категорию</h4>
          <div className="hr-channel-create-fields">
            <label><span>Название</span><Input value={newChannel.name} maxLength={32} placeholder="например, development" onChange={(event) => setNewChannel((current) => ({ ...current, name: event.target.value }))} /></label>
            <label><span>Тип</span><Select value={newChannel.type} onChange={(event) => setNewChannel((current) => ({ ...current, type: event.target.value as 'text' | 'voice' | 'category', category_id: event.target.value === 'category' ? '' : current.category_id }))}>
              <option value="text">Текстовый</option><option value="voice">Голосовой</option><option value="category">Категория</option>
            </Select></label>
            {newChannel.type !== 'category' && <label><span>Категория</span><Select value={newChannel.category_id} onChange={(event) => setNewChannel((current) => ({ ...current, category_id: event.target.value ? Number(event.target.value) : '' }))}>
              <option value="">Без категории</option>{serverDetail.channels.filter((item) => item.type === 'category').map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </Select></label>}
            {newChannel.type !== 'category' && <label><span>Тема</span><Input value={newChannel.topic} maxLength={240} placeholder="Краткое описание канала" onChange={(event) => setNewChannel((current) => ({ ...current, topic: event.target.value }))} /></label>}
          </div>
          <button className="primary" type="button" onClick={() => void createChannel()} disabled={channelStatus.type === 'loading'}><Hash size={14} />Создать</button>
        </div>
        <div className="channel-grid">
          {[...serverDetail.channels].sort((a, b) => a.position - b.position || a.id - b.id).map((channel, channelIndex, orderedChannels) => {
            const draft = channelDrafts[channel.id] || channel;
            const isVoice = channel.type === 'voice';
            const liveChannel = serverDetail.channels.find((c) => c.id === channel.id);
            const overrides = liveChannel?.overrides || [];
            const overrideDraft = overrideDrafts[channel.id] || { roleId: '', allow: 0, deny: 0 };
            const siblings = orderedChannels.filter((candidate) => channel.type === 'category'
              ? candidate.type === 'category'
              : candidate.type !== 'category' && (candidate.category_id ?? null) === (channel.category_id ?? null));
            const siblingIndex = siblings.findIndex((candidate) => candidate.id === channel.id);
            return (
              <article key={channel.id} className="channel-card">
                <header>
                  {isVoice ? <Volume2 size={16} /> : <Hash size={16} />}
                  <div>
                    <strong>{channel.type === 'category' ? '▤' : isVoice ? '◖' : '#'} {channel.name}</strong>
                    <div className="hr-channel-order-controls">
                      <button className="ghost-icon" type="button" title="Переместить выше" aria-label={`Переместить ${channel.name} выше`} disabled={siblingIndex === 0 || channelStatus.type === 'loading'} onClick={() => void reorderChannel(channel.id, -1)}>↑</button>
                      <button className="ghost-icon" type="button" title="Переместить ниже" aria-label={`Переместить ${channel.name} ниже`} disabled={siblingIndex === siblings.length - 1 || channelStatus.type === 'loading'} onClick={() => void reorderChannel(channel.id, 1)}>↓</button>
                      <button className="ghost danger tiny" type="button" onClick={() => void deleteChannel(channel)} disabled={channelStatus.type === 'loading'}>Удалить</button>
                    </div>
                    <small>{channel.type}</small>
                  </div>
                </header>
                <label>
                  <span>Название</span>
                  <Input value={draft.name} maxLength={32} onChange={(event) => updateChannelDraft(channel.id, { name: event.target.value })} />
                </label>
                <label>
                  <span>Topic</span>
                  <Input
                    value={draft.topic || ''}
                    onChange={(event) => updateChannelDraft(channel.id, { topic: event.target.value })}
                  />
                </label>
                {channel.type !== 'category' && (
                  <label>
                    <span>Категория</span>
                    <Select
                      value={draft.category_id ?? ''}
                      onChange={(event) => updateChannelDraft(channel.id, {
                        category_id: event.target.value ? Number(event.target.value) : null
                      })}
                    >
                      <option value="">Без категории</option>
                      {serverDetail.channels.filter((item) => item.type === 'category' && item.id !== channel.id).map((category) => (
                        <option key={category.id} value={category.id}>{category.name}</option>
                      ))}
                    </Select>
                  </label>
                )}
                {!isVoice && (
                  <>
                    <label>
                      <span>Slow mode (сек)</span>
                      <Input
                        type="number"
                        min={0}
                        max={21600}
                        value={draft.slow_mode_seconds}
                        onChange={(event) =>
                          updateChannelDraft(channel.id, { slow_mode_seconds: Number(event.target.value) })
                        }
                      />
                    </label>
                    <label className="toggle">
                      <Input
                        type="checkbox"
                        checked={draft.is_nsfw}
                        onChange={(event) => updateChannelDraft(channel.id, { is_nsfw: event.target.checked })}
                      />
                      NSFW
                    </label>
                  </>
                )}
                {isVoice && (
                  <>
                    <label>
                      <span>Bitrate</span>
                      <Input
                        type="number"
                        min={8000}
                        max={384000}
                        value={draft.bitrate}
                        onChange={(event) => updateChannelDraft(channel.id, { bitrate: Number(event.target.value) })}
                      />
                    </label>
                    <label>
                      <span>Лимит пользователей</span>
                      <Input
                        type="number"
                        min={0}
                        max={99}
                        value={draft.user_limit}
                        onChange={(event) => updateChannelDraft(channel.id, { user_limit: Number(event.target.value) })}
                      />
                    </label>
                  </>
                )}
                <label>
                  <span>Soundscape</span>
                  <Select
                    value={draft.soundscape || ''}
                    onChange={(event) => updateChannelDraft(channel.id, { soundscape: event.target.value })}
                  >
                    {soundscapeThemes.map((theme) => (
                      <option key={theme} value={theme}>
                        {theme || 'Выключено'}
                      </option>
                    ))}
                  </Select>
                </label>
                <button className="ghost" onClick={() => saveChannel(channel.id)}>
                  <Save size={14} />
                  Применить
                </button>
                <div className="override-section">
                  <strong>Переопределения</strong>
                  {overrides.length === 0 && <p className="muted small">Пока нет кастомных прав.</p>}
                  {overrides
                    .filter((override) => override.target_type === 'role')
                    .map((override) => {
                      const role = serverDetail.roles.find((role) => role.id === override.target_id);
                      const allowLabels = CHANNEL_OVERRIDE_FLAGS.filter((flag) => override.allow & flag.value).map(
                        (flag) => flag.label
                      );
                      const denyLabels = CHANNEL_OVERRIDE_FLAGS.filter((flag) => override.deny & flag.value).map(
                        (flag) => flag.label
                      );
                      return (
                        <div key={`${channel.id}-${override.target_id}`} className="override-row">
                          <div>
                            <strong>{role?.name || `Role ${override.target_id}`}</strong>
                            <small>
                              Allow: {allowLabels.length ? allowLabels.join(', ') : '—'} · Deny:{' '}
                              {denyLabels.length ? denyLabels.join(', ') : '—'}
                            </small>
                          </div>
                          <button className="ghost-icon" onClick={() => removeOverride(channel.id, override.target_id)}>
                            ✕
                          </button>
                        </div>
                      );
                    })}
                  <div className="override-form">
                    <Select
                      value={overrideDraft.roleId || ''}
                      onChange={(event) =>
                        updateOverrideDraft(channel.id, {
                          roleId: event.target.value ? Number(event.target.value) : ''
                        })
                      }
                    >
                      <option value="">Роль…</option>
                      {serverDetail.roles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name}
                        </option>
                      ))}
                    </Select>
                    <div className="override-flag-grid">
                      {CHANNEL_OVERRIDE_FLAGS.map((flag) => (
                        <div key={`${channel.id}-allow-${flag.value}`}>
                          <label>
                            <Input
                              type="checkbox"
                              checked={Boolean(overrideDraft.allow & flag.value)}
                              onChange={() =>
                                updateOverrideDraft(channel.id, {
                                  allow: overrideDraft.allow ^ flag.value,
                                  deny: overrideDraft.deny & ~flag.value
                                })
                              }
                            />
                            Allow {flag.label}
                          </label>
                          <label>
                            <Input
                              type="checkbox"
                              checked={Boolean(overrideDraft.deny & flag.value)}
                              onChange={() =>
                                updateOverrideDraft(channel.id, {
                                  deny: overrideDraft.deny ^ flag.value,
                                  allow: overrideDraft.allow & ~flag.value
                                })
                              }
                            />
                            Deny {flag.label}
                          </label>
                        </div>
                      ))}
                    </div>
                    <button className="ghost tiny" onClick={() => applyOverride(channel.id)}>
                      Сохранить override
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        {channelStatus.message && <p className={`status ${channelStatus.type}`}>{channelStatus.message}</p>}
      </section>
    );
  }

  function renderServerManager() {
    if (!servers.length) {
      return <p className="muted">Вы ещё не управляете пространствами. Создайте пространство и настройте его здесь.</p>;
    }
    return (
      <div className="server-manager">
        <aside>
          {servers.map((server) => (
            <button
              key={server.id}
              className={`server-row ${activeServerId === server.id ? 'active' : ''}`}
              onClick={() => {
                setRoleEditorOpen(false);
                setActiveServerId(server.id);
                loadServer(server.id);
              }}
            >
              <div>
                <strong>{server.name}</strong>
                <small>Роль: {server.role}</small>
              </div>
            </button>
          ))}
        </aside>
        <div className="server-config">
          {!serverDetail && <p className="muted">Выберите пространство слева, чтобы настроить его.</p>}
          {serverDetail && (
            <>
              {hasServerPermission(serverDetail.current_permissions || 0, SERVER_PERMISSION.MANAGE_SERVER) && <section className="manager-card">
                <header>
                  <Users size={18} />
                  <div>
                    <h3>Профиль пространства</h3>
                    <p className="muted">Имя, описание, иконка</p>
                  </div>
                </header>
                <label>
                  <span>Название</span>
                  <Input value={profileDraft.name} onChange={(e) => setProfileDraft((prev) => ({ ...prev, name: e.target.value }))} />
                </label>
                <label>
                  <span>Описание</span>
                  <Textarea
                    rows={3}
                    value={profileDraft.description}
                    onChange={(e) => setProfileDraft((prev) => ({ ...prev, description: e.target.value }))}
                  />
                </label>
                <label>
                  <span>Иконка (URL)</span>
                  <Input value={profileDraft.icon} onChange={(e) => setProfileDraft((prev) => ({ ...prev, icon: e.target.value }))} />
                </label>
                <button className="ghost" onClick={updateServerProfile}>
                  <Save size={14} />
                  Сохранить профиль
                </button>
                {serverStatus.message && <p className={`status ${serverStatus.type}`}>{serverStatus.message}</p>}
              </section>}
              {renderRoles()}
              {renderChannels()}
            </>
          )}
        </div>
      </div>
    );
  }

  function renderServers() {
    return (
      <div className="settings-section">
        <h2>Управление пространствами</h2>
        <p className="muted">Настройте роли, каналы и фирменные звуковые сцены.</p>
        {renderServerManager()}
      </div>
    );
  }

  async function handleCheckUpdates() {
    if (!onCheckUpdates) {
      setUpdateStatus({ type: 'error', message: 'Проверка обновлений недоступна в этой сборке.' });
      return;
    }
    setUpdateStatus({ type: 'loading', message: 'Проверяем релизы Hearth…' });
    try {
      setUpdateProgress(null);
      const result = await onCheckUpdates();
      if (result.releaseNotes) setReleaseNotes(result.releaseNotes);
      setUpdateStatus({
        type: result.status === 'error' ? 'error' : result.status === 'unavailable' ? 'idle' : 'success',
        message: result.message
      });
    } catch (error) {
      setUpdateStatus({ type: 'error', message: (error as Error).message || 'Не удалось проверить обновления.' });
    }
  }

  function renderUpdates() {
    return (
      <div className="settings-section">
        <p className="eyebrow">Hearth Desktop</p>
        <h2>Обновления</h2>
        <p className="muted">Hearth проверяет новые Alpha-релизы автоматически при запуске. Здесь можно запустить проверку вручную.</p>
        <div className="update-version-card">
          <div><span>Установленная версия</span><strong>{appVersion}</strong></div>
          <span className="update-version-mark">ALPHA</span>
        </div>
        <div className="update-actions">
          <Button variant="secondary" className="update-check-button" onClick={handleCheckUpdates}
            disabled={updateStatus.type === 'loading'}>
            <RefreshCw size={16} className={updateStatus.type === 'loading' ? 'spin' : ''} />
            {updateStatus.type === 'loading' ? 'Проверяем…' : 'Проверить обновления'}
          </Button>
          {onShowWhatsNew && <Button variant="secondary" onClick={onShowWhatsNew}>Что нового в этой версии</Button>}
        </div>
        {updateProgress !== null && updateStatus.type === 'loading' && (
          <div className="update-progress" aria-label={`Загрузка обновления: ${updateProgress}%`}>
            <div><span style={{ width: `${updateProgress}%` }} /></div><small>{updateProgress}%</small>
          </div>
        )}
        <label className="update-auto-download">
          <Input type="checkbox" checked={autoDownloadUpdates} onChange={(event) => void changeAutoDownload(event.target.checked)} />
          <span>Автоматически скачивать обновления</span>
        </label>
        {updateStatus.message && <p className={`status ${updateStatus.type}`}>{updateStatus.message}</p>}
        {releaseNotes && <details className="release-notes"><summary>Что нового</summary><pre>{releaseNotes}</pre></details>}
        <p className="muted update-help">При запуске Hearth проверяет новые Alpha-релизы. Скачанные установщики проверяются по SHA-256; тихая установка запускается автоматически.</p>
      </div>
    );
  }

  const profilePalette = ['#D97757', '#B66F83', '#788CB8', '#6F9B86', '#B18A55', '#897CB4', '#5F9EAA', '#9A806D', '#7E9670'];

  useEffect(() => {
    const value = accountHandle.trim().toLowerCase();
    if (!value || value === user.username) {
      setHandleState('available');
      setHandleHint(value === user.username ? 'Текущий логин.' : 'Введите логин.');
      return;
    }
    if (!/^[a-z0-9](?:[a-z0-9._-]{1,22}[a-z0-9])$/.test(value)) {
      setHandleState('taken');
      setHandleHint('3–24 символа; a–z, 0–9, точка, дефис или подчёркивание. Без спецсимвола в начале и конце.');
      return;
    }
    const timer = window.setTimeout(async () => {
      setHandleState('checking');
      try {
        const response = await apiFetch(`/api/profile/check-handle?username=${encodeURIComponent(value)}`);
        if (!response.ok) throw new Error('Не удалось проверить логин.');
        const payload = await response.json();
        setHandleState(payload.available ? 'available' : 'taken');
        setHandleHint(payload.available ? 'Свободен' : payload.reason || 'Уже занят');
      } catch {
        setHandleState('idle');
        setHandleHint('Не удалось проверить доступность. Сервер проверит логин при сохранении.');
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [accountHandle, user.username]);

  async function saveProfile() {
    if (accountName.trim().length < 2 || accountName.trim().length > 32) {
      setProfileStatus({ type: 'error', message: 'Имя должно содержать от 2 до 32 символов.' });
      return;
    }
    if (handleState === 'taken') {
      setProfileStatus({ type: 'error', message: handleHint });
      return;
    }
    setProfileBusy(true);
    setProfileStatus({ type: 'loading', message: 'Сохраняем изменения…' });
    try {
      const response = await apiFetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: accountName.trim(),
          username: accountHandle.trim().toLowerCase(),
          bio: profileBio.trim().slice(0, 200),
          avatarColor: profileColor,
          avatarPreset: profileAvatarPreset
        })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось сохранить профиль.');
      onUserUpdate?.(payload.user as User);
      setProfileStatus({ type: 'success', message: 'Профиль обновлён.' });
    } catch (error) {
      setProfileStatus({ type: 'error', message: (error as Error).message });
    } finally { setProfileBusy(false); }
  }

  async function uploadAvatar(file?: File) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setProfileStatus({ type: 'error', message: 'Изображение должно быть не больше 2 МБ.' });
      return;
    }
    setAvatarBusy(true);
    const previewUrl = URL.createObjectURL(file);
    setAvatarPreview(previewUrl);
    try {
      const form = new FormData();
      form.append('avatar', file);
      const response = await apiFetch('/api/profile/avatar', { method: 'POST', body: form });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось загрузить аватар.');
      onUserUpdate?.(payload.user as User);
      setProfileStatus({ type: 'success', message: 'Аватар обновлён.' });
    } catch (error) {
      setProfileStatus({ type: 'error', message: (error as Error).message });
    } finally {
      setAvatarBusy(false);
      setAvatarPreview(null);
      URL.revokeObjectURL(previewUrl);
    }
  }

  async function removeAvatar() {
    setAvatarBusy(true);
    try {
      const response = await apiFetch('/api/profile/avatar', { method: 'DELETE' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось удалить аватар.');
      onUserUpdate?.(payload.user as User);
      setProfileStatus({ type: 'success', message: 'Аватар удалён.' });
    } catch (error) {
      setProfileStatus({ type: 'error', message: (error as Error).message });
    } finally { setAvatarBusy(false); }
  }

  async function updatePassword() {
    if (passwordDraft.next.length < 8 || passwordDraft.next.length > 128) {
      setPasswordStatus({ type: 'error', message: 'Пароль должен содержать от 8 до 128 символов.' });
      return;
    }
    if (passwordDraft.next !== passwordDraft.confirm) {
      setPasswordStatus({ type: 'error', message: 'Новые пароли не совпадают.' });
      return;
    }
    setPasswordStatus({ type: 'loading', message: 'Обновляем пароль…' });
    try {
      const response = await apiFetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: passwordDraft.current, newPassword: passwordDraft.next })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось изменить пароль.');
      setPasswordDraft({ current: '', next: '', confirm: '' });
      setPasswordStatus({ type: 'success', message: 'Пароль изменён.' });
    } catch (error) {
      setPasswordStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function startTwoFactor() {
    setTwoFactorStatus({ type: 'loading', message: 'Создаём QR-код…' });
    try {
      const response = await apiFetch('/api/auth/2fa/initiate', { method: 'POST' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось включить двухфакторную защиту.');
      setTwoFactorQr(payload.qr || '');
      setTwoFactorStatus({ type: 'idle', message: 'Отсканируйте QR-код в приложении-аутентификаторе и введите шестизначный код.' });
    } catch (error) {
      setTwoFactorStatus({ type: 'error', message: (error as Error).message });
    }
  }

  async function confirmTwoFactor(action: 'enable' | 'disable') {
    setTwoFactorStatus({ type: 'loading', message: 'Проверяем код…' });
    try {
      const response = await apiFetch(`/api/auth/2fa/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: twoFactorToken })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Неверный код.');
      if (payload.user) onUserUpdate?.(payload.user as User);
      setTwoFactorQr('');
      setTwoFactorToken('');
      setTwoFactorStatus({ type: 'success', message: action === 'enable' ? 'Двухфакторная защита включена.' : 'Двухфакторная защита выключена.' });
    } catch (error) {
      setTwoFactorStatus({ type: 'error', message: (error as Error).message });
    }
  }

  function renderAccount() {
    return (
      <div className="settings-section account-settings">
        <p className="eyebrow">Аккаунт</p>
        <h2>Моя учётная запись</h2>
        <div className="account-identity">
          <Avatar user={user} size={64} showStatus />
          <div><strong>{user.display_name || user.username}</strong><small>@{user.username} · #{user.discriminator || '0001'}</small></div>
        </div>
        <div className="settings-group">
          <label><span>Email</span><Input value={user.email} readOnly disabled /></label>
          <small className="muted">Изменение адреса потребует подтверждения почты; почтовый сервис пока не подключён.</small>
        </div>
        <div className="settings-group">
          <h3>Изменить пароль</h3>
          <label><span>Текущий пароль</span><Input type="password" autoComplete="current-password" value={passwordDraft.current}
            onChange={(event) => setPasswordDraft((current) => ({ ...current, current: event.target.value }))} /></label>
          <label><span>Новый пароль</span><Input type="password" autoComplete="new-password" maxLength={128} value={passwordDraft.next}
            onChange={(event) => setPasswordDraft((current) => ({ ...current, next: event.target.value }))} /></label>
          <label><span>Повторите новый пароль</span><Input type="password" autoComplete="new-password" maxLength={128} value={passwordDraft.confirm}
            onChange={(event) => setPasswordDraft((current) => ({ ...current, confirm: event.target.value }))} /></label>
          <Button variant="secondary" onClick={() => void updatePassword()}>Изменить пароль</Button>
          {passwordStatus.message && <p className={`status ${passwordStatus.type}`}>{passwordStatus.message}</p>}
        </div>
        <div className="settings-group">
          <h3>Двухфакторная защита</h3>
          <p className="muted">{user.twofa_enabled ? 'Дополнительная проверка включена.' : 'Защитите аккаунт одноразовым кодом из приложения-аутентификатора.'}</p>
          {twoFactorQr && <img className="two-factor-qr" src={twoFactorQr} alt="QR-код для настройки двухфакторной защиты" />}
          {(!user.twofa_enabled || twoFactorQr) && <label><span>Шестизначный код</span><Input inputMode="numeric" maxLength={6} value={twoFactorToken}
            onChange={(event) => setTwoFactorToken(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>}
          {!user.twofa_enabled
            ? <Button variant={twoFactorQr ? 'primary' : 'secondary'} onClick={() => twoFactorQr ? void confirmTwoFactor('enable') : void startTwoFactor()}>
                {twoFactorQr ? 'Подтвердить и включить' : 'Настроить 2FA'}
              </Button>
            : <button type="button" className="ghost danger" onClick={() => void confirmTwoFactor('disable')}>Отключить 2FA</button>}
          {twoFactorStatus.message && <p className={`status ${twoFactorStatus.type}`}>{twoFactorStatus.message}</p>}
        </div>
        <div className="settings-group account-delete">
          <h3>Удаление аккаунта</h3>
          <p className="muted">Удаление аккаунта пока недоступно: сервер ещё не поддерживает безопасное удаление всех связанных сообщений и данных. Кнопка не показывается как рабочая.</p>
        </div>
      </div>
    );
  }

  async function savePresence() {
    setPresenceBusy(true);
    setPresenceStatus({ type: 'loading', message: 'Сохраняем статус…' });
    try {
      const response = await apiFetch('/api/profile/status', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: profileStatusChoice, customStatus: profileCustomStatus.trim().slice(0, 60) })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Не удалось сохранить статус.');
      onUserUpdate?.(payload.user);
      setPresenceStatus({ type: 'success', message: 'Статус сохранён' });
    } catch (error) {
      setPresenceStatus({ type: 'error', message: (error as Error).message });
    } finally {
      setPresenceBusy(false);
    }
  }

  function renderProfileSettings() {
    return (
      <div className="settings-section profile-settings">
        <p className="eyebrow">Публичный профиль</p>
        <h2>Профиль</h2>
        <div className="profile-card-preview">
          <Avatar user={{ ...user, display_name: accountName, username: accountHandle, avatar_color: profileColor, avatar_preset: profileAvatarPreset, avatar_url: avatarPreview || (profileAvatarPreset !== (user.avatar_preset ?? 0) ? '' : user.avatar_url) }} size={72} />
          <div className="profile-card-text"><strong>{accountName || 'Ваше имя'}</strong><small>@{accountHandle || 'username'} · #{user.discriminator || '0001'}</small>
            {profileBio && <p>{profileBio}</p>}</div>
        </div>
        <div className="settings-group">
          <h3>Статус</h3>
          <Field label="Состояние"><Select value={profileStatusChoice} onChange={(event) => setProfileStatusChoice(event.target.value as UserStatus)}>
              <option value="online">В сети</option><option value="idle">Отошёл</option><option value="dnd">Не беспокоить</option><option value="invisible">Невидимка</option>
            </Select></Field>
          <Field label="Свой статус"><Input value={profileCustomStatus} maxLength={60} placeholder="Над чем работаете?" onChange={(event) => setProfileCustomStatus(event.target.value)} /></Field>
          <small className="muted">{profileCustomStatus.length}/60</small>
          <Button variant="secondary" onClick={() => void savePresence()} disabled={presenceBusy}>
            {presenceBusy ? 'Сохраняем…' : 'Сохранить статус'}
          </Button>
          {presenceStatus.message && <p className={`status ${presenceStatus.type}`}>{presenceStatus.message}</p>}
        </div>
        <div className="settings-group">
          <Field label="Отображаемое имя"><Input value={accountName} maxLength={32} onChange={(event) => setAccountName(event.target.value)} /></Field>
          <Field label="Логин @handle"><Input value={accountHandle} maxLength={24} onChange={(event) => setAccountHandle(event.target.value.toLowerCase())} /></Field>
          <small className={`handle-availability ${handleState}`}>{handleState === 'checking' ? 'Проверяем…' : handleHint}</small>
          <small className="muted">Логин можно менять раз в 14 дней. Отображаемое имя — не чаще одного раза в минуту.</small>
          <Field label="О себе"><Textarea value={profileBio} maxLength={200} rows={4} onChange={(event) => setProfileBio(event.target.value)} placeholder="Расскажите о себе…" /></Field>
          <small className="muted">{profileBio.length}/200</small>
        </div>
        <div className="settings-group">
          <h3>Аватар</h3>
          <div className="avatar-settings-row"><Avatar user={{ ...user, avatar_url: avatarPreview || user.avatar_url }} size={52} />
            <label className="file-upload-button"><Upload size={15} />Загрузить изображение
              <Input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={avatarBusy}
                onChange={(event) => { const file = event.target.files?.[0]; void uploadAvatar(file); event.currentTarget.value = ''; }} />
            </label>
            {user.avatar_url && <button type="button" className="ghost danger" onClick={() => void removeAvatar()} disabled={avatarBusy}>Удалить</button>}
          </div>
          <small className="muted">PNG, JPG или WebP, до 2 МБ. Сервер обрежет изображение и сохранит в WebP 256×256.</small>
        </div>
        <div className="settings-group">
          <h3>Цвет аватара</h3>
          <div className="avatar-color-options">{profilePalette.map((color) => <button key={color} type="button"
            className={profileColor === color ? 'selected' : ''} style={{ backgroundColor: color }}
            aria-label={`Цвет ${color}`} aria-pressed={profileColor === color} onClick={() => setProfileColor(color)} />)}</div>
        </div>
        <div className="settings-group">
          <h3>Аватары Hearth</h3>
          <p className="muted">Выберите одну из 12 геометрических эмблем. Загруженное изображение имеет приоритет.</p>
          <div className="avatar-preset-grid">
            {Array.from({ length: 12 }, (_, preset) => <button key={preset} type="button"
              className={profileAvatarPreset === preset ? 'selected' : ''}
              aria-label={`Аватар Hearth ${preset + 1}`} aria-pressed={profileAvatarPreset === preset}
              onClick={() => setProfileAvatarPreset(preset)}>
              <Avatar user={{ ...user, avatar_url: '', avatar_preset: preset }} size={42} />
            </button>)}
          </div>
        </div>
        <button type="button" className="primary" onClick={() => void saveProfile()} disabled={profileBusy || handleState === 'checking'}>
          {profileBusy ? 'Сохраняем…' : 'Сохранить профиль'}
        </button>
        {profileStatus.message && <p className={`status ${profileStatus.type}`}>{profileStatus.message}</p>}
      </div>
    );
  }

  function renderVoice() {
    return (
      <div className="settings-section hr-settings-page">
        <p className="eyebrow">Голос и видео</p>
        <h2>Устройства</h2>
        <p className="muted">Выберите устройства, которые Hearth будет использовать для микрофона и вывода звука. Список обновляется при подключении или отключении оборудования.</p>
        <div className="settings-group voice-device-list">
          <div className="settings-device-row"><span><strong>Устройство ввода</strong><small>Микрофон для звонков</small></span>
            <Select value={audioInputId} onChange={(event) => onAudioInputChange?.(event.target.value)}><option value="">Системное устройство по умолчанию</option>{audioInputs.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Микрофон ${index + 1}`}</option>)}</Select>
          </div>
          <div className="settings-device-row"><span><strong>Устройство вывода</strong><small>Наушники или колонки для звонков</small></span>
            <Select value={audioOutputId} onChange={(event) => onAudioOutputChange?.(event.target.value)}><option value="">Системное устройство по умолчанию</option>{audioOutputs.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Устройство вывода ${index + 1}`}</option>)}</Select>
          </div>
          <div className="settings-device-row"><span><strong>Камера</strong><small>Устройство для видеозвонков и голосовых каналов</small></span>
            <Select value={videoInputId} onChange={(event) => onVideoInputChange?.(event.target.value)}><option value="">Системная камера по умолчанию</option>{videoInputs.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Камера ${index + 1}`}</option>)}</Select>
          </div>
        </div>
        <p className="muted">Названия устройств могут появиться только после предоставления разрешения на доступ к микрофону.</p>
      </div>
    );
  }

  function renderNotifications() {
    return (
      <div className="settings-section hr-settings-page">
        <p className="eyebrow">Настройки приложения</p>
        <h2>Уведомления и звуки</h2>
        <p className="muted">Единая звуковая палитра Hearth. Каждый сигнал можно отдельно отключить и прослушать.</p>
        <div className="settings-group sound-settings-list">
          <label className="settings-toggle-row"><span><strong>Все звуки</strong><small>Главный переключатель звуков Hearth</small></span>
            <Input type="checkbox" checked={soundPreferences.enabled} onChange={(event) => changeSoundPreference('enabled', event.target.checked)} /></label>
          <label className="settings-toggle-row"><span><strong>Разрешать звонки в режиме «Не беспокоить»</strong><small>Входящая мелодия будет звучать, если эта опция включена</small></span>
            <Input type="checkbox" checked={soundPreferences.allowCallsInDnd} onChange={(event) => changeSoundPreference('allowCallsInDnd', event.target.checked)} disabled={!soundPreferences.enabled} /></label>
        </div>
        <div className="settings-group sound-volume-list">
          <label className="sound-volume"><span><strong>Громкость звуков</strong><small>{Math.round(soundPreferences.volume * 100)}%</small></span>
            <Input type="range" min="0" max="1" step="0.02" value={soundPreferences.volume}
              onChange={(event) => changeSoundPreference('volume', Number(event.target.value))} disabled={!soundPreferences.enabled} /></label>
          <label className="sound-volume"><span><strong>Громкость мелодии звонка</strong><small>{Math.round(soundPreferences.ringtoneVolume * 100)}%</small></span>
            <Input type="range" min="0" max="1" step="0.02" value={soundPreferences.ringtoneVolume}
              onChange={(event) => changeSoundPreference('ringtoneVolume', Number(event.target.value))} disabled={!soundPreferences.enabled} /></label>
        </div>
        <div className="settings-group sound-event-list">
          {HEARTH_SOUND_EVENTS.map((event) => (
            <div className="sound-event-row" key={event.key}>
              <span><strong>{event.label}</strong><small>{event.description}</small></span>
              <label className="sound-event-toggle" aria-label={`Включить звук: ${event.label}`}>
                <Input type="checkbox" checked={soundPreferences.events[event.key]}
                  onChange={(change) => changeSoundPreference('events', { ...soundPreferences.events, [event.key]: change.target.checked })}
                  disabled={!soundPreferences.enabled} />
              </label>
              <button type="button" className="ghost tiny" onClick={() => playHearthSound(event.key)} disabled={!soundPreferences.enabled || !soundPreferences.events[event.key]}>
                Прослушать
              </button>
            </div>
          ))}
        </div>
        <p className="muted">Первый сигнал может появиться после первого нажатия в приложении — это ограничение безопасности браузерного аудио.</p>
      </div>
    );
  }

  function renderAccessibility() {
    return (
      <div className="settings-section hr-settings-page">
        <p className="eyebrow">Настройки приложения</p>
        <h2>Специальные возможности</h2>
        <p className="muted">Управляйте движением интерфейса и визуальными эффектами.</p>
        {settings ? (
          <label className="settings-toggle-row"><span><strong>Уменьшить анимации</strong><small>Отключает декоративные переходы и анимацию появления элементов</small></span>
            <Input type="checkbox" checked={settings.reduce_motion} onChange={(event) => saveAppearance({ reduce_motion: event.target.checked })} disabled={saving} /></label>
        ) : <p className="muted">Загружаем настройки…</p>}
        {status.message && <p className={`status ${status.type}`}>{status.message}</p>}
      </div>
    );
  }

  function renderHotkeys() {
    const groups = [
      { title: 'РАБОЧЕЕ ПРОСТРАНСТВО', items: [
        ['Открыть быстрый поиск и команды', 'Ctrl', 'K'],
        ['Новое окно перехода / поиск диалога', 'Ctrl', 'T'],
        ['Закрыть текущую вкладку', 'Ctrl', 'W'],
        ['Восстановить закрытую вкладку', 'Ctrl + Shift', 'T'],
        ['Поиск по сообщениям', 'Ctrl', 'F'],
        ['Показать или скрыть боковую панель', 'Ctrl', 'B']
      ]},
      { title: 'ПЕРЕКЛЮЧЕНИЕ', items: [
        ['Следующая вкладка', 'Ctrl', 'Tab'],
        ['Предыдущая вкладка', 'Ctrl + Shift', 'Tab'],
        ['Перейти к вкладке 1–8', 'Ctrl', '1–8'],
        ['Перейти к последней вкладке', 'Ctrl', '9']
      ]},
      { title: 'КОМАНДНАЯ ПАЛИТРА', items: [
        ['Перемещение по результатам', '↑', '↓'],
        ['Выполнить выбранную команду', '', 'Enter'],
        ['Закрыть палитру', '', 'Esc']
      ]}
    ];
    return (
      <div className="settings-section hr-settings-page hotkeys-settings">
        <p className="eyebrow">Настройки приложения</p>
        <h2>Горячие клавиши</h2>
        <p className="muted">Быстро перемещайтесь по Hearth без мыши. На macOS сочетания используют Command вместо Ctrl.</p>
        {groups.map((group) => (
          <div className="settings-group" key={group.title}>
            <h3 className="settings-nav-group">{group.title}</h3>
            <div className="hotkey-list">
              {group.items.map(([label, modifier, key]) => (
                <div className="hotkey-row" key={label}>
                  <span>{label}</span>
                  <div>{modifier && <kbd>{modifier}</kbd>}<kbd>{key}</kbd></div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  function renderSection() {
    switch (section) {
      case 'account': return renderAccount();
      case 'profile': return renderProfileSettings();
      case 'appearance':
        return renderAppearance();
      case 'notifications':
        return renderNotifications();
      case 'voice':
        return renderVoice();
      case 'hotkeys':
        return renderHotkeys();
      case 'accessibility':
        return renderAccessibility();
      case 'premium':
        return renderPremium();
      case 'servers':
        return renderServers();
      case 'updates':
        return renderUpdates();
      default:
        return (
          <div className="settings-section">
            <h2>Раздел не найден</h2>
            <p className="muted">Выберите раздел в навигации настроек.</p>
          </div>
        );
    }
  }

  return (
    <div className="settings-shell">
      <motion.aside className="settings-nav" initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
        <header>
          <h1>Настройки</h1>
          <p className="muted">Управляйте аккаунтом и внешним видом</p>
        </header>
        <nav>
          <button className={section === 'account' ? 'active' : ''} onClick={() => setSection('account')}><UserCircle size={16} />Моя учётная запись</button>
          <button className={section === 'profile' ? 'active' : ''} onClick={() => setSection('profile')}><Avatar user={user} size={16} />Профиль</button>
          <p className="settings-nav-group">Приложение</p>
          <button className={section === 'appearance' ? 'active' : ''} onClick={() => setSection('appearance')}>
            <Palette size={16} />Оформление
          </button>
          <button className={section === 'voice' ? 'active' : ''} onClick={() => setSection('voice')}>
            <Volume2 size={16} />Голос и видео
          </button>
          <button className={section === 'hotkeys' ? 'active' : ''} onClick={() => setSection('hotkeys')}>
            <Keyboard size={16} />Горячие клавиши
          </button>
          <button className={section === 'notifications' ? 'active' : ''} onClick={() => setSection('notifications')}>
            <Volume2 size={16} />Уведомления и звуки
          </button>
          <button className={section === 'accessibility' ? 'active' : ''} onClick={() => setSection('accessibility')}>
            <Check size={16} />Специальные возможности
          </button>
          <p className="settings-nav-group">Сообщества</p>
          <button className={section === 'premium' ? 'active' : ''} onClick={() => setSection('premium')}>
            <Star size={16} />
            Hearth Plus
          </button>
          <button className={section === 'servers' ? 'active' : ''} onClick={() => setSection('servers')}>
            <Users size={16} />
            Пространства
          </button>
          <button className={section === 'updates' ? 'active' : ''} onClick={() => setSection('updates')}>
            <RefreshCw size={16} />
            Обновления
          </button>
        </nav>
        <div className="settings-nav-footer">
          {onLogout && <button className="settings-logout" onClick={onLogout}><LogOut size={16} />Выйти из аккаунта</button>}
          <button className="settings-close" onClick={onClose}><X size={16} />Закрыть</button>
        </div>
      </motion.aside>
      <motion.section className="settings-content" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={section} initial={{ opacity: 0, y: 9 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: .16 }}>
            {renderSection()}
          </motion.div>
        </AnimatePresence>
      </motion.section>
    </div>
  );
}

