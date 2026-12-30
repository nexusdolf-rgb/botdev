// ============================================================
// BotDev - Gestionnaire de bots Discord (un client par bot)
// ============================================================
const { Client, GatewayIntentBits, Partials, PermissionsBitField } = require('discord.js');
const store = require('../db');
const imgproxy = require('../imgproxy');
const { inviteUrl } = require('./invite');
const startupQueue = require('./startupQueue');

const INTENTS = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMembers,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.MessageContent,
  GatewayIntentBits.GuildModeration,
  GatewayIntentBits.GuildVoiceStates,
  GatewayIntentBits.GuildMessageReactions, // ⭐ starboard
  GatewayIntentBits.GuildInvites,          // 📨 traqueur d'invitations
  GatewayIntentBits.DirectMessages,        // 💬 modmail (messages privés → serveur)
];

const clients = new Map();
// 🛡️ v301 — throttle du resync déclenché par le garde-fou (botId -> horodatage)
const guardResync = new Map(); // botId -> { client, record }

function getClient(botId) {
  return clients.get(botId) || null;
}

function isOnline(botId) {
  const e = clients.get(botId);
  return !!(e && e.client.isReady());
}

// Permissions RÉELLES du bot sur un serveur (diagnostic dashboard).
// Renvoie toujours un objet, même si le bot est hors ligne (perms vides).
function getGuildPerms(botId, guildId) {
  const e = clients.get(botId);
  if (!e || !e.client.isReady()) return { online: false, perms: null };
  const guild = e.client.guilds.cache.get(String(guildId));
  if (!guild) return { online: true, perms: null, reason: 'server_not_found' };
  const me = guild.members && guild.members.me;
  const has = (flag) => !!(me && me.permissions && me.permissions.has(flag));
  const F = PermissionsBitField.Flags;
  return {
    online: true,
    perms: {
      administrator: has(F.Administrator),
      manageGuild: has(F.ManageGuild),
      manageMessages: has(F.ManageMessages),
      moderateMembers: has(F.ModerateMembers), // timeouts
      manageChannels: has(F.ManageChannels),
      kickMembers: has(F.KickMembers),
      banMembers: has(F.BanMembers),
      viewChannel: has(F.ViewChannel),
      // 📜 v362 — deux permissions que les modules Règles et Sondages exigent
      manageRoles: has(F.ManageRoles),
      sendPolls: F.SendPolls === undefined ? null : has(F.SendPolls),
    },
  };
}

// ---------------------- Connexion ----------------------
async function loginBot(botId) {
  const record = store.bots.get(botId);
  if (!record) throw new Error('Bot introuvable');
  const existing = clients.get(botId);
  if (existing) {
    // Connexion morte (pas prête depuis plus de 6 min, soit plus que le
    // timeout patient de 5 min du login) → on nettoie et on reconnecte,
    // au lieu de croire le bot « déjà connecté ». Une tentative plus
    // récente est laissée tranquille (elle est peut-être en train d'aboutir).
    if (!existing.client.isReady() && Date.now() - (existing.startedAt || 0) > 360000) {
      try { existing.client.destroy(); } catch {}
      clients.delete(botId);
      try { require('./xp').oublierBot(botId); } catch {}   // v249
    } else {
      return { already: true };
    }
  }

  try {
    return await connect(botId, record, INTENTS, '');
  } catch (err) {
    // Repli : intents privilégiés refusés par Discord → connexion minimale
    if (String(err.message || err).toLowerCase().includes('intent')) {
      try {
        return await connect(botId, record, [GatewayIntentBits.Guilds],
          '⚠️ Intents à activer : dans le portail développeur Discord (onglet Bot), activez « SERVER MEMBERS INTENT » et « MESSAGE CONTENT INTENT », puis redémarrez ce bot. Sans eux, les commandes et événements ne fonctionnent pas.');
      } catch (err2) {
        throw err2;
      }
    }
    throw err;
  }
}

// 🧊 Pause anti-refroidissement (fonction PURE, testable) : après plusieurs
// échecs consécutifs de la passerelle, marteler Discord PROLONGE le blocage
// de l'IP. Pause : 10 min au 3e échec, puis 20 min maximum — un essai toutes
// les 20 min est déjà ultra-respectueux (~3/heure) et permet de revenir en
// ligne au plus vite dès que le blocage se lève. Remise à zéro dès la
// première connexion réussie. L'état est PERSISTANT (base de données) : un
// redéploiement ne remet pas le compteur à zéro.
function gatewayPauseMs(failCount) {
  if (failCount < 3) return 0;
  return Math.min(10 * 60000 * Math.pow(2, failCount - 3), 20 * 60000);
}
const GW_KEY = 'gw_fail_state';
function readGwState() {
  try { return JSON.parse(store.settings.get(GW_KEY) || '{}') || {}; } catch { return {}; }
}

function getGatewayCooldown() {
  const gw = readGwState();
  if (!gw.until || Date.now() >= gw.until) return null;
  return gw;
}

