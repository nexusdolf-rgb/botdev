// ============================================================
// 🗄️ v406j — COFFRE-FORT DES SAUVEGARDES (archives datées, vérifiées)
//
// Le 26 novembre, la question était : « peut-on revenir à l'état d'hier ? »
// Réponse : NON. La sauvegarde écrase la même copie toutes les 10 minutes.
// Il n'existait qu'UN seul point de restauration : celui d'il y a 10 minutes.
// Une erreur découverte le lendemain (réglage effacé, salon supprimé par
// erreur) était donc irrécupérable.
//
// Ce module ajoute une vraie profondeur d'historique :
//   · une archive datée par jour, dans le dépôt privé de sauvegarde ;
//   · une empreinte SHA-256 vérifiée AVANT de restaurer quoi que ce soit ;
//   · une rotation : 7 archives (les plus récentes), jamais plus ;
//   · un retour arrière explicite, qui ne s'exécute que sur programme.
//
// Le format est celui construit par backup.js : un JSON qui référence un
// morceau gzippé. On ne réinvente rien, on réutilise ce qui a fait ses preuves.
// ============================================================

const ARCHIVE_PREFIX = 'archives/';
const ARCHIVE_MAX = 7;
const ARCHIVE_MIN_INTERVAL_H = 20;   // une archive par jour, pas plus

let dernierEtat = { at: 0, derniere: null, archivees: 0, erreur: '', deja: false, espacee: false };

function token() {
  return String(process.env.BOTDEV_GH_TOKEN || '').trim();
}

function configure() {
  return !!(token() && String(process.env.BOTDEV_DATA_REPO || '').trim());
}

// Un 404 sur le dossier des archives = « aucune archive encore », pas une panne.
function estDossierAbsent(e) {
  const statut = (e && (e.status || (e.cause && e.cause.status))) || 0;
  return statut === 404 || /not found/i.test(String((e && e.message) || e));
}

// Lit un fichier du dépôt de données (l'API GitHub renvoie le contenu en
// base64). Absent → null.
async function defautLire(nom) {
  const backup = require('./backup');
  try {
    const meta = await backup.ghJson(`/repos/${process.env.BOTDEV_DATA_REPO}/contents/${nom}`, { token: token() });
    if (!meta || typeof meta.content !== 'string') return null;
    const texte = Buffer.from(meta.content, 'base64').toString('utf8');
    return JSON.parse(texte);
  } catch (e) {
    if (estDossierAbsent(e)) return null;
    throw e;
  }
}

async function defautLister() {
  const backup = require('./backup');
  try {
    const meta = await backup.ghJson(`/repos/${process.env.BOTDEV_DATA_REPO}/contents/${ARCHIVE_PREFIX}`, { token: token() });
    return Array.isArray(meta) ? meta.map((f) => f.name) : [];
  } catch (e) {
    // 404 = le dossier n'existe pas encore (première archive). Ce n'est pas une
    // panne : c'est le cas normal du tout premier jour. Constaté en production
    // le 13/12 : « GitHub : Not Found » alors que tout était en ordre.
    if (estDossierAbsent(e)) return [];
    throw e;
  }
}

// Nom d'archive stable et trié : archives/2026-12-13.json
function nomArchive(date) {
  return ARCHIVE_PREFIX + new Date(date).toISOString().slice(0, 10) + '.json';
}

// GitHub renvoie les noms SANS le dossier (« 2026-12-13.json »), alors que nos
// chemins d'écriture le contiennent (« archives/2026-12-13.json ») : on accepte
// les deux formes, sinon une archive existante n'est jamais reconnue.
function estArchive(nom) {
  if (typeof nom !== 'string' || !nom.endsWith('.json')) return false;
  const court = nom.startsWith(ARCHIVE_PREFIX) ? nom.slice(ARCHIVE_PREFIX.length) : nom;
  return /^\d{4}-\d{2}-\d{2}\.json$/.test(court);
}

// ------------------------------------------------------------
// Liste les archives, de la plus récente à la plus ancienne.
// `lister` et `lireFichier` sont injectables : les tests n'ont pas besoin
// de GitHub.
// ------------------------------------------------------------
async function listerArchives(options = {}) {
  const lire = options.lireFichier || (async (nom) => {
    const backup = require('./backup');
    const apiPath = `/repos/${process.env.BOTDEV_DATA_REPO}/contents/${nom}`;
    const meta = await backup.ghJson(apiPath, { token: token() });
    if (!meta || !meta.content) return null;
    return JSON.parse(Buffer.from(meta.content, 'base64').toString('utf8'));
  });
  const lister = options.lister || defautLister;
  const noms = (await lister()).filter(estArchive).sort().reverse();
  const archives = [];
  for (const nom of noms) {
    try {
      const meta = await lire(nom.startsWith(ARCHIVE_PREFIX) ? nom : ARCHIVE_PREFIX + nom);
      if (!meta) continue;
      archives.push({
        nom,
        ts: meta.ts || null,
        dbSize: meta.dbSize || 0,
        bots: meta.bots || 0,
        guilds: meta.guilds || 0,
        parts: Array.isArray(meta.parts) ? meta.parts.length : 0,
      });
    } catch { /* une archive illisible n'empêche pas de lister les autres */ }
  }
  return archives;
}

