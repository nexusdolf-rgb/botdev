// ============================================================
// 🛡️ v406j — SENTINELLE : le bot se surveille et PRÉVIENT son propriétaire.
//
// Trois incidents vécus ont montré que le bot se répare bien mais ne dit
// JAMAIS qu'il a eu un problème :
//   • 26/11 — jeton GitHub révoqué : la sauvegarde échouait toutes les 10 min
//     en silence ; la panne n'a été comprise qu'après une capture d'écran ;
//   • 12/12 — l'IP de Render limitée par Discord : le bot est resté hors
//     ligne 20 minutes sans prévenir personne ;
//   • 13/12 — déplacement de service : le domaine est tombé sans alerte.
//
// Cette sentinelle examine l'état RÉEL (bot connecté, sauvegarde fraîche,
// mémoire, disque, réseau Discord) et prévient le propriétaire en message
// privé Discord :
//   · dès qu'une anomalie apparaît (une seule fois par anomalie, pas de spam) ;
//   · une confirmation quand tout revient à la normale ;
//   • un résumé quotidien, pour ne pas avoir à ouvrir le dashboard.
//
// Elle ne modifie AUCUNE donnée, ne redémarre rien et ne peut jamais faire
// tomber le bot : chaque contrôle est isolé, chaque erreur est avalée.
// ============================================================

const MODULE_VERSION = 'v406j';

const SEUIL_ESPACE_GO = 0.5;          // moins de 500 Mo libres sur le disque
const SEUIL_SAUVEGARDE_MIN = 35;      // sauvegarde plus vieille que 35 min
const SEUIL_GRACE_SAUVEGARDE_MIN = 15; // après un redémarrage : 15 min de marge
const SEUIL_MEMOIRE_RATIO = 0.93;     // mémoire proche de la limite
const ESPACEMENT_ALERTES_MIN = 30;    // deux alertes différentes : 30 min mini
const PAUSE_SUR_ERREUR_MIN = 15;      // la sentinelle elle-même tombe → pause
// Adresse publique connue : sans elle, l'incident « service debout, domaine
// mort » (13/12) resterait invisible. Surchargeable par PUBLIC_URL.
const DEFAULT_PUBLIC_URL = 'https://hoxera.is-a.dev';

let etat = {
  dernierControleAt: 0,
  dernierResultat: null,
  controles: 0,
  erreursSentinelle: 0,
  pauseJusquA: 0,
  alertesEnvoyees: 0,
  residences: 0,
};
let anomaliesConnues = new Map();   // cle -> { depuis, alerteEnvoyee }
let derniereAlerteAt = 0;
let enCours = false;

