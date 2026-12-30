// ============================================================
// 🛡️ File d'attente séquentielle anti-429 & bouclier post-déploiement
//
// Au démarrage ou lors d'un redéploiement (Render rolling deploy), un bot
// connecté à N serveurs déclenchait des dizaines d'appels REST simultanés
// (commandes, rôles, auto-mod, invitations, émojis, bio, balayages). Sur
// une IP partagée, cette rafale suffit à déclencher un HTTP 429.
//
// Ce module fournit :
//   1. une file strictement séquentielle (`runSequentialQueue`) avec délai
//      initial, espacement (`gapMs`), jitter optionnel et délestage des tâches
//      secondaires en cas de 429 (`optionalOnRateLimit`) ;
//   2. un bouclier REST global persistant (`rest_rate_state` en base) alimenté
//      par les événements `@discordjs/rest` `rateLimited` et les erreurs 429 —
//      même un redémarrage Render immédiat respecte le refroidissement actif ;
//   3. un tampon anti-chevauchement post-déploiement (`computeDeployDelayMs`)
//      quand deux conteneurs se chevauchent pendant un redéploiement Render ;
//   4. la télémétrie exposée dans `/api/health/bot` (zéro donnée privée).
// ============================================================

const DEFAULT_INITIAL_DELAY_MS = 1500;
const DEFAULT_GAP_MS = 500;
const DEFAULT_RATE_PAUSE_MS = 15000;
const MIN_COOLDOWN_MS = 60000;
const MAX_COOLDOWN_MS = 45 * 60000;
const MIN_REST_SHIELD_MS = 2000;
const MAX_REST_SHIELD_MS = 45 * 60000;
const PERSIST_THRESHOLD_MS = 5000;
const REST_STATE_KEY = 'rest_rate_state';
const DEPLOY_OVERLAP_WINDOW_MS = 30000;
const DEPLOY_OVERLAP_DELAY_MS = 4500;

let memRestState = {
  until: 0,
  global: false,
  route: '',
  hits: 0,
  at: 0,
  lastQueueStats: null,
};

function defaultSleep(ms) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    if (t && typeof t.unref === 'function') t.unref();
  });
}

