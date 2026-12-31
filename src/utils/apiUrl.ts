export function apiUrl(
  path: string,
  baseUrl: string = import.meta.env?.VITE_API_BASE_URL ?? ''
): string {
  if (!path.startsWith('/api/')) {
    throw new TypeError('API paths must start with /api/.');
  }

  const normalizedBaseUrl = baseUrl.trim().replace(/\/+$/, '');
  return normalizedBaseUrl ? `${normalizedBaseUrl}${path}` : path;
}

export function publicAssetUrl(
  path: string,
  basePath: string = import.meta.env.BASE_URL
): string {
  return `${basePath}${path.replace(/^\/+/, '')}`;
}
