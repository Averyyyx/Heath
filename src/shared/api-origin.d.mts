export interface ApiOriginLocation {
  protocol: string;
  origin: string;
  port?: string;
}

export function resolveApiOrigin(
  configuredBase: string | undefined,
  location: ApiOriginLocation | undefined
): string;
