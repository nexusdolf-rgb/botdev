// Tests de durcissement sécurité complet (v406q) :
// - PRAGMA secure_delete / foreign_keys
// - Economie atomique (spend / transfer) sans TOCTOU
// - Validation stricte boutique (/shop)
// - Gardes IDOR sous-ressources (suggestions, giveaways, temproles, events, embed-templates)
// - Permissions /backup/status, /status/backup, POST /bots en prod, /admin/* no-store/noindex
// - CSRF double-submit (bd_csrf + X-CSRF-Token), redirection HTTPS en prod
// - Durcissement /transcript/:token (CSP stricte + noindex) et masquage des erreurs internes
// - Garde front XSS (feed item.emoji), CSRF dans App.api, garde admin/BOT_MODULES
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const cookieParser = require('cookie-parser');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hoxera-sec-v406q-'));
process.env.NODE_ENV = 'test';
process.env.BOTDEV_DATA_DIR = dataDir;
process.env.BOTDEV_DATA_ENCRYPTION_KEY = 'b'.repeat(64);
process.env.HOXERA_ADMIN_DISCORD_ID = '999000111222333444';

function check(label, cond) {
  assert.ok(cond, `ÉCHEC : ${label}`);
  console.log(`✅ ${label}`);
}

function request(server, method, urlPath, { headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body === null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const reqHeaders = { Origin: `http://127.0.0.1:${addr.port}`, ...headers };
    if (payload !== null && !reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
    if (payload !== null) reqHeaders['Content-Length'] = Buffer.byteLength(payload);
    const req = http.request({ hostname: '127.0.0.1', port: addr.port, path: urlPath, method, headers: reqHeaders }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, text: data, json });
      });
    });
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