// ------------------------------------------------------------
// Crée une archive datée à partir du manifeste courant.
// Ne fait RIEN si une archive du jour existe déjà (une par jour).
// ------------------------------------------------------------
async function archiver(options = {}) {
  const maintenant = Number.isFinite(options.maintenant) ? options.maintenant : Date.now();
  // Sans jeton réel, on refuse — SAUF quand tout est injecté (tests) : dans ce
  // cas aucune requête réseau n'aura lieu.
  const injecte = !!(options.lister && options.ecrire);
  if (!configure() && !injecte && !options.forceSansReseau) {
    return { ok: false, raison: 'sauvegarde distante non configurée' };
  }
  try {
    const backup = require('./backup');
    // ⚠️ La décision d'archiver repose sur les NOMS de fichiers, pas sur leur
    // contenu : une archive illisible doit continuer à compter (sinon elle
    // serait recréée à chaque cycle, et la rotation ne la supprimerait jamais).
    const nomsBruts = (await (options.lister || defautLister)()).filter(estArchive).sort().reverse();
    const nom = nomArchive(maintenant);                    // « archives/2026-12-13.json »
    const nomCourt = require('node:path').basename(nom);   // « 2026-12-13.json »
    if (nomsBruts.includes(nomCourt)) {
      // Déjà archivé aujourd'hui : ce n'est pas un échec, mais cela doit être
      // VISIBLE. Avant, la fonction sortait sans rien enregistrer et
      // /api/health/bot affichait `at: null` — impossible de distinguer
      // « rien à faire » de « jamais exécuté » (constaté le 13/12 à 02:23).
      dernierEtat = { at: maintenant, derniere: nom, archivees: nomsBruts.length, erreur: '', deja: true };
      return { ok: true, deja: true, nom, archivees: nomsBruts.length };
    }
    // Jamais plus d'une archive toutes les 20 h : le dépôt ne doit pas grossir
    // à chaque redémarrage. L'âge est lu dans les métadonnées quand elles sont
    // disponibles, sinon dans la date du nom (« 2026-12-13 »).
    if (nomsBruts.length) {
      const plusRecente = nomsBruts[0].replace(ARCHIVE_PREFIX, '').replace('.json', '');
      const tsNom = Date.parse(plusRecente + 'T00:00:00Z');
      if (Number.isFinite(tsNom)) {
        const ageH = (maintenant - tsNom) / 3600000;
        if (ageH >= 0 && ageH < ARCHIVE_MIN_INTERVAL_H) {
          dernierEtat = { at: maintenant, derniere: nomsBruts[0], archivees: nomsBruts.length, erreur: '', espacee: true };
          return { ok: true, espacee: true, nom, ageH: Math.round(ageH) };
        }
      }
    }
    const existantes = { length: nomsBruts.length };
    const lire = options.lireFichier;

    let manifeste;
    if (options.manifeste) {
      manifeste = options.manifeste;
    } else {
      // En production, `lireFichier` n'est pas injecté : on lit le manifeste
      // réellement présent dans le dépôt de données. Sans cette branche, le
      // coffre ne faisait RIEN en production (constaté le 13/12 : sauvegarde
      // réussie à 01:56, aucune archive créée).
      const brut = lire ? await lire(require('./backup').MANIFEST_FILE) : await defautLire(require('./backup').MANIFEST_FILE);
      if (!brut) {
        dernierEtat = { at: maintenant, derniere: dernierEtat.derniere, archivees: dernierEtat.archivees, erreur: 'aucun manifeste de sauvegarde à archiver' };
        return { ok: false, raison: 'aucun manifeste de sauvegarde à archiver' };
      }
      manifeste = brut;
    }

    const ecrire = options.ecrire || (async (chemin, contenu) => {
      const backup = require('./backup');
      const body = {
        message: `Hoxera — archive ${nom.replace(ARCHIVE_PREFIX, '').replace('.json', '')}`,
        content: Buffer.from(JSON.stringify(contenu, null, 2), 'utf8').toString('base64'),
      };
      try {
        const cheminApi = `/repos/${process.env.BOTDEV_DATA_REPO}/contents/${chemin}`;
        const existant = await backup.ghJson(cheminApi, { token: token() }).catch(() => null);
        if (existant && existant.sha) body.sha = existant.sha;
        await backup.ghJson(cheminApi, { method: 'PUT', body: JSON.stringify(body), token: token() });
      } catch (e) {
        throw new Error('écriture de l’archive impossible : ' + String((e && e.message) || e).slice(0, 120));
      }
    });

    const archive = { ...manifeste, archivedAt: new Date(maintenant).toISOString(), origin: 'coffre' };
    await ecrire(nom, archive);

    // Rotation : on ne garde que les ARCHIVE_MAX plus récentes.
    const toutes = [nomCourt, ...nomsBruts].sort().reverse();
    const aSupprimer = toutes.slice(ARCHIVE_MAX);
    const supprimer = options.supprimer || (async (chemin) => {
      const backup = require('./backup');
      const cheminApi = `/repos/${process.env.BOTDEV_DATA_REPO}/contents/${chemin}`;
      const existant = await backup.ghJson(cheminApi, { token: token() }).catch(() => null);
      if (!existant || !existant.sha) return;
      await backup.ghJson(cheminApi, {
        method: 'DELETE',
        body: JSON.stringify({ message: `Hoxera — rotation : ${chemin}`, sha: existant.sha }),
        token: token(),
      });
    });
    for (const ancienne of aSupprimer) {
      try { await supprimer(ARCHIVE_PREFIX + ancienne); } catch { /* la rotation ne doit jamais bloquer */ }
    }

    dernierEtat = { at: maintenant, derniere: nom, archivees: toutes.length - aSupprimer.length, erreur: '', deja: false, espacee: false };
    console.log(`[Hoxera] 🗄️ archive créée : ${nom} (${toutes.length - aSupprimer.length} archive(s) conservée(s))`);
    return { ok: true, nom, creee: true, conservees: toutes.length - aSupprimer.length, supprimees: aSupprimer.length };
  } catch (e) {
    dernierEtat = { at: maintenant, derniere: dernierEtat.derniere, archivees: dernierEtat.archivees, erreur: String((e && e.message) || e).slice(0, 160) };
    console.warn('[Hoxera] 🗄️ archivage impossible :', dernierEtat.erreur);
    return { ok: false, raison: dernierEtat.erreur };
  }
}