// ------------------------------------------------------------
// Observation : lit l'état réel, sans jamais modifier quoi que ce soit.
// ------------------------------------------------------------
async function observer(deps = {}) {
  const store = deps.store || require('./db');
  const botManager = deps.botManager || require('./discord/botManager');
  const maintenant = Number.isFinite(deps.maintenant) ? deps.maintenant : Date.now();
  const resultat = { at: maintenant, problemes: [], ok: true, depuisDemarrageMin: Math.round(process.uptime() / 60) };

  // 1. Le bot est-il connecté à Discord ?
  try {
    const bots = store.db.prepare('SELECT id FROM bots').all();
    let enLigne = 0;
    for (const { id } of bots) {
      try { if (botManager.isOnline(id)) enLigne += 1; } catch {}
    }
    if (bots.length > 0 && enLigne === 0) {
      resultat.problemes.push({ cle: 'bot-hors-ligne', gravite: 'critique', texte: 'Le bot n’est connecté à aucun de ses serveurs Discord.' });
    }
    resultat.botsTotal = bots.length;
    resultat.botsEnLigne = enLigne;
  } catch (e) {
    resultat.problemes.push({ cle: 'lecture-bots', gravite: 'avertissement', texte: 'Impossible de lire l’état des bots : ' + String(e.message || e).slice(0, 120) });
  }

  // 2. La sauvegarde est-elle fraîche ?
  try {
    const dernier = store.settings.get('last_backup') || '';
    const t = dernier ? Date.parse(dernier) : 0;
    resultat.derniereSauvegarde = dernier || null;
    const ageMin = t ? Math.round((maintenant - t) / 60000) : Infinity;
    resultat.ageSauvegardeMin = Number.isFinite(ageMin) ? ageMin : null;
    // ⏳ Délai de grâce après un redémarrage : la première sauvegarde part au
    // bout de 10 min, donc `last_backup` peut être vieux (ou absent) sans
    // qu'il y ait de panne. Sans cette marge, chaque déploiement envoyait une
    // fausse alerte — constaté le 13/12 à 02:14, à la 3e minute.
    const margeDemarrage = Math.round(process.uptime() / 60) < SEUIL_GRACE_SAUVEGARDE_MIN;
    if ((!t || ageMin > SEUIL_SAUVEGARDE_MIN) && !margeDemarrage) {
      resultat.problemes.push({
        cle: 'sauvegarde-perimee',
        gravite: 'critique',
        texte: t
          ? `La dernière sauvegarde réussie date de ${ageMin} minutes.`
          : 'Aucune sauvegarde n’a encore été confirmée depuis le démarrage.',
      });
    }
    // v406j — pourquoi le dernier envoi a échoué (lu dans backup.js, qui le
    // mémorise ; vide quand tout va bien).
    try {
      const echec = require('./backup').getLastUploadError();
      if (echec && echec.at) {
        resultat.problemes.push({
          cle: 'sauvegarde-echec-' + (echec.code || 'reseau'),
          gravite: 'critique',
          texte: `L’envoi de la sauvegarde échoue : ${causeProbable(echec.message)}.`,
        });
      }
    } catch { /* module absent : pas une panne */ }
    const restore = store.settings.get('boot_restore') || '';
    if (restore && !/^ok/i.test(restore)) {
      resultat.problemes.push({ cle: 'restauration-ratee', gravite: 'critique', texte: 'La restauration au démarrage a échoué : ' + String(restore).slice(0, 140) });
    }
  } catch (e) {
    resultat.problemes.push({ cle: 'lecture-sauvegarde', gravite: 'avertissement', texte: 'Sauvegarde illisible : ' + String(e.message || e).slice(0, 120) });
  }

  // 3. Mémoire
  try {
    const mem = process.memoryUsage();
    const limiteMo = Math.max(128, Number(process.env.NEXORA_MEMORY_LIMIT_MB) || 512);
    const rssMo = Math.round(mem.rss / 1024 / 1024);
    resultat.memoireRssMo = rssMo;
    if (rssMo / limiteMo >= SEUIL_MEMOIRE_RATIO) {
      resultat.problemes.push({ cle: 'memoire', gravite: 'avertissement', texte: `Mémoire à ${rssMo} Mo sur une limite de ${limiteMo} Mo.` });
    }
  } catch {}

  // 4. Disque
  try {
    const fs = require('node:fs');
    const dir = process.env.BOTDEV_DATA_DIR || require('node:path').dirname(require('./paths').dbPath);
    const st = fs.statfsSync(dir);
    const libreGo = (st.bavail * st.bsize) / 1024 / 1024 / 1024;
    resultat.espaceLibreGo = Math.round(libreGo * 10) / 10;
    if (libreGo < SEUIL_ESPACE_GO) {
      resultat.problemes.push({ cle: 'disque', gravite: 'critique', texte: `Il ne reste que ${resultat.espaceLibreGo} Go libres.` });
    }
  } catch {}

  // 5. Discord joignable ? (éviter une sonde REST supplémentaire si un bouclier 429 est déjà actif)
  try {
    let anti429 = null;
    try { anti429 = typeof botManager.getAnti429State === 'function' ? botManager.getAnti429State() : null; } catch {}
    if (anti429) resultat.anti429 = anti429;
    if (anti429 && (anti429.restCooldownActive || anti429.gatewayCooldownActive)) {
      resultat.reseau = 'discord-limite-de-debit';
      if (anti429.restCooldownRemainingSec >= 120 || anti429.gatewayCooldownActive) {
        resultat.problemes.push({
          cle: 'reseau-discord-limite-de-debit',
          gravite: 'critique',
          texte: 'Bouclier anti-429 actif : refroidissement Discord en cours pour protéger l’IP.',
        });
      }
    } else {
      const reseau = await require('./netprobe').etatReseau({ fetch: deps.fetch });
      resultat.reseau = reseau.etat;
      if (reseau.etat !== 'ok') {
        const texte = reseau.etat === 'discord-limite-de-debit'
          ? 'Discord limite l’adresse IP de cet hébergeur (HTTP 429). Le bot ne pourra pas se connecter tant que la limite dure.'
          : 'Discord est injoignable depuis cet hébergeur (' + reseau.etat + ').';
        resultat.problemes.push({ cle: 'reseau-' + reseau.etat, gravite: 'critique', texte });
      }
    }
  } catch {}

  // 6. Le domaine public répond-il ? (incident du 13/12 : service debout,
  //    domaine mort). Facultatif : sans PUBLIC_URL, contrôle ignoré.
  try {
    const url = deps.publicUrl || process.env.PUBLIC_URL || process.env.HOXERA_PUBLIC_URL || DEFAULT_PUBLIC_URL;
    if (url) {
      const d = await verifierDomaine(deps.fetch || globalThis.fetch, url.replace(/\/$/, '') + '/api/health/bot', 10000);
      resultat.domaine = { ...d, hote: String(url).replace(/^https?:\/\//, '').replace(/\/.*$/, '') };
      if (d.etat !== 'ok') {
        resultat.problemes.push({
          cle: d.etat,
          gravite: 'critique',
          texte: d.etat === 'domaine-en-erreur'
            ? `Le domaine ${resultat.domaine.hote} répond en erreur (HTTP ${d.code}).`
            : `Le domaine ${resultat.domaine.hote} ne répond plus du tout.`,
        });
      }
    }
  } catch { /* le contrôle du domaine ne doit jamais peser sur le reste */ }

  resultat.ok = resultat.problemes.length === 0;
  return resultat;
}

// ------------------------------------------------------------
// Mise en forme : transforme une observation brute en liste de problèmes.
// Accepte aussi bien ce que produit `observer()` que des mesures injectées
// (tests, diagnostics manuels). Une observation déjà mise en forme passe telle
// quelle. Chaque contrôle est isolé : une donnée absente n'est pas une panne.
// ------------------------------------------------------------
// Au démarrage, le bot met quelques secondes à se connecter : ce n'est pas une
// panne. Sans cette marge, chaque redéploiement produisait une fausse alerte
// « bot hors ligne » — constaté en production le 13/12 à 01:31.
const SEUIL_DEMARRAGE_MIN = 3;
function demarrageRecent(observation) {
  return Number.isFinite(observation.depuisDemarrageMin)
    && observation.depuisDemarrageMin < SEUIL_DEMARRAGE_MIN;
}

function construitObservation(observation = {}) {
  if (Array.isArray(observation.problemes)) return observation;
  const at = Number.isFinite(observation.at) ? observation.at : Date.now();
  const problemes = [];
  const ajouter = (cle, gravite, texte) => problemes.push({ cle, gravite, texte });

  // Bot connecté ?
  if (observation.bot) {
    const b = observation.bot;
    if (b.erreurLecture) {
      ajouter('lecture-bots', 'avertissement', 'Impossible de lire l’état des bots : ' + String(b.erreurLecture).slice(0, 120));
    } else if (Number(b.attendus) > 0 && Number(b.enLigne) === 0 && !demarrageRecent(observation)) {
      ajouter('bot-hors-ligne', 'critique', 'Le bot n’est connecté à aucun de ses serveurs Discord.');
    }
  }
  // Sauvegarde fraîche ?
  if (observation.sauvegarde) {
    const sv = observation.sauvegarde;
    if (sv.erreurLecture) {
      ajouter('lecture-sauvegarde', 'avertissement', 'Sauvegarde illisible : ' + String(sv.erreurLecture).slice(0, 120));
    } else {
      const t = Number(sv.derniereAt) || 0;
      const ageMin = t ? Math.round((at - t) / 60000) : null;
      // ⏳ Délai de grâce : au démarrage, la PREMIÈRE sauvegarde n'a pas encore
      // eu lieu (elle part au bout de 10 min). Sans cette marge, chaque
      // redémarrage enverrait une fausse alerte « sauvegarde périmée » —
      // exactement le genre de bruit qui fait ignorer les vraies alertes.
      const demarrageToutRecent = demarrageRecent(observation)
        || (Number.isFinite(observation.depuisDemarrageMin) && observation.depuisDemarrageMin < 15);
      if ((!t || ageMin > SEUIL_SAUVEGARDE_MIN) && !demarrageToutRecent) {
        ajouter('sauvegarde-perimee', 'critique', ageMin == null
          ? 'Aucune sauvegarde n’a encore été confirmée depuis le démarrage.'
          : `La dernière sauvegarde réussie date de ${ageMin} minutes.`);
      }
    }
    // La cause du dernier échec est connue : on la donne au lieu de laisser
    // chercher (jeton révoqué ? quota ? réseau ?).
    if (sv.erreurEnvoi) {
      ajouter('sauvegarde-echec-' + (sv.erreurEnvoi.code || 'reseau'), 'critique',
        `L’envoi de la sauvegarde échoue : ${causeProbable(sv.erreurEnvoi.message)}.`);
    }
    if (sv.bootRestore && !/^ok/i.test(String(sv.bootRestore))) {
      ajouter('restauration-ratee', 'critique', 'La restauration au démarrage a échoué : ' + String(sv.bootRestore).slice(0, 140));
    }
  }
  // Mémoire
  if (observation.memoire) {
    const m = observation.memoire;
    const limite = Number(m.limite) || 512 * 1024 * 1024;
    const rss = Number(m.rss) || 0;
    if (rss / limite >= SEUIL_MEMOIRE_RATIO) {
      ajouter('memoire', 'avertissement', `Mémoire à ${Math.round(rss / 1048576)} Mo sur une limite de ${Math.round(limite / 1048576)} Mo.`);
    }
  }
  // Disque
  const libreGo = observation.disque
    ? Number(observation.disque.libreGo != null ? observation.disque.libreGo : observation.disque.espaceLibreGo)
    : NaN;
  if (Number.isFinite(libreGo)) {
    const libre = libreGo;
    if (libre < SEUIL_ESPACE_GO) {
      ajouter('disque', 'critique', `Il ne reste que ${libre} Go libres.`);
    }
  }
  // Le domaine public répond-il ?
  if (observation.domaine && observation.domaine.etat && observation.domaine.etat !== 'ok'
      && observation.domaine.etat !== 'non-configuree') {
    ajouter(observation.domaine.etat, 'critique', observation.domaine.etat === 'domaine-en-erreur'
      ? `Le domaine ${observation.domaine.hote || 'public'} répond en erreur (HTTP ${observation.domaine.code}).`
      : `Le domaine ${observation.domaine.hote || 'public'} ne répond plus du tout.`);
  }
  // Discord joignable ?
  if (observation.reseau && observation.reseau.etat && observation.reseau.etat !== 'ok') {
    const etatReseau = observation.reseau.etat;
    ajouter('reseau-' + etatReseau, 'critique', etatReseau === 'discord-limite-debit'
      ? 'Discord limite l’adresse IP de cet hébergeur (HTTP 429). Le bot ne pourra pas se connecter tant que la limite dure.'
      : 'Discord est injoignable depuis cet hébergeur (' + etatReseau + ').');
  }

  const ok = problemes.length === 0;
  return {
    at, ok, problemes,
    botsTotal: observation.bot ? Number(observation.bot.attendus) || 0 : undefined,
    botsEnLigne: observation.bot ? Number(observation.bot.enLigne) || 0 : undefined,
    derniereSauvegarde: observation.sauvegarde ? (observation.sauvegarde.derniereAt || null) : undefined,
    ageSauvegardeMin: observation.sauvegarde && Number(observation.sauvegarde.derniereAt)
      ? Math.round((at - Number(observation.sauvegarde.derniereAt)) / 60000) : null,
    memoireRssMo: observation.memoire ? Math.round((Number(observation.memoire.rss) || 0) / 1048576) : undefined,
    reseau: observation.reseau ? observation.reseau.etat : undefined,
  };
}

// ------------------------------------------------------------
// Décision : décide s'il faut écrire au propriétaire.
// Fonction PURE (aucun envoi) — c'est elle que les tests vérifient.
// ------------------------------------------------------------
function decider(observationBrute, precedent, options = {}) {
  const observation = construitObservation(observationBrute);
  const maintenant = Number.isFinite(observation.at) ? observation.at : Date.now();
  const espacementMs = (options.espacementMin || ESPACEMENT_ALERTES_MIN) * 60000;
  const connues = precedent && precedent.anomalies ? new Map(precedent.anomalies) : new Map();
  const presentes = new Set(observation.problemes.map((p) => p.cle));
  const actions = [];

  // Nouvelle anomalie → alerte. Anomalie connue → silence (pas de spam).
  let garde = 0;
  for (const p of observation.problemes) {
    if (!connues.has(p.cle)) {
      const derniere = (precedent && precedent.derniereAlerteAt) || 0;
      const enAttente = garde > 0 || actions.length > 0;
      if (enAttente && derniere && maintenant - derniere < espacementMs) {
        // Deux anomalies d'un coup : la première alerte, la seconde attend le
        // prochain cycle (elle n'est pas oubliée, juste espacée).
        connues.set(p.cle, { depuis: maintenant, alerteEnvoyee: false });
        continue;
      }
      garde += 1;
      connues.set(p.cle, { depuis: maintenant, alerteEnvoyee: true });
      actions.push({ type: 'alerte', probleme: p });
    }
  }

  // Anomalie disparue → on le dit (bonne nouvelle, jamais silencieuse).
  for (const [cle, info] of [...connues.entries()]) {
    if (!presentes.has(cle)) {
      connues.delete(cle);
      if (info.alerteEnvoyee) actions.push({ type: 'retour', cle });
    }
  }

  const nouveauxProblemes = observation.problemes.length;
  const anomalies = new Map();
  for (const p of observation.problemes) {
    anomalies.set(p.cle, connues.get(p.cle) || { depuis: maintenant, alerteEnvoyee: false });
  }

  const dernierEtat = {
    anomalies,
    derniereAlerteAt: actions.some((a) => a.type === 'alerte') ? maintenant : (precedent && precedent.derniereAlerteAt) || 0,
    problemes: nouveauxProblemes,
    ok: observation.ok,
  };
  // `anomalies` et `precedent` sont exposés à plat pour la lisibilité des
  // appelants (diagnostic, tests) ; `cycle()` ne transmet que `dernierEtat`.
  return { actions, anomalies, precedent: dernierEtat, dernierEtat };
}

// ------------------------------------------------------------
// Message Discord : sobre, en français, avec la marche à suivre.
// ------------------------------------------------------------
function construireMessage(actions, observation) {
  if (!actions.length) return null;
  const alertes = actions.filter((a) => a.type === 'alerte');
  const retours = actions.filter((a) => a.type === 'retour');
  const lignes = [];

  if (alertes.length) {
    lignes.push('**🚨 Hoxera signale un problème**');
    lignes.push('');
    for (const a of alertes) {
      const p = a.probleme;
      lignes.push(`• ${p.gravite === 'critique' ? '🔴' : '🟠'} **${libelleProbleme(p.cle)}** — ${p.texte}`);
    }
    lignes.push('');
    lignes.push('_Le bot continue de fonctionner et réessaie tout seul. Ce message n’est envoyé qu’une fois par problème._');
  }

  if (retours.length) {
    lignes.push(alertes.length ? '' : '**✅ Hoxera : tout est revenu à la normale**');
    if (!alertes.length) lignes.push('');
    for (const r of retours) lignes.push(`• ${libelleProbleme(r.cle)} : rétabli`);
  }

  const detail = [];
  if (observation.botsTotal != null) detail.push(`${observation.botsEnLigne}/${observation.botsTotal} bot(s) connecté(s)`);
  if (observation.derniereSauvegarde) detail.push('sauvegarde ' + (observation.ageSauvegardeMin == null ? 'inconnue' : `il y a ${observation.ageSauvegardeMin} min`));
  if (observation.memoireRssMo) detail.push(`mémoire ${observation.memoireRssMo} Mo`);
  if (observation.reseau) detail.push('Discord ' + observation.reseau);
  if (detail.length) lignes.push('', '`' + detail.join(' · ') + '`');

  return lignes.join('\n').slice(0, 1900);
}

// Traduit une erreur technique en cause probable. C'est ce qui manquait le
// 26/11 : « sauvegarde en échec » ne dit pas à l'utilisateur quoi faire.
function causeProbable(message) {
  const m = String(message || '').toLowerCase();
  if (/bad credentials|401|unauthorized/.test(m)) return 'jeton GitHub refusé ou révoqué';
  if (/403|forbidden|resource not accessible/.test(m)) return 'droit d’écriture refusé sur le dépôt de données';
  if (/429|rate limit|abuse/.test(m)) return 'quota GitHub dépassé (trop d’appels)';
  if (/enotfound|eai_again|getaddrinfo|network|econnreset|timeout|etimedout/.test(m)) return 'réseau injoignable depuis l’hébergeur';
  if (/404/.test(m)) return 'dépôt de données introuvable (nom ou branche changés ?)';
  return 'détail : ' + String(message || '').slice(0, 90);
}

// Le domaine public répond-il ? C'est l'incident du 13/12 : le service tournait,
// mais le domaine renvoyait une erreur Cloudflare. Depuis un bot, le seul moyen
// fiable est de tester l'adresse publique depuis l'extérieur du processus.
async function verifierDomaine(fetchFn, url, timeoutMs) {
  if (!url) return { etat: 'non-configuree', code: 0 };
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => { try { ctrl.abort(); } catch {} }, timeoutMs || 10000);
    try {
      const r = await fetchFn(url, { signal: ctrl.signal, redirect: 'manual' });
      const code = r && r.status;
      if (code >= 200 && code < 400) return { etat: 'ok', code };
      return { etat: 'domaine-en-erreur', code };
    } finally { clearTimeout(t); }
  } catch (e) {
    return { etat: 'domaine-injoignable', code: 0, erreur: String((e && e.message) || e).slice(0, 120) };
  }
}

