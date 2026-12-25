const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const startupQueue = require('../server/discord/startupQueue');
const botManager = require('../server/discord/botManager');
const store = require('../server/db');

(async () => {
  // 1) Exécution strictement séquentielle (1 tâche à la fois, jamais en rafale)
  let active = 0;
  let maxActive = 0;
  const order = [];
  const sleeps = [];
  const fakeSleep = async (ms) => { sleeps.push(ms); };

  const tasks = ['a', 'b', 'c'].map((name) => ({
    label: name,
    run: async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await Promise.resolve();
      order.push(name);
      active -= 1;
    },
  }));

  const res1 = await startupQueue.runSequentialQueue(tasks, {
    initialDelayMs: 1200,
    gapMs: 500,
    sleep: fakeSleep,
  });
  assert.strictEqual(maxActive, 1, 'Aucune exécution parallèle autorisée');
  assert.deepStrictEqual(order, ['a', 'b', 'c'], 'Ordre strict préservé');
  assert.deepStrictEqual(sleeps, [1200, 500, 500], 'Délai initial + espacement entre tâches');
  assert.strictEqual(res1.ran, 3);
  assert.strictEqual(res1.errors, 0);
  assert.strictEqual(res1.stoppedEarly, false);

  // 2) Pause automatique sur HTTP 429 + reprise propre
  const sleeps429 = [];
  const order429 = [];
  const res429 = await startupQueue.runSequentialQueue([
    {
      label: 't1',
      run: async () => {
        order429.push('t1');
        const err = new Error('Too Many Requests');
        err.status = 429;
        err.retryAfter = 9;
        throw err;
      },
    },
    { label: 't2', run: async () => { order429.push('t2'); } },
  ], {
    initialDelayMs: 100,
    gapMs: 500,
    sleep: async (ms) => { sleeps429.push(ms); },
    onTaskError: () => {},
  });
  assert.strictEqual(res429.pausedOnRateLimit, 1);
  assert.deepStrictEqual(sleeps429, [100, 9000], 'Pause de 9s respectée après un 429');
  assert.deepStrictEqual(order429, ['t1', 't2']);

  // 3) Arrêt propre si le bot se déconnecte en cours de file
  let alive = true;
  const orderStop = [];
  const resStop = await startupQueue.runSequentialQueue([
    { label: 'first', run: async () => { orderStop.push('first'); alive = false; } },
    { label: 'second', run: async () => { orderStop.push('second'); } },
  ], {
    initialDelayMs: 0,
    gapMs: 250,
    shouldContinue: () => alive,
    sleep: async () => {},
  });
  assert.deepStrictEqual(orderStop, ['first']);
  assert.strictEqual(resStop.stoppedEarly, true);

  // 4) Calcul du refroidissement HTTP 429 depuis netprobe / message d'erreur
  const now = 1_700_000_000_000;
  const cd1 = startupQueue.computeRateLimitCooldown('login failed', {
    etat: 'discord-limite-de-debit',
    cibles: [{ libelle: 'API Discord', limiteDebit: true, http: 429, retryAfter: 1800 }],
  }, now);
  assert(cd1 && cd1.waitMs === 1800 * 1000 && cd1.until === now + 1800 * 1000 && cd1.reason === 'rate-limit');

  const cdCap = startupQueue.computeRateLimitCooldown('429', {
    etat: 'discord-limite-de-debit',
    cibles: [{ limiteDebit: true, http: 429, retryAfter: 99999 }],
  }, now);
  assert.strictEqual(cdCap.waitMs, startupQueue.MAX_COOLDOWN_MS, 'Plafond 45 min respecté');

  const cdMin = startupQueue.computeRateLimitCooldown('HTTP 429 rate limit', null, now);
  assert(cdMin && cdMin.waitMs >= startupQueue.MIN_COOLDOWN_MS);

  const cdNone = startupQueue.computeRateLimitCooldown('Used disallowed intents', {
    etat: 'discord-joignable',
    cibles: [{ http: 200 }],
  }, now);
  assert.strictEqual(cdNone, null, 'Pas de refroidissement 429 sur une erreur normale');

  // 5) Validation de DISCORD_REST_PROXY
  assert.strictEqual(startupQueue.resolveRestProxy({}), '');
  assert.strictEqual(startupQueue.resolveRestProxy({ DISCORD_REST_PROXY: 'https://proxy.exemple.workers.dev/api/' }), 'https://proxy.exemple.workers.dev/api');
  assert.strictEqual(startupQueue.resolveRestProxy({ DISCORD_REST_PROXY: 'ftp://invalide' }), '');

  // 6) getGatewayCooldown exposé par botManager
  store.settings.set('gw_fail_state', JSON.stringify({ count: 1, until: Date.now() + 120000, reason: 'rate-limit' }));
  const gw = botManager.getGatewayCooldown();
  assert(gw && gw.reason === 'rate-limit');
  store.settings.set('gw_fail_state', '{}');
  assert.strictEqual(botManager.getGatewayCooldown(), null);

  // 7) Vérifications statiques d'intégration dans botManager.js et server/index.js
  const bmSrc = fs.readFileSync(path.join(__dirname, '..', 'server', 'discord', 'botManager.js'), 'utf8');
  const idxSrc = fs.readFileSync(path.join(__dirname, '..', 'server', 'index.js'), 'utf8');
  assert(bmSrc.includes('startupQueue.runSequentialQueue('), 'botManager doit utiliser la file séquentielle');
  assert(bmSrc.includes('nativeAutomod.syncGuild('), 'Auto-Mod officiel doit passer serveur par serveur dans la file');
  assert(!bmSrc.includes('nativeAutomod.syncAll('), 'nativeAutomod.syncAll ne doit plus être appelé en rafale au démarrage');
  assert(bmSrc.includes('resolveRestProxy()'), 'Support DISCORD_REST_PROXY requis');
  assert(idxSrc.includes('getGatewayCooldown'), 'Le watchdog doit respecter getGatewayCooldown');

  console.log('✅ v406l-anti429-test OK');
})();