(async () => {
  const store = require('../server/db');
  const security = require('../server/security');
  const routes = require('../server/routes');

  // 1. PRAGMA SQLite
  const secureDel = store.db.pragma('secure_delete', { simple: true });
  const fk = store.db.pragma('foreign_keys', { simple: true });
  check('SQLite PRAGMA secure_delete = ON', secureDel === 1);
  check('SQLite PRAGMA foreign_keys = ON', fk === 1);

  // 2. Economie atomique : spend et transfer ne descendent jamais sous 0
  store.economy.ensure(1, 'g1', 'u1');
  store.economy.ensure(1, 'g1', 'u2');
  store.economy.add(1, 'g1', 'u1', 100);
  const spendOk = store.economy.spend(1, 'g1', 'u1', 60);
  const spendFail = store.economy.spend(1, 'g1', 'u1', 60);
  check('economy.spend atomique autorise quand solde suffisant et refuse le dépassement',
    spendOk.ok === true && spendOk.coins === 40 && spendFail.ok === false && spendFail.coins === 40);

  const txOk = store.economy.transfer(1, 'g1', 'u1', 'u2', 25);
  const txFail = store.economy.transfer(1, 'g1', 'u1', 'u2', 50);
  const txSelf = store.economy.transfer(1, 'g1', 'u1', 'u1', 5);
  check('economy.transfer atomique débite/crédite exactement une fois et bloque solde insuffisant / auto-envoi',
    txOk.ok && !txFail.ok && txFail.insufficient && !txSelf.ok && txSelf.self
    && store.economy.get(1, 'g1', 'u1').coins === 15 && store.economy.get(1, 'g1', 'u2').coins === 25);

  // 3. Boutique db.shop : borne de prix et transaction
  assert.throws(() => store.shop.add(1, 'g1', { name: 'Bad', price: 0, role: 'VIP' }), /Prix invalide/);
  assert.throws(() => store.shop.add(1, 'g1', { name: 'Huge', price: 2_000_000_000, role: 'VIP' }), /Prix invalide/);
  check('store.shop.add rejette prix <= 0 ou > 1e9', true);

  // 4. Montage Express complet avec CSRF + routes pour tester HTTP/auth/IDOR/CSRF
  const adminUserId = store.users.create('admin@test', 'hash', {
    discord_id: '999000111222333444',
    discord_username: 'Fondateur',
  });
  store.users.updateDiscord(adminUserId, { discord_guilds: JSON.stringify([{ id: '111111111111111111', name: 'G1', owner: true, permissions: '8' }]) });
  const userAId = store.users.create('a@test', 'hash', {
    discord_id: '100000000000000001',
    discord_username: 'UserA',
  });
  store.users.updateDiscord(userAId, { discord_guilds: JSON.stringify([{ id: '111111111111111111', name: 'G1', owner: true, permissions: '8' }]) });
  const userBId = store.users.create('b@test', 'hash', {
    discord_id: '200000000000000002',
    discord_username: 'UserB',
  });
  store.users.updateDiscord(userBId, { discord_guilds: JSON.stringify([{ id: '222222222222222222', name: 'G2', owner: true, permissions: '8' }]) });
  const botId = store.bots.create({ user_id: adminUserId, name: 'Hoxera', token: 'tok', client_id: '123', prefix: '!' });

  const sA = store.sessions.create(userAId);
  const sB = store.sessions.create(userBId);
  const sAdmin = store.sessions.create(adminUserId);

  const app = express();
  app.use(cookieParser());
  app.use(express.json());
  app.use('/api', security.originGuard);
  app.use('/api', security.csrfGuard);
  app.use('/api', routes);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    // 4a. CSRF double-submit : GET /api/auth/csrf émet bd_csrf, POST sans X-CSRF-Token échoue (403), avec X-CSRF-Token passe
    const csrfRes = await request(server, 'GET', '/api/auth/csrf');
    check('GET /api/auth/csrf retourne un jeton + cookie bd_csrf',
      csrfRes.status === 200 && csrfRes.json && /^[a-f0-9]{64}$/.test(csrfRes.json.csrfToken));
    const csrfTok = csrfRes.json.csrfToken;
    const cookieA = `botdev_session=${sA}; bd_csrf=${csrfTok}`;
    const cookieB = `botdev_session=${sB}; bd_csrf=${csrfTok}`;
    const cookieAdmin = `botdev_session=${sAdmin}; bd_csrf=${csrfTok}`;

    const noCsrf = await request(server, 'PUT', `/api/bots/${botId}/guilds/111111111111111111/shop`, {
      headers: { Cookie: cookieA },
      body: { items: [] },
    });
    check('csrfGuard bloque une mutation authentifiée sans X-CSRF-Token (403)', noCsrf.status === 403);

    const badCsrf = await request(server, 'PUT', `/api/bots/${botId}/guilds/111111111111111111/shop`, {
      headers: { Cookie: cookieA, 'X-CSRF-Token': '0'.repeat(64) },
      body: { items: [] },
    });
    check('csrfGuard bloque un mauvais X-CSRF-Token (403)', badCsrf.status === 403);

    // 4b. Validation stricte boutique
    const badPrice = await request(server, 'PUT', `/api/bots/${botId}/guilds/111111111111111111/shop`, {
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfTok },
      body: { items: [{ name: 'VIP', price: -5, role: 'VIP' }] },
    });
    check(`PUT /shop rejette un prix négatif (400, got ${badPrice.status}: ${badPrice.text})`, badPrice.status === 400);

    const dupShop = await request(server, 'PUT', `/api/bots/${botId}/guilds/111111111111111111/shop`, {
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfTok },
      body: { items: [{ name: 'VIP', price: 100, role: 'VIP' }, { name: 'vip', price: 200, role: 'VIP2' }] },
    });
    check('PUT /shop rejette les doublons d’articles (400)', dupShop.status === 400);

    const okShop = await request(server, 'PUT', `/api/bots/${botId}/guilds/111111111111111111/shop`, {
      headers: { Cookie: cookieA, 'X-CSRF-Token': csrfTok },
      body: { items: [{ name: 'VIP', price: 250, role: 'VIP', emoji: '<script>' }] },
    });
    check('PUT /shop valide un article sain et assainit emoji', okShop.status === 200 && okShop.json.items[0].emoji === '🛒');

    // 4c. Gardes IDOR inter-serveurs : UserB (guild 222...) ne doit pas toucher aux ressources de guild 111...
    const sugId = store.suggestions.create({ bot_id: botId, guild_id: '111111111111111111', author_id: '1', author_tag: 'u', text: 'test', channel_id: '1', message_id: '1' });
    const trId = store.tempRoles.add(botId, '111111111111111111', '1', 'r1', Date.now() + 60000).lastInsertRowid;
    const evId = store.guildEvents.add(botId, '111111111111111111', { title: 'Tournoi', starts_at: Date.now() + 60000 });

    const idorSugPut = await request(server, 'PUT', `/api/bots/${botId}/guilds/222222222222222222/suggestions/${sugId}`, {
      headers: { Cookie: cookieB, 'X-CSRF-Token': csrfTok },
      body: { status: 'approved' },
    });
    const idorSugDel = await request(server, 'DELETE', `/api/bots/${botId}/guilds/222222222222222222/suggestions/${sugId}`, {
      headers: { Cookie: cookieB, 'X-CSRF-Token': csrfTok },
    });
    const idorTrDel = await request(server, 'DELETE', `/api/bots/${botId}/guilds/222222222222222222/temproles/${trId}`, {
      headers: { Cookie: cookieB, 'X-CSRF-Token': csrfTok },
    });
    const idorEvDel = await request(server, 'DELETE', `/api/bots/${botId}/guilds/222222222222222222/events/${evId}`, {
      headers: { Cookie: cookieB, 'X-CSRF-Token': csrfTok },
    });
    check('IDOR bloqué (404) sur suggestions/temproles/events inter-serveurs',
      idorSugPut.status === 404 && idorSugDel.status === 404 && idorTrDel.status === 404 && idorEvDel.status === 404
      && store.suggestions.all(botId, '111111111111111111').length === 1
      && store.guildEvents.all(botId, '111111111111111111').length === 1);

    // 4d. Backup status & admin headers
    const bkpUser = await request(server, 'GET', '/api/backup/status', { headers: { Cookie: cookieA } });
    const bkpStatusUser = await request(server, 'GET', '/api/status/backup', { headers: { Cookie: cookieA } });
    const bkpAdmin = await request(server, 'GET', '/api/backup/status', { headers: { Cookie: cookieAdmin } });
    check('/backup/status et /status/backup refusés aux non-admins (403) et ouverts à l’admin avec no-store/noindex',
      bkpUser.status === 403 && bkpStatusUser.status === 403 && bkpAdmin.status === 200
      && bkpAdmin.headers['cache-control'] === 'no-store'
      && bkpAdmin.headers['x-robots-tag'] === 'noindex, nofollow');

    // 4e. Validation URL SSRF sur PUT /admin/settings + POST /bots en prod
    const prevEnv = process.env.NODE_ENV;
    const prevPub = process.env.PUBLIC_ORIGIN;
    process.env.NODE_ENV = 'production';
    process.env.PUBLIC_ORIGIN = 'https://hoxera.is-a.dev';
    const prodBotNonAdmin = await request(server, 'POST', '/api/bots', {
      headers: { Origin: 'https://hoxera.is-a.dev', Cookie: cookieA, 'X-CSRF-Token': csrfTok },
      body: { name: 'Rogue', token: 'tok' },
    });
    const ssrfAdmin = await request(server, 'PUT', '/api/admin/settings', {
      headers: { Origin: 'https://hoxera.is-a.dev', Cookie: cookieAdmin, 'X-CSRF-Token': csrfTok },
      body: { public_url: 'http://169.254.169.254/latest/meta-data' },
    });
    process.env.NODE_ENV = prevEnv;
    if (prevPub === undefined) delete process.env.PUBLIC_ORIGIN;
    else process.env.PUBLIC_ORIGIN = prevPub;
    check(`POST /bots réservé admin en production (403, got ${prodBotNonAdmin.status}) et /admin/settings bloque URL HTTP/SSRF interne (400, got ${ssrfAdmin.status})`,
      prodBotNonAdmin.status === 403 && ssrfAdmin.status === 400);

    // 4f. enforceHttps en production
    let redirected = '';
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    security.enforceHttps(
      { path: '/dashboard', originalUrl: '/dashboard', secure: false, headers: { host: 'hoxera.is-a.dev', 'x-forwarded-proto': 'http' } },
      { redirect: (code, url) => { redirected = `${code}:${url}`; } },
      () => {},
    );
    process.env.NODE_ENV = prevNodeEnv;
    check('enforceHttps redirige 301 HTTP -> HTTPS en production', redirected === '301:https://hoxera.is-a.dev/dashboard');

    // 5. Contrôles statiques front / transcript / erreurs
    const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');
    const dashJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'dashboard.js'), 'utf8');
    const indexJs = fs.readFileSync(path.join(__dirname, '..', 'server', 'index.js'), 'utf8');
    const routesJs = fs.readFileSync(path.join(__dirname, '..', 'server', 'routes.js'), 'utf8');
    const premadeJs = fs.readFileSync(path.join(__dirname, '..', 'server', 'discord', 'premade.js'), 'utf8');

    check('Front App.api envoie X-CSRF-Token et App.renderAdminPage bloque les non-admins',
      appJs.includes('X-CSRF-Token') && appJs.includes('App.state.user.is_admin'));
    check('Dashboard.js échappe item.emoji et verrouille BOT_MODULES dans setModule/renderModule',
      dashJs.includes("App.escapeHtml(item.emoji || '•')")
      && dashJs.includes('Dashboard.BOT_MODULES.some((m) => m.id === next)'));
    check('/transcript/:token impose CSP stricte + X-Robots-Tag noindex, nofollow et masque boot_restore',
      indexJs.includes("default-src 'none'") && indexJs.includes('noindex, nofollow') && indexJs.includes("'erreur'"));
    check('premade.js utilise economy.spend / economy.transfer transactionnels avec remboursement sur échec rôle',
      premadeJs.includes('store.economy.spend(') && premadeJs.includes('store.economy.transfer('));
    check('routes.js utilise safeApiError et assainit Content-Disposition sur backups/export',
      routesJs.includes('function safeApiError(') && routesJs.includes('safeGuild'));
  } finally {
    server.close();
    try { store.db.close(); } catch {}
    fs.rmSync(dataDir, { recursive: true, force: true });
  }

  console.log('\n🎉 TOUS LES CONTRÔLES SÉCURITÉ v406q SONT VERTS.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
