import test from 'node:test';
import assert from 'node:assert/strict';
import { createMaintenanceMiddleware } from '../server/site-maintenance.mjs';

const config = { supabaseUrl: 'https://data.example', supabaseKey: 'public-key' };

function request(path, method = 'GET') {
  return {
    request: new Request(`https://strukturkultur.fr${path}`, { method }),
    next: () => new Response('Existing route response', { status: 201 }),
  };
}

test('maintenance covers public pages and deep links with a link-free, non-cacheable 503', async () => {
  const middleware = createMaintenanceMiddleware(config, {
    fetch: async (url) => {
      assert.equal(url.pathname, '/rest/v1/site_settings');
      assert.equal(url.searchParams.get('key'), 'eq.maintenance_enabled');
      return Response.json([{ value: true }]);
    },
  });
  for (const path of ['/', '/boutique?marque=Dickies', '/produit/shadow-6000', '/journal/shadow-6000', '/cgv', '/checkout', '/app-shell', '/unknown.html']) {
    const response = await middleware(request(path));
    assert.equal(response.status, 503, path);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.ok(response.headers.has('Retry-After'));
    const body = await response.text();
    assert.match(body, /Maintenance en cours/);
    assert.match(body, /De retour bientôt/);
    assert.doesNotMatch(body, /<(?:a|script|form)\b/i);
  }
  const head = await middleware(request('/categorie/outlet', 'HEAD'));
  assert.equal(head.status, 503);
  assert.equal(await head.text(), '');
});

test('admin access and machine sitemaps still route while other account and lookalike URLs are covered', async () => {
  let reads = 0;
  const middleware = createMaintenanceMiddleware(config, {
    fetch: async () => { reads++; return Response.json([{ value: true }]); },
  });
  for (const path of ['/admin', '/admin/commandes/42', '/compte?next=%2Fadmin%2Fcatalogue%3Fproduit%3D42', '/sitemap.xml']) {
    assert.equal((await middleware(request(path))).status, 201, path);
  }
  assert.equal(reads, 0);
  for (const path of ['/administer', '/ADMIN', '/compte', '/compte?next=%2Fpanier', '/compte?next=%2Fadmin%2F..%2Fboutique', '/compte?next=%2F%2Fadmin']) {
    assert.equal((await middleware(request(path))).status, 503, path);
  }
});

test('normal routes resume after the setting changes and temporary errors keep the last known state', async () => {
  let time = 0;
  let reply = [{ value: true }];
  const middleware = createMaintenanceMiddleware(config, {
    now: () => time, expiryMs: 5000,
    fetch: async () => reply ? Response.json(reply) : new Response(null, { status: 503 }),
  });
  assert.equal((await middleware(request('/'))).status, 503);
  reply = null;
  time += 5001;
  assert.equal((await middleware(request('/boutique'))).status, 503);
  reply = [{ value: false }];
  assert.equal((await middleware(request('/boutique'))).status, 201);
  reply = null;
  time += 5001;
  assert.equal((await middleware(request('/boutique'))).status, 201);
  const unset = createMaintenanceMiddleware(config, { fetch: async () => Response.json([]) });
  assert.equal((await unset(request('/'))).status, 201);
});