async function connect(botId, record, intents, degradedHint) {
  // 🧊 Pause en cours ? On refuse poliment (le chien de garde réessaiera).
  // Une pause héritée d'un ancien barème plus sévère est raccourcie au
  // plafond actuel (20 min pour passerelle, 45 min max si Discord a donné un
  // Retry-After HTTP 429 explicite) pour ne jamais marteler l'IP inutilement.
  const gw = readGwState();
  if (gw.until) {
    const capMs = gw.reason === 'rate-limit' ? startupQueue.MAX_COOLDOWN_MS : 20 * 60000;
    const maxUntil = Date.now() + capMs;
    if (gw.until > maxUntil) {
      gw.until = maxUntil;
      try { store.settings.set(GW_KEY, JSON.stringify(gw)); } catch {}
    }
    if (Date.now() < gw.until) {
      const waitMin = Math.ceil((gw.until - Date.now()) / 60000);
      const label = gw.reason === 'rate-limit' ? 'limite IP Discord 429' : `${gw.count || 0} échecs passerelle consécutifs`;
      throw new Error(`pause anti-refroidissement — reprise dans ~${waitMin} min (${label})`);
    }
  }

  const restProxy = startupQueue.resolveRestProxy();
  const clientOpts = {
    intents,
    // Partials : Message/Reaction pour le starboard sur d'anciens messages,
    // GuildMember/User pour que guildMemberRemove arrive MÊME si le membre
    // n'était pas en cache (sans ça : événements de DÉPART silencieusement
    // jetés par discord.js → messages d'au revoir jamais envoyés).
    partials: [Partials.Channel, Partials.Message, Partials.Reaction, Partials.GuildMember, Partials.User],
    presence: { status: record.status_type || 'online' },
  };
  if (restProxy) {
    clientOpts.rest = { api: restProxy };
    console.log(`[BotDev] 🌐 bot ${botId} : proxy REST Discord configuré`);
  }
  const client = new Client(clientOpts);

  // 🛡️ Bouclier REST global : tout HTTP 429 remonté par @discordjs/rest active
  // la pause globale persistante (même en cas de redéploiement Render immédiat).
  if (client.rest && typeof client.rest.on === 'function') {
    client.rest.on('rateLimited', (info) => {
      try {
        const waitMs = Number((info && (info.timeToReset ?? info.retryAfter)) || 0);
        const route = String((info && (info.route || info.url)) || 'discord-rest').slice(0, 120);
        const isGlobal = Boolean(info && info.global);
        startupQueue.recordRestRateLimit({ retryAfterMs: waitMs, global: isGlobal, route }, { store });
        try { require('../resilience').recordFailure('discord-429'); } catch {}
        if (isGlobal || waitMs >= 5000) {
          console.warn(`[BotDev] 🧊 HTTP 429 REST détecté (bot ${botId}, ${isGlobal ? 'GLOBAL' : route}) — pause ~${Math.ceil(Math.max(waitMs, 2000) / 1000)}s`);
          try { require('../health').recordError('discord-429', `${isGlobal ? 'GLOBAL ' : ''}${route}`.slice(0, 180)); } catch {}
        }
      } catch {}
    });
  }

  const entry = { client, record };
  entry.startedAt = Date.now();
  clients.set(botId, entry);

  attachListeners(botId, entry);

  try {
    // ⏱️ Timeout de connexion PATIENT (5 min) : pendant un refroidissement,
    // Discord accepte parfois la connexion très lentement (>90 s). Abandonner
    // trop tôt créait des « clients zombies » : la connexion aboutissait
    // APRÈS notre abandon, recevait les commandes des membres mais n'était
    // plus enregistrée → « L'application ne répond pas » partout.
    console.log(`[BotDev] 🔌 bot ${botId} : connexion à Discord…`);
    await Promise.race([
      client.login(record.token),
      new Promise((_, reject) => setTimeout(
        () => reject(new Error('Connexion Discord trop longue (>5 min) — passerelle injoignable ou refroidissement en cours')),
        300000
      ).unref()),
    ]);
    console.log(`[BotDev] 🔌 bot ${botId} : connecté ✅`);
    try { store.settings.set(GW_KEY, '{}'); } catch {} // compteur d'échecs remis à zéro
    store.bots.update(botId, { enabled: 1, last_error: degradedHint });
    return { already: false, degraded: !!degradedHint };
  } catch (err) {
    console.log(`[BotDev] 🔌 bot ${botId} : échec de connexion — ${String(err.message || err).slice(0, 140)}`);
    // 🔍 v406i — DIAGNOSTIC RÉSEAU AUTOMATIQUE + REFROIDISSEMENT INTELLIGENT.
    // Si Discord renvoie HTTP 429 avec Retry-After, on respecte exactement
    // la fenêtre demandée au lieu de marteler l'API toutes les minutes.
    let reseau = null;
    try {
      reseau = await require('../netprobe').mesurer({ force: true });
      const detail = (reseau.cibles || [])
        .map((c) => `${c.libelle} ${c.joignable ? 'joignable (' + c.http + ', ' + c.ms + ' ms)' : 'INJOIGNABLE (' + c.erreur + ')'}`)
        .join(' · ');
      console.log(`[BotDev] 🔍 réseau : ${reseau.etat} — ${detail}`);
      try { require('../health').recordError('reseau', `${reseau.etat} : ${detail}`.slice(0, 200)); } catch {}
    } catch (e) {
      console.log('[BotDev] 🔍 réseau : sonde indisponible —', (e && e.message) || e);
    }

    const rateCooldown = startupQueue.computeRateLimitCooldown(err && err.message, reseau, Date.now());
    if (rateCooldown) {
      try {
        const st = readGwState();
        const count = (st.count || 0) + 1;
        store.settings.set(GW_KEY, JSON.stringify({ count, until: rateCooldown.until, reason: 'rate-limit' }));
        console.log(`[BotDev] 🧊 bot ${botId} : limite IP Discord (HTTP 429) — pause automatique de ~${Math.ceil(rateCooldown.waitMs / 60000)} min avant nouvel essai`);
      } catch {}
    } else if (String(err.message || '').includes('trop longue')) {
      try {
        const st = readGwState();
        const count = (st.count || 0) + 1;
        const pause = gatewayPauseMs(count);
        store.settings.set(GW_KEY, JSON.stringify({ count, until: pause ? Date.now() + pause : 0, reason: 'gateway' }));
        if (pause) console.log(`[BotDev] 🧊 bot ${botId} : ${count} échecs passerelle consécutifs — pause de ${Math.round(pause / 60000)} min pour laisser le refroidissement se lever`);
      } catch {}
    }
    clients.delete(botId);
    // 🧟 Anti-zombie : démontage COMPLET — on retire tous les écouteurs
    // (un zombie qui se connecterait quand même après coup ne ferait plus
    // rien) et on programme sa destruction s'il finit par aboutir.
    try { client.removeAllListeners(); } catch {}
    try {
      client.once('clientReady', () => { try { client.destroy(); } catch {} });
    } catch {}
    try { client.destroy(); } catch {}
    store.bots.update(botId, { enabled: 0, last_error: friendlyError(err) });
    throw err;
  }
}

function friendlyError(err) {
  const msg = String(err.message || err);
  if (msg.includes('Used disallowed intents')) return 'Intents non activés : activez "MESSAGE CONTENT" et "SERVER MEMBERS" dans le portail développeur Discord.';
  if (msg.toLowerCase().includes('invalid') || msg.toLowerCase().includes('token')) return 'Token invalide. Vérifiez le token dans le portail développeur Discord.';
  return msg.slice(0, 300);
}

// ---------------------- Garde d'interaction (anti-crash / anti-blocage) ----------------------
// TOUTE interaction passe par cette garde :
//  - erreur dans un gestionnaire → réponse polie, le bot ne plante JAMAIS
//  - trop lent (15 s) → réponse « patiente un instant » + le traitement
//    continue en arrière-plan (plus jamais d'action « calée » sans réponse)
//  - aucun gestionnaire (commande pas encore synchronisée…) → réponse d'attente
// 🛡️ v304 — AUDIT GLOBAL DES RÉPONSES V2 : TOUT reply/update/editReply/
// followUp portant un panneau Components V2 est validé contre les vraies
// limites Discord AVANT l'envoi. En cas de violation, le payload est
// remplacé par une réponse saine et l'erreur est journalisée dans
// /api/health/bot. Un seul point de passage protège TOUS les modules
// (commandes, tickets, giveaways, événements, jeux…) — la classe de bug
// « COMPONENT_MAX_TOTAL_COMPONENTS_EXCEEDED » (incident /help du 14/09)
// ne peut plus atteindre Discord, et chaque cas devient diagnostiquable.
// Exporté pour les tests automatiques.
function wrapInteractionAudit(i) {
  try {
    const uiMod = require('./ui');
    const FLAG_V2 = 1 << 15; // MessageFlags.IsComponentsV2
    const auditArgs = (method, args) => {
      try {
        const p = args && args.length ? args[0] : null;
        if (!p || typeof p !== 'object' || !Array.isArray(p.components) || !p.components.length) return args;
        if (!(Number(p.flags || 0) & FLAG_V2)) return args;
        const violations = uiMod.v2Audit(p);
        if (!violations.length) return args;
        const qui = String(i.commandName || i.customId || '?').slice(0, 60);
        console.error(`[BotDev] 🛡️ Réponse V2 hors limites remplacée (${qui}) : ${violations.join(' · ').slice(0, 180)}`);
        try { require('../health').recordError('panneau-invalide', `${qui}: ${violations[0]}`.slice(0, 200)); } catch {}
        const excuse = '⚠️ Cette réponse dépassait les limites d\'affichage de Discord — le problème a été enregistré. Réessayez.';
        // update/editReply modifient un message EXISTANT : s'il était en V2,
        // Discord interdit d'en sortir → la réponse de repli reste un panneau V2.
        if (method === 'update' || method === 'editReply') {
          return [uiMod.v2panel({ variant: 'warning', description: excuse, footer: false, sections: false })];
        }
        return [{ content: excuse, ephemeral: true }];
      } catch { return args; }
    };
    for (const method of ['reply', 'update', 'editReply', 'followUp']) {
      if (typeof i[method] !== 'function') continue;
      const orig = i[method].bind(i);
      i[method] = (...args) => orig(...auditArgs(method, args));
    }
  } catch {}
  return i;
}

