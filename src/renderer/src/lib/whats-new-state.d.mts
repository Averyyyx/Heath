export function registerWhatsNewVersion(storage: Pick<Storage, 'getItem' | 'setItem'>, version: string): boolean;
export function shouldShowWhatsNewForUser(storage: Pick<Storage, 'getItem' | 'setItem'>, userId: number, version: string): boolean;
export function markWhatsNewSeenForUser(storage: Pick<Storage, 'getItem' | 'setItem'>, userId: number, version: string): boolean;
