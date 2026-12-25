// ============================================================
// BotDev - Commandes pré-faites (modules activables en 1 clic)
// ============================================================
const { EmbedBuilder, ApplicationCommandOptionType, PermissionsBitField, ChannelType } = require('discord.js');
const TEXT_CH = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const CAT_CH = [ChannelType.GuildCategory];
const { xpForLevel, levelFromXp, resolveRole } = require('./xp');
const logging = require('./logging');
const suggestEngine = require('./suggest');
const giveawayEngine = require('./giveaway');
const tasks = require('./tasks');
const store = require('../db');
const ui = require('./ui');
const { fetchJson } = require('../http');
const { canConfigureGuild } = require('./permissions');
const { inviteUrl } = require('./invite');

const MODULES = {
  moderation: {
    label: 'Modération', emoji: '🛡️', description: 'Kick, ban, warn, timeout, clear…',
    commands: ['kick', 'ban', 'unban', 'timeout', 'unmute', 'softban', 'banlist', 'warn', 'warns', 'clear', 'slowmode', 'nick', 'modexport', 'roleadd', 'roleremove', 'announce'],
  },
  utility: {
    label: 'Utilitaires', emoji: '🔧', description: 'Ping, avatar, infos serveur et utilisateur…',
    commands: ['ping', 'avatar', 'userinfo', 'serverinfo', 'botinfo', 'help', 'invite', 'lang', 'membercount'],
  },
  fun: {
    label: 'Fun', emoji: '🎉', description: '8ball, meme, pile ou face, dés, say…',
    commands: ['8ball', 'meme', 'coinflip', 'roll', 'say', 'reverse'],
  },
  economy: {
    label: 'Économie', emoji: '💰', description: 'Coins, daily, classement…',
    commands: ['daily', 'balance', 'leaderboard'],
  },
  levels: {
    label: 'Niveaux', emoji: '📈', description: 'XP en discutant, niveau, classement…',
    commands: ['rank', 'levels', 'profile'],
  },
  community: {
    label: 'Communauté', emoji: '🎉', description: 'Giveaways, suggestions, boutique, rôles temporaires, sanctions…',
    commands: ['giveaway', 'suggest', 'suggestions', 'shop', 'buy', 'pay', 'temprole', 'sanction', 'boostrewards'],
  },
  // 📊 v264 — compteurs en salons vocaux : module à part, activable/coupable
  // depuis le dashboard comme les autres.
  stats: {
    label: 'Statistiques', emoji: '📊', description: 'Compteurs en salons vocaux (membres, en ligne, boosts)…',
    commands: ['statchannels'],
  },
};

const CMD_DEFS = {
  ping: { label: 'ping', desc: 'Latence du bot' },
  avatar: { label: 'avatar', desc: 'Affiche l\'avatar d\'un utilisateur' },
  userinfo: { label: 'userinfo', desc: 'Informations sur un utilisateur' },
  serverinfo: { label: 'serverinfo', desc: 'Informations sur le serveur' },
  botinfo: { label: 'botinfo', desc: 'Informations sur le bot' },
  help: { label: 'help', desc: 'Liste des commandes activées' },
  '8ball': { label: '8ball', desc: 'La boule magique répond à votre question' },
  meme: { label: 'meme', desc: 'Un mème francophone, filtré et toujours différent' },
  coinflip: { label: 'coinflip', desc: 'Pile ou face' },
  roll: { label: 'roll', desc: 'Lancez un dé' },
  // 🔐 /say fait parler le bot : réservé au propriétaire / administrateurs
  // (défini à l'enregistrement + vérifié à l'exécution + message de refus propre)
  say: { label: 'say', desc: 'Répète votre message (réservé aux admins)', perms: [PermissionsBitField.Flags.Administrator] },
  reverse: { label: 'reverse', desc: 'Inverse votre texte' },
  profile: { label: 'profile', desc: 'Carte de profil d\'un membre' },
  kick: { label: 'kick', desc: 'Expulse un membre', perms: [PermissionsBitField.Flags.KickMembers] },
  ban: { label: 'ban', desc: 'Bannit un membre', perms: [PermissionsBitField.Flags.BanMembers] },
  unban: { label: 'unban', desc: 'Débannit un utilisateur (sélecteur)', perms: [PermissionsBitField.Flags.BanMembers] },
  timeout: { label: 'timeout', desc: 'Met un membre en timeout', perms: [PermissionsBitField.Flags.ModerateMembers] },
  warn: { label: 'warn', desc: 'Avertit un membre', perms: [PermissionsBitField.Flags.ModerateMembers] },
  // 🔐 /warns liste les avertissements de N'IMPORTE QUEL membre : c'est une
  // lecture réservée au staff (même permission que /warn). Sans cette
  // restriction, n'importe qui pourrait consulter le casier de tout le monde.
  warns: { label: 'warns', desc: 'Liste les avertissements d\'un membre (staff)', perms: [PermissionsBitField.Flags.ModerateMembers] },
  clear: { label: 'clear', desc: 'Supprime des messages (filtre membre / salon)', perms: [PermissionsBitField.Flags.ManageMessages] },
  slowmode: { label: 'slowmode', desc: 'Ralentit un salon (délai entre les messages)', perms: [PermissionsBitField.Flags.ManageChannels] },
  nick: { label: 'nick', desc: 'Change le pseudo d’un membre sur le serveur', perms: [PermissionsBitField.Flags.ManageNicknames] },
  daily: { label: 'daily', desc: 'Récupère vos coins quotidiens' },
  balance: { label: 'balance', desc: 'Affiche votre solde de coins' },
  leaderboard: { label: 'leaderboard', desc: 'Classement des coins' },
  rank: { label: 'rank', desc: 'Votre niveau, votre XP et votre rang' },
  levels: { label: 'levels', desc: 'Le classement des niveaux du serveur' },
  invite: { label: 'invite', desc: 'Le lien pour inviter le bot' },
  lang: { label: 'lang', desc: 'Choisissez la langue du bot sur ce serveur (français ou anglais)', perms: [PermissionsBitField.Flags.Administrator] },
  giveaway: { label: 'giveaway', desc: 'Lancer un giveaway avec tirage automatique', perms: [PermissionsBitField.Flags.Administrator] },
  suggest: { label: 'suggest', desc: 'Créer une suggestion (staff — votes 👍👎)', perms: [PermissionsBitField.Flags.ManageMessages] },
  suggestions: { label: 'suggestions', desc: 'Configurer le salon des suggestions', perms: [PermissionsBitField.Flags.Administrator] },
  statchannels: { label: 'statchannels', desc: 'Compteurs en salons vocaux (membres, en ligne, boosts)', perms: [PermissionsBitField.Flags.Administrator] },
  boostrewards: { label: 'boostrewards', desc: 'Récompenser les boosters Nitro (rôle + remerciement)', perms: [PermissionsBitField.Flags.Administrator] },
  modexport: { label: 'modexport', desc: "Exporter l'historique des sanctions (CSV ou HTML)", perms: [PermissionsBitField.Flags.Administrator] },
  shop: { label: 'shop', desc: 'Voir la boutique du serveur' },
  buy: { label: 'buy', desc: 'Acheter un article avec vos coins' },
  pay: { label: 'pay', desc: 'Transférer des coins à un membre' },
  temprole: { label: 'temprole', desc: 'Donner un rôle temporaire', perms: [PermissionsBitField.Flags.ManageRoles] },
  sanction: { label: 'sanction', desc: 'Appliquer une sanction prédéfinie', perms: [PermissionsBitField.Flags.ModerateMembers] },
  // ===================== v374 : commandes manquantes =====================
  // Mêmes familles que ci-dessus : la permission « métier » exacte décide de
  // la visibilité, et la même garde est vérifiée à l'exécution.
  unmute: { label: 'unmute', desc: 'Retire le timeout d’un membre', perms: [PermissionsBitField.Flags.ModerateMembers] },
  softban: { label: 'softban', desc: 'Bannit puis débannit pour effacer les messages', perms: [PermissionsBitField.Flags.BanMembers] },
  banlist: { label: 'banlist', desc: 'Liste les membres bannis du serveur (staff)', perms: [PermissionsBitField.Flags.BanMembers] },
  roleadd: { label: 'roleadd', desc: 'Ajoute un rôle à un membre', perms: [PermissionsBitField.Flags.ManageRoles] },
  roleremove: { label: 'roleremove', desc: 'Retire un rôle à un membre', perms: [PermissionsBitField.Flags.ManageRoles] },
  membercount: { label: 'membercount', desc: 'Nombre de membres, humains et bots' },
  announce: { label: 'announce', desc: 'Publie une annonce dans un salon', perms: [PermissionsBitField.Flags.Administrator] },
};

// ============================================================
// 🗂️ Visibilité des commandes (v226) — tri par public visé.
//
// Chaque commande appartient à UNE classe :
//   - 'public' : visible par tous, aucune restriction à l'enregistrement ;
//   - 'staff'  : modération — le membre doit avoir la permission Discord
//                « métier » du module (KickMembers, BanMembers,
//                ModerateMembers, ManageMessages, ManageRoles) ;
//   - 'admin'  : configuration — propriétaire du serveur ou permission
//                Administrateur (règle centrale `canConfigureGuild`).
//
// Cette classification alimente à la fois l'enregistrement Discord
// (`default_member_permissions`) et l'affichage du centre d'aide /help,
// pour que les commandes staff restent invisibles aux non-staff partout.
// ============================================================

// Commandes de configuration enregistrées hors CMD_DEFS (payloads dédiés)
const ADMIN_COMMAND_NAMES = new Set([
  'ticket', 'modlogs', 'blacklist', 'roles',
  'lockdown', 'voicetemp', 'apply', 'event', 'statchannels', 'boostrewards', 'modexport',
]);

function defaultPermissionBitsFor(def) {
  const perms = (def && def.perms) || [];
  if (!perms.length) return null;
  const flags = perms.map((p) => BigInt(p));
  const admin = BigInt(PermissionsBitField.Flags.Administrator);
  if (flags.includes(admin)) return admin; // commande de configuration → Administrateur
  return flags.reduce((a, b) => a | b, 0n); // permission « métier » exacte
}

// v295 — commandes « extra » (hors CMD_DEFS) réservées au staff : /poll
const EXTRA_STAFF_NAMES = new Set(['poll']);

function commandKind(name) {
  const def = CMD_DEFS[name];
  if (def) {
    if (def.perms && def.perms.length) {
      return def.perms.some((p) => String(p) === String(PermissionsBitField.Flags.Administrator)) ? 'admin' : 'staff';
    }
    return 'public';
  }
  if (EXTRA_STAFF_NAMES.has(name)) return 'staff';
  return ADMIN_COMMAND_NAMES.has(name) ? 'admin' : 'public';
}

// Un membre peut-il utiliser cette commande ? (miroir exact de la garde
// d'exécution : même classe, mêmes permissions que hasPremadeCommandPermission.)
function canViewCommandName(name, guild, member) {
  // Sans contexte serveur/membre (aperçus internes, dashboard), on affiche
  // tout : impossible de filtrer, mieux vaut montrer le catalogue complet.
  if (!guild || !member) return true;
  const kind = commandKind(name);
  if (kind === 'public') return true;
  if (kind === 'admin') return canConfigureGuild(guild, member, member && member.id);
  // v295 — commande extra réservée au staff (pas de def CMD_DEFS) : « Gérer les messages »
  if (!CMD_DEFS[name]) {
    return !!(member && member.permissions && typeof member.permissions.has === 'function'
      && member.permissions.has(PermissionsBitField.Flags.ManageMessages));
  }
  return hasPremadeCommandPermission(CMD_DEFS[name], guild, member);
}

// Blocs du centre d'aide, dans l'ordre : tout le monde → staff → admins.
const HELP_BLOCKS = [
  // --- Tout le monde ---
  { title: '🧰 Utilitaires', names: ['ping', 'avatar', 'userinfo', 'serverinfo', 'botinfo', 'help', 'invite', 'membercount'] },
  { title: '🎉 Fun & divertissement', names: ['8ball', 'meme', 'coinflip', 'roll', 'reverse'] },
  { title: '💍 Social & interactions', names: ['marry', 'divorce', 'couple', 'hug', 'kiss', 'slap', 'pat', 'punch'] },
  { title: '🕹️ Jeux dans le chat', names: ['rps', 'pendu', 'morpion', 'quiz'] },
  { title: '🗓️ Organisation & pratique', names: ['birthday', 'remind', 'afk', 'snipe', 'top', 'invites'] },
  { title: '📈 Niveaux & XP', names: ['rank', 'levels', 'profile'] },
  { title: '💰 Économie & boutique', names: ['daily', 'balance', 'leaderboard', 'work', 'gamble', 'rob', 'pay', 'shop', 'buy'] },
  { title: '💡 Communauté', names: ['boostrewards'] },
  // --- Modération (permissions métier) ---
  { title: '🛡️ Modération & sanctions (staff)', kind: 'staff', names: ['kick', 'ban', 'unban', 'timeout', 'warn', 'warns', 'clear', 'slowmode', 'nick', 'sanction', 'temprole'] },
  { title: '📄 Audits & exports (admins)', kind: 'admin', names: ['modexport'] },
  // --- Administration (propriétaire / Administrateur) ---
  { title: '🎫 Tickets & menus de rôles', kind: 'admin', names: ['ticket', 'roles'] },
  { title: '⚙️ Configuration du serveur', kind: 'admin', names: ['modlogs', 'blacklist'] },
  // Aide historique : « 🎮 Événements & tournois (admins) » — le bloc actuel
  // regroupe aussi la sécurité (lockdown) et les vocaux temporaires.
  { title: '🚨 Sécurité & événements', kind: 'admin', names: ['lockdown', 'voicetemp', 'apply', 'event'] },
  { title: '⚙️ Configuration avancée', kind: 'admin', names: ['giveaway', 'suggestions', 'lang', 'say'] },
  { title: '📊 Statistiques en salons vocaux', kind: 'admin', names: ['statchannels'] },
  // v295 — /suggest et /poll rejoignent le côté staff : invisibles aux membres.
  // Placé en FIN de liste pour ne pas décaler les identifiants « cN » des
  // catégories existantes (le centre d'aide et ses tests les référencent).
  { title: '📣 Suggestions & sondages (staff)', kind: 'staff', names: ['suggest', 'poll'] },
  // v374 — commandes ajoutées. Nouveaux blocs EN FIN de liste : les
  // identifiants « cN » des catégories existantes ne bougent pas.
  { title: '🧹 Outils de modération (staff)', kind: 'staff', names: ['unmute', 'softban', 'banlist', 'roleadd', 'roleremove'] },
  { title: '📢 Annonces (admins)', kind: 'admin', names: ['announce'] },
];

function enabledModules(botId) {
  const m = store.modules.all(botId);
  // 🛡️ v300 — aucune ligne en base (vieux bot, migration incomplète) :
  // TOUT est activé par défaut. Avant, une table vide désactivait silencieusement
  // toutes les commandes (/help répondait « pas encore prête »).
  if (!Object.keys(m).length) return Object.keys(MODULES);
  return Object.keys(MODULES).filter(k => m[k]);
}

function enabledCommandNames(botId) {
  const names = [];
  for (const key of enabledModules(botId)) names.push(...MODULES[key].commands);
  return names;
}