async function guardInteraction(botId, entry, i, timeoutMs = 15000) {
  wrapInteractionAudit(i);
  // 🛡️ v406i — ACCUSÉ GARANTI : si aucun gestionnaire n'a répondu dans 1,2 s,
  // Hoxera accuse réception lui-même. Discord laisse alors 15 minutes, plus 3
  // secondes, et « L'application n'a pas répondu à temps » ne peut plus
  // apparaître à cause d'un traitement lent (création de salon, MP, rôles…).
  let ack = null;
  try { ack = require('./interactionAck').armer(i); } catch { ack = null; }
  // 🌍 Messages dans la langue du serveur
  const lang = (() => {
    try {
      const i18n = require('../i18n');
      return i18n.langForGuild(i.guild ? i.guild.id : null);
    } catch { return 'fr'; }
  })();
  const t = (key) => {
    try { return require('../i18n').t(lang, key); } catch { return key; }
  };
  // 📉 Mode dégradé CRITIQUE : Discord est saturé → on répond immédiatement
  // « très occupé » au lieu de laisser l'interaction expirer en silence.
  try {
    const resilience = require('../resilience');
    if (resilience.shouldDeferReplies() && i.isChatInputCommand && i.isChatInputCommand()) {
      await i.reply({ content: t('guard_busy'), ephemeral: true }).catch(() => {});
      return;
    }
  } catch {}

  const work = (async () => {
    try {
      // 📊 Statistique d'utilisation : 1 compteur par commande et par jour
      try {
        if (i.isChatInputCommand && i.isChatInputCommand() && i.commandName) {
          store.cmdStats.bump(botId, i.guild ? i.guild.id : 'dm', i.commandName, new Date().toISOString().slice(0, 10));
        }
      } catch { /* jamais bloquant */ }
      // 🖱️ v259 — menus contextuels (clic droit) et modale de raison :
      // traités AVANT tous les autres gestionnaires, aucun ne les connaît.
      try {
        const ctxm = require('./contextmenus');
        if (await ctxm.handleInteraction(botId, entry, i)) return;
      } catch (e) { console.error('[BotDev] context menus:', (e && e.message) || e); }
      // ✅ v290 — bouton « Je suis humain » du panneau de vérification
      try {
        if (i.isButton && i.isButton() && String(i.customId || '').startsWith('hxver:')) {
          if (await require('./verification').handleButton(botId, i)) return;
        }
      } catch (e) { console.error('[BotDev] verification:', (e && e.message) || e); }
      // 📜 v362 — bouton « J'accepte les règles » du panneau de règles
      try {
        if (i.isButton && i.isButton() && String(i.customId || '').startsWith('hxrules:')) {
          if (await require('./rules').handleButton(botId, i)) return;
        }
      } catch (e) { console.error('[BotDev] rules:', (e && e.message) || e); }
      // 🎁 v292 — bouton « 👥 Participants » des giveaways
      try {
        if (i.isButton && i.isButton() && String(i.customId || '').startsWith('hxgw:')) {
          if (await require('./giveaway').handleParticipants(botId, i)) return;
        }
      } catch (e) { console.error('[BotDev] giveaway participants:', (e && e.message) || e); }
      // 📚 v262 — menu déroulant du centre d'aide : la sélection met à jour
      // le panneau sur place (i.update), aucun autre gestionnaire ne la connaît.
      try {
        const premade = require('./premade');
        if (await premade.handleHelpSelect(botId, entry, i)) return;
      } catch (e) { console.error('[BotDev] help select:', (e && e.message) || e); }
      const extra = require('./extra');
      // ⚠️ Bug historique corrigé (introduit en v1.50 le 17/08) : l'appel
      // passait (botId, i) alors que la fonction attend (botId, entry, i) —
      // l'interaction arrivait dans le paramètre « entry » et TOUTES les
      // interactions du module extra plantaient en silence.
      const extraHandled = await extra.handleInteraction(botId, entry, i);
      if (extraHandled) return;
      const { handleInteraction: handleGuildEvents } = require('./guildEvents');
      const eventsHandled = await handleGuildEvents(botId, entry, i);
      if (eventsHandled) return;
      const { dispatchPanels } = require('./panels');
      const handled = await dispatchPanels(botId, i);
      if (handled) return;
      const { runInteractionHandler } = require('./engine');
      await runInteractionHandler(botId, entry, i);
      // Filet de sécurité : si AUCUN gestionnaire n'a répondu (commande pas encore
      // synchronisée, nom inconnu…), on répond quand même pour éviter le
      // « L'application ne répond pas » de Discord.
      if (i.isChatInputCommand() && !i.replied && !i.deferred) {
        // 🛡️ v302 — chaque occurrence devient VISIBLE dans /api/health/bot :
        // avant, ce garde-fou se déclenchait en silence et le diagnostic
        // dépendait uniquement du signalement des utilisateurs.
        try { require('../health').recordError('commande-sans-reponse', `/${i.commandName || '?'} (guilde ${i.guildId || 'MP'})`); } catch {}
        await i.reply({
          content: t('guard_not_ready'),
          ephemeral: true,
        }).catch(() => {});
        // 🛡️ v301 — auto-réparation immédiate : une commande sans réponse
        // = commandes probablement pas (ou mal) synchronisées. On relance un
        // resync global + celui du serveur tout de suite (au lieu d'attendre
        // le cycle de 10 min), avec un throttle de 60 s par bot pour ne jamais
        // mitrailler l'API Discord.
        try {
          const now = Date.now();
          const last = guardResync.get(botId) || 0;
          if (now - last > 60000) {
            guardResync.set(botId, now);
            syncGlobalCommands(botId).catch(() => {});
            if (i.guildId) syncSlashCommands(botId, i.guildId, true).catch(() => {});
          }
        } catch {}
      }
    } catch (e) {
      console.error('[BotDev] interaction error:', (e && e.message) || e);
      try { require('../health').recordError('interaction', (e && e.message) || e); } catch {}
      // 📉 Seules les erreurs de débit/réseau alimentent le circuit breaker
      try {
        const resilience = require('../resilience');
        if (resilience.isRateOrNetwork(e)) resilience.recordFailure('interaction');
      } catch {}
      try {
        if (typeof i.isRepliable === 'function' && i.isRepliable() && !i.replied && !i.deferred) {
          await i.reply({ content: t('guard_error'), ephemeral: true });
        }
      } catch {}
    }
  })();

  const timeout = new Promise((resolve) => setTimeout(() => resolve('TIMEOUT'), timeoutMs));
  const result = await Promise.race([work, timeout]);
  // La garde d'accusé n'a plus rien à faire : la réponse est partie (ou la
  // garde de lenteur a déjà parlé).
  try { if (ack) ack.annuler(); } catch {}
  if (result === 'TIMEOUT') {
    const id = String(i.customId || i.commandName || '?').slice(0, 80);
    console.error(`[BotDev] ⏱️ Interaction trop lente (bot ${botId}, id=${id})`);
    // 🛡️ v406i — un clic lent devient MESURABLE (avant : uniquement une ligne
    // dans les journaux Render, invisible pour le dashboard).
    try { require('../health').recordError('interaction-lente', `${id} > ${Math.round(timeoutMs / 1000)} s`); } catch {}
    try {
      if (typeof i.isRepliable === 'function' && i.isRepliable() && !i.replied && !i.deferred) {
        await i.reply({ content: t('guard_slow'), ephemeral: true }).catch(() => {});
      }
    } catch {}
  }
}

async function logoutBot(botId) {
  const entry = clients.get(botId);
  if (!entry) return;
  if (entry.presenceTimer) { clearInterval(entry.presenceTimer); entry.presenceTimer = null; }
  try { entry.client.destroy(); } catch {}
  clients.delete(botId);
  // v249 — purger les sessions vocales de ce bot : le client est détruit, ses
  // objets guild/membres deviennent inutilisables.
  try { require('./xp').oublierBot(botId); } catch {}
  store.bots.update(botId, { enabled: 0, last_error: '' });
}

// 🔄 Reconnexion FORCÉE : détruit toute connexion morte et repart de zéro.
// (Sans ça, une session Discord morte restait dans la mémoire et loginBot
// croyait le bot « déjà connecté » → le bot restait hors ligne pour toujours.)
async function reconnectBot(botId) {
  const existing = clients.get(botId);
  if (existing) {
    if (existing.presenceTimer) { clearInterval(existing.presenceTimer); existing.presenceTimer = null; }
    try { existing.client.destroy(); } catch {}
    clients.delete(botId);
    try { require('./xp').oublierBot(botId); } catch {}   // v249
  }
  store.bots.update(botId, { enabled: 1 });
  return loginBot(botId);
}

// Arrêt complet au shutdown du serveur : on coupe les connexions SANS
// marquer les bots désactivés, pour qu'ils se reconnectent au prochain démarrage.
async function stopAll() {
  for (const [id, entry] of clients) {
    if (entry.presenceTimer) { clearInterval(entry.presenceTimer); entry.presenceTimer = null; }
    try { entry.client.destroy(); } catch {}
    clients.delete(id);
    try { require('./xp').oublierBot(id); } catch {}   // v249
  }
}