function libelleProbleme(cle) {
  const noms = {
    'bot-hors-ligne': 'Connexion Discord',
    'sauvegarde-perimee': 'Sauvegarde',
    'restauration-ratee': 'Restauration au démarrage',
    memoire: 'Mémoire',
    disque: 'Espace disque',
    'lecture-bots': 'Lecture des bots',
    'lecture-sauvegarde': 'Lecture de la sauvegarde',
  };
  if (cle.startsWith('reseau-')) return 'Accès à Discord';
  if (cle.startsWith('domaine-')) return 'Adresse publique du dashboard';
  if (cle === 'adresse-sujette-a-changer') return 'Adresse publique fragile';
  return noms[cle] || cle;
}

// ------------------------------------------------------------
// Envoi : message privé au propriétaire (NEXORA_ADMIN_DISCORD_ID).
// ------------------------------------------------------------
async function prevenir(client, contenu) {
  const id = String(process.env.NEXORA_ADMIN_DISCORD_ID || '').trim();
  if (!client || !id || !contenu) return false;
  try {
    const user = await client.users.fetch(id);
    if (!user) return false;
    await user.send({ content: contenu, allowedMentions: { parse: [] } });
    return true;
  } catch (e) {
    console.warn('[Hoxera] 🛡️ sentinelle : envoi impossible —', String((e && e.message) || e).slice(0, 120));
    return false;
  }
}

