// Protections HTTP du dashboard : origine stricte, quotas et en-têtes.
const crypto = require('node:crypto');

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const buckets = new Map();
const PRODUCTION_ORIGIN = 'https://hoxera.is-a.dev';

function clientKey(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 120);
}

function rateLimit({ name = 'http', windowMs = 60000, max = 60, key = clientKey } = {}) {
  return (req, res, next) => {
    const now = Date.now();
    const id = `${name}:${String(key(req) || 'unknown').slice(0, 160)}`;
    let bucket = buckets.get(id);
    if (!bucket || now - bucket.startedAt >= windowMs) {
      bucket = { startedAt: now, count: 0 };
      buckets.set(id, bucket);
    }
    bucket.count += 1;

    // Plafond mémoire, y compris en cas de rotation rapide d'adresses IP.
    if (buckets.size > 10000) {
      for (const [k, value] of buckets) {
        if (now - value.startedAt >= windowMs) buckets.delete(k);
        if (buckets.size <= 9000) break;
      }
    }

    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.startedAt + windowMs - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques instants.' });
    }
    return next();
  };
}

function productionMode() {
  return process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
}

function configuredOrigin() {
  const raw = String(process.env.PUBLIC_ORIGIN || '').trim();
  if (!raw) return productionMode() ? PRODUCTION_ORIGIN : '';
  try {
    const parsed = new URL(raw);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password
      || parsed.pathname !== '/' || parsed.search || parsed.hash) return '';
    if (productionMode() && parsed.protocol !== 'https:') return '';
    return parsed.origin.toLowerCase();
  } catch {
    return '';
  }
}

function requestProtocol(req) {
  if (req && req.secure === true) return 'https';
  // Express calcule req.protocol en ne tenant compte que des proxys déclarés
  // comme fiables. On ne lit jamais directement X-Forwarded-Proto ici.
  const protocol = String(req && req.protocol || '').replace(/:$/, '').toLowerCase();
  if (protocol === 'http' || protocol === 'https') return protocol;
  return 'http';
}

function requestHost(req) {
  let raw = '';
  try { raw = typeof req.get === 'function' ? req.get('host') : req.headers && req.headers.host; } catch {}
  raw = String(raw || '').trim();
  if (!raw || raw.length > 255 || raw.includes(',') || /[\s/@\\]/.test(raw)) return '';
  try {
    const parsed = new URL(`http://${raw}`);
    if (!parsed.hostname || parsed.username || parsed.password || parsed.pathname !== '/') return '';
    return parsed.host.toLowerCase();
  } catch {
    return '';
  }
}

function publicOrigin(req) {
  const configured = configuredOrigin();
  if (configured) return configured;
  // En production, une PUBLIC_ORIGIN invalide fait échouer la comparaison :
  // on ne retombe pas sur un Host fourni par le client.
  if (productionMode()) return '';
  const host = requestHost(req);
  return host ? `${requestProtocol(req)}://${host}` : '';
}

function sameOrigin(req, origin) {
  if (typeof origin !== 'string' || !origin || origin.length > 2048 || origin === 'null') return false;
  try {
    const parsed = new URL(origin);
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return false;
    const expected = publicOrigin(req);
    return !!expected && parsed.origin.toLowerCase() === expected.toLowerCase();
  } catch {
    return false;
  }
}

