// v406t — Blindage avancé anti-429 & tampon post-déploiement Render
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const startupQueue = require('../server/discord/startupQueue');
const botManager = require('../server/discord/botManager');
const queue = require('../server/queue');
const store = require('../server/db');

(async () => {
  startupQueue.__testReset(store);

  // 1) Bouclier REST persistant : un HTTP 429 >= 5 s ou global persiste en base
  const now = 1_750_000_000_000;
  const st1 = startupQueue.recordRestRateLimit(
    { timeToReset: 12000, global: true, route: '/applications/1/commands' },
    { store, now }
  );
  assert.strictEqual(st1.active, true);
  assert.strictEqual(st1.global, true);
  assert.strictEqual(st1.remainingMs, 12000);
  assert(store.settings.get(startupQueue.REST_STATE_KEY).includes('commands'));

  // Simuler un redémarrage Render : état mémoire remis à zéro, mais lu depuis SQLite
  startupQueue.__testReset(null);
  const afterReboot = startupQueue.getRestCooldownState(store, now + 3000);
  assert.strictEqual(afterReboot.active, true, 'La pause 429 doit survivre à un redémarrage');
  assert.strictEqual(afterReboot.remainingMs, 9000);
  assert.strictEqual(startupQueue.isRestRateLimited(store, now + 3000), true);
  assert.strictEqual(startupQueue.isRestRateLimited(store, now + 15000), false);

  startupQueue.__testReset(store);

  // 2) Délestage automatique des tâches non critiques (optionalOnRateLimit) après un 429
  const ranLabels = [];
  const qStats = await startupQueue.runSequentialQueue([
    {
      label: 'crit-1',
      run: async () => {
        ranLabels.push('crit-1');
        const err = new Error('Too Many Requests');
        err.status = 429;
        err.retryAfter = 3;
        throw err;
      },
    },
    { label: 'opt-banner', optionalOnRateLimit: true, run: async () => { ranLabels.push('opt-banner'); } },
    { label: 'crit-2', run: async () => { ranLabels.push('crit-2'); } },
    { label: 'opt-invites', optionalOnRateLimit: true, run: async () => { ranLabels.push('opt-invites'); } },
  ], {
    initialDelayMs: 0,
    gapMs: 100,
    sleep: async () => {},
    onTaskError: () => {},
  });
  assert.deepStrictEqual(ranLabels, ['crit-1', 'crit-2'], 'Les tâches facultatives doivent être délestées après un 429');
  assert.strictEqual(qStats.skipped, 2);
  assert.strictEqual(qStats.pausedOnRateLimit, 1);
  startupQueue.__testReset(store);

  // 3) Tampon anti-chevauchement post-déploiement Render
  assert.strictEqual(startupQueue.computeDeployDelayMs(now - 5000, 0, now), startupQueue.DEPLOY_OVERLAP_DELAY_MS);
  assert.strictEqual(startupQueue.computeDeployDelayMs(0, now - 10000, now), startupQueue.DEPLOY_OVERLAP_DELAY_MS);
  assert.strictEqual(startupQueue.computeDeployDelayMs(now - 60000, now - 90000, now), 0);

  // 4) Télémétrie botManager.getAnti429State() + pause queue.send() pendant un cooldown REST actif
  startupQueue.recordRestRateLimit({ retryAfterMs: 60000, global: true, route: '/channels/1/messages' }, { store });
  const tele = botManager.getAnti429State();
  assert.strictEqual(tele.restCooldownActive, true);
  assert(tele.restCooldownRemainingSec >= 55);
  assert.strictEqual(tele.restCooldownGlobal, true);
  assert.strictEqual(tele.lastRateLimitRoute, '/channels/1/messages');

  let sentDuringCooldown = false;
  const sendPromise = queue.send({ id: '999', send: async () => { sentDuringCooldown = true; } }, { content: 'ping' });
  await new Promise((r) => setTimeout(r, 120));
  assert.strictEqual(sentDuringCooldown, false, 'queue.send doit retenir les envois tant que le bouclier REST est actif');
  startupQueue.clearRestRateLimit(store);
  // Relancer immédiatement l'envoi suivant pour vérifier la reprise propre sans blocage
  const okAfterClear = await queue.send({ id: '999', send: async () => { sentDuringCooldown = true; } }, { content: 'ok' });
  assert.strictEqual(okAfterClear, true);
  assert.strictEqual(sentDuringCooldown, true);
  void sendPromise;
  startupQueue.__testReset(store);

  // 5) syncGlobalCommands({ startup: true }) saute GET /commands si vérifié < 10 min avec le même hash
  const uid = store.users.create(`v406t-${Date.now()}@test.local`, 'x', { discord_id: String(Date.now() + 800000000000000) });
  const botId = Number(store.bots.create({ user_id: uid, name: 'ShieldBot', token: 'tok', client_id: '123456789012345678', prefix: '!' }));
  let getCalls = 0;
  let globalPutCalls = 0;
  const mockRest = {
    get: async (url) => {
      if (url.endsWith('/commands') && !url.includes('/guilds/')) {
        getCalls += 1;
        return botManager.desiredCommandPayloads(botId).slice(0, 90);
      }
      return {};
    },
    put: async (url) => {
      if (url.endsWith('/commands') && !url.includes('/guilds/')) globalPutCalls += 1;
      return [];
    },
  };
  botManager.clients.set(botId, {
    client: {
      isReady: () => true,
      user: { id: '123456789012345678', username: 'ShieldBot' },
      rest: mockRest,
      guilds: { cache: new Map() },
    },
  });
  const wanted = botManager.desiredCommandPayloads(botId).slice(0, 90).map((p) => ({ ...p, dm_permission: false }));
  const hash = require('node:crypto').createHash('sha1').update(JSON.stringify(wanted)).digest('hex');
  store.settings.set(`global_cmds_${botId}`, hash);
  await botManager.syncGlobalCommands(botId); // vérification complète -> met global_cmds_verified_at_<id>
  assert.strictEqual(getCalls, 1);
  assert.strictEqual(globalPutCalls, 0);
  await botManager.syncGlobalCommands(botId, { startup: true }); // warm-start < 10 min -> 0 appel REST !
  assert.strictEqual(getCalls, 1, 'Le redémarrage rapproché ne doit pas re-taper GET /commands');
  botManager.clients.delete(botId);

  // 6) Vérifications statiques d'intégration
  const bmSrc = fs.readFileSync(path.join(__dirname, '..', 'server', 'discord', 'botManager.js'), 'utf8');
  const idxSrc = fs.readFileSync(path.join(__dirname, '..', 'server', 'index.js'), 'utf8');
  const qSrc = fs.readFileSync(path.join(__dirname, '..', 'server', 'queue.js'), 'utf8');
  const rtSrc = fs.readFileSync(path.join(__dirname, '..', 'server', 'routes.js'), 'utf8');
  const snSrc = fs.readFileSync(path.join(__dirname, '..', 'server', 'sentinelle.js'), 'utf8');

  assert(bmSrc.includes("client.rest.on('rateLimited'"), 'botManager doit écouter client.rest rateLimited');
  assert(bmSrc.includes('optionalOnRateLimit: true'), 'botManager doit marquer les tâches non critiques en délestage');
  assert(bmSrc.includes('getAnti429State'), 'botManager doit exposer getAnti429State');
  assert(idxSrc.includes('computeDeployDelayMs'), 'server/index.js doit utiliser computeDeployDelayMs');
  assert(idxSrc.includes('isRestBlocked()'), 'server/index.js doit couper les balayages pendant un cooldown 429');
  assert(idxSrc.includes('repair-global:'), 'La boucle de réparation 10 min doit passer par runSequentialQueue');
  assert(qSrc.includes('getRestWaitMs()'), 'server/queue.js doit respecter le bouclier REST global');
  assert(rtSrc.includes('anti429'), '/api/health/bot doit exposer anti429');
  assert(snSrc.includes('getAnti429State'), 'sentinelle.js doit lire getAnti429State');

  console.log('✅ v406t : bouclier anti-429 persistant, délestage et anti-chevauchement Render vérifiés');
})();
