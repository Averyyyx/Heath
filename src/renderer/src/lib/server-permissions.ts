export const SERVER_PERMISSION = {
  ADMIN: 1 << 0,
  MANAGE_SERVER: 1 << 1,
  MANAGE_ROLES: 1 << 2,
  MANAGE_CHANNELS: 1 << 3
} as const;

export function hasServerPermission(permissions: number, required: number): boolean {
  return (permissions & SERVER_PERMISSION.ADMIN) === SERVER_PERMISSION.ADMIN
    || (permissions & required) === required;
}