// ---------------------- Payloads slash ----------------------
function buildSlashPayloads(botId) {
  const payloads = [];
  for (const name of enabledCommandNames(botId)) {
    const def = CMD_DEFS[name];
    const options = [];
    if (name === 'lang') {
      // v240 — es/de/pt/it retirés du choix : leurs blocs de traduction
      // n'avaient que 48 clés sur 105, donc un serveur qui les choisissait
      // voyait un mélange espagnol/français. Deux langues complètes valent
      // mieux que six approximatives (le dashboard ne proposait déjà que fr+en).
      options.push({ name: 'langue', description: 'fr · en', type: ApplicationCommandOptionType.String, required: true, choices: [
        { name: '🇫🇷 Français', value: 'fr' },
        { name: '🇬🇧 English', value: 'en' },
      ]});
    }
    if (['avatar', 'userinfo', 'kick', 'ban', 'timeout', 'warn', 'warns', 'balance', 'rank', 'profile', 'unmute', 'softban', 'roleadd', 'roleremove'].includes(name)) {
      options.push({ name: 'utilisateur', description: 'L\'utilisateur ciblé', type: ApplicationCommandOptionType.User, required: ['kick', 'ban', 'timeout', 'warn', 'unmute', 'softban', 'roleadd', 'roleremove'].includes(name) });
    }
    // IMPORTANT : Discord exige que les options requises soient placées avant les optionnelles
    if (['timeout'].includes(name)) {
      options.push({ name: 'minutes', description: 'Durée en minutes', type: ApplicationCommandOptionType.Integer, required: true });
    }
    if (['kick', 'ban', 'timeout', 'warn', 'unmute', 'softban'].includes(name)) {
      options.push({ name: 'raison', description: 'La raison', type: ApplicationCommandOptionType.String, required: false });
    }
    if (['softban'].includes(name)) {
      options.push({ name: 'jours', description: 'Supprimer les messages des X derniers jours (0 à 7, défaut 1)', type: ApplicationCommandOptionType.Integer, required: false, min_value: 0, max_value: 7 });
    }
    if (['roleadd', 'roleremove'].includes(name)) {
      options.push({ name: 'role', description: 'Le rôle à ajouter ou retirer', type: ApplicationCommandOptionType.Role, required: true });
    }
    if (['announce'].includes(name)) {
      options.push({ name: 'salon', description: 'Salon où publier l’annonce', type: ApplicationCommandOptionType.Channel, required: true, channel_types: TEXT_CH });
      options.push({ name: 'message', description: 'Texte de l’annonce', type: ApplicationCommandOptionType.String, required: true });
      options.push({ name: 'titre', description: 'Titre de l’annonce (optionnel)', type: ApplicationCommandOptionType.String, required: false });
    }
    if (['8ball', 'say', 'reverse'].includes(name)) {
      options.push({ name: 'texte', description: 'Votre texte / question', type: ApplicationCommandOptionType.String, required: true });
    }
    if (['say'].includes(name)) {
      options.push({ name: 'salon', description: 'Salon où envoyer le message (défaut : salon actuel)', type: ApplicationCommandOptionType.Channel, required: false, channel_types: TEXT_CH });
    }
    if (['clear'].includes(name)) {
      options.push({ name: 'nombre', description: 'Nombre de messages (1-100)', type: ApplicationCommandOptionType.Integer, required: true });
      options.push({ name: 'membre', description: 'Uniquement les messages de ce membre (optionnel)', type: ApplicationCommandOptionType.User, required: false });
      options.push({ name: 'salon', description: 'Salon à nettoyer (défaut : salon actuel)', type: ApplicationCommandOptionType.Channel, required: false, channel_types: TEXT_CH });
    }
    if (['slowmode'].includes(name)) {
      options.push({ name: 'secondes', description: 'Délai entre deux messages (0 = désactiver, max 21600)', type: ApplicationCommandOptionType.Integer, required: true });
      options.push({ name: 'salon', description: 'Salon (défaut : salon actuel)', type: ApplicationCommandOptionType.Channel, required: false, channel_types: TEXT_CH });
    }
    if (['nick'].includes(name)) {
      options.push({ name: 'membre', description: 'Le membre', type: ApplicationCommandOptionType.User, required: true });
      options.push({ name: 'pseudo', description: 'Nouveau pseudo (vide = retirer le pseudo)', type: ApplicationCommandOptionType.String, required: false });
    }
    if (['roll'].includes(name)) {
      options.push({ name: 'max', description: 'Valeur max (défaut 6)', type: ApplicationCommandOptionType.Integer, required: false });
    }
    if (['unban'].includes(name)) {
      options.push({ name: 'utilisateur', description: 'La personne à débannir (sélecteur, ou collez l’identifiant)', type: ApplicationCommandOptionType.User, required: true });
    }
    if (['help'].includes(name)) {
      options.push({ name: 'commande', description: 'Nom de la commande à détailler (ex : ticket)', type: ApplicationCommandOptionType.String, required: false });
    }
    if (['modexport'].includes(name)) {
      options.push({ name: 'format', description: 'csv (Excel) ou html (navigateur)', type: ApplicationCommandOptionType.String, required: false, choices: [
        { name: '📊 CSV — Excel / tableur', value: 'csv' },
        { name: '🌐 HTML — navigateur', value: 'html' },
      ]});
      options.push({ name: 'membre', description: 'Exporter uniquement ce membre (optionnel)', type: ApplicationCommandOptionType.User, required: false });
    }
    if (['boostrewards'].includes(name)) {
      options.push({ name: 'action', description: 'setup · sync · off · view', type: ApplicationCommandOptionType.String, required: false, choices: [
        { name: '🏗️ Activer (rôle + salon de remerciement)', value: 'setup' },
        { name: '🎁 Donner le rôle aux boosteurs actuels', value: 'sync' },
        { name: '🧹 Désactiver', value: 'off' },
        { name: "👁️ Voir l'état actuel", value: 'view' },
      ]});
      options.push({ name: 'role', description: 'Le rôle de récompense à donner aux boosters', type: ApplicationCommandOptionType.Role, required: false });
      options.push({ name: 'salon', description: 'Le salon du message de remerciement (optionnel)', type: ApplicationCommandOptionType.Channel, required: false, channel_types: TEXT_CH });
      options.push({ name: 'message', description: 'Message personnalisé ({membre} = mention)', type: ApplicationCommandOptionType.String, required: false });
    }
    if (['statchannels'].includes(name)) {
      options.push({ name: 'action', description: 'setup · off · view', type: ApplicationCommandOptionType.String, required: false, choices: [
        { name: '🏗️ Activer (crée la catégorie verrouillée)', value: 'setup' },
        { name: '🧹 Désactiver (supprime la catégorie et les salons)', value: 'off' },
        { name: "👁️ Voir l'état actuel", value: 'view' },
      ]});
    }
    if (['suggest'].includes(name)) {
      options.push({ name: 'texte', description: 'Votre suggestion', type: ApplicationCommandOptionType.String, required: true });
      // 💡 v299 — anonymat optionnel (refusé poliment si le serveur ne l'a pas activé)
      options.push({ name: 'anonyme', description: '🕶️ Masquer votre pseudo (si activé par le serveur)', type: ApplicationCommandOptionType.Boolean, required: false });
    }
    if (['shop'].includes(name)) {
      options.push({ name: 'article', description: 'Nom de l\'article à acheter (optionnel : pour voir la boutique, laissez vide)', type: ApplicationCommandOptionType.String, required: false });
    }
    if (['buy'].includes(name)) {
      options.push({ name: 'article', description: 'Nom de l\'article', type: ApplicationCommandOptionType.String, required: true });
    }
    if (['pay'].includes(name)) {
      options.push({ name: 'membre', description: 'Le membre à qui envoyer des coins', type: ApplicationCommandOptionType.User, required: true });
      options.push({ name: 'montant', description: 'Nombre de coins', type: ApplicationCommandOptionType.Integer, required: true });
    }
    if (['temprole'].includes(name)) {
      options.push({ name: 'membre', description: 'Le membre', type: ApplicationCommandOptionType.User, required: true });
      options.push({ name: 'role', description: 'Le rôle temporaire', type: ApplicationCommandOptionType.Role, required: true });
      options.push({ name: 'duree', description: 'Durée (ex : 30m, 2h, 1d)', type: ApplicationCommandOptionType.String, required: true });
    }
    if (['sanction'].includes(name)) {
      options.push({ name: 'membre', description: 'Le membre à sanctionner', type: ApplicationCommandOptionType.User, required: true });
      options.push({ name: 'sanction', description: 'Nom de la sanction prédéfinie', type: ApplicationCommandOptionType.String, required: true });
    }
    if (['giveaway'].includes(name)) {
      options.push({ name: 'action', description: 'Que faire ?', type: ApplicationCommandOptionType.String, required: true, choices: [
        { name: '🎁 Créer un giveaway', value: 'create' },
        { name: '🏁 Terminer maintenant', value: 'end' },
        { name: '🎲 Relancer le tirage', value: 'reroll' },
      ]});
      options.push({ name: 'duree', description: 'Durée (ex : 30m, 2h, 1d)', type: ApplicationCommandOptionType.String, required: false });
      options.push({ name: 'prix', description: 'Le prix à gagner', type: ApplicationCommandOptionType.String, required: false });
      options.push({ name: 'gagnants', description: 'Nombre de gagnants', type: ApplicationCommandOptionType.Integer, required: false });
      options.push({ name: 'salon', description: 'Salon du giveaway (défaut : salon actuel)', type: ApplicationCommandOptionType.Channel, required: false, channel_types: TEXT_CH });
      options.push({ name: 'message', description: 'ID du message du giveaway (pour end/reroll)', type: ApplicationCommandOptionType.String, required: false });
    }
    if (['suggestions'].includes(name)) {
      options.push({ name: 'action', description: 'Que faire ?', type: ApplicationCommandOptionType.String, required: true, choices: [
        { name: '📍 Choisir le salon', value: 'set' },
        { name: '🧹 Désactiver', value: 'off' },
        { name: '👁️ Voir le salon actuel', value: 'view' },
      ]});
      options.push({ name: 'salon', description: 'Salon des suggestions', type: ApplicationCommandOptionType.Channel, required: false, channel_types: TEXT_CH });
    }
    const payload = { name, description: def.desc, options };
    // Commandes réservées : visibles uniquement par les membres autorisés.
    // ⚠️ Discord évalue `default_member_permissions` sur le bitfield COMBINÉ
    // du membre : exiger « Administrateur + KickMembers » masquerait /kick à
    // un modérateur qui a KickMembers mais pas Administrateur (pourtant
    // autorisé par la garde d'exécution). On enregistre donc la permission
    // « métier » exacte — les Administrateurs et le propriétaire passent de
    // toute façon côté Discord. Les commandes de configuration (Administrateur
    // dans leurs perms) restent en '8'.
    const bits = defaultPermissionBitsFor(def);
    if (bits !== null) payload.default_member_permissions = bits.toString();
    payloads.push(payload);
  }

  // Commandes personnalisées du bot (slash) — une seule fois chacune
  const custom = store.commands.all(botId).filter(c => c.enabled && c.trigger_type === 'slash');
  for (const c of custom) {
    payloads.push({
      name: c.name.toLowerCase().replace(/[^a-z0-9\-_]/g, '-').slice(0, 32),
      description: (c.description || 'Commande BotDev').slice(0, 100),
      options: JSON.parse(c.options || '[]')
        .slice(0, 25)
        .map(o => ({
          name: (o.name || 'option').toLowerCase().slice(0, 32),
          description: (o.description || '').slice(0, 100),
          type: optionType(o.type),
          required: !!o.required,
        }))
        .sort((a, b) => (b.required ? 1 : 0) - (a.required ? 1 : 0)),
    });
  }

  // Commandes de gestion des panneaux (toujours disponibles, admin uniquement)
  payloads.push({
    name: 'ticket',
    description: '🎫 Configurer et gérer le système de tickets',
    default_member_permissions: '8',
    options: [
      { name: 'types', description: 'Gérer les types de tickets : assistant, ajout, suppression, rôles staff multiples', type: ApplicationCommandOptionType.SubcommandGroup, options: [
        { name: 'setup', description: 'Assistant interactif : renommer, emoji, catégorie, PLUSIEURS rôles staff, suppression', type: ApplicationCommandOptionType.Subcommand },
        { name: 'add', description: 'Ajouter ou renommer un type de ticket', type: ApplicationCommandOptionType.Subcommand, options: [
          { name: 'nom', description: 'Nom du type (ex : Candidature staff)', type: ApplicationCommandOptionType.String, required: true },
          { name: 'emoji', description: 'Emoji affiché dans le menu', type: ApplicationCommandOptionType.String, required: false },
          { name: 'description', description: 'Explication affichée sous le type dans le menu', type: ApplicationCommandOptionType.String, required: false },
          { name: 'categorie', description: 'Catégorie dédiée (menu de sélection)', type: ApplicationCommandOptionType.Channel, required: false, channel_types: CAT_CH },
          { name: 'staffrole', description: 'Ajoutez un rôle staff (menu de sélection — pour en mettre plusieurs : /ticket types setup)', type: ApplicationCommandOptionType.Role, required: false },
        ]},
        { name: 'remove', description: 'Supprimer un type de ticket', type: ApplicationCommandOptionType.Subcommand, options: [
          { name: 'nom', description: 'Nom du type à supprimer', type: ApplicationCommandOptionType.String, required: true },
        ]},
        { name: 'list', description: 'Voir les types de tickets', type: ApplicationCommandOptionType.Subcommand },
      ]},
      { name: 'setup', description: 'Assistant : nom → catégorie → salon → récap staff → rôle (menus de sélection)', type: ApplicationCommandOptionType.Subcommand },
      { name: 'channel', description: 'Définir le salon du panneau de tickets', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'salon', description: 'Le salon où sera envoyé le panneau', type: ApplicationCommandOptionType.Channel, required: true, channel_types: TEXT_CH },
      ]},
      { name: 'category', description: 'Définir la catégorie des salons de tickets', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'categorie', description: 'La catégorie (menu de sélection)', type: ApplicationCommandOptionType.Channel, required: true, channel_types: CAT_CH },
      ]},
      { name: 'logs', description: 'Salon du récapitulatif staff (fermeture des tickets)', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'salon', description: 'Salon où envoyer le récapitulatif', type: ApplicationCommandOptionType.Channel, required: true, channel_types: TEXT_CH },
      ]},
      { name: 'role', description: 'Définir le rôle du staff (accès à tous les tickets)', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'role', description: 'Le rôle staff', type: ApplicationCommandOptionType.Role, required: true },
      ]},
      { name: 'button', description: 'Changer le texte du bouton', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'texte', description: 'Texte du bouton', type: ApplicationCommandOptionType.String, required: true },
      ]},
      { name: 'message', description: 'Changer le message affiché sur le panneau', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'texte', description: 'Message du panneau', type: ApplicationCommandOptionType.String, required: true },
      ]},
      { name: 'panel', description: 'Envoyer le panneau de tickets', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'salon', description: 'Salon (défaut : salon configuré ou salon actuel)', type: ApplicationCommandOptionType.Channel, required: false, channel_types: TEXT_CH },
      ]},
      { name: 'config', description: 'Voir la configuration actuelle', type: ApplicationCommandOptionType.Subcommand },
      { name: 'close', description: 'Verrouiller le ticket actuel (réouvrable)', type: ApplicationCommandOptionType.Subcommand },
      { name: 'delete', description: 'Supprimer le ticket — envoie la transcription au créateur', type: ApplicationCommandOptionType.Subcommand },
      { name: 'add', description: 'Autoriser un membre à voir ce ticket', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'membre', description: 'Le membre à ajouter', type: ApplicationCommandOptionType.User, required: true },
      ]},
      { name: 'remove', description: 'Retirer un membre de ce ticket', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'membre', description: 'Le membre à retirer', type: ApplicationCommandOptionType.User, required: true },
      ]},
    ],
  });

  payloads.push({
    name: 'modlogs',
    description: '📋 Journaux de modération (salon de logs)',
    default_member_permissions: '8',
    options: [
      { name: 'set', description: 'Définir le salon des journaux', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'salon', description: 'Salon où seront envoyés les journaux', type: ApplicationCommandOptionType.Channel, required: true, channel_types: TEXT_CH },
      ]},
      { name: 'off', description: 'Désactiver les journaux', type: ApplicationCommandOptionType.Subcommand },
      { name: 'view', description: 'Voir le salon des journaux actuel', type: ApplicationCommandOptionType.Subcommand },
    ],
  });

  payloads.push({
    name: 'blacklist',
    description: '🔇 Liste noire de mots interdits',
    default_member_permissions: '8',
    options: [
      { name: 'add', description: 'Interdire un mot (suppression automatique)', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'mot', description: 'Le mot à interdire', type: ApplicationCommandOptionType.String, required: true },
      ]},
      { name: 'remove', description: 'Retirer un mot de la liste', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'mot', description: 'Le mot à retirer', type: ApplicationCommandOptionType.String, required: true },
      ]},
      { name: 'list', description: 'Voir les mots interdits', type: ApplicationCommandOptionType.Subcommand },
    ],
  });

  payloads.push({
    name: 'roles',
    description: '📋 Gérer les menus de rôles',
    default_member_permissions: '8',
    options: [
      { name: 'setup', description: 'Assistant pas à pas : nom → texte → salon → rôles (menus de sélection)', type: ApplicationCommandOptionType.Subcommand },
      { name: 'edit', description: 'Modifier un panneau de rôles existant', type: ApplicationCommandOptionType.Subcommand },
      { name: 'list', description: 'Lister les menus de rôles de ce serveur', type: ApplicationCommandOptionType.Subcommand },
      { name: 'send', description: 'Envoyer un menu de rôles', type: ApplicationCommandOptionType.Subcommand, options: [
        { name: 'numero', description: 'Numéro du menu (voir /roles list)', type: ApplicationCommandOptionType.Integer, required: true },
        { name: 'salon', description: 'Salon (défaut : salon configuré ou salon actuel)', type: ApplicationCommandOptionType.Channel, required: false, channel_types: TEXT_CH },
      ]},
    ],
  });

  // v405 — /setup apply : assistant interactif des candidatures.
  // Remplace l'ancienne commande /apply, qui empilait 5 sous-actions dans un
  // seul menu et tronquait les questions à 45 caractères sans prévenir.
  // Ici : on tape /setup apply, une carte s'ouvre, et tout se fait au menu.
  payloads.push({
    name: 'setup',
    description: '🧭 Assistants interactifs de configuration',
    default_member_permissions: '8',
    options: [
      {
        name: 'apply',
        description: '📝 Candidatures : salon, questions, titre, panneau (assistant)',
        type: ApplicationCommandOptionType.Subcommand,
      },
    ],
  });

  return payloads;
}

