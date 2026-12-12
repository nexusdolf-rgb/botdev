// ============================================================
// 🛡️ v406i — SONDE RÉSEAU (passerelle Discord)
//
// Incident du 12 décembre : le bot est resté hors ligne 20 minutes. La santé
// disait seulement « en ligne : 0 » ; impossible de distinguer
//   · « Discord refuse la connexion » (blocage, refroidissement) ;
//   · « Discord est injoignable depuis cet hébergeur » (réseau sortant) ;
//   · « le code de connexion est cassé ».
//
// Cette sonde interroge l'API Discord et la passerelle DIRECTEMENT, sans
// passer par le bot, et publie le résultat. Un simple GET sur
// /api/health/bot dit désormais si l'hébergeur arrive à parler à Discord.
// Résultat mis en cache 30 s : la route reste instantanée, même sollicitée.
// ============================================================

const CACHE_MS = 30000;
const TIMEOUT_MS = 6000;
const CIBLES = [
  { cle: 'api', url: 'https://discord.com/api/v10/gateway', libelle: 'API Discord (REST)' },
  { cle: 'passerelle', url: 'https://gateway.discord.gg/?v=10&encoding=json', libelle: 'Passerelle Discord (WebSocket)' },
];

let cache = { at: 0, valeur: null };
let enCours = null;

async function sonderCible(cible, fetchImpl) {
  const debut = Date.now();
  const ctrl = new AbortController();
  const minuteur = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(cible.url, { signal: ctrl.signal, headers: { 'User-Agent': 'Hoxera/1.0 (sonde)' } });
    const ms = Date.now() - debut;
    // La passerelle répond 400/426 à une requête HTTP simple : c'est NORMAL
    // et cela prouve qu'elle est joignable. Seule une absence de réponse ou
    // une erreur réseau compte comme panne.
    // 429 = « trop de requêtes » : le réseau fonctionne, mais Discord refuse
    // de servir CETTE adresse IP (fréquent sur les hébergeurs à IP partagée).
    // C'est le cas réel constaté le 12 décembre : la connexion du bot
    // n'aboutissait jamais parce que Discord limitait l'IP de Render.
    const limiteDebit = res.status === 429;
    const joignable = (res.status < 500 || res.status === 429) && !limiteDebit;
    const retryAfter = res.headers && typeof res.headers.get === 'function'
      ? (res.headers.get('retry-after') || res.headers.get('x-ratelimit-reset-after') || '')
      : '';
    return {
      cle: cible.cle,
      libelle: cible.libelle,
      joignable: joignable || limiteDebit,
      limiteDebit,
      http: res.status,
      retryAfter: retryAfter ? String(retryAfter).slice(0, 12) : '',
      ms,
      erreur: limiteDebit ? 'HTTP 429 — adresse IP temporairement limitée par Discord'
        : (joignable ? '' : `HTTP ${res.status}`),
    };
  } catch (e) {
    return {
      cle: cible.cle,
      libelle: cible.libelle,
      joignable: false,
      http: null,
      ms: Date.now() - debut,
      erreur: (e && e.name === 'AbortError') ? `aucune réponse en ${TIMEOUT_MS} ms` : String((e && e.message) || e).slice(0, 120),
    };
  } finally {
    clearTimeout(minuteur);
  }
}

// Sonde les deux cibles en parallèle. `fetchImpl` et `maintenant` existent
// pour les tests : aucune horloge ni réseau réel n'est requis.
async function mesurer(options = {}) {
  const fetchImpl = options.fetch || globalThis.fetch;
  const maintenant = Number.isFinite(options.maintenant) ? options.maintenant : Date.now();
  const resultats = await Promise.all(CIBLES.map((c) => sonderCible(c, fetchImpl)));
  const passerelle = resultats.find((r) => r.cle === 'passerelle');
  const api = resultats.find((r) => r.cle === 'api');
  let etat = 'ok';
  const limite = api.limiteDebit || passerelle.limiteDebit;
  if (!api.joignable && !passerelle.joignable) etat = 'discord-injoignable';
  else if (!passerelle.joignable) etat = 'passerelle-injoignable';
  else if (!api.joignable) etat = 'api-injoignable';
  else if (limite) etat = 'discord-limite-de-debit';
  return { at: maintenant, etat, cibles: resultats };
}

// Version publique : cache 30 s, une seule sonde à la fois.
async function etatReseau(options = {}) {
  const maintenant = Number.isFinite(options.maintenant) ? options.maintenant : Date.now();
  const force = options.force === true;
  if (!force && cache.valeur && maintenant - cache.at < CACHE_MS) return cache.valeur;
  if (!force && enCours) return enCours;
  enCours = mesurer(options)
    .then((valeur) => {
      cache = { at: valeur.at, valeur };
      return valeur;
    })
    .catch(() => ({ at: maintenant, etat: 'inconnu', cibles: [] }))
    .finally(() => { enCours = null; });
  return enCours;
}

function reinitialiser() {
  cache = { at: 0, valeur: null };
  enCours = null;
}

module.exports = { etatReseau, mesurer, reinitialiser, CACHE_MS, TIMEOUT_MS, CIBLES };