// ---------------------- Écouteurs ----------------------
function attachListeners(botId, entry) {
  const { client } = entry;

  client.once('clientReady', async () => {
    const record = store.bots.get(botId);
    try {
      const me = client.user;
      store.bots.update(botId, {
        // v378 — Discord n'affiche plus de discriminateur (#1234) depuis 2023.
        // Cette ligne écrivait « Nom#2500 », ou pire « Nom# » quand le
        // discriminateur vaut « 0 ». On ne garde que le pseudo.
        bot_username: me ? String(me.username || '') : '',
        avatar_url: me ? me.displayAvatarURL({ size: 128 }) : '',
      });
      applyPresence(record);

      // 🛡️ File d'attente séquentielle anti-429 : au lieu d'envoyer des
      // dizaines d'appels REST en rafale dès la connexion, chaque étape passe
      // l'une après l'autre avec un espacement régulier et frein automatique.
      const tasks = [];
      // 1) Tâches globales prioritaires
      tasks.push({
        label: 'global-commands',
        run: () => syncGlobalCommands(botId, { startup: true, respectCooldown: true }),
      });
      tasks.push({
        label: 'bot-about',
        run: () => applyBotAbout(botId, entry),
      });
      tasks.push({
        label: 'vt-emotes',
        run: () => require('./extra').ensureVtEmotes(botId, null),
      });
      tasks.push({
        label: 'bot-banner',
        optionalOnRateLimit: true,
        run: async () => {
          const meInfo = await entry.client.rest.get('/users/@me');
          if (meInfo && meInfo.banner) {
            store.settings.set('profile_banner_url', `https://cdn.discordapp.com/banners/${meInfo.id}/${meInfo.banner}.png?size=1024`);
          }
        },
      });

      // 2) Tâches par serveur : strictement en file (1 serveur après l'autre)
      let guildCount = 0;
      const nativeAutomod = require('./nativeAutomod');
      const community = require('./community');
      for (const g of client.guilds.cache.values()) {
        guildCount += 1;
        tasks.push({
          label: `slash-cleanup:${g.id}`,
          run: () => syncSlashCommands(botId, g.id, true),
        });
        tasks.push({
          label: `bot-role:${g.id}`,
          optionalOnRateLimit: true,
          run: () => syncBotRoleName(botId, client, g),
        });
        tasks.push({
          label: `automod:${g.id}`,
          run: () => nativeAutomod.syncGuild(botId, g, { client }),
        });
        tasks.push({
          label: `invites:${g.id}`,
          optionalOnRateLimit: true,
          run: () => community.cacheInvites(botId, g),
        });
      }

      console.log(`[BotDev] 🛡️ bot ${botId} : file séquentielle anti-429 prête (${tasks.length} tâches sur ${guildCount} serveur(s))`);
      const qStats = await startupQueue.runSequentialQueue(tasks, {
        initialDelayMs: 1500,
        gapMs: 500,
        jitterMs: 250,
        store,
        shouldContinue: () => {
          const live = clients.get(botId);
          return Boolean(live && live.client === client && client.isReady());
        },
        onTaskError: (label, err) => {
          console.error(`[BotDev] file démarrage (${label}, bot ${botId}) :`, (err && err.message) || err);
        },
      });
      console.log(`[BotDev] 🛡️ bot ${botId} : file terminée (${qStats.ran} ok, ${qStats.skipped} délestée(s), ${qStats.errors} err, ${qStats.pausedOnRateLimit} pause(s)${qStats.stoppedEarly ? ', interrompue' : ''})`);
    } catch (e) { console.error(`[BotDev] ready error (bot ${botId}):`, e.message); }
  });

  client.on('messageCreate', (m) => {
    const extra = require('./extra');
    extra.trackMessage(botId, m);
    // 🧩 Captcha : le nouveau membre recopie le code dans le salon dédié.
    require('./verification').onMessage(botId, m).catch(() => {});
    // 🌙 Statut AFK (v188) : sort l'auteur de l'AFK + prévient les mentions
    extra.onMessage(botId, m).catch(() => {});
    // 📌 Sticky (v276) : message épinglé qui remonte en bas du salon
    require('./sticky').onMessage(botId, m).catch(() => {});
    // 💬 Modmail (v196) : messages privés → serveur, réponses staff → MP
    require('./modmail').onMessage(botId, m).catch((e) => console.error('[BotDev] modmail:', (e && e.message) || e));
    const { runMessageHandler } = require('./engine');
    runMessageHandler(botId, entry, m).catch(e => console.error('[BotDev] message error:', e.message));
  });

  client.on('messageDelete', (m) => {
    const { trackDeleted } = require('./extra');
    trackDeleted(botId, m);
    // 📋 Journal d'audit : messages supprimés (sauf ceux de l'auto-mod, déjà tracés)
    try { require('./auditLog').onMessageDelete(botId, m); } catch (e) { console.error('[BotDev] audit msgDelete:', e.message); }
    try { require('./sticky').onMessageDelete(botId, m); } catch {}
  });

  client.on('messageDeleteBulk', (msgs) => {
    try { require('./auditLog').onMessageDeleteBulk(botId, msgs); } catch (e) { console.error('[BotDev] audit bulk:', e.message); }
  });

  client.on('messageUpdate', (oldMsg, newMsg) => {
    try { require('./auditLog').onMessageUpdate(botId, oldMsg, newMsg); } catch (e) { console.error('[BotDev] audit msgUpdate:', e.message); }
  });

  client.on('guildMemberUpdate', (oldMember, newMember) => {
    try { require('./auditLog').onGuildMemberUpdate(botId, oldMember, newMember); } catch (e) { console.error('[BotDev] audit memberUpdate:', e.message); }
    // 🚀 v265 — récompenses boosters Nitro : rôle donné/retiré + remerciement.
    try { require('./boostRewards').onMemberUpdate(botId, oldMember, newMember).catch((e) => console.error('[Hoxera] boost update :', e.message)); } catch (e) { console.error('[BotDev] boostRewards :', e.message); }
  });

  client.on('channelCreate', (c) => {
    try { require('./auditLog').onChannelCreate(botId, c); } catch (e) { console.error('[BotDev] audit chCreate:', e.message); }
    // 🔒 v293 — vérification : un salon créé pendant l'isolation est masqué aux non-vérifiés
    try { require('./verification').onChannelCreate(botId, c).catch(() => {}); } catch (e) { console.error('[BotDev] verif chCreate:', e.message); }
    // 🛡️ v242 anti-nuke : création de salon en série (un script de nuke en
    // recrée souvent des dizaines pour y coller des liens d'arnaque).
    try { require('./antinuke').note(botId, c.guild, 'channel_create', `#${c.name}`, c); } catch (e) { console.error('[BotDev] antinuke chCreate:', e.message); }
  });

  client.on('channelDelete', (c) => {
    try { require('./auditLog').onChannelDelete(botId, c); } catch (e) { console.error('[BotDev] audit chDelete:', e.message); }
    // 🛡️ v242 anti-nuke : suppression de salon
    try { require('./antinuke').note(botId, c.guild, 'channel_delete', `#${c.name}`, c); } catch (e) { console.error('[BotDev] antinuke chDelete:', e.message); }
  });

  client.on('channelUpdate', (oldC, newC) => {
    try { require('./auditLog').onChannelUpdate(botId, oldC, newC); } catch (e) { console.error('[BotDev] audit chUpdate:', e.message); }
  });

  client.on('threadCreate', (t) => {
    try { require('./auditLog').onThreadCreate(botId, t); } catch (e) { console.error('[BotDev] audit thCreate:', e.message); }
  });

  client.on('threadDelete', (t) => {
    try { require('./auditLog').onThreadDelete(botId, t); } catch (e) { console.error('[BotDev] audit thDelete:', e.message); }
  });

  client.on('roleCreate', (r) => {
    try { require('./auditLog').onRoleCreate(botId, r); } catch (e) { console.error('[BotDev] audit roleCreate:', e.message); }
    // 🛡️ v242 anti-nuke : création de rôles en série
    try { require('./antinuke').note(botId, r.guild, 'role_create', `@${r.name}`); } catch (e) { console.error('[BotDev] antinuke roleCreate:', e.message); }
  });

  client.on('roleDelete', (r) => {
    try { require('./auditLog').onRoleDelete(botId, r); } catch (e) { console.error('[BotDev] audit roleDelete:', e.message); }
    // 🛡️ v242 anti-nuke : suppression de rôle
    try { require('./antinuke').note(botId, r.guild, 'role_delete', `@${r.name}`); } catch (e) { console.error('[BotDev] antinuke roleDelete:', e.message); }
  });

  client.on('roleUpdate', (oldR, newR) => {
    try { require('./auditLog').onRoleUpdate(botId, oldR, newR); } catch (e) { console.error('[BotDev] audit roleUpdate:', e.message); }
    // 🛡️ v242 anti-nuke : seule l'élévation de privilèges est surveillée.
    // Un changement de couleur ou de nom ne doit pas déclencher la protection.
    try {
      const had = !!(oldR && oldR.permissions && oldR.permissions.has('Administrator'));
      const has = !!(newR && newR.permissions && newR.permissions.has('Administrator'));
      if (has && !had) require('./antinuke').note(botId, newR.guild, 'role_update', `@${newR.name} → Administrateur`);
    } catch (e) { console.error('[BotDev] antinuke roleUpdate:', e.message); }
  });

  // 🛡️ v242 anti-nuke : permissions de salon modifiées en série. C'est par là
  // qu'un nuke rend les salons invisibles à tout le monde. Wick surveille ces
  // « channel permission overrides » explicitement.
  client.on('channelUpdate', (oldC, newC) => {
    try {
      if (!oldC || !newC || !newC.guild) return;
      const a = oldC.permissionOverwrites && oldC.permissionOverwrites.cache;
      const b = newC.permissionOverwrites && newC.permissionOverwrites.cache;
      if (!a || !b) return;
      let changed = a.size !== b.size;
      if (!changed) {
        for (const [id, ov] of b) {
          const prev = a.get(id);
          if (!prev || String(prev.allow) !== String(ov.allow) || String(prev.deny) !== String(ov.deny)) { changed = true; break; }
        }
      }
      if (changed) require('./antinuke').note(botId, newC.guild, 'overwrite', `#${newC.name}`);
    } catch (e) { console.error('[BotDev] antinuke overwrite:', e.message); }
  });

  // 🛡️ v242 anti-nuke : suppression d'emojis en série (Firewall a f.setemojiq)
  client.on('emojiDelete', (emoji) => {
    try { if (emoji && emoji.guild) require('./antinuke').note(botId, emoji.guild, 'emoji', `:${emoji.name}:`); }
    catch (e) { console.error('[BotDev] antinuke emoji:', e.message); }
  });

  client.on('guildUpdate', (oldG, newG) => {
    try { require('./auditLog').onGuildUpdate(botId, oldG, newG); } catch (e) { console.error('[BotDev] audit guildUpdate:', e.message); }
  });

  client.on('webhooksUpdate', (c) => {
    try { require('./auditLog').onWebhooksUpdate(botId, c); } catch (e) { console.error('[BotDev] audit webhooks:', e.message); }
    // 🛡️ v242 anti-nuke : spam de webhooks
    try { if (c && c.guild) require('./antinuke').note(botId, c.guild, 'webhook', `#${c.name}`); } catch (e) { console.error('[BotDev] antinuke webhook:', e.message); }
  });

  client.on('voiceStateUpdate', (oldState, newState) => {
    const { onVoiceState } = require('./extra');
    onVoiceState(botId, entry, oldState, newState);
    // 📋 Journal d'audit : connexions / déconnexions / déplacements vocaux
    try { require('./auditLog').onVoiceState(botId, oldState, newState); } catch (e) { console.error('[BotDev] audit voice:', e.message); }
    // 🎙️ v249 XP vocale : ouvre / ferme / déplace la session de présence.
    // Le versement lui-même est fait par un battement périodique dans xp.js —
    // un membre peut rester connecté des heures sans déclencher cet événement.
    try { require('./xp').onVoiceState(botId, oldState, newState); } catch (e) { console.error('[BotDev] xp vocale:', e.message); }
  });

  client.on('interactionCreate', (i) => {
    guardInteraction(botId, entry, i).catch((e) => console.error('[BotDev] interaction guard:', (e && e.message) || e));
  });

  client.on('guildMemberAdd', (member) => {
    // 🛡️ v242 anti-nuke : ajout d'un bot. Wick surveille « les bots ajoutés par
    // des membres du staff non autorisés » : le bot n'est pas le coupable, c'est
    // celui qui l'a invité. L'auteur est lu dans le journal d'audit (type BotAdd).
    try {
      if (member && member.user && member.user.bot) {
        require('./antinuke').note(botId, member.guild, 'bot_add', member.user.tag || '');
      }
    } catch (e) { console.error('[BotDev] antinuke botAdd:', e.message); }
    // 🚫 v213 — Re-ban automatique : un membre encore en blacklist ACTIVE du
    // serveur (barème Auto-Mod) est re-banni immédiatement à son retour.
    try {
      const bl = store.memberBlacklist.get(botId, member.guild.id, member.id);
      if (bl && Number(bl.active) === 1) {
        const why = `Blacklist Auto-Mod active · ${String(bl.rule || bl.reason || 'règle Auto-Mod').slice(0, 200)}`;
        member.ban({ reason: why }).catch(() => {});
        return;
      }
    } catch { /* le re-ban ne doit jamais casser l'arrivée normale */ }
    // 📨 Attribution de l'invitation AVANT tout (le relevé doit être frais)
    // Captcha d'abord, puis bienvenue : sinon le message d'accueil part trop tôt.
    (async () => {
      const community = require('./community');
      await community.onMemberJoinInvites(botId, member).catch(() => {});
      try { await require('./verification').onJoin(botId, member); } catch { }
      const { runJoinEvent } = require('./events');
      await runJoinEvent(botId, member).catch(e => console.error('[BotDev] join event error:', e.message));
    })().catch((e) => console.error('[BotDev] join:', e && e.message));
  });

  client.on('guildMemberRemove', (member) => {
    const { runLeaveEvent } = require('./events');
    runLeaveEvent(botId, member).catch(e => console.error('[BotDev] leave event error:', e.message));
    try { require('./verification').onMemberLeave(botId, member).catch(() => {}); } catch {}
    // 🛡️ v242 anti-nuke : expulsion de masse. Cet événement se déclenche aussi
    // pour les départs volontaires ; seul le journal d'audit distingue les deux,
    // et un départ normal ne produit aucune entrée « kick » donc aucun comptage.
    try { require('./antinuke').note(botId, member.guild, 'kick', member.user ? member.user.tag : ''); } catch (e) { console.error('[BotDev] antinuke kick:', e.message); }
    // 📨 v291 : anti fausses invitations — l'invite ne compte plus si le membre part trop tôt
    try { require('./invites').onMemberLeave(botId, member.guild, member).catch(() => {}); } catch (e) { console.error('[BotDev] invites leave:', e.message); }
  });

  // 🛡️ v242 anti-nuke : bannissement de masse (événement ajouté en v242)
  client.on('guildBanAdd', (guild, user) => {
    try { require('./antinuke').note(botId, guild, 'ban', user ? user.tag : ''); } catch (e) { console.error('[BotDev] antinuke ban:', e.message); }
  });

  // Nouveau serveur : synchronise les commandes avec retries automatiques
  // (les commandes slash apparaissent ainsi dès l'ajout du bot)
  // ⭐ Starboard : réactions étoile ajoutées/retirées
  client.on('messageReactionAdd', (reaction, user) => {
    const community = require('./community');
    community.onReaction(botId, reaction).catch(() => {});
    // 🎭 v277 — rôles par réaction (ignore les messages non déclarés)
    require('./reactionroles').onReaction(botId, reaction, user, 'add').catch(() => {});
    // 🎁 v292 — conditions de participation aux giveaways (rôle / niveau requis)
    require('./giveaway').onReaction(botId, reaction, user).catch(() => {});
  });
  client.on('messageReactionRemove', (reaction, user) => {
    const community = require('./community');
    community.onReaction(botId, reaction).catch(() => {});
    require('./reactionroles').onReaction(botId, reaction, user, 'remove').catch(() => {});
  });

  // 📨 Traqueur d'invitations : cache tenu à jour en continu
  client.on('inviteCreate', (invite) => {
    const community = require('./community');
    if (invite.guild) community.cacheInvites(botId, invite.guild).catch(() => {});
  });
  client.on('inviteDelete', (invite) => {
    const community = require('./community');
    if (invite.guild) community.cacheInvites(botId, invite.guild).catch(() => {});
  });

  client.on('guildCreate', (guild) => {
    let attempts = 0;
    const trySync = async () => {
      attempts += 1;
      try {
        await syncSlashCommands(botId, guild.id, true);
        console.log(`[BotDev] bot ${botId} : commandes synchronisées pour le nouveau serveur ${guild.name}`);
      } catch (e) {
        if (attempts < 3) setTimeout(trySync, 5000);
        else console.error(`[BotDev] sync échouée pour ${guild.name} :`, e.message);
      }
    };
    trySync();
    // 🏷️ Rôle intégré : porter le nom actuel du bot dès l'arrivée
    syncBotRoleName(botId, client, guild).catch(() => {});
    // v396 — le bot revient sur un serveur qu'il avait quitté : le compte
    // à rebours d'effacement est annulé.
    try { require('../conservation').oublieDepart(guild.id); } catch {}
    try { const rec = store.bots.get(botId); if (rec) applyPresence(rec, { keepIndex: true }); } catch {}
  });

  // v396 — le bot quitte un serveur : on note la date. Ses données sont
  // effacées 30 jours plus tard s'il n'est pas revenu (server/conservation.js).
  // Rien n'est supprimé ici : un départ peut être un simple retrait suivi
  // d'une réinvitation, et le serveur garde la main.
  client.on('guildDelete', (guild) => {
    try { require('../conservation').noteDepartServeur(botId, guild.id); } catch (e) { console.error('[Hoxera] départ serveur :', e.message); }
    try { const rec = store.bots.get(botId); if (rec) applyPresence(rec, { keepIndex: true }); } catch {}
  });

  client.on('error', (err) => {
    console.error(`[BotDev] client error (bot ${botId}):`, err.message);
    store.bots.update(botId, { last_error: friendlyError(err) });
  });

  // 🛡️ v406i — la passerelle devient OBSERVABLE. Le 12 décembre, le bot est
  // resté hors ligne 20 minutes sans qu'aucune ligne n'explique pourquoi :
  // les déconnexions et les tentatives de reconnexion n'étaient pas
  // journalisées. Désormais chaque coupure dit son code Discord et chaque
  // reconnexion réussie s'affiche. Rien n'est envoyé à Discord ici, donc une
  // passerelle morte ne bloque jamais ces lignes.
  try {
    client.on('shardDisconnect', (event, shardId) => {
      const code = event && event.code != null ? event.code : '?';
      const raison = event && event.reason ? String(event.reason).slice(0, 80) : '';
      console.warn(`[BotDev] 🔌 bot ${botId} : déconnexion passerelle (shard ${shardId}, code ${code}${raison ? ' — ' + raison : ''})`);
      try { require('../health').recordError('passerelle-deconnectee', `code ${code}${raison ? ' ' + raison : ''}`); } catch {}
    });
    client.on('shardReconnecting', (shardId) => {
      console.log(`[BotDev] 🔌 bot ${botId} : reconnexion à la passerelle… (shard ${shardId})`);
    });
    client.on('shardResume', (shardId, replayed) => {
      console.log(`[BotDev] 🔌 bot ${botId} : session reprise ✅ (shard ${shardId}, ${replayed} événement(s) rejoué(s))`);
    });
    client.on('shardError', (err, shardId) => {
      console.error(`[BotDev] 🔌 bot ${botId} : erreur passerelle (shard ${shardId}) — ${String((err && err.message) || err).slice(0, 140)}`);
    });
    // v259 interdit l'événement déprécié « ready » (renommé clientReady en
    // v14.27) : on réutilise le nom moderne, comme le reste du fichier.
    client.on('clientReady', () => {
      // Une connexion réussie remet le compteur d'échecs passerelle à zéro :
      // c'est ce qui évite des pauses de 10 min après un simple incident réseau.
      try { store.settings.set(GW_KEY, '{}'); } catch {}
    });
  } catch (e) {
    console.error('[BotDev] écouteurs passerelle :', e.message);
  }
}

