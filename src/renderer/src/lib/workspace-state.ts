import type { UserStatus } from '../types';

export type StatusChoice = { value: UserStatus; label: string };

export const statusChoices: StatusChoice[] = [
  { value: 'online', label: 'В сети' },
  { value: 'idle', label: 'Отошёл' },
  { value: 'dnd', label: 'Не беспокоить' },
  { value: 'invisible', label: 'Невидимка' }
];

export function tabStorageKey(userId: number) { return `hearth.tabs.v1.${userId}`; }
export function pinStorageKey(userId: number) { return `hearth.pins.v1.${userId}`; }
export function sidebarStorageKey(userId: number) { return `hearth.sidebar-width.v1.${userId}`; }
export function unreadStorageKey(userId: number) { return `hearth.unreads.v1.${userId}`; }

export function countUserMentions(content: string, username: string): number {
  const needle = `@${username.trim().toLocaleLowerCase('en-US')}`;
  if (!content || needle === '@') return 0;
  const source = content.toLocaleLowerCase('en-US');
  const isWord = (character: string) => /[a-z0-9_]/i.test(character);
  let count = 0;
  let cursor = 0;
  while ((cursor = source.indexOf(needle, cursor)) !== -1) {
    const before = cursor > 0 ? source[cursor - 1] : '';
    const after = source[cursor + needle.length] || '';
    if (!isWord(before) && !isWord(after)) count += 1;
    cursor += needle.length;
  }
  return count;
}


type ChannelScopedItem = { serverId?: number; channelId?: number };
type WorkspaceTabRef = ChannelScopedItem & { id: string };
type StateSetter<T> = (next: T | ((current: T) => T)) => void;

export function applyServerUpsert<
  TServer extends { id: number; channels: Array<{ id: number }> },
  TTab extends WorkspaceTabRef,
  TPin extends ChannelScopedItem
>(
  server: TServer,
  tabs: TTab[],
  setServers: StateSetter<TServer[]>,
  setTabs: StateSetter<TTab[]>,
  setPinnedItems: StateSetter<TPin[]>,
  setActiveTabId: StateSetter<string>
) {
  const availableChannelIds = new Set(server.channels.map((channel) => channel.id));
  setServers((current) => current.some((item) => item.id === server.id)
    ? current.map((item) => item.id === server.id ? server : item)
    : [server, ...current]);
  setTabs((current) => current.filter((tab) => tab.serverId !== server.id || tab.channelId == null || availableChannelIds.has(tab.channelId)));
  setPinnedItems((current) => current.filter((item) => item.serverId !== server.id || item.channelId == null || availableChannelIds.has(item.channelId)));
  setActiveTabId((current) => {
    const activeTab = tabs.find((tab) => tab.id === current);
    return activeTab?.serverId === server.id && activeTab.channelId != null && !availableChannelIds.has(activeTab.channelId)
      ? 'home'
      : current;
  });
}