function optionType(t) {
  switch (t) {
    case 'user': return ApplicationCommandOptionType.User;
    case 'channel': return ApplicationCommandOptionType.Channel;
    case 'role': return ApplicationCommandOptionType.Role;
    case 'number': return ApplicationCommandOptionType.Number;
    case 'boolean': return ApplicationCommandOptionType.Boolean;
    default: return ApplicationCommandOptionType.String;
  }
}

function hasPremadeCommandPermission(def, guild, member) {
  if (!def || !def.perms || !def.perms.length) return true;
  // Les commandes déclarées avec Administrator sont des commandes de
  // configuration : propriétaire et Administrator sont autorisés. Les
  // commandes qui demandent une permission métier (Kick, ManageRoles, etc.)
  // restent contrôlées par cette permission précise.
  const administrator = String(PermissionsBitField.Flags.Administrator);
  const isConfigurationCommand = def.perms.some((p) => String(p) === administrator);
  if (isConfigurationCommand && canConfigureGuild(guild, member, member && member.id)) return true;
  return !!(member && member.permissions && typeof member.permissions.has === 'function'
    && member.permissions.has(def.perms));
}

// ---------------------- Gestion préfixe ----------------------
async function handlePremadePrefix(botId, entry, message, cmdName, args) {
  try {
    const enabled = enabledCommandNames(botId);
    const cmd = cmdName.toLowerCase();
    if (!enabled.includes(cmd)) return false;
    const def = CMD_DEFS[cmd];

    if (!hasPremadeCommandPermission(def, message.guild, message.member)) {
      await message.channel.send('⛔ Cette commande est réservée au propriétaire du serveur ou à un membre ayant la permission Discord « Administrateur ».').catch(() => {});
      return true;
    }

    await execute(botId, entry, cmd, { message, args });
    return true;
  } catch (e) {
    // 🛡️ Les commandes préfixe ne plantent jamais non plus
    console.error('[BotDev] commande préfixe :', (e && e.message) || e);
    try { await message.channel.send('⚠️ Une erreur est survenue — elle a été enregistrée.').catch(() => {}); } catch {}
    return true;
  }
}

async function handlePremadeSlash(botId, entry, interaction) {
  try {
    const enabled = enabledCommandNames(botId);
    const cmd = interaction.commandName.toLowerCase();
    if (!enabled.includes(cmd)) {
      // 🛡️ v300 — module désactivé : réponse CLAIRE au lieu d'un silence qui
      // retombait sur « pas encore prête, retente dans 5 à 10 minutes » (trompeur :
      // la commande peut rester visible jusqu'à 1 h chez Discord après désactivation).
      if (CMD_DEFS[cmd]) {
        return interaction.reply({ content: '⛔ Cette commande fait partie d\'un module **désactivé** sur ce bot. Réactivez-le dans le dashboard (🧩 Modules) pour l\'utiliser.', ephemeral: true }).catch(() => {});
      }
      return;
    }
    const def = CMD_DEFS[cmd];
    // 🛡️ v300 — commande inconnue (registre désynchronisé) : message clair au
    // lieu du silence qui retombait sur « pas encore prête, retentez ».
    if (!def) {
      return interaction.reply({ content: '⚠️ Cette commande n\'existe plus sur ce bot. Les commandes se resynchronisent automatiquement : réessayez dans quelques minutes.', ephemeral: true }).catch(() => {});
    }
    if (!hasPremadeCommandPermission(def, interaction.guild, interaction.member)) {
      // permissions manquantes → refus propre
      return interaction.reply({ content: '⛔ Cette commande est réservée au propriétaire du serveur ou à un membre ayant la permission Discord « Administrateur ».', ephemeral: true });
    }
    await execute(botId, entry, cmd, { interaction, args: '' });
  } catch (e) {
    // 🛡️ Aucune commande ne doit planter : réponse polie systématique
    console.error('[BotDev] commande slash :', (e && e.message) || e);
    try {
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: '⚠️ Oups, une erreur est survenue — elle a été enregistrée, réessayez.', ephemeral: true }).catch(() => {});
      }
    } catch {}
  }
}

// ============================================================
// 🎭 Mèmes aléatoires (v406h) — moteur réécrit.
// Problème corrigé : l'ancien code tirait UN post au hasard et, en cas de
// source vide, retombait sur meme-api.com SANS sous-reddit → posts anglais
// (titres illisibles) et r/FrenchMemes, très politique. Aucun filtre de
// contenu, aucun dédoublonnage : le même post revenait en rafale.
//
// Nouveau fonctionnement :
//  · sources FRANCOPHONES uniquement (r/memesfr, r/rance) — jamais d'anglais ;
//  · une requête ramène 50 posts → vrai brassage ;
//  · filtre NSFW / spoiler / over_18 ;
//  · filtre de mots interdits (sexuel, haineux, suicide, violence crue) sur le
//    titre ET sur le lien du post ;
//  · filtre politique (noms, institutions, conflits) : un mème qui parle de
//    politique n'a rien à faire dans un salon public ;
//  · filtre d'anglais (petits mots outils) même sur un sous-reddit français ;
//  · images uniquement (jpg/png/gif/webp) ;
//  · dédoublonnage : un mème déjà envoyé ne ressort pas (mémoire 300) ;
//  · jamais deux fois le même mème d'affilée ;
//  · cache 10 min + cache de secours 24 h si l'API tombe.
// ============================================================
const MEME_API = 'https://meme-api.com/gimme';
const MEME_SOURCES = ['memesfr', 'rance'];
const MEME_LIST_SIZE = 50;
const MEME_CACHE_TTL_MS = 10 * 60 * 1000;
const MEME_STALE_MAX_MS = 24 * 60 * 60 * 1000;
const MEME_MEMORY = 300;
const MEME_FETCH_TIMEOUT_MS = 8000;

// Contenu interdit : sexuel explicite, insultes, haine, suicide, violence crue.
const MEME_MOTS_INTERDITS = new RegExp(
  '\\b(?:porn\\w*|porno\\w*|xxx|baise\\w*|baiz\\w*|baisé\\w*|bite|bites|chatte|cul|encul\\w*|'
  + 'nique\\w*|niquer|fdp|putain|salope\\w*|connard\\w*|connasse\\w*|sexe|sexuel\\w*|'
  + 'sperme|orgasme\\w*|branl\\w*|zizi|penis|vagin\\w*|pédé\\w*|pede\\w*|tapette\\w*|'
  + 'nègre\\w*|negre\\w*|negro|youpin\\w*|bicot\\w*|raton\\w*|bridé\\w*|'
  + 'nazi\\w*|hitler|viol\\w*|pédophil\\w*|pedophil\\w*|suicid\\w*|attardé\\w*|'
  + 'dégueulasse|pouffiasse|pétasse|tarlouze|gouine|travelo|'
  + 'massacre|égorge\\w*|égorgé\\w*|décapité\\w*)\\b', 'i');

// Sujets clivants : politique française et internationale, conflits, religions.
const MEME_MOTS_POLITIQUES = new RegExp(
  '\\b(?:macron|macronie|le ?pen|lepen|zemmour|m[ée]lenchon|bardella|attal|borne|'
  + 'hollande|sarkozy|chirac|ministre\\w*|gouvernement|pr[ée]sident\\w*|[ée]lection\\w*|'
  + 'scrutin|politique|politicien\\w*|lfi|nupes|rn|[ée]lys[ée]e|assembl[ée]e nationale|'
  + 's[ée]nat|d[ée]put[ée]\\w*|s[ée]nateur\\w*|poutine|putin|ukrain\\w*|zelensky|'
  + 'guerre|conflit|isra[ëe]l|palestin\\w*|gaza|hamas|immigra\\w*|sans-papiers|'
  + 'gr[èe]ve|manifestation|budget|imp[ôo]t\\w*|retraite\\w*|r[ée]forme|'
  + 'religieu\\w*|religion|islam\\w*|musulman\\w*|chr[ée]tien\\w*|juif|juive|'
  + 'antis[ée]mit\\w*|racis\\w*|x[ée]nophob\\w*|homophob\\w*)\\b', 'i');