const PRESENCE_ROTATE_MS = 3000;

function formatPresenceCount(n) {
  return Number(n || 0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');
}

function presenceFrames(client, rawText) {
  let servers = 0;
  let members = 0;
  try {
    const cache = client && client.guilds && client.guilds.cache;
    if (cache && typeof cache.values === 'function') {
      for (const g of cache.values()) {
        servers += 1;
        members += Number(g && g.memberCount) || 0;
      }
    }
  } catch {}
  const srvTxt = servers === 1 ? '1 serveur' : `${formatPresenceCount(servers)} serveurs`;
  const mbrTxt = members === 1 ? '1 personne' : `${formatPresenceCount(members)} personnes`;
  const srvProt = servers === 1 ? '1 serveur protégé' : `${formatPresenceCount(servers)} serveurs protégés`;
  const mbrProt = members === 1 ? '1 personne protégée' : `${formatPresenceCount(members)} personnes protégées`;
  const txt = String(rawText || '').trim();
  const replaceTokens = (s) => s
    .replace(/\{servers\}/gi, srvTxt)
    .replace(/\{serveurs\}/gi, srvTxt)
    .replace(/\{members\}/gi, mbrTxt)
    .replace(/\{personnes\}/gi, mbrTxt)
    .slice(0, 128);
  if (/^static:/i.test(txt)) {
    const fixed = replaceTokens(txt.replace(/^static:/i, '').trim());
    return fixed ? [fixed] : ['hoxera.is-a.dev', srvProt, mbrProt];
  }
  if (!txt || (!txt.includes('|') && !/\{(servers|serveurs|members|personnes)\}/i.test(txt))) {
    return ['hoxera.is-a.dev', srvProt, mbrProt];
  }
  const parts = txt.split('|').map((p) => replaceTokens(p.trim())).filter(Boolean);
  return parts.length ? parts : ['hoxera.is-a.dev', srvProt, mbrProt];
}

function applyPresence(record, opts = {}) {
  if (!record) return;
  const entry = clients.get(record.id);
  if (!entry) return;
  const { client } = entry;
  if (entry.presenceTimer) {
    clearInterval(entry.presenceTimer);
    entry.presenceTimer = null;
  }
  if (!opts.keepIndex) entry.presenceIndex = 0;

  const pushFrame = (advance) => {
    try {
      if (!client || !client.user) return;
      if (advance && startupQueue.isRestRateLimited(store)) return;
      const latest = (store.bots && store.bots.get && store.bots.get(record.id)) || record;
      const frames = presenceFrames(client, latest.status_text);
      if (advance) entry.presenceIndex = ((entry.presenceIndex || 0) + 1) % frames.length;
      else entry.presenceIndex = (entry.presenceIndex || 0) % frames.length;
      const label = frames[entry.presenceIndex];
      client.user.setPresence({
        status: latest.status_type || 'online',
        activities: label ? [{ name: label, type: 3 }] : [],
      });
    } catch (e) {
      console.error('[BotDev] presence error:', e.message);
    }
  };

  pushFrame(false);
  const initialFrames = presenceFrames(client, record.status_text);
  if (initialFrames.length > 1) {
    if (!opts.keepIndex) {
      console.log(`[BotDev] 🔁 bot ${record.id} : rotation présence active (${initialFrames.length} trames / ${PRESENCE_ROTATE_MS / 1000}s)`);
    }
    entry.presenceTimer = setInterval(() => pushFrame(true), PRESENCE_ROTATE_MS);
    if (entry.presenceTimer && typeof entry.presenceTimer.unref === 'function') entry.presenceTimer.unref();
  }
}

// ---------------------- Commandes slash ----------------------
// 🌍 v1.93 : TOUTES les commandes sont GLOBALES — une mise à jour = tous les
// serveurs d'un coup (y compris les serveurs futurs), zéro doublon dans le
// menu « / ». Cette fonction ne fait plus qu'une chose : retirer UNE FOIS
// les anciennes copies « par serveur » (sinon chaque commande apparaissait
// en double : version globale + version serveur, parfois périmée).
async function syncSlashCommands(botId, guildId, quiet = false) {
  if (startupQueue.isRestRateLimited(store)) return;
  const entry = clients.get(botId);
  if (!entry || !entry.client.isReady()) return;
  const record = store.bots.get(botId);
  if (!record) return;
  const key = `guild_cmds_cleared_${guildId}`;
  if (store.settings.get(key) === 'oui') return;
  const appId = record.client_id || entry.client.user.id;
  await entry.client.rest.put(
    `/applications/${appId}/guilds/${guildId}/commands`,
    { body: [] }
  );
  store.settings.set(key, 'oui');
  if (!quiet) console.log(`[BotDev] bot ${botId} : anciennes copies par serveur retirées (${guildId}) — tout est global désormais`);
}

// ---------------------- Commandes slash GLOBALES ----------------------
// TOUTES les commandes sont enregistrées globalement : elles fonctionnent
// partout (et déclenchent le badge « Supports Commands (/) »). Dans les
// serveurs, la version par serveur (synchro instantanée) prend le dessus.
// Précautions :
//  - Limite Discord : 100 commandes globales → on plafonne à 90.
//  - Limite de débit : on ne re-synchronise que si la liste a CHANGÉ (hash).
//  - Erreurs (429 / dépassement) gérées sans faire tomber le bot.
const crypto = require('crypto');

// 🧭 Décision de synchronisation globale (fonction PURE, testable) :
//  - 'sync'  : la liste voulue a changé → il faut pousser
//  - 'drift' : le hash dit « à jour » MAIS l'état réel chez Discord ne
//              correspond pas (ex: un démarrage sur base vide a écrasé la
//              liste) → il faut re-pousser. Sans cette vérification, le
//              bot fait confiance à sa mémoire pour toujours et les
//              commandes « disparues » ne reviennent JAMAIS.
//  - 'skip'  : tout est cohérent → on ne touche à rien (limite de débit)
function globalSyncDecision(storedHash, wantedHash, discordCount, wantedCount) {
  if (storedHash !== wantedHash) return 'sync';
  if (discordCount !== wantedCount) return 'drift';
  return 'skip';
}

// 🧾 v374 — la liste des commandes VOULUES, dans l'ordre où elles partent chez
// Discord. Extraite de syncGlobalCommands pour que le diagnostic du dashboard
// compare exactement la même chose que la synchronisation.
// 🧬 v376 — la synchronisation ne regardait que le NOM des commandes. Une
// commande présente sous le bon nom mais avec un SCHÉMA différent (par exemple
// /warn dont l'option « utilisateur » est un champ texte au lieu d'un sélecteur
// de membre) passait donc pour conforme et n'était jamais réenregistrée : dans
// Discord, on voyait l'option, mais la liste des membres ne s'ouvrait pas.
// On compare désormais le type et le caractère obligatoire de chaque option.
const OPTION_TYPE_LABELS = {
  1: 'sous-commande', 2: 'groupe de sous-commandes', 3: 'texte', 4: 'entier',
  5: 'booléen', 6: 'membre', 7: 'salon', 8: 'rôle', 9: 'mentionnable',
  10: 'nombre', 11: 'pièce jointe',
};

function optionShape(options) {
  return (Array.isArray(options) ? options : []).map((o) => ({
    name: String((o && o.name) || ''),
    type: Number((o && o.type) || 0),
    required: !!(o && o.required),
    options: optionShape(o && o.options),
  }));
}

function commandShape(cmd) {
  return { type: Number((cmd && cmd.type) || 1), options: optionShape(cmd && cmd.options) };
}

function sameCommandShape(a, b) {
  return JSON.stringify(commandShape(a)) === JSON.stringify(commandShape(b));
}

// Version lisible du schéma, pour le diagnostic : « utilisateur : membre
// (obligatoire), raison : texte ».
function describeCommandShape(cmd) {
  const list = Array.isArray(cmd && cmd.options) ? cmd.options : [];
  if (!list.length) return 'aucune option';
  return list.map((o) => {
    const nom = String((o && o.name) || '?');
    const type = OPTION_TYPE_LABELS[Number(o && o.type)] || `type ${Number(o && o.type) || 0}`;
    const obligatoire = o && o.required ? ' (obligatoire)' : '';
    const imbrique = Array.isArray(o && o.options) && o.options.length ? ' puis ses sous-options' : '';
    return `${nom} : ${type}${obligatoire}${imbrique}`;
  }).join(', ');
}

function desiredCommandPayloads(botId) {
  const { buildSlashPayloads } = require('./premade');
  const { buildExtraPayloads } = require('./extra');
  const { buildEventPayloads } = require('./guildEvents');
  // 🖱️ v259 — les menus contextuels (type 2/3) sont placés EN TÊTE : le
  // plafond de sécurité de 90 commandes ne pourra jamais les évincer.
  const { buildContextMenuPayloads } = require('./contextmenus');
  const extraPayloads = buildExtraPayloads();
  const updatePayloads = extraPayloads.filter((p) => p && p.name === 'update');
  const extraRest = extraPayloads.filter((p) => !p || p.name !== 'update');
  // /update juste après les menus contextuels : jamais coupée par le slice(0, 90).
  return [...buildContextMenuPayloads(), ...updatePayloads, ...buildSlashPayloads(botId), ...extraRest, ...buildEventPayloads()];
}

// 🧾 v374 — dernier résultat de la synchronisation, lisible depuis /api/health/bot.
// Sans ça, « les commandes n'apparaissent pas » ne se diagnostique qu'en lisant
// les journaux Render, auxquels on n'a pas toujours accès.
const syncStateKey = (botId) => `global_cmds_state_${botId}`;

function recordSyncState(botId, patch) {
  try {
    const prev = JSON.parse(store.settings.get(syncStateKey(botId)) || '{}');
    store.settings.set(syncStateKey(botId), JSON.stringify({ ...prev, ...patch, at: Date.now() }));
  } catch {}
}

function commandsSyncState(botId) {
  try { return JSON.parse(store.settings.get(syncStateKey(botId)) || '{}'); } catch { return {}; }
}

async function syncGlobalCommands(botId, opts = {}) {
  if (opts && opts.respectCooldown && startupQueue.isRestRateLimited(store)) return;
  const entry = clients.get(botId);
  if (!entry || !entry.client.isReady()) return;
  const record = store.bots.get(botId);
  if (!record) return;

  const all = desiredCommandPayloads(botId);
  if (!all.length) return;

  const global = all.slice(0, 90).map(p => ({ ...p, dm_permission: false })); // plafond de sécurité (limite Discord : 100) + commandes réservées aux serveurs
  const hash = crypto.createHash('sha1').update(JSON.stringify(global)).digest('hex');
  const key = `global_cmds_${botId}`;
  const verifiedKey = `global_cmds_verified_at_${botId}`;
  const appId = record.client_id || entry.client.user.id;
  const wantedNames = global.map((p) => p.name);

  // 🛡️ Anti-429 post-déploiement : si un redéploiement Render survient moins de
  // 10 min après une vérification déjà confirmée avec le même hash, inutile de
  // réinterroger GET /commands tout de suite (le cycle de réparation continue).
  if (opts && opts.startup && store.settings.get(key) === hash) {
    const prevState = commandsSyncState(botId);
    const verifiedAt = Number(store.settings.get(verifiedKey) || 0);
    if (prevState && prevState.ok === true && verifiedAt > 0 && (Date.now() - verifiedAt) < 10 * 60000) {
      return;
    }
  }

  // 🧭 v374 — on ne compare plus seulement le NOMBRE de commandes : deux listes
  // de même taille peuvent ne pas contenir les mêmes. C'est exactement le cas
  // « les nouvelles commandes ne sont pas proposées » alors que le compte tombe
  // juste. On lit donc la LISTE réelle et on compare les noms.
  let currentNames = null;
  let currentByName = new Map();
  try {
    const current = await entry.client.rest.get(`/applications/${appId}/commands`);
    if (Array.isArray(current)) {
      currentNames = current.map((c) => c.name);
      for (const c of current) if (c && c.name) currentByName.set(c.name, c);
    }
  } catch (e) {
    recordSyncState(botId, { ok: false, expected: wantedNames.length, error: `lecture Discord : ${(e && e.message) || e}`.slice(0, 200) });
    return; // lecture impossible → on réessaiera au prochain cycle
  }
  if (!currentNames) {
    recordSyncState(botId, { ok: false, expected: wantedNames.length, error: 'réponse Discord illisible' });
    return;
  }

  const currentSet = new Set(currentNames);
  const missing = wantedNames.filter((n) => !currentSet.has(n));
  // Même nom, mais options différentes (type ou caractère obligatoire) : la
  // copie chez Discord est périmée, il faut la remplacer.
  const schemaDrift = global
    .filter((p) => currentSet.has(p.name) && !sameCommandShape(p, currentByName.get(p.name)))
    .map((p) => ({
      name: p.name,
      attendu: describeCommandShape(p),
      trouve: describeCommandShape(currentByName.get(p.name)),
    }));

  if (store.settings.get(key) === hash && missing.length === 0 && schemaDrift.length === 0) {
    try { store.settings.set(verifiedKey, String(Date.now())); } catch {}
    recordSyncState(botId, { ok: true, expected: wantedNames.length, registered: currentNames.length, missing: 0, schemaDrift: [], error: '' });
    try { await require('./changelog').syncOnSupportGuild(entry, record); } catch (e) { console.error('[BotDev] /update serveur support :', e.message); }
    return;
  }

  if (missing.length) {
    console.log(`[BotDev] bot ${botId} : ${missing.length} commande(s) absente(s) chez Discord (${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}) — enregistrement global…`);
  }
  if (schemaDrift.length) {
    const apercu = schemaDrift.slice(0, 4).map((d) => `/${d.name} (Discord : ${d.trouve} · attendu : ${d.attendu})`).join(' ; ');
    console.log(`[BotDev] bot ${botId} : ${schemaDrift.length} commande(s) au schéma périmé chez Discord — ${apercu} — réenregistrement global…`);
  }

  try {
    await entry.client.rest.put(`/applications/${appId}/commands`, { body: global });
    store.settings.set(key, hash);
    try { store.settings.set(verifiedKey, String(Date.now())); } catch {}
    recordSyncState(botId, { ok: true, expected: wantedNames.length, registered: wantedNames.length, missing: 0, schemaDrift: [], error: '' });
    console.log(`[BotDev] bot ${botId} : ${global.length} commandes GLOBALES enregistrées (badge /)${all.length > 90 ? ` — ${all.length - 90} ignorées (limite Discord)` : ''}`);
    try { await require('./changelog').syncOnSupportGuild(entry, record); } catch (e) { console.error('[BotDev] /update serveur support :', e.message); }
  } catch (e) {
    const msg = String((e && e.message) || e);
    recordSyncState(botId, { ok: false, expected: wantedNames.length, registered: currentNames.length, missing: missing.length, schemaDrift, error: msg.slice(0, 200) });
    if (msg.includes('429') || msg.includes('rate')) {
      const waitMs = startupQueue.extractRateLimitWaitMs(e, startupQueue.DEFAULT_RATE_PAUSE_MS);
      startupQueue.recordRestRateLimit({ retryAfterMs: waitMs, route: 'global-commands' }, { store });
      console.log(`[BotDev] bot ${botId} : commandes globales en attente (limite de débit Discord), nouvelle tentative au prochain cycle.`);
      return;
    }
    if (msg.includes('cannot exceed 100')) {
      console.error(`[BotDev] bot ${botId} : trop de commandes globales (${global.length}) — limite Discord de 100 dépassée.`);
      return;
    }
    throw e;
  }
}

// ---------------------- Bio du bot (« À propos de moi ») ----------------------
// Belle bio avec le dashboard, le serveur support officiel et /help.
// Limite Discord : 190 caractères — longueur vérifiée par test automatique.
const OFFICIAL_URL = 'https://hoxera.is-a.dev';
const SUPPORT_URL = 'https://discord.gg/BNCAVsyAvq'; // Serveur support officiel d’Optimus Prime

function aboutText() {
  return [
    '🤖 Hoxera, le bot qui anime votre serveur !',
    '🎫 Tickets · 📈 XP · 💰 Coins · 🕹️ Jeux · ❓ /help',
    `🌐 Dashboard : ${OFFICIAL_URL}`,
    `🆘 Support : ${SUPPORT_URL}`,
  ].join('\n').slice(0, 190);
}

async function applyBotAbout(botId, entry) {
  if (startupQueue.isRestRateLimited(store)) return;
  const text = aboutText();
  if (store.settings.get(`about3_${botId}`) === text) return; // déjà à jour
  try {
    await entry.client.rest.patch('/applications/@me', { body: { description: text } });
    store.settings.set(`about3_${botId}`, text);
    console.log(`[BotDev] bot ${botId} : bio « À propos » mise à jour (${text.length} caractères)`);
  } catch (e) {
    console.log(`[BotDev] bot ${botId} : bio non mise à jour (${e.message})`);
  }
}

// ---------------------- Rôle intégré du bot ----------------------
// 🏷️ Quand un bot rejoint un serveur, Discord crée un rôle à son nom…
// mais ne le renomme JAMAIS ensuite si le bot change de nom (le rôle
// reste bloqué sur l'ancien nom). Le bot renomme donc lui-même son
// propre rôle sur chaque serveur, à chaque démarrage.
async function syncBotRoleName(botId, client, guild) {
  if (startupQueue.isRestRateLimited(store)) return;
  try {
    if (!guild || !guild.roles || !client.user) return;
    const record = store.bots.get(botId);
    const wanted = String((record && record.name) || client.user.username || 'Optimus Prime').slice(0, 90);
    const role = guild.roles.cache.find((r) => r.tags && r.tags.botId === String(client.user.id))
      || (guild.members && guild.members.me ? guild.members.me.roles.cache.find((r) => r.managed) : null);
    if (role && role.name !== wanted) {
      await guild.roles.edit(role, { name: wanted }, 'Synchronisation du nom du bot');
      console.log(`[BotDev] bot ${botId} : rôle renommé « ${wanted} » sur ${guild.name}`);
    }
  } catch (e) {
    console.log(`[BotDev] bot ${botId} : rôle non renommé sur ${guild && guild.name} (${e.message})`);
  }
}

// ---------------------- Stats publiques (dashboard public, synchro live) ----------------------
// Lues en direct depuis le processus du bot : ce sont les vraies données Discord.
function publicBotInfo(botId) {
  const record = store.bots.get(botId);
  if (!record) return null;
  const entry = clients.get(botId);
  const online = !!(entry && entry.client.isReady());
  let servers = 0, members = 0, ping = 0, uptime = 0;
  let liveAvatar = '';
  if (online) {
    for (const g of entry.client.guilds.cache.values()) { servers++; members += g.memberCount || 0; }
    ping = entry.client.ws.ping;
    uptime = entry.startedAt ? Math.floor((Date.now() - entry.startedAt) / 1000) : 0;
    try {
      const cu = entry.client.user;
      if (cu && typeof cu.displayAvatarURL === 'function') liveAvatar = cu.displayAvatarURL({ size: 256, format: 'png' });
    } catch { liveAvatar = ''; }
  }
  return {
    id: record.id,
    name: record.name,
    // v378 — « Nom#2500 » en base (ancien format) → « Nom » à la lecture.
    username: String(record.bot_username || '').replace(/#\d{0,4}$/, '').trim(),
    avatar_url: imgproxy.imgProxy(liveAvatar || record.avatar_url || ''),
    client_id: record.client_id || '',
    online,
    servers,
    members,
    ping,
    uptime,
    invite_url: inviteUrl(record.client_id),
  };
}

function platformStats() {
  let onlineBots = 0, servers = 0, members = 0;
  for (const entry of clients.values()) {
    if (!entry.client.isReady()) continue;
    onlineBots++;
    for (const g of entry.client.guilds.cache.values()) { servers++; members += g.memberCount || 0; }
  }
  return { onlineBots, servers, members };
}

function getAnti429State() {
  const gw = getGatewayCooldown();
  const rest = startupQueue.getTelemetry(store);
  return {
    ...rest,
    gatewayCooldownActive: Boolean(gw),
    gatewayCooldownUntil: (gw && gw.until) || null,
    gatewayCooldownReason: (gw && gw.reason) || '',
    gatewayFailCount: Number((gw && gw.count) || 0),
  };
}

module.exports = { clients, getClient, isOnline, getGuildPerms, loginBot, reconnectBot, logoutBot, stopAll, syncSlashCommands, syncGlobalCommands, globalSyncDecision, desiredCommandPayloads, commandsSyncState, commandShape, sameCommandShape, describeCommandShape, gatewayPauseMs, getGatewayCooldown, getAnti429State, applyPresence, presenceFrames, PRESENCE_ROTATE_MS, applyBotAbout, aboutText, publicBotInfo, platformStats, guardInteraction, wrapInteractionAudit };
