export const MAINTENANCE_SETTING_KEY = 'maintenance_enabled';

export function readMaintenanceEnabled(setting) {
  if (!setting) return false;
  if (typeof setting.value !== 'boolean') throw new Error('Le statut de maintenance est illisible.');
  return setting.value;
}

export function isAdminPath(pathname) {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export function isAdminSignIn(pathname, search) {
  if (pathname !== '/compte' && pathname !== '/compte/') return false;
  const next = new URLSearchParams(search).get('next');
  if (!next || !isAdminPath(next.split(/[?#]/, 1)[0]) || next.includes('\\')) return false;
  if ([...next].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return false;
  return isAdminPath(new URL(next, 'https://struktur.invalid').pathname);
}

export const maintenanceMarkup = `
  <main class="maintenance-screen">
    <div class="maintenance-panel">
      <img class="maintenance-logo" src="/brand/struktur-lockup.svg?v=transparent-20261115" width="1310" height="239" alt="STRUKTUR //KULTUR">
      <p class="maintenance-status"><span aria-hidden="true"></span>Maintenance en cours</p>
      <h1>De retour bientôt.</h1>
      <p class="maintenance-copy">Notre site est temporairement indisponible. Merci pour votre patience.</p>
    </div>
  </main>`;