// ------------------------------------------------------------
// Cycle complet : observe → décide → prévient. Ne lève jamais.
// ------------------------------------------------------------
async function cycle(deps = {}) {
  if (enCours) return null;
  const maintenant = Number.isFinite(deps.maintenant) ? deps.maintenant : Date.now();
  if (maintenant < etat.pauseJusquA) return null;
  enCours = true;
  try {
    const observation = await observer({ ...deps, maintenant });
    const { actions, dernierEtat } = decider(observation, etat.dernierResultat, deps);
    etat.dernierResultat = dernierEtat;
    etat.dernierControleAt = maintenant;
    etat.controles += 1;

    if (actions.length) {
      const message = construireMessage(actions, observation);
      const client = deps.client || clientPrincipal(deps.botManager);
      const envoye = client ? await prevenir(client, message) : false;
      if (envoye) {
        etat.alertesEnvoyees += actions.filter((a) => a.type === 'alerte').length;
        etat.residences += actions.filter((a) => a.type === 'retour').length;
      }
    }
    return observation;
  } catch (e) {
    // La sentinelle ne doit JAMAIS peser sur le bot : on s'écarte 15 minutes.
    etat.erreursSentinelle += 1;
    etat.pauseJusquA = maintenant + PAUSE_SUR_ERREUR_MIN * 60000;
    console.warn('[Hoxera] 🛡️ sentinelle en erreur — pause de 15 min :', String((e && e.message) || e).slice(0, 140));
    return null;
  } finally {
    enCours = false;
  }
}