function safeReadPersistedRest(store) {
  if (!store || !store.settings || typeof store.settings.get !== 'function') return null;
  try {
    const raw = store.settings.get(REST_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function safeWritePersistedRest(store, payload) {
  if (!store || !store.settings || typeof store.settings.set !== 'function') return;
  try {
    store.settings.set(REST_STATE_KEY, JSON.stringify(payload));
  } catch {}
}

function getRestCooldownState(store = null, now = Date.now()) {
  const persisted = safeReadPersistedRest(store);
  const until = Math.max(Number(memRestState.until || 0), Number((persisted && persisted.until) || 0));
  const cappedUntil = until > now + MAX_REST_SHIELD_MS ? now + MAX_REST_SHIELD_MS : until;
  if (cappedUntil <= now) {
    return {
      active: false,
      until: 0,
      remainingMs: 0,
      global: false,
      route: memRestState.route || (persisted && persisted.route) || '',
      hits: Math.max(memRestState.hits || 0, Number((persisted && persisted.hits) || 0)),
      at: Math.max(memRestState.at || 0, Number((persisted && persisted.at) || 0)),
    };
  }
  const usePersisted = persisted && Number(persisted.until || 0) >= Number(memRestState.until || 0);
  return {
    active: true,
    until: cappedUntil,
    remainingMs: cappedUntil - now,
    global: Boolean(usePersisted ? persisted.global : memRestState.global),
    route: String((usePersisted ? persisted.route : memRestState.route) || '').slice(0, 120),
    hits: Math.max(memRestState.hits || 0, Number((persisted && persisted.hits) || 0)),
    at: Math.max(memRestState.at || 0, Number((persisted && persisted.at) || 0)),
  };
}

function getRestCooldownMs(store = null, now = Date.now()) {
  return getRestCooldownState(store, now).remainingMs;
}

function isRestRateLimited(store = null, now = Date.now()) {
  return getRestCooldownState(store, now).active;
}

function clearRestRateLimit(store = null) {
  memRestState.until = 0;
  memRestState.global = false;
  safeWritePersistedRest(store, { until: 0, global: false, route: memRestState.route || '', hits: memRestState.hits || 0, at: memRestState.at || 0 });
}

function recordRestRateLimit(info = {}, options = {}) {
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const store = options.store || null;
  const rawMs = Number(
    info.retryAfterMs
    ?? info.timeToReset
    ?? (Number.isFinite(Number(info.retryAfter)) ? Number(info.retryAfter) * 1000 : NaN)
    ?? (Number.isFinite(Number(info.retry_after)) ? Number(info.retry_after) * 1000 : NaN)
  );
  const waitMs = Math.max(
    MIN_REST_SHIELD_MS,
    Math.min(Number.isFinite(rawMs) && rawMs > 0 ? Math.round(rawMs) : DEFAULT_RATE_PAUSE_MS, MAX_REST_SHIELD_MS)
  );
  const until = Math.max(memRestState.until || 0, now + waitMs);
  const isGlobal = Boolean(info.global);
  const route = String(info.route || info.url || memRestState.route || '').slice(0, 120);

  memRestState.until = until;
  memRestState.global = memRestState.global || isGlobal;
  memRestState.route = route;
  memRestState.hits = (memRestState.hits || 0) + 1;
  memRestState.at = now;

  if (isGlobal || waitMs >= PERSIST_THRESHOLD_MS) {
    const prev = safeReadPersistedRest(store);
    const hits = Math.max(memRestState.hits, Number((prev && prev.hits) || 0) + 1);
    memRestState.hits = hits;
    safeWritePersistedRest(store, {
      until: Math.max(until, Number((prev && prev.until) || 0)),
      global: Boolean(isGlobal || (prev && prev.global)),
      route,
      hits,
      at: now,
    });
  }
  return getRestCooldownState(store, now);
}

function extractRateLimitWaitMs(err, fallbackMs = DEFAULT_RATE_PAUSE_MS) {
  if (!err) return 0;
  const status = Number(err.status || err.httpStatus || 0);
  const msg = String(err.message || err || '');
  const is429 = status === 429 || /\b429\b|rate.?limit|limite de débit|trop de requ/i.test(msg);
  if (!is429) return 0;
  const rawSec = Number(err.retryAfter ?? err.retry_after ?? (err.rawError && err.rawError.retry_after));
  const ms = Number.isFinite(rawSec) && rawSec > 0 ? Math.round(rawSec * 1000) : fallbackMs;
  return Math.max(2000, Math.min(ms, 120000));
}

async function runSequentialQueue(tasks, options = {}) {
  const list = Array.isArray(tasks) ? tasks : [];
  const sleep = typeof options.sleep === 'function' ? options.sleep : defaultSleep;
  const shouldContinue = typeof options.shouldContinue === 'function' ? options.shouldContinue : () => true;
  const initialDelayMs = Number.isFinite(options.initialDelayMs) ? Math.max(0, options.initialDelayMs) : DEFAULT_INITIAL_DELAY_MS;
  const gapMs = Number.isFinite(options.gapMs) ? Math.max(0, options.gapMs) : DEFAULT_GAP_MS;
  const jitterMs = Number.isFinite(options.jitterMs) ? Math.max(0, options.jitterMs) : 0;
  const rateLimitPauseMs = Number.isFinite(options.rateLimitPauseMs) ? Math.max(1000, options.rateLimitPauseMs) : DEFAULT_RATE_PAUSE_MS;
  const store = options.store || null;
  const nowFn = typeof options.now === 'function' ? options.now : Date.now;

  const stats = { ran: 0, skipped: 0, errors: 0, pausedOnRateLimit: 0, stoppedEarly: false };
  if (!list.length) {
    memRestState.lastQueueStats = { ...stats, at: nowFn() };
    return stats;
  }

  if (!shouldContinue()) {
    stats.stoppedEarly = true;
    memRestState.lastQueueStats = { ...stats, at: nowFn() };
    return stats;
  }
  if (initialDelayMs > 0) await sleep(initialDelayMs);

  let rateLimitSeenInQueue = false;

  for (let idx = 0; idx < list.length; idx += 1) {
    if (!shouldContinue()) {
      stats.stoppedEarly = true;
      break;
    }

    // Respecter un éventuel refroidissement REST global actif avant d'exécuter
    const activeRestMs = store ? getRestCooldownMs(store, nowFn()) : 0;
    if (activeRestMs > 0) {
      rateLimitSeenInQueue = true;
      const waitChunk = Math.min(activeRestMs, 120000);
      await sleep(waitChunk);
      if (!shouldContinue()) {
        stats.stoppedEarly = true;
        break;
      }
    }

    const item = list[idx];
    const fn = typeof item === 'function' ? item : (item && typeof item.run === 'function' ? item.run : null);
    const label = (item && item.label) || `task#${idx + 1}`;
    const optionalOnRateLimit = Boolean(item && item.optionalOnRateLimit);
    if (!fn) continue;

    if (rateLimitSeenInQueue && optionalOnRateLimit) {
      stats.skipped += 1;
      continue;
    }

    let extraWaitMs = 0;
    try {
      await fn();
      stats.ran += 1;
    } catch (err) {
      stats.errors += 1;
      extraWaitMs = extractRateLimitWaitMs(err, rateLimitPauseMs);
      if (extraWaitMs > 0) {
        rateLimitSeenInQueue = true;
        stats.pausedOnRateLimit += 1;
        recordRestRateLimit({ retryAfterMs: extraWaitMs, route: label }, { store, now: nowFn() });
        console.warn(`[BotDev] ⏳ file démarrage (${label}) : freinage ${Math.round(extraWaitMs / 1000)}s (limite Discord)`);
      } else if (typeof options.onTaskError === 'function') {
        options.onTaskError(label, err);
      }
    }

    if (idx < list.length - 1) {
      if (!shouldContinue()) {
        stats.stoppedEarly = true;
        break;
      }
      const jitter = jitterMs > 0 ? Math.floor(Math.random() * jitterMs) : 0;
      const pause = extraWaitMs > 0 ? extraWaitMs : (gapMs + jitter);
      if (pause > 0) await sleep(pause);
    }
  }
  memRestState.lastQueueStats = { ...stats, at: nowFn() };
  return stats;
}

function computeRateLimitCooldown(errMsg, reseau, now = Date.now()) {
  const apiTarget = reseau && Array.isArray(reseau.cibles)
    ? reseau.cibles.find((c) => c && (c.limiteDebit || c.http === 429))
    : null;
  const msg = String(errMsg || '');
  const has429Msg = /\b429\b|rate.?limit|limite.*ip|too many requests/i.test(msg);
  const isLimited = Boolean((reseau && reseau.etat === 'discord-limite-de-debit') || apiTarget || has429Msg);
  if (!isLimited) return null;

  let retrySec = apiTarget && apiTarget.retryAfter ? Number(apiTarget.retryAfter) : NaN;
  if (!Number.isFinite(retrySec) || retrySec <= 0) {
    const m = msg.match(/retry[-_ ]?after[:=\s]+(\d+(?:\.\d+)?)/i);
    if (m) retrySec = Number(m[1]);
  }
  if (!Number.isFinite(retrySec) || retrySec <= 0) retrySec = 120; // 2 min par défaut si en-tête absent

  const waitMs = Math.max(MIN_COOLDOWN_MS, Math.min(Math.round(retrySec * 1000), MAX_COOLDOWN_MS));
  return {
    until: now + waitMs,
    waitMs,
    retrySec,
    reason: 'rate-limit',
  };
}

// Tampon anti-chevauchement lors d'un rolling-deploy Render (ancien et nouveau
// conteneur vivent ~30 s sur la même IP sortante).
function computeDeployDelayMs(lastShutdownAt, lastBootAt, now = Date.now()) {
  const shutTs = Number(lastShutdownAt || 0);
  const bootTs = Number(lastBootAt || 0);
  const recentShut = shutTs > 0 && now >= shutTs && (now - shutTs) < DEPLOY_OVERLAP_WINDOW_MS;
  const recentBoot = bootTs > 0 && now >= bootTs && (now - bootTs) < DEPLOY_OVERLAP_WINDOW_MS;
  if (!recentShut && !recentBoot) return 0;
  return DEPLOY_OVERLAP_DELAY_MS;
}

function resolveRestProxy(env = process.env) {
  const raw = String((env && env.DISCORD_REST_PROXY) || '').trim();
  if (!raw) return '';
  if (!/^https?:\/\/[^\s/]+/i.test(raw)) return '';
  return raw.replace(/\/+$/, '');
}

function getTelemetry(store = null, now = Date.now()) {
  const rest = getRestCooldownState(store, now);
  return {
    restCooldownActive: rest.active,
    restCooldownUntil: rest.until || null,
    restCooldownRemainingSec: rest.active ? Math.ceil(rest.remainingMs / 1000) : 0,
    restCooldownGlobal: rest.global,
    rateLimitHits: rest.hits,
    lastRateLimitRoute: rest.route || '',
    lastRateLimitAt: rest.at || null,
    lastQueueStats: memRestState.lastQueueStats || null,
  };
}

function __testReset(store = null) {
  memRestState = {
    until: 0,
    global: false,
    route: '',
    hits: 0,
    at: 0,
    lastQueueStats: null,
  };
  if (store && store.settings && typeof store.settings.set === 'function') {
    try { store.settings.set(REST_STATE_KEY, ''); } catch {}
  }
}

module.exports = {
  DEFAULT_INITIAL_DELAY_MS,
  DEFAULT_GAP_MS,
  DEFAULT_RATE_PAUSE_MS,
  MIN_COOLDOWN_MS,
  MAX_COOLDOWN_MS,
  DEPLOY_OVERLAP_WINDOW_MS,
  DEPLOY_OVERLAP_DELAY_MS,
  REST_STATE_KEY,
  extractRateLimitWaitMs,
  runSequentialQueue,
  computeRateLimitCooldown,
  computeDeployDelayMs,
  resolveRestProxy,
  recordRestRateLimit,
  getRestCooldownState,
  getRestCooldownMs,
  isRestRateLimited,
  clearRestRateLimit,
  getTelemetry,
  __testReset,
};
