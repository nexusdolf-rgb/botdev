// ============================================================
// BotDev - Serveur principal
// ============================================================
const express = require('express');
const fs = require('node:fs');
const path = require('path');
const cookieParser = require('cookie-parser');
const backup = require('./backup');
const security = require('./security');
// 🛡️ Filets de sécurité : le processus ne meurt JAMAIS d'une erreur isolée
require('./safety').install();

const PORT = process.env.PORT || 3000;

async function main() {
  // Vérifie la disponibilité d'une clé avant tout accès à la sauvegarde ou
  // migration de données. En production, l'absence de clé doit fermer le boot.
  const secretStore = require('./secretStore');
  secretStore.assertReady();

  // 1) Restauration des données (sauvegarde GitHub) AVANT d'ouvrir la base
  let restoreStatus = 'inconnu';
  try {
    await backup.restore();
    restoreStatus = backup.getLastRestoreInfo() || 'inconnu';
  } catch (e) {
    console.error('[BotDev] Restauration initiale :', (e && e.message) || e);
    restoreStatus = 'erreur';
  }

  // 1 bis) Rapatriement des images d'identité (avatars/bannières)
  try {
    const assets = require('./assets');
    const n = await assets.syncFromRemote();
    if (n) console.log(`[BotDev] 🖼️ ${n} image(s) d'identité restaurée(s)`);
  } catch (e) { console.log('[BotDev] assets:', e.message); }

  // 2) Modules internes (chargés après la restauration)
  const store = require('./db');
  const routes = require('./routes');
  const botManager = require('./discord/botManager');
  store.settings.set('boot_restore', restoreStatus);

  // v406 — migration de l'ancienne configuration unique de candidatures vers
  // la nouvelle table `apply_forms` (plusieurs formulaires par serveur).
  // L'ancienne table n'est PAS supprimée : en cas de souci, la donnée
  // d'origine est toujours là. Un marqueur empêche de recréer un doublon.
  try {
    const migres = store.migrateApplications();
    if (migres) console.log(`[BotDev] 📝 ${migres} formulaire(s) de candidature migré(s) vers le nouveau système.`);
  } catch (e) { console.log('[BotDev] migration candidatures :', e.message); }

  // 🚑 v302 — restauration différée auto-réparante : si le boot n'a pas pu
  // restaurer la sauvegarde (token GitHub mort, réseau…), on retente toutes
  // les 5 min tant que la base locale est fraîche ; dès que la sauvegarde est
  // de nouveau accessible, le service redémarre proprement et repart avec les
  // vraies données (voir backup.startRestoreRetries).
  if (!String(restoreStatus).startsWith('ok')) {
    try { backup.startRestoreRetries(() => store.db); } catch (e) { console.error('[BotDev] restauration différée :', e.message); }
  }

  // 🧪 Contrôle d'intégrité de la base au démarrage : si la base est
  // corrompue, on le sait tout de suite (au lieu de découvertes en cascade).
  try {
    const check = store.db.prepare('PRAGMA quick_check').get();
    console.log(`[BotDev] 🧪 Intégrité base : ${check && check.quick_check === 'ok' ? 'OK ✅' : String(check && check.quick_check)}`);
  } catch (e) { console.error('[BotDev] 🧪 Contrôle intégrité impossible :', e.message); }

  // 🧹 Maintenance automatique : nettoyage des anciennes données au
  // démarrage puis toutes les 24 h (la base reste légère pour toujours).
  try {
    const maintenance = require('./maintenance');
    maintenance.runDaily(store.db);
    setInterval(() => {
      try { maintenance.runDaily(store.db); } catch (e) { console.error('[Hoxera] maintenance :', e.message); }
    }, 24 * 3600000);
  } catch (e) { console.error('[Hoxera] maintenance indisponible :', e.message); }

  // 🆕 L'URL officielle du dashboard : remplace un éventuel ancien lien
  // mémorisé dans la base restaurée (transcriptions, /help, pieds de page…).
  // Les anciennes URLs ci-dessous ne sont PAS utilisées : ce sont des règles
  // de correction (si une base restaurée contient un de ces liens morts, il
  // est automatiquement remplacé par l'URL officielle).
  const officialUrl = 'https://hoxera.is-a.dev';
  const storedUrl = store.settings.get('public_url');
  const oldOfficialUrls = ['https://hoxera.onrender.com', 'https://botdev-kqbd.onrender.com'];
  if (!storedUrl || oldOfficialUrls.some((old) => storedUrl.startsWith(old))) {
    store.settings.set('public_url', officialUrl);
    if (storedUrl) console.log(`[BotDev] 🔗 Lien du dashboard mis à jour : ${storedUrl} → ${officialUrl}`);
  }

  // 🤖 Hoxera doit TOUJOURS être en ligne : on force le drapeau « activé »
  // à chaque démarrage (une déconnexion passagère pouvait le mettre à 0
  // dans la sauvegarde et empêcher toute reconnexion future).
  try { store.db.prepare('UPDATE bots SET enabled = 1').run(); } catch {}

  const app = express();
  if (security.productionMode()) app.set('env', 'production');
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(security.securityHeaders);
  app.use(security.enforceHttps);

  const apiRateLimit = security.rateLimit({ name: 'api-global', windowMs: 60000, max: 600 });
  const uploadRateLimit = security.rateLimit({ name: 'api-image-upload', windowMs: 10 * 60000, max: 20 });
  // Les mutations exigent une origine exacte + un jeton CSRF ; le débit est
  // limité avant le parsing du corps pour réduire le coût des requêtes abusives.
  app.use('/api', cookieParser());
  app.use('/api', security.originGuard);
  app.use('/api', security.csrfGuard);
  app.use('/api', apiRateLimit);
  // Images encodées en base64 : limite dédiée, bornée à 3 Mo côté JSON.
  app.use('/api/bots/:id/guilds/:guildId/uploads', uploadRateLimit, express.json({ limit: '3mb' }));
  app.use('/api', express.json({ limit: '250kb' }), routes);

  // Capture de l'URL publique uniquement depuis l'origine canonique validée.
  app.use((req, res, next) => {
    if (!store.settings.get('public_url')) {
      const origin = security.publicOrigin(req);
      if (origin && !/localhost|127\.0\.0\.1/.test(origin)) store.settings.set('public_url', origin);
    }
    next();
  });

  // 🏓 Endpoint ultra-léger pour le garde-éveil (aucune base, aucun calcul)
  app.get('/ping', (req, res) => res.type('text').send('pong'));

  // 📄 v396 — Pages légales publiques. Servies AVANT le repli SPA, en 200 et
  // sans aucune authentification : elles sont exigées par la vérification
  // Discord, et le repli SPA répondait 404 pour tout chemin inconnu.
  // Le contenu vient de public/legal/ ; aucune donnée n'est lue.
  // Le tableau des durées de /privacy n'est PAS écrit à la main : il est
  // produit depuis server/conservation.js, la liste que le nettoyage
  // applique réellement. Impossible qu'ils divergent.
  function nombreDeCommandes() {
    try {
      const { buildExtraPayloads } = require('./discord/extra');
      const { buildSlashPayloads, enabledCommandNames, MODULES } = require('./discord/premade');
      const { buildEventPayloads } = require('./discord/guildEvents');
      const { buildContextMenuPayloads } = require('./discord/contextmenus');
      // Toutes les commandes des modules ACTIVÉS ; si la base n'a aucune ligne
      // « modules » (premier démarrage), le code active tout (premade.js:209).
      const bot = store.db.prepare('SELECT id FROM bots ORDER BY id LIMIT 1').get();
      let extra = buildExtraPayloads().length + buildContextMenuPayloads().length + buildEventPayloads().length;
      const lignes = bot ? store.db.prepare('SELECT COUNT(*) AS n FROM modules WHERE bot_id = ?').get(bot.id).n : 0;
      if (bot && lignes > 0) extra += buildSlashPayloads(bot.id).length;
      else extra += Object.values(MODULES).reduce((n, m) => n + (m.commands || []).length, 0);
      return Math.min(extra, 90); // plafond d'enregistrement global (botManager.js:849)
    } catch {
      return 84;
    }
  }

  function remplitPageLegale(html) {
    let sortie = html;
    try {
      const { tableauConservation } = require('./conservation');
      const lignes = tableauConservation();
      const fr = lignes
        .map((l) => `          <tr><td>${l.fr}</td><td class="nowrap">${l.frDuree}</td></tr>`)
        .join('\n');
      const en = lignes
        .map((l) => `          <tr><td>${l.en}</td><td class="nowrap">${l.enDuree}</td></tr>`)
        .join('\n');
      sortie = sortie.replace('{{ RETENTION_TABLE_FR }}', fr).replace('{{ RETENTION_TABLE_EN }}', en);
    } catch (e) {
      // Une page légale incomplète vaut mieux qu'une page en erreur.
      console.error('[Hoxera] tableau de conservation :', e.message);
      sortie = sortie.replace('{{ RETENTION_TABLE_FR }}', '').replace('{{ RETENTION_TABLE_EN }}', '');
    }
    try {
      // Le nombre de commandes est celui que le bot peut enregistrer, pas un
      // chiffre recopié dans un document. Il se calcule AVEC le catalogue
      // complet des modules : la base de production peut n'avoir aucune ligne
      // « modules » au premier démarrage, ce qui ne doit pas faire croire à
      // tort que le bot n'a que 37 commandes.
      sortie = sortie.replace(/\{\{ NB_COMMANDES \}\}/g, String(nombreDeCommandes()));
    } catch (e) {
      console.error('[Hoxera] nombre de commandes :', e.message);
      sortie = sortie.replace(/\{\{ NB_COMMANDES \}\}/g, String(nombreDeCommandes()));
    }
    return sortie;
  }

  const PAGES_LEGALES = { '/terms': 'terms.html', '/privacy': 'privacy.html' };
  app.get(Object.keys(PAGES_LEGALES), (req, res, next) => {
    const fichier = PAGES_LEGALES[req.path];
    if (!fichier) return next();
    const chemin = path.join(__dirname, '..', 'public', 'legal', fichier);
    return fs.readFile(chemin, 'utf8', (err, html) => {
      if (err) {
        if (!res.headersSent) res.status(404).type('text').send('Page introuvable.');
        return;
      }
      res.set('Cache-Control', 'public, max-age=3600');
      res.set('X-Robots-Tag', 'index, follow');
      res.type('html').send(remplitPageLegale(html));
    });
  });

  // 📄 Page publique d'une transcription de ticket (lien envoyé en MP)
  app.get('/transcript/:token', (req, res) => {
    res.set('X-Robots-Tag', 'noindex, nofollow');
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    const t = store.transcripts.get(req.params.token);
    if (!t) return res.status(404).send('<h2 style="font-family:sans-serif;color:#ed4245">Transcription introuvable ou expirée.</h2>');
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const lines = String(t.messages || '').split('\n').map((l) => `<div style="padding:6px 10px;border-bottom:1px solid #222;font-size:13px;white-space:pre-wrap">${esc(l)}</div>`).join('');
    res.send(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Transcription — ${esc(t.channel_name)}</title></head>
<body style="margin:0;background:#0d0d14;color:#e8e8f0;font-family:system-ui,Segoe UI,sans-serif">
<div style="max-width:760px;margin:0 auto;padding:26px 18px 60px">
  <div style="background:linear-gradient(135deg,#e07a5f,#8B5CF6);border-radius:14px;padding:20px 22px;margin-bottom:18px">
    <div style="font-size:20px;font-weight:800">🎫 Transcription de ticket</div>
    <div style="opacity:.9;font-size:13px;margin-top:5px">Serveur : <b>${esc(t.server_name)}</b>${t.type_label ? ' · Type : <b>' + esc(t.type_label) + '</b>' : ''} · Salon : <b>#${esc(t.channel_name)}</b></div>
    <div style="opacity:.75;font-size:12px;margin-top:5px">Fermé le ${esc(String(t.created_at).replace('T', ' ').slice(0, 16))} (UTC) · Propulsé par Hoxera</div>
  </div>
  <div style="background:#131320;border:1px solid #2a2a40;border-radius:14px;overflow:hidden">${lines}</div>
</div></body></html>`);
  });

  // 🖼️ Images des identités de bot (avatars/bannières par serveur)
  app.get('/assets/:key', async (req, res) => {
    try {
      const assets = require('./assets');
      const got = await assets.get(req.params.key);
      if (!got) return res.status(404).end();
      res.setHeader('Content-Type', got.mime);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.end(got.buffer);
    } catch {
      res.status(404).end();
    }
  });

  // Carte PNG de montée de niveau : clé temporaire aléatoire, cache borné.
  // Discord récupère l'image via cette URL depuis le Media Gallery Components V2.
  app.get('/levelup-card/:key.png', (req, res) => require('./levelUpCardCache').route(req, res));

  // 📉 v386 — le texte du site part compressé (JS, CSS, HTML, SVG, JSON) et
  // les fichiers versionnés restent un an dans le navigateur. C'est ce qui
  // divise le trafic sortant par ~4, donc le quota de l'hébergeur tient.
  // v406f — index.html est réécrit à la volée : ses « ?v=406f » deviennent
  // « ?v=406f-1a2b3c », l'empreinte du contenu réellement servi. Un visiteur
  // qui garde un fichier un an ne peut donc plus mélanger un vieux CSS avec un
  // nouveau JS (c'est ce qui avait laissé le bandeau d'icônes affiché).
  const compresseur = require('./staticCompress');
  try {
    app.get(['/', '/index.html'], (req, res, next) => {
      const fichier = path.join(__dirname, '..', 'public', 'index.html');
      fs.readFile(fichier, 'utf8', (err, html) => {
        if (err) return next();
        const propre = compresseur.signerIndex(html);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=300');
        // Le HTML change à chaque empreinte : il ne doit jamais servir du neuf
        // depuis un cache vieux de cinq minutes sans le dire.
        res.setHeader('Vary', 'Accept-Encoding');
        res.send(propre);
      });
    });
    app.use(compresseur.middleware);
  } catch (e) { console.error('[BotDev] compression :', e.message); }

  // Fichiers statiques (dashboard)
  app.use(express.static(path.join(__dirname, '..', 'public'), {
    // v386 — le navigateur garde les fichiers un moment, mais JAMAIS longtemps
    // sur du code qui peut changer sans numéro de version : une heure, puis il
    // redemande (réponse 304, quelques octets). Les fichiers portant « ?v= »
    // reçoivent, eux, un an de cache via ./staticCompress (contenu figé).
    setHeaders: (res, filePath, stat) => {
      const rel = String(filePath || '');
      // v406f — Ne JAMAIS écraser l'en-tête déjà posé par ./staticCompress :
      // un client sans compression (curl, vieux proxy) traversait ce
      // gestionnaire et recevait « une heure » là où tout le monde reçoit
      // « un an » — deux caches différents pour la même adresse.
      if (!res.getHeader('Cache-Control')) {
        if (/\.(js|css)$/i.test(rel)) res.setHeader('Cache-Control', 'public, max-age=3600');
        else if (/\.(png|svg|webp|jpg|jpeg|woff2?)$/i.test(rel)) res.setHeader('Cache-Control', 'public, max-age=604800');
      }
      if (stat && stat.mtime) res.setHeader('Last-Modified', stat.mtime.toUTCString());
    },
  }));

  // Fallback SPA : seule la page d'accueil existe comme chemin. Avant, tout
  // ce qui etait inconnu (y compris /robots.txt quand il n'existait pas)
  // repondait 200 avec la coquille : les moteurs voyaient des milliers de
  // pages dupliquees et aucun 404. L'humain arrive quand meme sur le site,
  // le crawler recoit le bon code.
  const CHEMINS_PAGE = new Set(['/', '/index.html']);
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const fichier = path.join(__dirname, '..', 'public', 'index.html');
    if (!CHEMINS_PAGE.has(req.path)) {
      res.set('X-Robots-Tag', 'noindex, follow');
      return res.status(404).sendFile(fichier);
    }
    res.sendFile(fichier);
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Route API introuvable.' }));

  // Erreurs de parsing (JSON invalide/trop volumineux) et erreurs statiques :
  // réponse générique, sans détails internes ni corps de requête dans les logs.
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = Number(err && (err.statusCode || err.status));
    const code = Number.isInteger(status) && status >= 400 && status < 500 ? status : 500;
    const kind = err && err.type === 'entity.too.large' ? 'body_too_large'
      : err && err.type === 'entity.parse.failed' ? 'invalid_json'
      : (err && err.name) || 'http_error';
    try { require('./health').recordError('http', `${code} ${kind}`); } catch {}
    console.error(`[Hoxera] Erreur HTTP ${code} (${kind})`);
    if (String(req.originalUrl || req.url || '').startsWith('/api/')) {
      return res.status(code).json({ error: code === 413 ? 'Requête trop volumineuse.' : code === 400 ? 'Requête invalide.' : 'Erreur interne du serveur.' });
    }
    return res.status(code).type('text').send(code === 404 ? 'Page introuvable.' : 'Erreur interne du serveur.');
  });

  const server = app.listen(PORT, '0.0.0.0', async () => {
    console.log(`🚀 Hoxera démarré sur http://0.0.0.0:${PORT}`);
    // 🛡️ Anti-429 post-déploiement (Render rolling deploy) : si un arrêt ou un
    // démarrage précédent vient tout juste d'avoir lieu (< 30 s), on patiente
    // quelques secondes pour éviter que deux conteneurs ouvrent Discord en
    // parallèle depuis la même IP sortante.
    try {
      const sq = require('./discord/startupQueue');
      const now = Date.now();
      const deployDelayMs = sq.computeDeployDelayMs(
        store.settings.get('last_shutdown_at'),
        store.settings.get('last_boot_at'),
        now
      );
      store.settings.set('last_boot_at', String(now));
      if (deployDelayMs > 0) {
        console.log(`[BotDev] 🛡️ Tampon anti-chevauchement post-déploiement (${Math.round(deployDelayMs / 1000)} s)…`);
        await new Promise((r) => setTimeout(r, deployDelayMs));
      }
    } catch {}
    await provisionHoxera();
    startupBots();
  });
  server.requestTimeout = 60000;
  server.headersTimeout = 15000;
  server.keepAliveTimeout = 5000;

  // ⚡ Hoxera (bot unique) : créé automatiquement depuis les variables
  // d'environnement — plus besoin de « créer un bot » depuis le dashboard.
  // v193 : les anciens noms de variables (NOXERA_TOKEN, NEXORA_TOKEN) ont été
  // retirés — seul HOXERA_TOKEN est accepté (aucun de ces anciens noms n'était
  // défini en production).
  async function provisionHoxera() {
    const token = process.env.HOXERA_TOKEN;
    if (!token) {
      console.log('[BotDev] ⚠️ HOXERA_TOKEN absent — Hoxera n\'est pas branché (ajoutez la variable sur Render).');
      return null;
    }
    const clientId = process.env.HOXERA_CLIENT_ID || process.env.DISCORD_CLIENT_ID || '';
    let bot = store.db.prepare('SELECT * FROM bots ORDER BY id LIMIT 1').get();
    if (bot) {
      // v174 : le nom du bot vit dans la base (renommable depuis le dashboard).
      // Au démarrage on ne resynchronise que les identifiants techniques.
      store.bots.update(bot.id, { token, client_id: clientId || bot.client_id });
      bot = store.bots.get(bot.id);
    } else {
      const id = store.bots.create({ user_id: 1, name: 'Optimus Prime', token, client_id: clientId, prefix: '!' });
      bot = store.bots.get(id);
    }
    console.log(`⚡ Hoxera provisionné (id ${bot.id}, client_id ${clientId || '?'})`);
    try {
      await botManager.loginBot(bot.id);
      console.log('⚡ Hoxera connecté à Discord 🟢');
    } catch (e) {
      console.log(`⚠️  Hoxera provisionné mais connexion impossible : ${e.message}`);
    }
    return bot;
  }

  // Reconnecte les bots qui étaient en ligne avant un redémarrage
  async function startupBots() {
    const bots = store.db.prepare('SELECT * FROM bots WHERE enabled = 1').all();
    for (const bot of bots) {
      try {
        await botManager.loginBot(bot.id);
        console.log(`🤖 Bot "${bot.name}" (id ${bot.id}) re-démarré`);
      } catch (e) {
        console.log(`⚠️  Impossible de reconnecter le bot "${bot.name}" : ${e.message}`);
      }
    }
  }

  // Nettoyage périodique des sessions expirées
  setInterval(() => store.sessions.cleanup(), 3600000);

  // 🌙 Garde-éveil (plan gratuit Render) : sans requête entrante pendant
  // ~15 min, Render endort le service → le bot disparaît de Discord et
  // chaque réveil coûte un redémarrage complet + une reconnexion passerelle
  // (risque de refroidissement). On s'auto-visite toutes les 10 min via
  // l'URL publique : la requête traverse l'équilibreur de Render et compte
  // comme du vrai trafic entrant.
  // URL canonique (le domaine Render reste accessible comme secours).
  const selfUrl = officialUrl;
  if (selfUrl) {
    console.log(`[BotDev] 🌙 Garde-éveil activé : auto-visite de ${selfUrl}/ping toutes les 10 min`);
    setInterval(() => { fetch(`${selfUrl}/ping`).catch(() => {}); }, 10 * 60000);
  }

  // 💾 Sauvegarde automatique toutes les 10 minutes
  setInterval(async () => {
    try {
      const saved = await backup.upload(store.db);
      if (saved) store.settings.set('last_backup', new Date().toISOString());
      else console.warn('[BotDev] ⚠️ Sauvegarde non effectuée : la dernière sauvegarde valide est conservée.');
      // 🗄️ v406j — une archive DATÉE par jour (7 conservées, rotation
      // automatique). Sans elle, la sauvegarde écrase la seule copie existante :
      // impossible de revenir à l'état d'hier. Un échec ici ne bloque jamais
      // la sauvegarde principale.
      if (saved) {
        require('./coffre').archiver().then((r) => {
          if (r && r.creee) console.log('[BotDev] 🗄️ archive du jour enregistrée :', r.nom);
        }).catch(() => {});
      }
    }
    catch (e) { console.error('[BotDev] Sauvegarde :', e.message); }
  }, 10 * 60000);

  // 🛡️ v406j — SENTINELLE : vérifie l'état réel toutes les 5 minutes et
  // prévient le propriétaire en message privé Discord (une fois par problème,
  // puis un message de retour à la normale). Aucun effet si
  // NEXORA_ADMIN_DISCORD_ID n'est pas défini : la sentinelle observe alors
  // sans écrire, et ses compteurs restent visibles dans /api/health/bot.
  try {
    const sentinelle = require('./sentinelle');
    sentinelle.demarrer({ intervalleMin: 5 });
    console.log('[BotDev] 🛡️ sentinelle de sécurité active (contrôle toutes les 5 min)');
  } catch (e) { console.warn('[BotDev] sentinelle indisponible :', e.message); }

  // Chien de garde renforcé : le bot ne reste JAMAIS hors ligne.
  // - toute connexion morte (pas prête depuis 10 min) est détruite
  // - reconnexion avec recul progressif (voir ci-dessous)
  // - TOUS les bots sont surveillés (même si un drapeau interne dit « éteint »)
  // Chien de garde renforcé : le bot ne reste JAMAIS hors ligne.
  // - toute connexion morte (pas prête depuis 10 min) est détruite
  // - reconnexion avec RECUL PROGRESSIF : 1 min, puis 2, 4, 8, 10 min max
  //   (réinitialisé dès qu'une connexion réussit). Sans ce recul : tempête
  //   de reconnexions → Discord/Cloudflare met l'IP en refroidissement et
  //   toutes les connexions restent suspendues.
  // - TOUS les bots sont surveillés (même si un drapeau interne dit « éteint »)
  const retryTracker = new Map(); // id -> { last, fails }
  setInterval(() => {
    const bots = store.db.prepare('SELECT id FROM bots').all();
    for (const { id } of bots) {
      const entry = botManager.clients.get(id);
      const stuck = entry && !entry.client.isReady() && Date.now() - (entry.startedAt || Date.now()) > 10 * 60000;
      if (stuck) {
        console.log(`[watchdog] bot ${id} bloqué — reconnexion forcée`);
        try { entry.client.destroy(); } catch {}
        botManager.clients.delete(id);
      }
      if (botManager.isOnline(id)) { retryTracker.delete(id); continue; }
      // 🕊️ Une tentative de connexion FRAÎCHE est en cours (moins de 6 min) :
      // on la laisse aboutir au lieu de la détruire — le timeout patient de
      // 5 min du login la fera échouer proprement si besoin.
      const inflight = botManager.clients.get(id);
      if (inflight && !inflight.client.isReady() && Date.now() - (inflight.startedAt || 0) < 360000) continue;
      // 🧊 Si Discord a imposé une pause (ex. HTTP 429 Retry-After), on
      // respecte la fenêtre en silence sans incrémenter ni marteler l'API.
      const gwCooldown = typeof botManager.getGatewayCooldown === 'function' ? botManager.getGatewayCooldown() : null;
      if (gwCooldown) continue;
      const t = retryTracker.get(id) || { last: 0, fails: 0 };
      const delay = Math.min(60000 * Math.pow(2, t.fails), 10 * 60000);
      if (Date.now() - t.last < delay) continue;
      t.last = Date.now();
      retryTracker.set(id, t);
      botManager.reconnectBot(id)
        .then(() => { retryTracker.delete(id); console.log(`[watchdog] bot ${id} reconnecté`); })
        .catch((e) => {
          if (String(e && e.message || '').includes('pause anti-refroidissement')) return;
          t.fails = Math.min(t.fails + 1, 4);
          const next = Math.round(Math.min(60000 * Math.pow(2, t.fails), 600000) / 60000);
          console.log(`[watchdog] bot ${id} (échec n°${t.fails}, prochain essai dans ~${next} min) : ${e.message}`);
        });
    }
  }, 30000);

  const isRestBlocked = () => {
    try { return require('./discord/startupQueue').isRestRateLimited(store); } catch { return false; }
  };

  // 🔴 Annonces de live : balayage toutes les 60 secondes (TikTok,
  // Twitch, YouTube, Kick). Décalé après la file séquentielle de démarrage
  // pour éviter toute rafale au redéploiement.
  const runLiveSweep = () => {
    if (isRestBlocked()) return;
    try {
      const liveWatch = require('./discord/liveWatch');
      liveWatch.sweep(botManager).catch((e) => console.error('[Hoxera] live sweep :', e.message));
    } catch (e) { console.error('[Hoxera] liveWatch indisponible :', e.message); }
  };
  setTimeout(runLiveSweep, 25000);
  setInterval(runLiveSweep, 60000);

  // 📊 v264 — Compteurs en salons vocaux : balayage toutes les 2 minutes.
  // Le module ne renomme que si le chiffre a changé (limite Discord respectée).
  const runStatSweep = () => {
    if (isRestBlocked()) return;
    try {
      require('./discord/statChannels').sweep(botManager).catch((e) => console.error('[Hoxera] stat sweep :', e.message));
    } catch (e) { console.error('[Hoxera] statChannels indisponible :', e.message); }
  };
  setTimeout(runStatSweep, 35000);
  setInterval(runStatSweep, 120000);

  // 🚀 v265 — rattrapage des fins de boost survenues bot éteint (10 min).
  const runBoostSweep = () => {
    if (isRestBlocked()) return;
    try {
      require('./discord/boostRewards').sweep(botManager).catch((e) => console.error('[Hoxera] boost sweep :', e.message));
    } catch (e) { console.error('[Hoxera] boostRewards indisponible :', e.message); }
  };
  setTimeout(runBoostSweep, 45000);
  setInterval(runBoostSweep, 600000);

  // 🎮 Événements & tournois : rappels 24 h / 1 h avant + nettoyage du passé
  const runGuildEventSweep = () => {
    if (isRestBlocked()) return;
    try {
      const guildEvents = require('./discord/guildEvents');
      for (const [botId, entry] of botManager.clients) {
        if (!entry.client.isReady()) continue;
        guildEvents.sweepGuildEvents(botId, entry).catch((e) => console.error('[Hoxera] event sweep :', e.message));
      }
    } catch (e) { console.error('[Hoxera] guildEvents indisponible :', e.message); }
  };
  setTimeout(runGuildEventSweep, 55000);
  setInterval(runGuildEventSweep, 60000);

  // ⏰ Balayage 30 s : giveaways échus + rôles temporaires expirés
  setInterval(async () => {
    if (isRestBlocked()) return;
    for (const [botId, entry] of botManager.clients) {
      if (!entry.client.isReady()) continue;
      try { await require('./discord/tasks').sweep(botId, entry); } catch (e) { console.error('[BotDev] sweep:', e.message); }
    }
  }, 30000);

  // v317 — Nettoyage auto : 1 message / salon / X secondes (pas tout d'un coup).
  let autocleanBusy = false;
  setInterval(async () => {
    if (autocleanBusy || isRestBlocked()) return;
    autocleanBusy = true;
    try {
      const autoclean = require('./discord/autoclean');
      for (const [botId, entry] of botManager.clients) {
        if (!entry.client.isReady()) continue;
        try { await autoclean.sweep(botId, entry); } catch (e) { console.error('[Hoxera] autoclean :', e.message); }
      }
    } finally { autocleanBusy = false; }
  }, 1000);

  // Réparation automatique : toutes les 10 minutes, on re-synchronise les
  // commandes slash et la bio de façon strictement SÉQUENTIELLE (anti-429).
  setInterval(async () => {
    if (isRestBlocked()) return;
    const sq = require('./discord/startupQueue');
    const tasks = [];
    for (const [botId, entry] of botManager.clients) {
      if (!entry.client.isReady()) continue;
      for (const guild of entry.client.guilds.cache.values()) {
        tasks.push({ label: `repair-slash:${guild.id}`, run: () => botManager.syncSlashCommands(botId, guild.id, true) });
      }
      tasks.push({ label: `repair-global:${botId}`, run: () => botManager.syncGlobalCommands(botId, { respectCooldown: true }) });
      tasks.push({ label: `repair-about:${botId}`, optionalOnRateLimit: true, run: () => botManager.applyBotAbout(botId, entry) });
    }
    await sq.runSequentialQueue(tasks, { initialDelayMs: 0, gapMs: 600, jitterMs: 200, store });
  }, 10 * 60000);

  // Arrêt propre : horodatage + sauvegarde finale + déconnexion des bots
  async function shutdown() {
    try { store.settings.set('last_shutdown_at', String(Date.now())); } catch {}
    try { await backup.upload(store.db); }
    catch (e) { console.error('[BotDev] Sauvegarde finale :', e.message); }
    try { await botManager.stopAll(); } catch {}
    process.exit(0);
  }

  process.on('SIGTERM', () => shutdown());
  process.on('SIGINT', () => shutdown());
}

main().catch((e) => {
  console.error('[BotDev] Démarrage impossible :', e.message);
  process.exit(1);
});
