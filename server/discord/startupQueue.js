// ============================================================
// 🛡️ File d'attente séquentielle anti-429 & refroidissement intelligent
//
// Au démarrage ou lors d'un redéploiement, un bot connecté à N serveurs
// déclenchait auparavant des dizaines d'appels REST Discord simultanément
// (commandes, rôles, auto-mod, invitations, émojis, bio). Sur une IP
// partagée (Render), cette rafale suffit à déclencher un HTTP 429.
//
// Ce module :
//   1. exécute chaque tâche REST l'une après l'autre (jamais en parallèle)
//      avec un espacement régulier (`gapMs`) et un délai initial ;
//   2. détecte un 429 / rate-limit en vol et met la file en pause selon
//      Retry-After avant de continuer ;
//   3. s'interrompt proprement si le bot se déconnecte entre-temps ;
//   4. calcule le refroidissement exact à respecter avant tout nouvel essai
//      de connexion si Discord renvoie HTTP 429.
// ============================================================

const DEFAULT_INITIAL_DELAY_MS = 1500;
const DEFAULT_GAP_MS = 500;
const DEFAULT_RATE_PAUSE_MS = 15000;
const MIN_COOLDOWN_MS = 60000;
const MAX_COOLDOWN_MS = 45 * 60000;

function defaultSleep(ms) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    if (t && typeof t.unref === 'function') t.unref();
  });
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
  const rateLimitPauseMs = Number.isFinite(options.rateLimitPauseMs) ? Math.max(1000, options.rateLimitPauseMs) : DEFAULT_RATE_PAUSE_MS;

  const stats = { ran: 0, errors: 0, pausedOnRateLimit: 0, stoppedEarly: false };
  if (!list.length) return stats;

  if (!shouldContinue()) {
    stats.stoppedEarly = true;
    return stats;
  }
  if (initialDelayMs > 0) await sleep(initialDelayMs);

  for (let idx = 0; idx < list.length; idx += 1) {
    if (!shouldContinue()) {
      stats.stoppedEarly = true;
      break;
    }
    const item = list[idx];
    const fn = typeof item === 'function' ? item : (item && typeof item.run === 'function' ? item.run : null);
    const label = (item && item.label) || `task#${idx + 1}`;
    if (!fn) continue;

    let extraWaitMs = 0;
    try {
      await fn();
      stats.ran += 1;
    } catch (err) {
      stats.errors += 1;
      extraWaitMs = extractRateLimitWaitMs(err, rateLimitPauseMs);
      if (extraWaitMs > 0) {
        stats.pausedOnRateLimit += 1;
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
      const pause = extraWaitMs > 0 ? extraWaitMs : gapMs;
      if (pause > 0) await sleep(pause);
    }
  }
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

function resolveRestProxy(env = process.env) {
  const raw = String((env && env.DISCORD_REST_PROXY) || '').trim();
  if (!raw) return '';
  if (!/^https?:\/\/[^\s/]+/i.test(raw)) return '';
  return raw.replace(/\/+$/, '');
}

module.exports = {
  DEFAULT_INITIAL_DELAY_MS,
  DEFAULT_GAP_MS,
  DEFAULT_RATE_PAUSE_MS,
  MIN_COOLDOWN_MS,
  MAX_COOLDOWN_MS,
  extractRateLimitWaitMs,
  runSequentialQueue,
  computeRateLimitCooldown,
  resolveRestProxy,
};