// Détecteur d'anglais : même sur un sous-reddit français, un titre anglais
// arrive parfois. Comparaison de petits mots outils (pas de dépendance ajoutée).
const MEME_MOTS_ANGLAIS = /\b(?:the|this|that|these|those|with|what|when|where|why|how|you|your|my|his|her|their|our|is|are|was|were|been|have|has|had|just|like|don'?t|can'?t|won'?t|it'?s|i'?m|and|but|not|from|of|he|she|they|we)\b/gi;
const MEME_MOTS_FRANCAIS = /\b(?:le|la|les|un|une|des|du|de|et|est|que|qui|pour|dans|avec|sur|pas|plus|mais|quand|comme|il|elle|on|nous|vous|ils|elles|mon|ma|mes|ton|ta|tes|son|sa|ses|ce|cette|au|aux|en|ne|c'est|j'ai)\b/gi;

function memeSembleAnglais(t) {
  const en = (String(t).match(MEME_MOTS_ANGLAIS) || []).length;
  if (en < 2) return false;
  const fr = (String(t).match(MEME_MOTS_FRANCAIS) || []).length;
  return en > fr;
}

// Une image seulement : jamais de vidéo, de lien externe ou de page HTML.
const MEME_IMAGE_OK = /^https?:\/\/[^\s]+\.(?:jpe?g|png|gif|webp)(?:\?[^\s]*)?$/i;

const memeCache = new Map();      // sous-reddit -> { memes, at }
const memeDejaServis = new Set(); // postLink déjà envoyés
const memeOrdreServis = [];       // pour élaguer la mémoire
let memeDernier = null;           // jamais deux fois le même mème d'affilée

function memeOublier(link) {
  if (memeDejaServis.has(link)) return;
  memeDejaServis.add(link);
  memeOrdreServis.push(link);
  if (memeOrdreServis.length > MEME_MEMORY) memeDejaServis.delete(memeOrdreServis.shift());
}

function memeTitrePropre(t) {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  if (s.length < 3 || s.length > 252) return null;
  if (MEME_MOTS_INTERDITS.test(s) || MEME_MOTS_POLITIQUES.test(s)) return null;
  if (memeSembleAnglais(s)) return null;
  return s;
}

function memeLienPropre(url) {
  const s = String(url || '');
  if (MEME_MOTS_INTERDITS.test(s) || MEME_MOTS_POLITIQUES.test(s)) return null;
  return s;
}

// Un post est retenu seulement s'il est sûr ET affichable.
function memeAcceptable(m) {
  if (!m || typeof m !== 'object') return false;
  if (m.nsfw === true || m.spoiler === true || m.over_18 === true) return false;
  if (!MEME_IMAGE_OK.test(String(m.url || ''))) return false;
  return memeTitrePropre(m.title) !== null && memeLienPropre(m.url) !== null;
}

function memeNormalise(m) {
  return {
    title: memeTitrePropre(m.title),
    url: String(m.url),
    postLink: String(m.postLink || m.url),
    subreddit: String(m.subreddit || ''),
  };
}

async function memeTelecharger(sub) {
  const result = await fetchJson(`${MEME_API}/${sub}/${MEME_LIST_SIZE}`, { redirect: 'error', headers: { 'User-Agent': 'Hoxera/1.0 (bot Discord)' } }, { timeoutMs: MEME_FETCH_TIMEOUT_MS, maxBytes: 512 * 1024 });
  if (!result.response.ok) throw new Error('HTTP ' + result.response.status);
  const data = result.json;
  const liste = Array.isArray(data && data.memes) ? data.memes : [];
  const vus = new Set();
  const propres = [];
  for (const m of liste) {
    if (!memeAcceptable(m)) continue;
    const n = memeNormalise(m);
    if (vus.has(n.postLink)) continue; // doublons internes à la liste
    vus.add(n.postLink);
    propres.push(n);
  }
  if (!propres.length) throw new Error('aucun mème sûr dans r/' + sub);
  memeCache.set(sub, { memes: propres, at: Date.now() });
  return propres;
}

function memeDepuisCache(sub, perimeOk) {
  const c = memeCache.get(sub);
  if (!c) return null;
  const age = Date.now() - c.at;
  if (age <= MEME_CACHE_TTL_MS) return c.memes;
  if (perimeOk && age <= MEME_STALE_MAX_MS) return c.memes;
  return null;
}

// Pioche un mème jamais envoyé récemment. Renvoie null si aucune source ne
// répond (l'appelant affiche alors un message poli). Si TOUTES les sources
// expirent, l'erreur remonte en TimeoutError pour afficher « ⏱️ ».
async function fetchRandomMeme() {
  const listes = [];
  const aRafraichir = MEME_SOURCES.filter((s) => !memeDepuisCache(s, false));
  const resultats = await Promise.allSettled(aRafraichir.map((s) => memeTelecharger(s)));
  for (const r of resultats) {
    if (r.status === 'fulfilled') listes.push(r.value);
  }
  for (const s of MEME_SOURCES) {
    if (aRafraichir.includes(s)) continue;
    const c = memeDepuisCache(s, false);
    if (c) listes.push(c);
  }
  // Toutes les sources ont expiré (et rien en cache) : on le dit clairement.
  const echecs = resultats.filter((r) => r.status === 'rejected').map((r) => r.reason);
  const tousDesDelais = echecs.length > 0 && echecs.every((e) => e && (e.name === 'AbortError' || e.name === 'TimeoutError'));
  // Secours : cache périmé quand l'API est momentanément en panne.
  if (!listes.length) {
    for (const s of MEME_SOURCES) {
      const c = memeDepuisCache(s, true);
      if (c) listes.push(c);
    }
  }
  if (!listes.length) {
    if (tousDesDelais) {
      const err = new Error('Les sources de mèmes ne répondent pas (délai dépassé).');
      err.name = 'TimeoutError';
      throw err;
    }
    return null;
  }

  const pool = listes.flat();
  let dispo = pool.filter((m) => !memeDejaServis.has(m.postLink));
  if (!dispo.length) {
    // Tout a déjà été servi : on repart du pool complet plutôt que de bloquer.
    dispo = pool;
    for (const m of pool) memeOublier(m.postLink);
  }
  // Jamais deux fois le même mème d'affilée (le reproche d'origine : le même
  // post revenait en rafale). On retire le dernier servi s'il reste un choix.
  if (dispo.length > 1 && memeDernier) {
    const sansDernier = dispo.filter((m) => m.postLink !== memeDernier);
    if (sansDernier.length) dispo = sansDernier;
  }
  const choix = dispo[Math.floor(Math.random() * dispo.length)];
  memeOublier(choix.postLink);
  memeDernier = choix.postLink;
  return choix;
}

async function execute(botId, entry, cmd, src) {
  const { client } = entry;
  const record = store.bots.get(botId);
  const isInt = !!src.interaction;
  const guild = src.message ? src.message.guild : src.interaction.guild;
  const channel = src.message ? src.message.channel : src.interaction.channel;
  const author = src.message ? src.message.author : src.interaction.user;
  const member = src.message ? src.message.member : src.interaction.member;

  const send = async (payload) => {
    // 🛡️ v304 — PRÉ-VALIDATION : un panneau Components V2 est audité contre
    // les vraies limites Discord AVANT l'envoi. S'il est hors limites, on ne
    // l'envoie PAS (Discord le rejetterait) : on journalise et on répond en
    // texte simple. C'est le filet qui rend le bug /help du 14/09 impossible
    // à reproduire pour TOUTES les commandes, pas seulement l'aide.
    try {
      const isV2 = payload && Array.isArray(payload.components) && payload.components.length
        && Number(payload.flags || 0) && (Number(payload.flags) & (1 << 15));
      if (isV2) {
        const violations = ui.v2Audit(payload);
        if (violations.length) {
          const detail = `${cmd}: ${violations[0]}`;
          console.error(`[BotDev] 🛡️ panneau hors limites, envoi annulé (${detail})`);
          try { require('../health').recordError('panneau-invalide', detail.slice(0, 200)); } catch {}
          const excuse = { content: '⚠️ Le panneau de cette réponse dépasse les limites de Discord — il a été signalé et sera corrigé. Réessayez.', ephemeral: true };
          if (isInt) { if (!src._replied) { await src.interaction.reply(excuse).catch(() => {}); src._replied = true; } }
          else if (channel && channel.send) await channel.send({ content: excuse.content }).catch(() => {});
          return null;
        }
      }
    } catch {}
    // 🛡️ L'envoi ne doit JAMAIS faire tomber une commande : en cas d'échec
    // (limite Discord, message trop long…), on journalise et on continue.
    try {
      if (isInt) {
        if (!src._replied) { await src.interaction.reply(payload); src._replied = true; }
        else await src.interaction.followUp(payload);
      } else {
        // v263 — on renvoie le message envoyé (préfixe) : l'appelant peut
        // programmer son effacement (aide !help). Les autres appels ignorent
        // simplement ce retour.
        return await channel.send(payload);
      }
    } catch (e) {
      console.error('[BotDev] send:', (e && e.message) || e);
      // 🛡️ v302 — un échec d'envoi ne doit PLUS rester invisible : avant,
      // l'erreur était avalée ici puis le garde-fou d'interaction répondait
      // « commande pas encore prête, retente dans 5 à 10 minutes » — un
      // message qui mentait (la commande était prête, c'est l'ENVOI du
      // panneau qui avait été refusé). L'erreur remonte désormais dans
      // /api/health/bot, et une réponse texte simple est tentée en secours.
      try { require('../health').recordError('envoi-commande', `${cmd}: ${(e && e.message) || e}`); } catch {}
      if (isInt && !src._replied) {
        try {
          await src.interaction.reply({ content: '⚠️ Impossible d\'afficher le panneau (erreur côté Discord) — l\'erreur a été enregistrée, réessayez.', ephemeral: true });
          src._replied = true;
        } catch {}
      }
    }
  };
  const reply = async (content) => send({ content });
  const replyEmbed = async (embed) => send({ embeds: [embed] });
  // v232 — SÉPARATEURS NATIFS PLEINE LARGEUR. Les 11 panneaux qui passent par
  // ce helper (invite, buy, pay, kick, ban, unban, timeout, warn, clear,
  // daily, balance) sont des réponses TRANSITOIRES : jamais relues ni éditées
  // après envoi, donc aucune ne dépend de `msg.embeds`. Le passage en
  // Components V2 est sûr et se fait ici, en un seul point.
  const replyPanel = async (options, components = []) => send(ui.v2panel(options, components));

  // 🌍 Commandes globales : en message privé, seules les commandes
  // universelles fonctionnent. Les autres répondent poliment.
  const DM_SAFE = ['ping', 'invite', 'botinfo', 'help', '8ball', 'meme', 'coinflip', 'roll', 'say', 'reverse', 'avatar'];
  if (!guild && isInt && !DM_SAFE.includes(cmd)) {
    return reply('🌍 Cette commande fonctionne sur un **serveur Discord**. Ajoutez-moi à votre serveur avec `/invite` !');
  }

  const getUserArg = (name = 'utilisateur') => {
    if (isInt) {
      const opt = src.interaction.options.get(name);
      if (!opt) return null;
      const m = src.interaction.options.getMember(name);
      if (m) return m.user;
      return src.interaction.options.getUser(name);
    }
    const mention = argsMatch(src.args || '', /^<@!?(\d+)>/);
    if (mention) {
      const m = guild.members.cache.get(mention[1]);
      if (m) return m.user;
      return client.users.cache.get(mention[1]) || null;
    }
    return null;
  };

  switch (cmd) {
    case 'ping': {
      const m = await reply('🏓 Ping…');
      const latency = client.ws.ping;
      if (isInt) await src.interaction.editReply(`🏓 Pong ! Latence : **${latency} ms**`);
      else if (m) await m.edit(`🏓 Pong ! Latence : **${latency} ms**`);
      break;
    }
    case 'avatar': {
      const target = getUserArg() || author;
      const embed = new EmbedBuilder()
        .setColor('#e07a5f')
        .setAuthor({ name: `Avatar de ${target.tag || target.username}` })
        .setImage(target.displayAvatarURL({ size: 512, dynamic: true }))
        
        .setTimestamp();
      await replyEmbed(embed);
      break;
    }
    case 'userinfo': {
      const target = getUserArg() || author;
      const tMember = target.id ? guild.members.cache.get(target.id) : null;
      const embed = new EmbedBuilder()
        .setColor('#e07a5f')
        .setAuthor({ name: target.tag, iconURL: target.displayAvatarURL({ dynamic: true }) })
        .addFields(
          { name: '🆔 ID', value: target.id, inline: true },
          { name: '📅 Compte créé le', value: `<t:${Math.floor(target.createdTimestamp / 1000)}:d>`, inline: true },
        );
      if (tMember) embed.addFields({ name: '🚪 A rejoint le', value: `<t:${Math.floor(tMember.joinedTimestamp / 1000)}:d>`, inline: true });
      embed.setTimestamp();
      await replyEmbed(embed);
      break;
    }
    case 'serverinfo': {
      const embed = new EmbedBuilder()
        .setColor('#e07a5f')
        .setAuthor({ name: guild.name, iconURL: guild.iconURL({ dynamic: true }) })
        .addFields(
          { name: '👑 Propriétaire', value: `<@${guild.ownerId}>`, inline: true },
          { name: '👥 Membres', value: String(guild.memberCount), inline: true },
          { name: '💬 Salons', value: String(guild.channels.cache.size), inline: true },
          { name: '🔐 Rôles', value: String(guild.roles.cache.size), inline: true },
          { name: '📅 Créé le', value: `<t:${Math.floor(guild.createdTimestamp / 1000)}:d>`, inline: true },
          { name: '🆔 ID', value: guild.id, inline: true },
        )
        
        .setTimestamp();
      await replyEmbed(embed);
      break;
    }
    case 'botinfo': {
      const embed = new EmbedBuilder()
        .setColor('#e07a5f')
        .setAuthor({ name: client.user.tag, iconURL: client.user.displayAvatarURL({ dynamic: true }) })
        .addFields(
          { name: '🌍 Serveurs', value: String(client.guilds.cache.size), inline: true },
          { name: '👥 Utilisateurs', value: String(client.guilds.cache.reduce((a, g) => a + g.memberCount, 0)), inline: true },
          { name: '⚡ Latence', value: `${client.ws.ping} ms`, inline: true },
          { name: '🤖 Créé avec amour', value: 'Hoxera ✨', inline: true },
        )
        
        .setTimestamp();
      await replyEmbed(embed);
      break;
    }
    case 'help': {
      let requested = null;
      if (isInt) requested = src.interaction.options.getString('commande') || null;
      else requested = String(src.args || '').trim().split(/\s+/)[0] || null;
      // 📚 v262 — centre d'aide « pro » : panneau V2 + menu déroulant.
      // 🧹 v263 — demande du maître : l'aide ne doit pas rester affichée dans
      // le salon. En slash, le panneau devient ÉPHÉMÈRE (seule la personne qui
      // tape /help le voit) ; le bouton « 🗑️ Effacer » le fait disparaître
      // aussi de chez elle. En préfixe (!help), l'éphémère n'existe pas :
      // le bouton reste, réservé à la personne qui a tapé la commande.
      const panel = buildHelpPanel(botId, record, client, guild, requested, member, 'home', author ? author.id : '');
      if (isInt) {
        const { MessageFlags } = require('discord.js');
        panel.flags = (panel.flags || 0) | MessageFlags.Ephemeral;
        await send(panel);
      } else {
        // 🧹 v263 — préfixe : message public → auto-effacement après 5 min.
        const msg = await send(panel);
        if (msg && typeof msg.delete === 'function') {
          setTimeout(() => { msg.delete().catch(() => {}); }, HELP_AUTODELETE_MS);
        }
      }
      break;
    }
    case 'modexport': {
      // 📄 v266 — export des sanctions : fichier CSV ou HTML remis en main
      // propre (réponse éphémère), export tracé au journal du serveur.
      const me = require('./modExport');
      if (!guild) return reply('⛔ Cette commande fonctionne uniquement sur un serveur.');
      const format = isInt ? (src.interaction.options.getString('format') || 'csv') : 'csv';
      const target = isInt ? src.interaction.options.getUser('membre') : null;
      const pack = me.prepareExport(botId, guild.id, format, target ? target.id : '', guild.name, client.user.username);
      if (!pack.rows) {
        return replyPanel({
          color: '#e07a5f',
          title: '📄 Export des sanctions',
          description: target ? `Aucune sanction enregistrée pour <@${target.id}> sur ce serveur.` : 'Aucune sanction enregistrée sur ce serveur pour le moment.',
        });
      }
      try {
        const logging = require('./logging');
        await logging.log(botId, guild, { title: '📄 Export des sanctions', description: `${author ? `<@${author.id}>` : "Quelqu'un"} a exporté l'historique (${pack.rows} ligne${pack.rows > 1 ? 's' : ''}, format ${pack.format.toUpperCase()})${target ? ` pour <@${target.id}>` : ''}.`, color: '#e07a5f' });
      } catch {}
      const payload = ui.v2panel({
        color: '#e07a5f',
        title: '📄 Export des sanctions',
        description: `**${pack.rows}** sanction${pack.rows > 1 ? 's' : ''} exportée${pack.rows > 1 ? 's' : ''} au format **${pack.format.toUpperCase()}**${target ? ` pour <@${target.id}>` : ''}.\nLe fichier ci-joint ne sera visible que de vous.`,
        files: [pack.name],
        footer: false,
      });
      const { MessageFlags } = require('discord.js');
      payload.flags = (payload.flags || 0) | MessageFlags.Ephemeral;
      payload.files = [{ name: pack.name, attachment: Buffer.from(pack.content, 'utf8') }];
      await send(payload);
      break;
    }
    case 'boostrewards': {
      // 🚀 v265 — récompenses boosters Nitro : rôle automatique + remerciement.
      const br = require('./boostRewards');
      const action = isInt
        ? (src.interaction.options.getString('action') || 'view')
        : (String(src.args || '').trim().split(/\s+/)[0] || 'view');
      if (!guild) return reply('⛔ Cette commande fonctionne uniquement sur un serveur.');
      if (action === 'setup') {
        const role = isInt ? src.interaction.options.getRole('role') : null;
        if (!role) return reply('⛔ Indique le rôle de récompense : `/boostrewards action:setup role:@Rôle`.');
        const channel = isInt ? src.interaction.options.getChannel('salon') : null;
        const message = isInt ? (src.interaction.options.getString('message') || '') : '';
        store.guildSettings.set(botId, guild.id, { boost_role: role.id, boost_channel: channel ? channel.id : '', boost_message: message });
        return replyPanel({
          color: '#FF73FA',
          title: '🚀 Récompenses boosters activées',
          description: `Désormais, chaque membre qui booste le serveur reçoit ${role} automatiquement.${channel ? `\nUn message de remerciement partira dans <#${channel.id}>.` : '\nAucun salon de remerciement choisi (rôle seulement).'}\n💡 Utilise \`/boostrewards action:sync\` pour offrir le rôle aux boosteurs actuels.`,
          footer: false,
        });
      }
      if (action === 'sync') {
        const gs0 = store.guildSettings.get(botId, guild.id) || {};
        if (!String(gs0.boost_role || '')) return reply("⛔ Active d'abord les récompenses : `/boostrewards action:setup role:@Rôle`.");
        const given = await br.syncCurrentBoosters(botId, guild, gs0);
        return replyPanel({
          color: '#FF73FA',
          title: '🎁 Boosteurs actuels synchronisés',
          description: given ? `Rôle de récompense donné à ${given} boosteur${given > 1 ? 's' : ''} actuel${given > 1 ? 's' : ''}.` : 'Tous les boosteurs actuels avaient déjà le rôle.',
          footer: false,
        });
      }
      if (action === 'off') {
        store.guildSettings.set(botId, guild.id, { boost_role: '', boost_channel: '', boost_message: '' });
        return replyPanel({
          color: '#FF73FA',
          title: '🚀 Récompenses boosters désactivées',
          description: 'Les rôles déjà donnés restent en place ; plus aucun rôle ne sera donné ou retiré automatiquement.',
          footer: false,
        });
      }
      const gs = store.guildSettings.get(botId, guild.id) || {};
      const active = !!String(gs.boost_role || '');
      const boosters = guild.members && guild.members.cache && typeof guild.members.cache.filter === 'function'
        ? guild.members.cache.filter((m) => m.premiumSince).size : 0;
      return replyPanel({
        color: '#FF73FA',
        title: '🚀 Récompenses boosters Nitro',
        description: active
          ? `**Activées** : rôle ${guild.roles.cache.get ? (guild.roles.cache.get(gs.boost_role) || { toString: () => `<@&${gs.boost_role}>` }).toString() : `<@&${gs.boost_role}>`} · remerciements ${gs.boost_channel ? `dans <#${gs.boost_channel}>` : 'désactivés'} · ${boosters} boosteur${boosters > 1 ? 's' : ''} actuel${boosters > 1 ? 's' : ''}.`
          : '**Désactivées** sur ce serveur. Utilisez `/boostrewards action:setup role:@Rôle` pour récompenser automatiquement vos boosters Nitro.',
        footer: false,
      });
    }
    case 'statchannels': {
      // 📊 v264 — compteurs en salons vocaux : catégorie verrouillée dont les
      // noms de salons sont des statistiques en direct.
      const sc = require('./statChannels');
      const action = isInt
        ? (src.interaction.options.getString('action') || 'view')
        : (String(src.args || '').trim().split(/\s+/)[0] || 'view');
      if (!guild) return reply('⛔ Cette commande fonctionne uniquement sur un serveur.');
      if (action === 'setup') {
        await sc.setupGuild(botId, guild);
        return replyPanel({
          color: '#e07a5f',
          title: '📊 Compteurs activés',
          description: 'La catégorie verrouillée « 📊 Statistiques du serveur » a été créée avec trois salons :\n**👥 Membres** · **🟢 En ligne** · **🚀 Boosts**\nPersonne ne peut les rejoindre ; les noms se mettent à jour tout seuls dès que le chiffre change.',
          footer: false,
        });
      }
      if (action === 'off') {
        const removed = await sc.offGuild(botId, guild);
        return replyPanel({
          color: '#e07a5f',
          title: '📊 Compteurs désactivés',
          description: removed ? `Catégorie et salons de statistiques supprimés (${removed} élément${removed > 1 ? 's' : ''}).` : "Les compteurs n'étaient pas activés sur ce serveur.",
          footer: false,
        });
      }
      const gs = store.guildSettings.get(botId, guild.id) || {};
      const stats = sc.computeStats(guild);
      const active = !!String(gs.stat_ids || '');
      return replyPanel({
        color: '#e07a5f',
        title: '📊 Compteurs en salons vocaux',
        description: active
          ? `**Activés** dans la catégorie <#${gs.stat_category}>.\n${sc.statName('members', stats.members)} · ${sc.statName('online', stats.online)} · ${sc.statName('boosts', stats.boosts)}`
          : '**Désactivés** sur ce serveur. Utilisez `/statchannels action:setup` pour créer la catégorie verrouillée et ses trois salons.',
        footer: false,
      });
    }
    case 'rank': {
      // 🎴 v216 — Carte de niveau « façon DraftBot » : avatar, grand niveau,
      // progression vers le niveau suivant, rang et prochain palier à débloquer.
      const target = getUserArg() || author;
      const row = store.xp.get(botId, guild.id, target.id) || { xp: 0, level: 0 };
      const level = row.level || 0;
      const cur = xpForLevel(level);
      const next = xpForLevel(level + 1);
      const need = Math.max(1, next - cur);
      const within = Math.max(0, row.xp - cur);
      const pct = Math.max(0, Math.min(1, within / need));
      const bars = 10;
      const bar = '▰'.repeat(Math.round(pct * bars)) + '▱'.repeat(bars - Math.round(pct * bars));
      const pos = store.xp.rankOf(botId, guild.id, target.id);
      const xpMembers = store.xp.count(botId, guild.id) || 0;
      const remaining = Math.max(0, need - within);
      const embed = new EmbedBuilder()
        .setColor('#e07a5f')
        .setAuthor({ name: target.username || target.tag || 'Membre', iconURL: target.displayAvatarURL({ dynamic: true }) })
        .setTitle(`Niveau ${level}`)
        .setDescription(`${bar} ${Math.round(pct * 100)}%`)
        .addFields(
          { name: '✨ XP', value: `${within} / ${need}`, inline: true },
          { name: '🏆 Rang', value: `#${pos}${xpMembers ? ` sur ${xpMembers}` : ''}`, inline: true },
          { name: '🎯 Encore', value: `${remaining} XP avant le niveau ${level + 1}`, inline: false },
        );
      // 🎁 Prochain palier (rôle de niveau) si configuré au-dessus du niveau actuel
      try {
        const rewards = store.xpRoles.all(botId, guild.id) || [];
        const nextReward = rewards.find((r) => Number(r.level) > level);
        if (nextReward) {
          const roleRef = resolveRole(guild, nextReward.role);
          const roleLabel = roleRef ? roleRef.toString() : String(nextReward.role).slice(0, 100);
          const toReward = Math.max(0, xpForLevel(Number(nextReward.level)) - row.xp);
          embed.addFields({ name: '🎁 Prochain palier', value: `Niveau ${nextReward.level} → ${roleLabel}${toReward ? ` (encore ${toReward} XP)` : ''}`, inline: false });
        }
      } catch {}
      embed.setTimestamp();
      await replyEmbed(embed);
      break;
    }
    case 'levels': {
      // 🏆 v216 — Classement façon DraftBot : top + ta position toujours visible
      const LIMIT = 10;
      const top = store.xp.top(botId, guild.id, LIMIT);
      if (!top.length) return reply('📈 Personne n\'a encore gagné d\'XP sur ce serveur. Discute pour monter de niveau !');
      const medal = ['🥇', '🥈', '🥉'];
      const lines = top.map((r, i) => `${medal[i] || `**${i + 1}.**`} <@${r.user_id}> — **${r.level}** · ${r.xp} XP`);
      // 👤 Si l'auteur n'est pas dans le top affiché, on ajoute sa position.
      const inTop = top.some((r) => String(r.user_id) === String(author.id));
      let own = '';
      if (!inTop && author) {
        const myRow = store.xp.get(botId, guild.id, author.id);
        if (myRow && Number(myRow.xp) > 0) {
          const myPos = store.xp.rankOf(botId, guild.id, author.id);
          own = `\n…\n**${myPos}.** <@${author.id}> — **${myRow.level || 0}** · ${myRow.xp} XP ⬅️ vous`;
        }
      }
      // v232 — séparateurs NATIFS pleine largeur (Components V2) : le trait
      // texte s'arrêtait avant le bord arrondi de l'embed.
      await replyPanel({
        color: '#e07a5f',
        title: '📈 Classement des niveaux',
        description: `**Top ${LIMIT} — les membres les plus actifs**\n\n${lines.join('\n')}${own}`,
        footer: false,
      });
      break;
    }
    case 'profile': {
      // 🪪 Carte de profil d'un membre (Phase 3, v196) : niveau, coins,
      // rang, rôle principal et date d'arrivée sur le serveur.
      const target = getUserArg() || author;
      const row = store.xp.get(botId, guild.id, target.id) || { xp: 0, level: 0 };
      const level = row.level || 0;
      const cur = xpForLevel(level);
      const next = xpForLevel(level + 1);
      const pct = Math.max(0, Math.min(1, (row.xp - cur) / Math.max(1, (next - cur))));
      const bars = 10;
      const bar = '▰'.repeat(Math.round(pct * bars)) + '▱'.repeat(bars - Math.round(pct * bars));
      const pos = store.xp.rankOf(botId, guild.id, target.id);
      const coins = (store.economy.get(botId, guild.id, target.id) || {}).coins || 0;
      const member = (guild.members && guild.members.cache.get(target.id)) || null;
      const topRole = member && member.roles && member.roles.cache
        ? [...member.roles.cache.values()].filter((r) => r.name !== '@everyone').sort((a, b) => b.position - a.position)[0]
        : null;
      const joined = member && member.joinedAt ? new Date(member.joinedAt) : null;
      const joinedStr = joined && !isNaN(joined)
        ? joined.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
        : 'inconnue';
      const fields = [
        { name: '📈', value: String(level), inline: true },
        { name: '🏆 Rang', value: `#${pos}`, inline: true },
        { name: '💰 Coins', value: String(coins), inline: true },
        { name: 'Progression', value: `${bar} ${Math.round(pct * 100)}%` },
      ];
      if (topRole) fields.push({ name: '🛡️ Rôle principal', value: topRole.name.slice(0, 100), inline: true });
      fields.push({ name: '📅 Membre depuis', value: joinedStr, inline: true });
      const embed = new EmbedBuilder()
        .setColor('#e07a5f')
        .setTitle(`🪪 Profil de ${target.username}`)
        .setThumbnail(target.displayAvatarURL({ dynamic: true }))
        .addFields(fields)
        
        .setTimestamp();
      await replyEmbed(embed);
      break;
    }
    case 'invite': {
      const url = inviteUrl(record.client_id);
      if (!url) return reply('❌ Application ID invalide ou manquant.');
      await replyPanel({
        variant: 'brand',
        title: '🔗 Ajouter Hoxera à un serveur',
        description: 'Utilisez le bouton ou le lien ci-dessous pour inviter le bot. Les permissions sont limitées aux fonctionnalités Hoxera; Administrateur n’est pas demandé.',
        fields: [{ name: '🌐 Lien d’invitation', value: url }],
        footer: false,
      }, [ui.linkRow('➕ Inviter le bot', url)]);
      break;
    }
    case 'lang': {
      if (!guild) return reply('🌍 Cette commande se configure sur un serveur.');
      const wanted = isInt ? (src.interaction.options.getString('langue') || '') : (src.args || '').trim();
      const i18n = require('../i18n');
      // v240 — plus que fr et en. Avant : 6 langues proposées alors que 4
      // n'étaient traduites qu'à 45 % (48 clés sur 105) → le serveur voyait un
      // mélange. Le message d'usage vient maintenant de i18n (clé `lang_usage`,
      // qui était définie mais jamais appelée) au lieu d'être codé en dur.
      if (!['fr', 'en'].includes(wanted)) {
        return reply(i18n.t(i18n.langForGuild(guild.id), 'lang_usage'));
      }
      store.guildSettings.set(botId, guild.id, { lang: wanted });
      await reply(i18n.t(wanted, 'lang_set'));
      break;
    }
    // ===================== Communauté =====================
    case 'shop': {
      const items = store.shop.all(botId, guild.id);
      if (!items.length) {
        return reply('🛒 La boutique est vide. Les administrateurs peuvent ajouter des articles depuis le **dashboard Hoxera** (onglet Boutique).');
      }
      const solde = (store.economy.get(botId, guild.id, author.id) || {}).coins || 0;
      // v229 — EXCLUSION VOLONTAIRE de la grammaire des sections (traits ━) :
      // deux phrases très courtes → un trait produirait l'effet « trait orphelin »
      // corrigé en v220. Les articles sont déjà séparés par des champs d'embed.
      const embed = new EmbedBuilder()
        .setColor('#F1C40F')
        .setTitle('🛒 Boutique du serveur')
        .setDescription(`Achetez un article avec vos coins : \`/buy article\`\n\n💰 **Votre solde : ${solde} coins**`)
        
        .setTimestamp();
      for (const it of items) {
        embed.addFields({ name: `${it.emoji} ${it.name} — ${it.price} coins`, value: it.description || 'Aucune description' });
      }
      await replyEmbed(embed);
      break;
    }
    case 'buy': {
      const name = isInt ? (src.interaction.options.getString('article') || '') : (src.args || '').trim();
      const item = store.shop.all(botId, guild.id).find((i) => i.name.toLowerCase() === name.toLowerCase());
      if (!item) return reply('❓ Article introuvable. Consultez la boutique avec `/shop`.');
      const price = Number(item.price);
      if (!Number.isSafeInteger(price) || price <= 0 || price > 1_000_000_000) {
        return reply('⚠️ Prix d\'article invalide — achat bloqué.');
      }
      const role = guild.roles.cache.find((r) => r.name.toLowerCase() === item.role.toLowerCase());
      if (!role) return reply('⚠️ Le rôle de cet article n\'existe plus — achat annulé.');
      const debit = store.economy.spend(botId, guild.id, author.id, price);
      if (!debit.ok) return reply(`❌ Il vous manque **${Math.max(1, price - debit.coins)}** coins (article à ${price}).`);
      const member = guild.members.cache.get(author.id);
      if (member) {
        try {
          await member.roles.add(role);
        } catch {
          store.economy.add(botId, guild.id, author.id, price);
          return reply('⚠️ Impossible d\'attribuer le rôle (permissions ou hiérarchie) — vous avez été remboursé.');
        }
      }
      store.shopPurchases.add(botId, guild.id, author.id, item.name, price);
      await logging.log(botId, guild, {
        title: '🛒 Achat boutique', color: '#FEE75C',
        fields: [
          { name: '👤 Membre', value: `${author.tag || author.username}`, inline: true },
          { name: '🛍️ Article', value: `${item.emoji} ${item.name}`, inline: true },
          { name: '💰 Prix', value: String(price), inline: true },
        ],
      });
      await replyPanel({
        variant: 'economy',
        title: '🛒 Achat réussi !',
        description: `Vous recevez **${role.toString()}**.`,
        fields: [{ name: '💰 Prix', value: `${price} coins`, inline: true }, { name: '🏷️ Rôle', value: role.name, inline: true }],
        footer: false,
      });
      break;
    }
    case 'pay': {
      const target = isInt ? (src.interaction.options.getUser('membre') || null) : null;
      const rawAmount = isInt ? src.interaction.options.getInteger('montant') : Number((src.args || '').split(/\s+/)[1]);
      const amount = Number(rawAmount);
      if (!target || !Number.isSafeInteger(amount) || amount <= 0 || amount > 1_000_000_000) return reply('❓ Utilisation : `/pay @membre montant` (entier positif).');
      if (target.bot) return reply('❌ Vous ne pouvez pas envoyer des coins à un bot.');
      if (target.id === author.id) return reply('❌ Vous ne pouvez pas vous payer vous-même.');
      const tx = store.economy.transfer(botId, guild.id, author.id, target.id, amount);
      if (!tx.ok) return reply('❌ Solde insuffisant.');
      await replyPanel({
        variant: 'economy',
        title: '💸 Transfert effectué',
        description: `${author} a envoyé des coins à ${target}.`,
        fields: [{ name: '🪙 Montant', value: `${amount} coins`, inline: true }, { name: '👤 Destinataire', value: `${target}`, inline: true }],
        footer: false,
      });
      break;
    }
    case 'suggest': {
      if (!isInt) return reply('💡 Utilisez la commande slash `/suggest` pour envoyer une suggestion.');
      const text = src.interaction.options.getString('texte') || '';
      if (!text.trim()) return reply('❓ Écrivez votre suggestion : `/suggest votre idée`.');
      // 💡 v299 — option « anonyme » (booléen facultatif ; défensif : tous les
      // environnements de test ne fournissent pas getBoolean).
      const anon = typeof src.interaction.options.getBoolean === 'function' && src.interaction.options.getBoolean('anonyme') === true;
      return suggestEngine.submitSuggestion(botId, src.interaction, text, anon);
    }
    case 'suggestions': {
      const action = isInt ? (src.interaction.options.getString('action') || 'view') : 'view';
      if (action === 'set') {
        const ch = src.interaction.options.getChannel('salon');
        if (!ch || !ch.isTextBased()) return reply('❌ Salon invalide.');
        store.guildSettings.set(botId, guild.id, { suggestion_channel: `#${ch.name}` });
        return reply(`✅ Les suggestions seront postées dans ${ch}.`);
      }
      if (action === 'off') {
        store.guildSettings.set(botId, guild.id, { suggestion_channel: '' });
        return reply('⛔ Suggestions désactivées.');
      }
      const gs = store.guildSettings.get(botId, guild.id) || {};
      return reply(gs.suggestion_channel
        ? `💡 Salon des suggestions : **${gs.suggestion_channel}**\nVotes avec 👍👎, statut par le staff (✅ Approuver / ❌ Refuser avec motif / 💬 En discussion).`
        : '💡 Aucun salon configuré. Utilisez `/suggestions set #salon`.');
    }
    case 'giveaway': {
      if (!isInt) return reply('🎁 Utilisez la commande slash `/giveaway` pour lancer un tirage.');
      const action = src.interaction.options.getString('action') || 'create';
      const duree = src.interaction.options.getString('duree') || '1h';
      const prix = src.interaction.options.getString('prix') || '🎁 Lot surprise';
      const gagnants = src.interaction.options.getInteger('gagnants') || 1;
      if (action === 'end' || action === 'reroll') {
        const msgId = src.interaction.options.getString('message') || '';
        const g = msgId ? store.giveaways.active(botId, guild.id).find((x) => x.message_id === msgId)
          : store.giveaways.active(botId, guild.id)[0];
        if (!g) return reply('❌ Aucun giveaway en cours trouvé.');
        const res = await giveawayEngine.endGiveaway(botId, client, g, false);
        return reply(res.ok
          ? `🎉 Tirage terminé ! Gagnants : ${res.winners.join(', ') || 'aucun participant'}`
          : `❌ ${res.reason}`);
      }
      const ms = giveawayEngine.parseDuration(duree);
      if (!ms) return reply('❌ Durée invalide (ex : 30m, 2h, 1d).');
      const salon = src.interaction.options.getChannel('salon') || null;
      return giveawayEngine.startGiveaway(botId, src.interaction, ms, prix, gagnants, salon);
    }
    case 'temprole': {
      if (!isInt) return reply('⏳ Utilisez la commande slash `/temprole`.');
      const target = src.interaction.options.getMember('membre') || null;
      const role = src.interaction.options.getRole('role') || null;
      const duree = src.interaction.options.getString('duree') || '';
      if (!target || !role) return reply('❓ Utilisation : `/temprole @membre @rôle 2h`.');
      const ms = tasks.parseRoleDuration(duree);
      if (!ms) return reply('❌ Durée invalide (ex : 30m, 2h, 1d).');
      return tasks.giveTempRole(botId, src.interaction, target, role, ms);
    }
    case 'sanction': {
      const target = isInt ? (src.interaction.options.getMember('membre') || null) : null;
      const sname = isInt ? (src.interaction.options.getString('sanction') || '') : (src.args || '').trim();
      if (!target) return reply('❓ Utilisation : `/sanction @membre nom_de_la_sanction`.');
      const s = store.sanctions.get(botId, guild.id, sname);
      if (!s) {
        const list = store.sanctions.all(botId, guild.id);
        return reply(list.length
          ? `❓ Sanction introuvable. Disponibles : ${list.map((x) => x.name).join(', ')}`
          : '❓ Aucune sanction prédéfinie. Ajoutez-les depuis le **dashboard Hoxera** (onglet Modération).');
      }
      const reason = s.message || 'Sanction prédéfinie';
      try {
        await target.send(ui.v2panel({   // v232 — séparateurs natifs pleine largeur
          variant: 'danger',
          title: '⚠️ Sanction appliquée',
          description: `Vous avez été sanctionné sur **${guild.name}**.`,
          fields: [
            { name: '⚖️ Type', value: s.name, inline: true },
            { name: '📝 Motif', value: reason, inline: false },
          ],
          footer: false,
        }));
      } catch {}
      if (s.action === 'warn') {
        store.warnings.add(botId, guild.id, target.id, reason, author.id);
        await reply(`⚠️ ${target} averti : ${reason}`);
      } else if (s.action === 'timeout') {
        await target.timeout(Math.max(s.duration || 5, 1) * 60000, reason).catch(() => {});
        await reply(`⏳ ${target} mis en timeout ${s.duration || 5} min : ${reason}`);
      } else if (s.action === 'kick') {
        await target.kick(reason).catch(() => reply('⚠️ Expulsion impossible.'));
        await reply(`👢 ${target.user.tag} expulsé : ${reason}`);
      } else if (s.action === 'ban') {
        await target.ban({ reason }).catch(() => reply('⚠️ Bannissement impossible.'));
        await reply(`🔨 ${target.user.tag} banni : ${reason}`);
      }
      await logging.log(botId, guild, {
        title: '🛡️ Sanction prédéfinie', color: '#ED4245',
        fields: [
          { name: '👤 Membre', value: `${target.user.tag}`, inline: true },
          { name: '⚖️ Sanction', value: s.name, inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
          { name: '📝 Raison', value: reason },
        ],
      });
      break;
    }
    case '8ball': {
      const answers = ['Oui, absolument.', 'C\'est certain.', 'Sans aucun doute.', 'Oui, définitivement.', 'Vous pouvez compter dessus.', 'Essayez encore plus tard.', 'Ne compte pas dessus.', 'Ma réponse est non.', 'Mes sources disent non.', 'Très incertain.'];
      const q = isInt ? (src.interaction.options.getString('texte') || '') : (src.args || '');
      await reply(`🎱 **${q || '...'}**\n${answers[Math.floor(Math.random() * answers.length)]}`);
      break;
    }
    case 'meme': {
      // 🎭 Mèmes francophones, filtrés (v406h) : jamais d'anglais, jamais de
      // NSFW ni de politique, jamais deux fois le même mème à la suite.
      try {
        const data = await fetchRandomMeme();
        if (!data) {
          await reply('😢 Aucun mème disponible pour le moment. Réessayez dans quelques minutes.');
          break;
        }
        const embed = new EmbedBuilder()
          .setColor('#e07a5f')
          .setTitle(String(data.title).slice(0, 256))
          .setImage(data.url)
          .setFooter({ text: `🎭 ${data.subreddit ? 'r/' + String(data.subreddit).slice(0, 90) : 'mèmes francophones'}` });
        await replyEmbed(embed);
      } catch (e) {
        if (e && (e.name === 'AbortError' || e.name === 'TimeoutError')) {
          await reply('⏱️ L\'API de mèmes ne répond pas pour le moment. Réessayez dans quelques instants.');
        } else {
          await reply('😢 Impossible de récupérer un mème pour le moment. Réessayez dans quelques secondes.');
        }
      }
      break;
    }
    case 'coinflip': {
      await reply(Math.random() < 0.5 ? '🪙 **Pile !**' : '🪙 **Face !**');
      break;
    }
    case 'roll': {
      let max = 6;
      if (isInt) max = src.interaction.options.getInteger('max') || 6;
      else { const n = parseInt(src.args, 10); if (n) max = n; }
      max = Math.min(Math.max(max, 2), 1000000);
      await reply(`🎲 Vous avez lancé un dé et obtenu : **${Math.floor(Math.random() * max) + 1}** (1-${max})`);
      break;
    }
    case 'say': {
      const text = isInt ? src.interaction.options.getString('texte') : src.args;
      const dest = isInt ? src.interaction.options.getChannel('salon') : null;
      if (dest && dest.id !== channel.id && typeof dest.send === 'function') {
        await dest.send({ content: text }).catch(() => {});
        await reply(`✅ Message envoyé dans ${dest}.`);
      } else {
        await send({ content: text });
      }
      break;
    }
    case 'reverse': {
      const text = isInt ? src.interaction.options.getString('texte') : src.args;
      await reply(text.split('').reverse().join(''));
      break;
    }
    case 'kick': {
      const target = getUserArg();
      if (!target || !target.id) return reply('❓ Utilisateur introuvable.');
      const tMember = guild.members.cache.get(target.id);
      if (!tMember || !tMember.kickable) return reply('⛔ Je ne peux pas expulser cet utilisateur.');
      const reason = isInt ? (src.interaction.options.getString('raison') || '') : '';
      await tMember.kick(reason || 'Aucune raison').catch(() => {});
      await logging.log(botId, guild, {
        title: '👢 Expulsion', color: '#ED4245',
        fields: [
          { name: '👤 Membre', value: `${target.tag || target.username}`, inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
          { name: '📝 Raison', value: reason || 'Aucune', inline: true },
        ],
      });
      await replyPanel({
        variant: 'success',
        title: '👢 Expulsion effectuée',
        description: `**${target.tag || target.username}** a été expulsé du serveur.`,
        fields: [{ name: '📝 Raison', value: reason || 'Aucune', inline: true }],
        footer: false,
      });
      break;
    }
    case 'ban': {
      const target = getUserArg();
      if (!target || !target.id) return reply('❓ Utilisateur introuvable.');
      const tMember = guild.members.cache.get(target.id);
      if (!tMember || !tMember.bannable) return reply('⛔ Je ne peux pas bannir cet utilisateur.');
      const reason = isInt ? (src.interaction.options.getString('raison') || '') : '';
      await tMember.ban({ reason: reason || 'Aucune raison' }).catch(() => {});
      await logging.log(botId, guild, {
        title: '🔨 Bannissement', color: '#ED4245',
        fields: [
          { name: '👤 Membre', value: `${target.tag || target.username}`, inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
          { name: '📝 Raison', value: reason || 'Aucune', inline: true },
        ],
      });
      await replyPanel({
        variant: 'danger',
        title: '🔨 Bannissement effectué',
        description: `**${target.tag || target.username}** a été banni du serveur.`,
        fields: [{ name: '📝 Raison', value: reason || 'Aucune', inline: true }],
        footer: false,
      });
      break;
    }
    case 'unban': {
      const picked = isInt ? src.interaction.options.getUser('utilisateur') : null;
      const id = picked ? String(picked.id) : String(src.args || '').trim();
      if (!/^\d{15,21}$/.test(id)) return reply('❓ Choisissez la personne dans le menu, ou collez son identifiant.');
      const okBan = await guild.bans.remove(id).then(() => true).catch(() => false);
      if (!okBan) return reply('❓ Utilisateur non banni ou introuvable.');
      const who = picked ? (picked.tag || picked.username) : id;
      await logging.log(botId, guild, {
        title: '🔓 Débannissement', color: '#57F287',
        fields: [
          { name: '👤 Utilisateur', value: String(who), inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
        ],
      });
      await replyPanel({
        variant: 'success',
        title: '🔓 Débannissement effectué',
        description: `**${who}** a été débanni.`,
        fields: [{ name: '🆔 Identifiant', value: id, inline: true }],
        footer: false,
      });
      break;
    }
    case 'timeout': {
      const target = getUserArg();
      if (!target || !target.id) return reply('❓ Utilisateur introuvable.');
      const tMember = guild.members.cache.get(target.id);
      const minutes = isInt ? (src.interaction.options.getInteger('minutes') || 5) : (parseInt(src.args, 10) || 5);
      if (!tMember || !tMember.moderatable) return reply('⛔ Je ne peux pas mettre cet utilisateur en timeout.');
      await tMember.timeout(Math.min(Math.max(minutes, 1), 40320) * 60000).catch(() => {});
      await logging.log(botId, guild, {
        title: '⏳ Timeout', color: '#ED4245',
        fields: [
          { name: '👤 Membre', value: `${target.tag || target.username}`, inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
          { name: '⏱ Durée', value: `${minutes} minute(s)`, inline: true },
        ],
      });
      await replyPanel({
        variant: 'warning',
        title: '⏳ Timeout appliqué',
        description: `**${target.tag || target.username}** ne peut plus écrire temporairement.`,
        fields: [{ name: '⏱ Durée', value: `${minutes} minute(s)`, inline: true }],
        footer: false,
      });
      break;
    }
    case 'warn': {
      const target = getUserArg();
      if (!target || !target.id) return reply('❓ Utilisateur introuvable.');
      const reason = isInt ? (src.interaction.options.getString('raison') || '') : '';
      store.warnings.add(botId, guild.id, target.id, reason || 'Aucune raison', author.id);
      const n = store.warnings.count(botId, guild.id, target.id);
      store.activity.add(botId, guild.id, '⚠️', `${target.tag || target.username} averti par ${author.tag || author.username} (total : ${n})`);
      let extra = '';
      let sanctionApplied = false;
      // ⚖️ Paliers de sanctions automatiques (v1.98) : palier 1 = timeout,
      // palier 2 = timeout/kick/ban — la sanction la plus sévère atteinte s'applique.
      const gs = store.guildSettings.get(botId, guild.id) || {};
      const { sanctionForWarns } = require('./community');
      const auto = sanctionForWarns(n, gs);
      if (auto) {
        const tMember = guild.members.cache.get(target.id);
        if (tMember) {
          try {
            if (auto.action === 'timeout' && tMember.moderatable) {
              await tMember.timeout(auto.minutes * 60000, `${n} avertissements — sanction automatique`);
              sanctionApplied = true;
              extra = `\n⏳ **Timeout automatique** : ${auto.minutes} min (${n} avertissements).`;
            } else if (auto.action === 'kick' && tMember.kickable) {
              await tMember.kick('Limite d\'avertissements atteinte');
              sanctionApplied = true;
              extra = '\n👢 **Expulsé** : limite d\'avertissements atteinte.';
            } else if (auto.action === 'ban' && tMember.bannable) {
              await tMember.ban({ reason: 'Limite d\'avertissements atteinte' });
              sanctionApplied = true;
              extra = '\n🔨 **Banni** : limite d\'avertissements atteinte.';
            }
          } catch {}
        }
      }
      if (sanctionApplied) {
        try { store.warnings.resetActive(botId, guild.id, target.id); } catch {}
      }
      await logging.log(botId, guild, {
        title: '⚠️ Avertissement', color: '#FEE75C',
        fields: [
          { name: '👤 Membre', value: `${target.tag || target.username}`, inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
          { name: '📝 Raison', value: reason || 'Aucune', inline: true },
          { name: '🔢 Total', value: String(n), inline: true },
        ],
      });
      await replyPanel({
        variant: 'warning',
        title: '⚠️ Avertissement enregistré',
        description: `**${target.tag || target.username}** a été averti.`,
        fields: [
          { name: '📝 Raison', value: reason || 'Aucune', inline: false },
          { name: '🔢 Total actif', value: `${n} avertissement(s)`, inline: true },
          ...(extra ? [{ name: '⚖️ Suite', value: extra.replace(/^\n/, '') }] : []),
        ],
        footer: false,
      });
      break;
    }
    case 'warns': {
      const target = getUserArg() || author;
      const list = store.warnings.list(botId, guild.id, target.id);
      if (!list.length) return reply(`✅ **${target.tag || target.username}** n'a aucun avertissement.`);
      const embed = new EmbedBuilder()
        .setColor('#ED4245')
        .setTitle(`⚠️ Avertissements de ${target.tag || target.username}`)
        .setDescription(list.map((w, i) => `**${i + 1}.** ${w.reason} — <t:${Math.floor(new Date(w.created_at + 'Z').getTime() / 1000)}:R>`).join('\n').slice(0, 1900));
      await replyEmbed(embed);
      break;
    }
    case 'clear': {
      let n = isInt ? src.interaction.options.getInteger('nombre') : parseInt(src.args, 10);
      n = Math.min(Math.max(n || 0, 1), 100);
      const destCh = isInt ? src.interaction.options.getChannel('salon') : null;
      const ch = (destCh && typeof destCh.bulkDelete === 'function') ? destCh : channel;
      const only = isInt ? src.interaction.options.getUser('membre') : null;
      let count = 0;
      if (only) {
        const fetched = await ch.messages.fetch({ limit: 100 }).catch(() => null);
        const mine = fetched ? fetched.filter((m) => m && m.author && m.author.id === only.id) : null;
        const slice = mine ? [...mine.values()].slice(0, n) : [];
        if (slice.length) {
          const deleted = await ch.bulkDelete(slice, true).catch(() => null);
          count = deleted ? deleted.size : 0;
        }
      } else {
        const deleted = await ch.bulkDelete(n, true).catch(() => null);
        count = deleted ? deleted.size : 0;
      }
      await logging.log(botId, guild, {
        title: '🧹 Purge de messages', color: '#e07a5f',
        fields: [
          { name: '📨 Salon', value: `<#${ch.id}>`, inline: true },
          { name: '🔢 Messages', value: String(count), inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
        ],
      });
      await replyPanel({
        variant: 'success',
        title: '🧹 Nettoyage terminé',
        description: `${count} message(s) ont été supprimé(s) dans ${ch}.${only ? ` (filtre : ${only})` : ''}`,
        fields: [{ name: '🛡️ Action effectuée par', value: `${author.tag || author.username}`, inline: true }],
        footer: false,
      });
      break;
    }
    // ===================== v374 : commandes de modération manquantes =====================
    case 'unmute': {
      const target = getUserArg('utilisateur');
      if (!target || !target.id) return reply('❓ Choisissez un membre dans le menu.');
      const tMember = guild.members.cache.get(target.id) || await guild.members.fetch(target.id).catch(() => null);
      if (!tMember || typeof tMember.timeout !== 'function') return reply('❓ Membre introuvable.');
      const raison = isInt ? (src.interaction.options.getString('raison') || '') : String(src.args || '').trim();
      const ok = await tMember.timeout(null, `unmute par ${author.tag || author.username}`).then(() => true).catch(() => false);
      if (!ok) return reply('⛔ Je ne peux pas retirer le timeout de ce membre (rôle trop haut, ou permission manquante).');
      await logging.log(botId, guild, {
        title: '🔊 Timeout retiré', color: '#57F287',
        fields: [
          { name: '👤 Membre', value: `${target.tag || target.username}`, inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
          { name: '📝 Raison', value: raison || 'Aucune', inline: false },
        ],
      });
      await replyPanel({
        variant: 'success',
        title: '🔊 Timeout retiré',
        description: `**${target.tag || target.username}** peut de nouveau écrire.`,
        fields: [{ name: '📝 Raison', value: raison || 'Aucune', inline: true }],
        footer: false,
      });
      break;
    }
    case 'softban': {
      const target = getUserArg('utilisateur');
      if (!target || !target.id) return reply('❓ Choisissez un membre dans le menu.');
      if (target.id === author.id) return reply('🙃 Vous ne pouvez pas vous sanctionner vous-même.');
      const raison = isInt ? (src.interaction.options.getString('raison') || '') : '';
      const jours = isInt ? (src.interaction.options.getInteger('jours') == null ? 1 : src.interaction.options.getInteger('jours')) : 1;
      const tMember = guild.members.cache.get(target.id) || await guild.members.fetch(target.id).catch(() => null);
      if (tMember && !tMember.bannable) return reply('⛔ Ce membre a un rôle trop haut : je ne peux pas le bannir.');
      const okBan = await guild.bans.create(target.id, { reason: `softban par ${author.tag || author.username}`, deleteMessageSeconds: Math.min(Math.max(jours, 0), 7) * 86400 })
        .then(() => true).catch(() => false);
      if (!okBan) return reply('⛔ Discord a refusé le bannissement (permission ou rôle trop haut).');
      const okUnban = await guild.bans.remove(target.id, 'softban : débannissement immédiat').then(() => true).catch(() => false);
      if (!okUnban) return reply('⚠️ Le membre a bien été banni, mais le débannissement a échoué — débannissez-le à la main dans Discord.');
      await logging.log(botId, guild, {
        title: '🧹 Softban', color: '#ED4245',
        fields: [
          { name: '👤 Membre', value: `${target.tag || target.username}`, inline: true },
          { name: '🗓️ Messages effacés', value: `${Math.min(Math.max(jours, 0), 7)} jour(s)`, inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
          { name: '📝 Raison', value: raison || 'Aucune', inline: false },
        ],
      });
      await replyPanel({
        variant: 'warning',
        title: '🧹 Softban appliqué',
        description: `**${target.tag || target.username}** a été banni puis débanni : ses messages des ${Math.min(Math.max(jours, 0), 7)} dernier(s) jour(s) sont partis, son compte reste utilisable.`,
        fields: [{ name: '📝 Raison', value: raison || 'Aucune', inline: true }],
        footer: false,
      });
      break;
    }
    case 'banlist': {
      const bans = await guild.bans.fetch().catch(() => null);
      if (!bans) return reply('⛔ Je n’ai pas la permission « Bannir des membres » sur ce serveur.');
      if (!bans.size) return reply('✅ Ce serveur n’a aucun membre banni.');
      const lignes = [...bans.values()].slice(0, 25).map((b, i) => {
        const nom = (b.user && (b.user.tag || b.user.username)) || b.userId;
        const raison = (b.reason || 'Aucune raison notée').slice(0, 80);
        return `**${i + 1}.** ${nom} · ${raison}`;
      });
      await replyPanel({
        variant: 'brand',
        title: '🔨 Membres bannis',
        description: lignes.join('\n'),
        fields: [{ name: '🔢 Total', value: `${bans.size} bannissement(s)${bans.size > 25 ? ' (25 premiers affichés)' : ''}`, inline: true }],
        footer: false,
      });
      break;
    }
    case 'roleadd':
    case 'roleremove': {
      const cible = getUserArg('utilisateur');
      if (!cible || !cible.id) return reply('❓ Choisissez un membre dans le menu.');
      const role = isInt ? src.interaction.options.getRole('role') : (guild.roles.cache.get((argsMatch(src.args || '', /<@&(\d+)>/) || [])[1]) || null);
      if (!role) return reply('❓ Choisissez un rôle (ou mentionnez-le avec `@rôle`).');
      if (role.managed) return reply('⛔ Ce rôle est géré par une intégration (bot) : Discord refuse qu’on l’ajoute à la main.');
      if (role.position >= guild.members.me.roles.highest.position) return reply('⛔ Ce rôle est au-dessus du mien : je ne peux pas le distribuer.');
      const tMember = guild.members.cache.get(cible.id) || await guild.members.fetch(cible.id).catch(() => null);
      if (!tMember) return reply('❓ Membre introuvable.');
      const ajout = cmd === 'roleadd';
      if (ajout && tMember.roles.cache.has(role.id)) return reply(`ℹ️ **${cible.tag || cible.username}** a déjà le rôle **${role.name}**.`);
      if (!ajout && !tMember.roles.cache.has(role.id)) return reply(`ℹ️ **${cible.tag || cible.username}** n’a pas le rôle **${role.name}**.`);
      const ok = await (ajout ? tMember.roles.add(role, `${cmd} par ${author.tag || author.username}`) : tMember.roles.remove(role, `${cmd} par ${author.tag || author.username}`))
        .then(() => true).catch(() => false);
      if (!ok) return reply('⛔ Discord a refusé : vérifiez que mon rôle est au-dessus de celui visé.');
      await logging.log(botId, guild, {
        title: ajout ? '🏷️ Rôle ajouté' : '🏷️ Rôle retiré', color: '#e07a5f',
        fields: [
          { name: '👤 Membre', value: `${cible.tag || cible.username}`, inline: true },
          { name: '🏷️ Rôle', value: `${role.name}`, inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
        ],
      });
      await replyPanel({
        variant: 'success',
        title: ajout ? '🏷️ Rôle ajouté' : '🏷️ Rôle retiré',
        description: ajout
          ? `**${role.name}** a été ajouté à **${cible.tag || cible.username}**.`
          : `**${role.name}** a été retiré à **${cible.tag || cible.username}**.`,
        footer: false,
      });
      break;
    }
    case 'membercount': {
      if (!guild) return reply('🌍 Cette commande fonctionne sur un **serveur Discord**.');
      const total = guild.memberCount || guild.members.cache.size;
      let humains = null;
      let bots = null;
      try {
        const tous = await guild.members.fetch();
        bots = tous.filter((m) => m.user && m.user.bot).size;
        humains = tous.size - bots;
      } catch {}
      await replyPanel({
        variant: 'brand',
        title: '👥 Membres du serveur',
        description: `**${guild.name}** compte actuellement **${total}** membre(s).`,
        fields: [
          ...(humains == null ? [] : [
            { name: '🙋 Humains', value: `${humains}`, inline: true },
            { name: '🤖 Bots', value: `${bots}`, inline: true },
          ]),
          { name: '🟢 En ligne', value: `${guild.presences ? guild.presences.cache.size : '—'}`, inline: true },
        ],
        footer: false,
      });
      break;
    }
    case 'announce': {
      if (!guild) return reply('🌍 Cette commande fonctionne sur un **serveur Discord**.');
      const dest = isInt ? src.interaction.options.getChannel('salon') : null;
      const cible = dest && typeof dest.send === 'function' ? dest : channel;
      const texte = isInt ? (src.interaction.options.getString('message') || '').trim() : String(src.args || '').trim();
      const titre = isInt ? (src.interaction.options.getString('titre') || '').trim() : '';
      if (!texte) return reply('❓ Écrivez le texte de l’annonce.');
      const ok = await cible.send(ui.v2panel({
        variant: 'brand',
        title: titre ? `📢 ${titre}` : '📢 Annonce',
        description: texte,
        footer: false,
      })).then(() => true).catch(() => false);
      if (!ok) return reply('⛔ Je ne peux pas écrire dans ce salon (permission manquante).');
      await logging.log(botId, guild, {
        title: '📢 Annonce publiée', color: '#e07a5f',
        fields: [
          { name: '📨 Salon', value: `<#${cible.id}>`, inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
        ],
      });
      await reply(`✅ Annonce publiée dans ${cible}.`);
      break;
    }
    case 'slowmode': {
      const sec = Math.min(Math.max(isInt ? (src.interaction.options.getInteger('secondes') || 0) : (parseInt(src.args, 10) || 0), 0), 21600);
      const destCh = isInt ? src.interaction.options.getChannel('salon') : null;
      const ch = (destCh && typeof destCh.setRateLimitPerUser === 'function') ? destCh : channel;
      if (!ch || typeof ch.setRateLimitPerUser !== 'function') return reply('❓ Choisissez un salon texte.');
      await ch.setRateLimitPerUser(sec, `slowmode par ${author.tag || author.username}`).catch(() => {});
      await logging.log(botId, guild, {
        title: '🐢 Mode lent', color: '#e07a5f',
        fields: [
          { name: '📨 Salon', value: `<#${ch.id}>`, inline: true },
          { name: '⏱ Délai', value: sec ? `${sec} s` : 'désactivé', inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
        ],
      });
      await reply(sec ? `🐢 Mode lent : **${sec} s** dans ${ch}.` : `🐢 Mode lent **désactivé** dans ${ch}.`);
      break;
    }
    case 'nick': {
      const target = getUserArg('membre');
      if (!target || !target.id) return reply('❓ Choisissez un membre dans le menu.');
      const tMember = guild.members.cache.get(target.id) || await guild.members.fetch(target.id).catch(() => null);
      if (!tMember || typeof tMember.setNickname !== 'function') return reply('❓ Membre introuvable.');
      const pseudo = isInt ? String(src.interaction.options.getString('pseudo') || '').trim().slice(0, 32) : String(src.args || '').trim().slice(0, 32);
      const okNick = await tMember.setNickname(pseudo || null, `nick par ${author.tag || author.username}`).then(() => true).catch(() => false);
      if (!okNick) return reply('⛔ Je ne peux pas changer le pseudo de ce membre (rôle trop haut, ou permission manquante).');
      await logging.log(botId, guild, {
        title: '🏷️ Pseudo modifié', color: '#e07a5f',
        fields: [
          { name: '👤 Membre', value: `${target.tag || target.username}`, inline: true },
          { name: '🏷️ Pseudo', value: pseudo || '*retiré*', inline: true },
          { name: '🛡️ Par', value: `${author.tag || author.username}`, inline: true },
        ],
      });
      await reply(pseudo ? `✅ Pseudo de **${target.username}** → **${pseudo}**.` : `✅ Pseudo de **${target.username}** retiré.`);
      break;
    }
    case 'daily': {
      if (!guild) return;
      const row = store.economy.get(botId, guild.id, author.id);
      const today = new Date().toISOString().slice(0, 10);
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      if (row && row.last_daily === today) {
        const streak = Number(row.daily_streak) || 0;
        return reply(streak > 1
          ? `⏳ Vous avez déjà récupéré vos coins aujourd'hui (série : ${streak} jours 🔥). Revenez demain pour continuer !`
          : `⏳ Vous avez déjà récupéré vos coins aujourd'hui. Revenez demain !`);
      }
      // 🔥 Série de connexion (v190) : un jour consécutif → +1, sinon reset
      let streak = 0;
      if (row && row.last_daily === yesterday) streak = (Number(row.daily_streak) || 0) + 1;
      else streak = 1;
      const base = 100;
      const bonus = Math.min(25 * (streak - 1), 300); // plafond +300
      const reward = base + bonus;
      store.economy.ensure(botId, guild.id, author.id);
      store.economy.add(botId, guild.id, author.id, reward);
      store.economy.setDaily(botId, guild.id, author.id, today);
      store.economy.setDailyStreak(botId, guild.id, author.id, streak);
      const after = store.economy.get(botId, guild.id, author.id);
      await replyPanel({
        variant: 'economy',
        title: '🎁 Récompense quotidienne',
        description: streak > 1 ? `Série de **${streak} jours** 🔥 continuez !` : 'Vous avez récupéré votre récompense du jour.',
        fields: [
          { name: '🪙 Récompense', value: `+${reward} coins${bonus > 0 ? ` (dont +${bonus} de bonus série 🔥)` : ''}`, inline: true },
          { name: '💰 Nouveau solde', value: `${after.coins} coins`, inline: true },
        ],
        footer: false,
      });
      break;
    }
    case 'balance': {
      if (!guild) return;
      const target = getUserArg() || author;
      const row = store.economy.get(botId, guild.id, target.id);
      await replyPanel({
        variant: 'economy',
        title: '💰 Solde de coins',
        description: `**${target.tag || target.username}** possède des coins sur ce serveur.`,
        fields: [{ name: '🪙 Solde actuel', value: `${row ? row.coins : 0} coins`, inline: true }],
        footer: false,
      });
      break;
    }
    case 'leaderboard': {
      if (!guild) return;
      const top = store.economy.top(botId, guild.id, 10);
      if (!top.length) return reply('🏆 Le classement est vide pour le moment.');
      const medal = ['🥇', '🥈', '🥉'];
      const embed = new EmbedBuilder()
        .setColor('#F1C40F')
        .setTitle('🏆 Classement des coins')
        .setDescription(top.map((r, i) => `${medal[i] || `**${i + 1}.**`} <@${r.user_id}> — **${r.coins}** coins`).join('\n'))
        
        .setTimestamp();
      await replyEmbed(embed);
      break;
    }
  }
}

function argsMatch(str, regex) {
  const m = String(str).match(regex);
  return m ? m : null;
}

// ============================================================
// Centre d'aide /help (complet : catégories + détails par commande)
// ============================================================
const HELP_DETAILS = {
  ticket: ['🎫 Tickets', 'Le système de tickets complet : un bouton dans un salon, chaque clic crée un salon privé réservé au membre et au staff.',
    '`/ticket types setup` — **Assistant interactif des types** : choisissez un type, renommez-le, choisissez son emoji, sa catégorie, **ajoutez AUTANT de rôles staff que vous voulez** (sélecteur de rôle, répétable) ou retirez-les, supprimez-le avec confirmation\n`/ticket types add Nom` — Ajouter/renommer un **type de ticket** (option `staffrole` pour un rôle — pour en mettre plusieurs : setup) (emoji, catégorie et rôle staff dédiés en options) — le panneau affiche un menu déroulant de types\n`/ticket types remove Nom` — Supprimer un type\n`/ticket types list` — Voir les types\n`/ticket setup` — **Assistant avec menus** : nom → catégorie → salon → **récap staff** → rôle\n`/ticket panel` — Envoyer le panneau\n`/ticket channel` — Salon du panneau (sélecteur)\n`/ticket logs` — Salon du **récapitulatif staff** (sélecteur)\n`/ticket role` — Rôle staff (sélecteur)\n`/ticket category` — Catégorie (sélecteur)\n`/ticket button Texte` — Changer le texte du bouton\n`/ticket message Texte` — Changer le message\n`/ticket config` — Voir la configuration\n`/ticket close` — **Verrouiller** un ticket (staff, réouvrable avec 🔓)\n`/ticket delete` — **Supprimer** un ticket (staff) — 📄 la **transcription** est envoyée en MP au créateur à ce moment\n`/ticket add @membre` / `/ticket remove @membre` — Gérer l\'accès au ticket (staff)\n\n🔒 Configuration réservée au **propriétaire du serveur** ou aux membres ayant la permission **Administrateur** · gestion réservée au **staff**\n📄 La transcription part à la **suppression** (pas à la fermeture).\n\n🗂️ Exemples de types : Candidature staff, Ticket contre admin, Signaler un bug, Partenariat…'],
  ping: ['🔧 Utilitaire', 'Affiche la latence du bot.', '`/ping`', '`/ping` → 🏓 Pong ! Latence : 42 ms'],
  avatar: ['🔧 Utilitaire', 'Affiche l\'avatar d\'un membre.', '`/avatar @membre`', '`/avatar @Hoxera`'],
  userinfo: ['🔧 Utilitaire', 'Informations sur un membre (ID, date de création, arrivée).', '`/userinfo @membre`', '`/userinfo`'],
  serverinfo: ['🔧 Utilitaire', 'Informations sur le serveur (membres, salons, rôles…).', '`/serverinfo`'],
  botinfo: ['🔧 Utilitaire', 'Informations sur le bot (serveurs, latence…).', '`/botinfo`'],
  kick: ['🛡️ Modération', 'Expulse un membre du serveur (il peut revenir avec une invitation).', '`/kick @membre raison`', '`/kick @spammeur Flood`'],
  ban: ['🛡️ Modération', 'Bannit un membre définitivement.', '`/ban @membre raison`', '`/ban @spammeur`'],
  unban: ['🛡️ Modération', 'Débannit un utilisateur : **choisissez-le dans le menu** (ou collez son identifiant).', '`/unban utilisateur:@membre`', '`/unban` → sélecteur de personne'],
  clear: ['🛡️ Modération', 'Supprime des messages. Vous pouvez **filtrer un membre** et **choisir le salon**.', '`/clear nombre:20` · `/clear nombre:20 membre:@Alex salon:#général`', '`/clear 20` → 20 messages supprimés'],
  slowmode: ['🛡️ Modération', 'Impose un délai entre deux messages dans un salon (0 pour désactiver).', '`/slowmode secondes:10 salon:#général`', '`/slowmode 10` → 🐢 10 s dans ce salon'],
  nick: ['🛡️ Modération', 'Change le pseudo d’un membre sur **ce serveur**. Laissez vide pour retirer le pseudo.', '`/nick membre:@Alex pseudo:Alex`', '`/nick @Alex Alex`'],
  timeout: ['🛡️ Modération', 'Empêche un membre d\'écrire pendant X minutes.', '`/timeout @membre minutes`', '`/timeout @membre 10`'],
  warn: ['🛡️ Modération', 'Avertit un membre (les avertissements sont comptés).', '`/warn @membre raison`', '`/warn @membre insultes`'],
  warns: ['🛡️ Modération', 'Liste les avertissements d\'un membre.', '`/warns @membre`'],
  '8ball': ['🎉 Fun', 'Pose une question, la boule magique répond.', '`/8ball question`', '`/8ball BotDev est-il génial ?`'],
  meme: ['🎉 Fun', 'Envoie un mème francophone — filtré (ni sexuel, ni politique) et jamais le même deux fois de suite.', '`/meme`'],
  coinflip: ['🎉 Fun', 'Lancez une pièce : pile ou face.', '`/coinflip`', '`/coinflip` → 🪙 Face !'],
  roll: ['🎉 Fun', 'Lancez un dé (jusqu\'à la valeur choisie, défaut 6).', '`/roll max`', '`/roll 100` → 🎲 73'],
  say: ['🎉 Fun', 'Le bot répète votre message. Vous pouvez **choisir le salon**.', '`/say texte salon:#annonces`', '`/say Coucou !`'],
  reverse: ['🎉 Fun', 'Inverse votre texte.', '`/reverse texte`', '`/reverse bonjour` → ruojnob'],
  daily: ['💰 Économie', 'Récupère 100 coins, une fois par jour.', '`/daily`', '`/daily` → 🎁 +100 coins !'],
  balance: ['💰 Économie', 'Affiche votre solde de coins.', '`/balance @membre`'],
  leaderboard: ['💰 Économie', 'Le classement des coins du serveur.', '`/leaderboard`'],
  rank: ['📈 Niveaux', 'Votre niveau, votre XP et votre rang sur ce serveur. Gagne de l\'XP en discutant !', '`/rank @membre`', '`/rank` → carte « Niveau 3 » · ✨ XP · 🏆 rang · 🎁 prochain palier'],
  levels: ['📈 Niveaux', 'Le classement des niveaux du serveur.', '`/levels`'],
  invite: ['🔧 Utilitaire', 'Le lien pour inviter le bot sur un autre serveur.', '`/invite`'],
  lang: ['🌍 Langue', 'Choisissez la langue du bot sur CE serveur : français ou anglais. Tous les messages publics (panneau de tickets, bienvenue, transcriptions…) suivent.', '`/lang fr` · `/lang en` · `/lang êtes` · `/lang de` · `/lang pt` · `/lang it`', '`/lang it` → 🌍 Lingua del bot impostata su italiano in questo server. 🇮🇹'],
  shop: ['🛒 Boutique', 'La boutique du serveur : achetez des rôles avec vos coins.', '`/shop` (voir) · `buy` est `/buy article`'],
  buy: ['🛒 Boutique', 'Achetez un article de la boutique (rôle donné automatiquement).', '`/buy article`', '`/buy vip` → ✅ Vous recevez @VIP pour 500 coins'],
  pay: ['💰 Économie', 'Transfère des coins à un membre.', '`/pay @membre montant`'],
  suggest: ['💡 Suggestions', 'Propose une idée : les membres votent (👍👎), le staff tranche.', '`/suggest votre idée`'],
  suggestions: ['💡 Suggestions', 'Configurez le salon des suggestions (propriétaire/admin).', '`/suggestions set #salon` · `/suggestions off` · `/suggestions view`'],
  giveaway: ['🎁 Giveaways', 'Lancez un giveaway : les membres réagissent 🎉, le tirage est automatique.', '`/giveaway create 2h Prix 3` · `/giveaway end` · `/giveaway reroll`', '`/giveaway create 1d 🎁 Clé du jeu 1`'],
  temprole: ['⏳ Rôles temporaires', 'Donnez un rôle pour une durée limitée — retiré automatiquement.', '`/temprole @membre @rôle 2h`', '`/temprole @Membre @VIP 1d`'],
  sanction: ['⚖️ Sanctions', 'Applique une sanction prédéfinie (configurée dans le dashboard).', '`/sanction @membre nom_de_la_sanction`'],
  unmute: ['🔊 Retirer un timeout', 'Rend la parole à un membre mis en timeout avant la fin.', '`/unmute @membre raison`'],
  softban: ['🧹 Softban', 'Bannit puis débannit d’un coup : les messages récents disparaissent, le membre peut revenir.', '`/softban @membre jours:1 raison`'],
  banlist: ['🔨 Bannis', 'La liste des membres bannis du serveur, avec le motif quand il a été noté.', '`/banlist`'],
  roleadd: ['🏷️ Rôles', 'Ajoute un rôle à un membre.', '`/roleadd @membre @rôle`'],
  roleremove: ['🏷️ Rôles', 'Retire un rôle à un membre.', '`/roleremove @membre @rôle`'],
  membercount: ['👥 Membres', 'Le nombre de membres du serveur, humains et bots séparés.', '`/membercount`'],
  announce: ['📢 Annonces', 'Publie une annonce propre dans un salon, au nom du bot.', '`/announce salon:#général message:Texte` · `titre:` optionnel'],
  // v374 — /botprofile et l'identité par serveur sont retirés du bot.
  modlogs: ['📋 Journaux', 'Un salon où le bot trace tout : modération, tickets, auto-mod, arrivées et départs.',
    '`/modlogs set #salon` — activer\n`/modlogs view` — voir\n`/modlogs off` — désactiver'],
  modexport: ['📄 Export des sanctions', "Tout l'historique de modération (date, membre, modérateur, origine, action, raison) exporté en un fichier : CSV pour Excel (accents conservés) ou HTML pour le navigateur. Utile pour un passage de staff, un recours ou un audit. Le fichier est remis en main propre (message éphémère).",
    '`/modexport format:csv` — export tableur\n`/modexport format:html membre:@X` — export navigateur pour un membre\n\n🔒 Réservé au **propriétaire du serveur** ou aux membres ayant la permission **Administrateur**'],
  boostrewards: ['🚀 Récompenses boosters', "Chaque membre qui booste le serveur avec Nitro reçoit automatiquement un rôle de remerciement, et un message de remerciement part dans le salon choisi. Quand le boost s'arrête, le rôle est retiré tout seul.",
    "`/boostrewards action:setup role:@Rôle salon:#salon message:Texte` — activer ({membre} = mention dans le message)\n`/boostrewards action:sync` — donner le rôle aux boosteurs actuels\n`/boostrewards action:view` — voir l'état\n`/boostrewards action:off` — désactiver\n\n🔒 Réservé au **propriétaire du serveur** ou aux membres ayant la permission **Administrateur**"],
  statchannels: ['📊 Compteurs vocaux', 'Une catégorie verrouillée avec trois salons vocaux impossibles à rejoindre dont les noms affichent les statistiques en direct : membres, membres en ligne, boosts. Mise à jour automatique dès que le chiffre change.',
    "`/statchannels action:setup` — créer la catégorie et les salons\n`/statchannels action:view` — voir l'état et les chiffres actuels\n`/statchannels action:off` — supprimer la catégorie et les salons\n\n🔒 Réservé au **propriétaire du serveur** ou aux membres ayant la permission **Administrateur**"],
  blacklist: ['🔇 Liste noire', 'Des mots interdits : les messages qui les contiennent sont supprimés automatiquement.',
    '`/blacklist add mot` · `/blacklist remove mot` · `/blacklist list`'],
};

function helpDescription() {
  let d = 'Voici **tout ce que je sais faire**. Tapez `/help commande` pour le détail d\'une commande (ex : `/help ticket`).';
  const site = store.settings.get('public_url');
  if (site) d += `\n🌐 **Dashboard** : ${site}`;
  return d;
}

// ============================================================
// 📚 v262 — Centre d'aide « pro » : panneau Components V2 avec
// MENU DÉROULANT de navigation (sommaire → catégorie → détail),
// à la façon des gros bots (Dyno, MEE6). Comportements conservés :
// filtrage par membre, légende des commandes invisibles, verrou
// staff sur le détail, commandes personnalisées.
// ============================================================
const HELP_SELECT_ID = (botId) => `hx-help:${botId}`;
// 🧹 v263 — le !help (préfixe, message public) s'efface tout seul après
// 5 minutes en plus du bouton 🗑️. Au mieux : un redémarrage annule le délai.
const HELP_AUTODELETE_MS = 5 * 60 * 1000;

function helpDetailsAll() {
  const { HELP_EXTRA } = require('./extra');
  const { HELP_EVENTS } = require('./guildEvents');
  return { ...HELP_DETAILS, ...HELP_EXTRA, ...HELP_EVENTS };
}

function helpShortDesc(name) {
  const d = helpDetailsAll()[name];
  if (d && d[1]) return String(d[1]);
  if (CMD_DEFS[name] && CMD_DEFS[name].desc) return String(CMD_DEFS[name].desc);
  return '';
}

// Blocs visibles pour un membre donné (filtrage + modules éteints).
function helpVisibleBlocks(botId, guild, member) {
  const enabled = enabledCommandNames(botId);
  const out = [];
  HELP_BLOCKS.forEach((block, index) => {
    const names = block.names.filter((name) => !CMD_DEFS[name] || enabled.includes(name));
    const visible = names.filter((name) => canViewCommandName(name, guild, member));
    if (visible.length) out.push({ key: `c${index}`, title: block.title, kind: block.kind, names: visible });
  });
  return out;
}

// Ligne de navigation + (v263) bouton d'effacement quand on sait qui demande.
function helpRows(botId, blocks, hasCustom, current, authorId = '') {
  const rows = [helpSelectRow(botId, blocks, hasCustom, current)];
  if (authorId) rows.push(helpDeleteRow(botId, authorId));
  return rows;
}

function helpSelectRow(botId, blocks, hasCustom, current) {
  const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
  const options = [{
    label: '🏠 Sommaire',
    value: 'home',
    description: current === 'home' ? 'Vous êtes ici' : "Toutes les catégories en un coup d'œil",
  }];
  for (const b of blocks) {
    options.push({
      label: b.title.slice(0, 90),
      value: b.key,
      description: `${b.names.length} commande${b.names.length > 1 ? 's' : ''}${current === b.key ? ' — vous êtes ici' : ''}`.slice(0, 95),
    });
  }
  if (hasCustom) {
    options.push({
      label: '🧩 Commandes personnalisées',
      value: 'custom',
      description: current === 'custom' ? 'Vous êtes ici' : 'Les commandes propres au serveur',
    });
  }
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(HELP_SELECT_ID(botId))
      .setPlaceholder('📂 Naviguer dans les catégories…')
      .setMinValues(1)
      .setMaxValues(1)
      .addOptions(options.slice(0, 25)),
  );
}

// 🧹 v263 — bouton d'effacement : seule la personne qui a demandé l'aide
// peut le presser (son identifiant est porté par l'identifiant du bouton).
function helpDeleteRow(botId, authorId) {
  const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`hx-helpdel:${botId}:${authorId}`)
      .setLabel('🗑️ Effacer ce message')
      .setStyle(ButtonStyle.Secondary),
  );
}

function helpFooter(record, client) {
  return `Préfixe : ${record.prefix} · /help commande pour le détail · Bot : ${client.user.username}`;
}

function buildHelpPanel(botId, record, client, guild, requested, member, view = 'home', authorId = '') {
  const ui = require('./ui');
  const COLOR = '#e07a5f';
  const DETAILS = helpDetailsAll();

  // --- Détail d'une commande précise ---
  if (requested) {
    const key = requested.toLowerCase().replace(/^\//, '');
    const detail = DETAILS[key];
    const available = ['ticket', 'roles', 'modlogs', 'blacklist'].includes(key) || enabledCommandNames(botId).includes(key) || !!DETAILS[key];
    if (detail && available) {
      // 🔒 Le détail d'une commande staff n'est pas divulgué aux non-staff.
      if (guild && member && !canViewCommandName(key, guild, member)) {
        return ui.v2panel({
          color: '#ED4245',
          title: '🔒 Commande réservée au staff',
          description: `« ${requested} » est réservée au **staff** de ce serveur (modération, administration ou configuration).\nSi vous pensez que vous devriez y avoir accès, demandez à un administrateur de vous accorder le rôle ou la permission correspondante.`,
        }, authorId ? [helpDeleteRow(botId, authorId)] : []);
      }
      const fields = [{ name: '📖 Utilisation', value: detail[2] }];
      if (detail[3]) fields.push({ name: '✨ Exemple', value: detail[3] });
      return ui.v2panel({
        color: COLOR,
        title: `${detail[0]} · /${key}`,
        description: detail[1],
        fields,
        footer: `Bot : ${client.user.username} · /help pour le sommaire`,
      }, authorId ? [helpDeleteRow(botId, authorId)] : []);
    }
    return ui.v2panel({
      color: '#ED4245',
      title: '❓ Commande introuvable',
      description: `Je ne connais pas la commande « ${requested} ».\nTapez \`/help\` pour voir le sommaire.`,
    }, authorId ? [helpDeleteRow(botId, authorId)] : []);
  }

  const blocks = helpVisibleBlocks(botId, guild, member);
  const custom = store.commands.all(botId).filter((c) => c.enabled);
  const hasCustom = custom.length > 0;
  const isFiltered = !!(guild && member);

  // Légende discrète quand l'aide a été filtrée pour un membre précis.
  const legend = [];
  if (isFiltered) {
    const enabled = enabledCommandNames(botId);
    const hiddenExists = (kindSel) => HELP_BLOCKS.some((b) => b.kind === kindSel && b.names.some((name) => (!CMD_DEFS[name] || enabled.includes(name)) && !canViewCommandName(name, guild, member)));
    if (hiddenExists('staff')) legend.push('🛡️ Les commandes de **modération** sont réservées au staff — elles ne sont pas affichées ici.');
    if (hiddenExists('admin')) legend.push('⚙️ Les commandes d\'**administration** sont réservées au propriétaire du serveur et aux Administrateurs.');
  }

  // --- Vue catégorie (choisie dans le menu déroulant) ---
  // ⚠️ v303 — la liste passe dans la DESCRIPTION, plus dans un champ : les
  //    valeurs de champ sont tronquées à 1024 caractères par le moteur V2,
  //    alors que la description dispose du budget de 4000.
  if (view === 'custom' && hasCustom) {
    const lines = custom.map((c) => {
      const trig = c.trigger_type === 'slash' ? `/${c.name}` : c.trigger_type === 'keyword' ? `mot-clé « ${c.trigger_value} »` : `${record.prefix}${c.trigger_value || c.name}`;
      return `**${trig}** — ${c.description || 'aucune description'}`;
    });
    return ui.v2panel({
      color: COLOR,
      title: '🧩 Commandes personnalisées',
      description: `Les commandes créées pour CE serveur · \`/help commande\` pour le détail.\n\n**🧩 Commandes personnalisées · ${custom.length}**\n${lines.join('\n').slice(0, 3500)}`,
      footer: helpFooter(record, client),
    }, helpRows(botId, blocks, hasCustom, 'custom', authorId));
  }
  if (view !== 'home') {
    const block = blocks.find((b) => b.key === view);
    if (block) {
      const lines = block.names.map((n) => `**/${n}** — ${helpShortDesc(n) || 'pas de description.'}`);
      return ui.v2panel({
        color: COLOR,
        title: block.title,
        description: `${block.names.length} commande${block.names.length > 1 ? 's' : ''} · \`/help commande\` pour l'utilisation et un exemple.\n\n**${block.title} · ${block.names.length}**\n${lines.join('\n').slice(0, 3500)}`,
        footer: helpFooter(record, client),
      }, helpRows(botId, blocks, hasCustom, block.key, authorId));
    }
    view = 'home'; // vue inconnue ou permission perdue → sommaire
  }

  // --- Sommaire ---
  // ⚠️ v303 — le sommaire ADMIN affichait 16 champs séparés chacun d'un
  //    séparateur natif : avec les rangées (comptées honnêtement depuis la
  //    v303), le panneau atteignait 44 composants → refusé par Discord
  //    (max 40), et le fondateur voyait l'erreur au lieu de l'aide.
  //    Correctif : les catégories sont regroupées DEUX PAR DEUX dans le même
  //    bloc de texte (un séparateur entre chaque paire) : le rendu garde son
  //    rythme et le panneau retombe autour de 30 composants, avec de la marge
  //    pour les champs légende / commandes personnalisées.
  const fields = [];
  let pair = [];
  const flushPair = () => {
    if (!pair.length) return;
    // Nom invisible (U+200B) : le moteur ne rend que la valeur (v234).
    fields.push({ name: '\u200b', value: pair.join('\n\n') });
    pair = [];
  };
  blocks.forEach((b) => {
    pair.push(`**${b.title} · ${b.names.length} commande${b.names.length > 1 ? 's' : ''}**\n${b.names.map((n) => `/${n}`).join(' · ')}`);
    if (pair.length >= 2) flushPair();
  });
  flushPair();
  if (hasCustom) {
    fields.push({
      name: `🧩 Commandes personnalisées · ${custom.length}`,
      value: custom.map((c) => (c.trigger_type === 'slash' ? `/${c.name}` : c.trigger_type === 'keyword' ? `mot-clé « ${c.trigger_value} »` : `${record.prefix}${c.trigger_value || c.name}`)).join(' · ').slice(0, 1024),
    });
  }
  if (legend.length) fields.push({ name: '🔒 Commandes invisibles pour vous', value: legend.join('\n') });

  return ui.v2panel({
    color: COLOR,
    title: `📚 Centre d'aide — ${client.user.username}`,
    description: `${helpDescription()}\n📂 Utilisez le menu ci-dessous pour détailler une catégorie.`,
    thumbnail: client.user.displayAvatarURL({ dynamic: true }),
    fields,
    footer: helpFooter(record, client),
  }, helpRows(botId, blocks, hasCustom, 'home', authorId));
}

// 📂 Interaction du menu déroulant : met à jour le panneau sur place.
async function handleHelpSelect(botId, entry, i) {
  // 🧹 v263 — bouton « 🗑️ Effacer ce message » : réservé à la personne qui a
  // demandé l'aide (son identifiant est dans l'identifiant du bouton).
  if (i.isButton && i.isButton()) {
    const cid = String(i.customId || '');
    const prefixId = `hx-helpdel:${botId}:`;
    if (!cid.startsWith(prefixId)) return false;
    const who = cid.slice(prefixId.length);
    if (String((i.user && i.user.id) || '') !== who) {
      await i.reply({ content: "⛔ Seule la personne qui a demandé l'aide peut effacer ce panneau.", ephemeral: true }).catch(() => {});
      return true;
    }
    await i.deferUpdate().catch(() => {});
    try { await i.deleteReply(); } catch { try { await i.message.delete(); } catch {} }
    return true;
  }
  if (!i.isStringSelectMenu || !i.isStringSelectMenu()) return false;
  if (String(i.customId || '') !== HELP_SELECT_ID(botId)) return false;
  const view = String((i.values && i.values[0]) || 'home');
  const record = store.bots.get(botId) || { prefix: '!' };
  const payload = buildHelpPanel(botId, record, entry && entry.client, i.guild, null, i.member, view);
  await i.update(payload);
  return true;
}

// Remise à zéro de la mémoire de mèmes (tests uniquement).
function _reinitMeme() {
  memeCache.clear();
  memeDejaServis.clear();
  memeOrdreServis.length = 0;
  memeDernier = null;
}

module.exports = { MODULES, CMD_DEFS, ADMIN_COMMAND_NAMES, EXTRA_STAFF_NAMES, HELP_BLOCKS, defaultPermissionBitsFor, commandKind, canViewCommandName, enabledModules, enabledCommandNames, buildSlashPayloads, handlePremadePrefix, handlePremadeSlash, buildHelpPanel, handleHelpSelect, HELP_SELECT_ID, HELP_AUTODELETE_MS, helpDeleteRow, fetchRandomMeme, MEME_SOURCES, MEME_API, MEME_MOTS_INTERDITS, MEME_MOTS_POLITIQUES,
  // Exposé uniquement pour les tests (v406h) : le moteur de mèmes est vérifié
  // de bout en bout avec un faux réseau, filtres et dédoublonnage compris.
  __testMeme: { fetchRandomMeme, _reinitMeme } };