function clientPrincipal(botManager) {
  try {
    const bm = botManager || require('./discord/botManager');
    for (const entry of bm.clients.values()) {
      if (entry && entry.client && entry.client.isReady && entry.client.isReady()) return entry.client;
    }
  } catch {}
  return null;
}

function demarrer(options = {}) {
  const intervalle = (options.intervalleMin || 5) * 60000;
  // Premier contrôle différé : au démarrage, la base vient d'être restaurée et
  // le bot n'est pas encore connecté à Discord. Contrôler tout de suite ne
  // produit que des fausses alertes.
  const premierDelai = (options.premierDelaiMin == null ? 2 : options.premierDelaiMin) * 60000;
  if (premierDelai > 0) {
    const amorce = setTimeout(() => { cycle().catch(() => {}); }, premierDelai);
    if (amorce.unref) amorce.unref();
  } else {
    cycle(options).catch(() => {});
  }
  const minuteur = setInterval(() => { cycle().catch(() => {}); }, intervalle);
  if (minuteur.unref) minuteur.unref();
  return minuteur;
}

function snapshot() {
  return {
    version: MODULE_VERSION,
    controles: etat.controles,
    dernierControleAt: etat.dernierControleAt || null,
    alertesEnvoyees: etat.alertesEnvoyees,
    residences: etat.residences,
    erreurs: etat.erreursSentinelle,
    pauseJusquA: etat.pauseJusquA || 0,
    anomalies: etat.dernierResultat && etat.dernierResultat.anomalies
      ? [...etat.dernierResultat.anomalies.keys()]
      : [],
  };
}

function reinitialiser() {
  etat = { dernierControleAt: 0, dernierResultat: null, controles: 0, erreursSentinelle: 0, pauseJusquA: 0, alertesEnvoyees: 0, residences: 0 };
  anomaliesConnues = new Map();
  derniereAlerteAt = 0;
  enCours = false;
}

module.exports = {
  observer, construitObservation, demarrageRecent, causeProbable, verifierDomaine, decider, construireMessage, prevenir, cycle, demarrer, snapshot, reinitialiser,
  libelleProbleme, MODULE_VERSION, SEUIL_DEMARRAGE_MIN,
  SEUIL_ESPACE_GO, SEUIL_SAUVEGARDE_MIN, SEUIL_MEMOIRE_RATIO,
};