function originGuard(req, res, next) {
  if (!MUTATING_METHODS.has(String(req.method || '').toUpperCase())) return next();
  const origin = typeof req.get === 'function' ? req.get('origin') : req.headers?.origin;
  if (!sameOrigin(req, origin)) {
    return res.status(403).json({ error: 'Origine de requête refusée.' });
  }
  // Les navigateurs modernes ajoutent cet en-tête. S'il affirme une origine
  // cross-site, on refuse même lorsque l'en-tête Origin semble correct.
  const fetchSite = String(req.headers?.['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'cross-site') return res.status(403).json({ error: 'Origine de requête refusée.' });
  return next();
}

// v398 — la politique est nommée pour être testable telle quelle : le test
// compare la chaîne envoyée au navigateur, pas une copie qui pourrait diverger.
const CSP = [
  "default-src 'self'",
  // Aucun script en ligne, aucune origine tierce : tout le code part de
  // fichiers servis par le site, ce qui neutralise l'effet d'un champ mal
  // échappé (seconde barrière derrière App.assainir, v397).
  "script-src 'self'",
  // Les styles en ligne restent tolérés : les écrans du dashboard posent des
  // centaines d'attributs style=. Un style ne peut pas exécuter de code.
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  // Les avatars passent déjà par /api/img (liste blanche Discord côté
  // serveur) ; cdn.discordapp.com n'est là que pour les replis directs.
  "img-src 'self' data: https://cdn.discordapp.com",
  // v398 : plus aucun lecteur média, ni greffon, dans le dashboard.
  "media-src 'none'",
  "object-src 'none'",
  "manifest-src 'self'",
  "connect-src 'self'",
  // Personne ne peut encadrer le dashboard pour détourner un clic dans un
  // panneau qui détient des jetons de bot.
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  // Un lien http:// oublié ne fuit pas en clair vers un réseau tiers.
  'upgrade-insecure-requests',
].join('; ');

// Types de contenu passifs : rien à exécuter, tout à neutraliser.
const TYPES_PASSIFS = /^(application\/pdf|text\/plain|application\/json)/i;

function securityHeaders(req, res, next) {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  // v398 : ni paiement, ni port USB, ni suivi publicitaire (interest-cohort).
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  res.set('Content-Security-Policy', CSP);
  // N'importe quel site ne doit pas pouvoir lire nos réponses (JSON d'API,
  // avatars) depuis son propre contexte.
  res.set('Cross-Origin-Resource-Policy', 'same-origin');
  // Un fichier récupéré par un autre site ne peut pas être interprété comme
  // un document actif (miroir de lecture sur les navigateurs anciens).
  res.set('X-Permitted-Cross-Domain-Policies', 'none');
  // Les fichiers servis en pièce jointe (PDF, texte) ne doivent pas
  // s'exécuter dans notre origine. Les pages du site, elles, gardent leurs
  // scripts : le bac à sable n'est appliqué qu'aux types passifs.
  res.set('X-Frame-Options', 'SAMEORIGIN');
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  if (String(req.path || '').startsWith('/api')) res.set('Cache-Control', 'no-store');
  // v398 — un fichier passif (PDF, texte brut, JSON) ne s'exécute pas dans
  // notre origine : le bac à sable lui retire scripts et formulaires. Les
  // pages HTML du site ne sont pas concernées (elles ont besoin de scripts).
  const typeReponse = typeof res.getHeader === 'function'
    ? String(res.getHeader('Content-Type') || '')
    : '';
  if (TYPES_PASSIFS.test(typeReponse)) {
    res.set('Content-Security-Policy', "default-src 'none'; sandbox");
  }
  if (requestProtocol(req) === 'https' || publicOrigin(req).startsWith('https://') || productionMode()) {
    res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

function enforceHttps(req, res, next) {
  if (!productionMode()) return next();
  if (req.path === '/ping') return next();
  const host = requestHost(req);
  if (/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host)) return next();
  if (requestProtocol(req) === 'https') return next();
  if (MUTATING_METHODS.has(String(req.method || '').toUpperCase())) {
    return res.status(403).json({ error: 'HTTPS requis.' });
  }
  const targetOrigin = configuredOrigin() || (host ? `https://${host}` : PRODUCTION_ORIGIN);
  const targetPath = String(req.originalUrl || req.url || '/');
  return res.redirect(301, `${targetOrigin}${targetPath.startsWith('/') ? targetPath : '/'}`);
}

function isHttpsCookie(req) {
  return requestProtocol(req) === 'https' || publicOrigin(req).startsWith('https://') || productionMode();
}

function secureCookieOptions(req, maxAge) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsCookie(req),
    path: '/',
    ...(maxAge ? { maxAge } : {}),
  };
}

function clearCookieOptions(req) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttpsCookie(req),
    path: '/',
  };
}

function csrfCookieOptions(req, maxAge) {
  return {
    httpOnly: false,
    sameSite: 'lax',
    secure: isHttpsCookie(req),
    path: '/',
    ...(maxAge ? { maxAge } : {}),
  };
}

const CSRF_COOKIE = 'bd_csrf';

function ensureCsrfToken(req, res) {
  const existing = req && req.cookies ? String(req.cookies[CSRF_COOKIE] || '') : '';
  if (/^[a-f0-9]{64}$/i.test(existing)) return existing;
  const fresh = randomToken(32);
  if (res && typeof res.cookie === 'function') {
    res.cookie(CSRF_COOKIE, fresh, csrfCookieOptions(req, 30 * 86400000));
  }
  return fresh;
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  const ba = Buffer.from(a.toLowerCase(), 'utf8');
  const bb = Buffer.from(b.toLowerCase(), 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function csrfGuard(req, res, next) {
  if (!MUTATING_METHODS.has(String(req.method || '').toUpperCase())) return next();
  const hasSession = !!(req.cookies && req.cookies.botdev_session);
  const cookieToken = req.cookies ? req.cookies[CSRF_COOKIE] : '';
  if (!hasSession && !cookieToken) return next();
  const headerToken = typeof req.get === 'function' ? req.get('x-csrf-token') : req.headers?.['x-csrf-token'];
  if (!timingSafeHexEqual(String(cookieToken || ''), String(headerToken || ''))) {
    return res.status(403).json({ error: 'Jeton CSRF invalide ou manquant.' });
  }
  return next();
}

function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

function resetRateLimits() {
  buckets.clear();
}

module.exports = {
  MUTATING_METHODS,
  CSRF_COOKIE,
  productionMode,
  rateLimit,
  sameOrigin,
  publicOrigin,
  requestProtocol,
  originGuard,
  csrfGuard,
  ensureCsrfToken,
  enforceHttps,
  securityHeaders,
  secureCookieOptions,
  clearCookieOptions,
  csrfCookieOptions,
  randomToken,
  resetRateLimits,
  CSP,
};
