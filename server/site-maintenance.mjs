import { isAdminPath, isAdminSignIn, MAINTENANCE_SETTING_KEY, maintenanceMarkup, readMaintenanceEnabled } from '../src/lib/maintenance.mjs';

const sitemapPaths = new Set(['/sitemap.xml', '/sitemap-products.xml', '/sitemap-categories.xml']);

const maintenanceDocument = `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#10100f">
  <title>Maintenance en cours | STRUKTUR</title>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/maintenance.css">
</head>
<body>${maintenanceMarkup}</body>
</html>`;

export function createMaintenanceMiddleware({ supabaseUrl, supabaseKey }, {
  fetch: fetchSetting = globalThis.fetch, now = Date.now, expiryMs = 5_000,
} = {}) {
  const settingsUrl = new URL('/rest/v1/site_settings', supabaseUrl);
  settingsUrl.search = new URLSearchParams({ select: 'value', key: `eq.${MAINTENANCE_SETTING_KEY}` }).toString();
  const headers = { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, Accept: 'application/json' };
  let cached;

  async function maintenanceEnabled() {
    if (cached && cached.until > now()) return cached.enabled;
    try {
      const response = await fetchSetting(settingsUrl, { headers, cache: 'no-store', signal: AbortSignal.timeout(2_500) });
      if (!response.ok) throw new Error('Maintenance status unavailable');
      const rows = await response.json();
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('Invalid maintenance status');
      const enabled = readMaintenanceEnabled(rows[0] ?? null);
      cached = { enabled, until: now() + expiryMs };
      return enabled;
    } catch {
      // Keep the last confirmed state during temporary read failures.
      return cached?.enabled ?? true;
    }
  }

  return async ({ request, next }) => {
    const { pathname, search } = new URL(request.url);
    if (isAdminPath(pathname) || isAdminSignIn(pathname, search) || sitemapPaths.has(pathname)) return next();
    if (!await maintenanceEnabled()) return next();

    return new Response(request.method === 'HEAD' ? null : maintenanceDocument, {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': '3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  };
}