// ------------------------------------------------------------
// Vérifie une archive AVANT toute restauration : l'empreinte du manifeste
// doit correspondre à celle des morceaux. Une archive corrompue est refusée.
// Fonction PURE : on lui donne les morceaux et le manifeste.
// ------------------------------------------------------------
function verifierArchive(manifeste, morceaux, sha256Fn) {
  const sha = sha256Fn || ((buf) => require('node:crypto').createHash('sha256').update(buf).digest('hex'));
  if (!manifeste || !Array.isArray(manifeste.parts) || !manifeste.parts.length) {
    return { ok: false, raison: 'manifeste illisible ou vide' };
  }
  if (!Array.isArray(morceaux) || morceaux.length !== manifeste.parts.length) {
    return { ok: false, raison: `morceaux manquants : ${morceaux ? morceaux.length : 0} sur ${manifeste.parts.length}` };
  }
  for (let i = 0; i < morceaux.length; i++) {
    const attendu = manifeste.parts[i] && manifeste.parts[i].sha256;
    const obtenu = sha(Buffer.from(morceaux[i]));
    if (!attendu || obtenu !== attendu) {
      return { ok: false, raison: `morceau ${i + 1} corrompu (empreinte différente)` };
    }
  }
  const complet = Buffer.concat(morceaux.map((m) => Buffer.from(m)));
  const empreinteGlobale = sha(complet);
  if (manifeste.sha256 && empreinteGlobale !== manifeste.sha256) {
    return { ok: false, raison: 'assemblage corrompu (empreinte globale différente)' };
  }
  return { ok: true, taille: complet.length, empreinte: empreinteGlobale };
}

function snapshot() {
  return {
    active: configure(),
    prefixe: ARCHIVE_PREFIX,
    maximum: ARCHIVE_MAX,
    intervalleHeures: ARCHIVE_MIN_INTERVAL_H,
    dernier: dernierEtat.derniere,
    archivees: dernierEtat.archivees,
    // `deja` = l'archive du jour existe déjà (rien à faire, ce n'est pas une
    // panne). `erreur` vide + `at` renseigné = le coffre a bien tourné.
    deja: dernierEtat.deja === true,
    erreur: dernierEtat.erreur,
    at: dernierEtat.at || null,
  };
}

// Alias explicite utilisé par /api/health/bot (`coffre.etat()`).
function etat() { return snapshot(); }

module.exports = {
  archiver, listerArchives, verifierArchive, snapshot, etat,
  nomArchive, estArchive, estDossierAbsent, defautLire,
  ARCHIVE_PREFIX, ARCHIVE_MAX, ARCHIVE_MIN_INTERVAL_H,
};
