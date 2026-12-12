// ============================================================
// 🛡️ v406i — ACCUSÉ DE RÉCEPTION GARANTI SOUS 1,2 SEGONDE
//
// Incident du 12 décembre : des membres cliquaient sur les boutons d'un
// panneau de tickets et voyaient « L'application n'a pas répondu à temps »
// (message de DISCORD, affiché quand aucune réponse n'arrive en 3 secondes).
//
// Cause réelle : Hoxera n'accusait réception du clic qu'APRÈS une longue
// chaîne de traitements — lecture de la configuration, recherche des rôles
// staff, création du salon, envoi du message d'accueil, MP au créateur. Si
// UN SEUL de ces appels Discord tardait (API saturée, limite de débit), tout
// le clic dépassait les 3 secondes de Discord. Les journaux le montraient :
// « ⏱️ Interaction trop lente (bot 1, id=hx2-btn:1:1:t1) » à répétition.
//
// Ce module renverse l'ordre : dès qu'une interaction arrive, un minuteur de
// 1,2 s est armé. Si le traitement n'a rien envoyé entre-temps, Hoxera accuse
// réception lui-même (« en train de réfléchir… »), ce qui donne 15 minutes
// à Discord au lieu de 3 secondes. Le traitement continue ensuite normalement.
//
// Sécurité supplémentaire : si un traitement répond APRÈS cet accusé, sa
// réponse est convertie automatiquement en modification de la réponse
// (editReply) au lieu de provoquer « Interaction has already been
// acknowledged » — aucune commande existante n'est à réécrire.
// ============================================================

const ACK_DELAY_MS = 1200;   // on laisse d'abord sa chance au chemin rapide
const FLAG_EPHEMERAL = 1 << 6;

let stats = {
  armes: 0,      // interactions passées par la garde
  anticipees: 0, // accusés envoyés par la garde (le traitement était trop lent)
  converties: 0, // réponses tardives converties en modification
  dernierAccuseAt: 0,
  dernierIdentifiant: '',
};

function identifiant(i) {
  try {
    return String(i.commandName || i.customId || '?').slice(0, 80);
  } catch { return '?'; }
}

function dejaRepondu(i) {
  try { return !!(i.replied || i.deferred); } catch { return true; }
}

// Choisit le bon accusé selon le type d'interaction.
async function accuser(i) {
  if (dejaRepondu(i)) return false;
  const id = identifiant(i);
  try {
    if (typeof i.isModalSubmit === 'function' && i.isModalSubmit()) {
      // Une modale doit être acquittée : on diffère la réponse (éphémère).
      if (typeof i.deferReply === 'function') { await i.deferReply({ ephemeral: true }); return true; }
      return false;
    }
    if (typeof i.isChatInputCommand === 'function' && i.isChatInputCommand()) {
      if (typeof i.deferReply === 'function') { await i.deferReply({ ephemeral: true }); return true; }
      return false;
    }
    if (typeof i.isAutocomplete === 'function' && i.isAutocomplete()) return false;
    // Boutons, menus, menus contextuels : on diffère la mise à jour.
    if (typeof i.deferUpdate === 'function') { await i.deferUpdate(); return true; }
    if (typeof i.deferReply === 'function') { await i.deferReply({ ephemeral: true }); return true; }
  } catch (e) {
    // 40060 / 10062 : déjà acquittée ou expirée — rien à faire, jamais bloquant.
    return false;
  }
  return false;
}

// Installe la garde sur une interaction. Renvoie un objet de contrôle.
function armer(i, options = {}) {
  const delai = Number(options.delaiMs) > 0 ? Number(options.delaiMs) : ACK_DELAY_MS;
  const controle = { accuse: false, tardive: false, annule: false };
  if (!i || typeof i !== 'object') return controle;
  stats.armes += 1;
  stats.dernierIdentifiant = identifiant(i);

  let minuteur = null;
  const annuler = () => {
    controle.annule = true;
    if (minuteur) { clearTimeout(minuteur); minuteur = null; }
  };
  controle.annuler = annuler;

  // Toute réponse du traitement annule l'accusé (chemin rapide normal).
  const editOrig = typeof i.editReply === 'function' ? i.editReply.bind(i) : null;
  const methodes = ['reply', 'update', 'editReply', 'followUp', 'deferReply', 'deferUpdate', 'showModal'];
  for (const m of methodes) {
    if (typeof i[m] !== 'function') continue;
    const orig = i[m].bind(i);
    i[m] = (...args) => {
      if (!controle.accuse) annuler();
      // Réponse d'un traitement LENT : Discord a déjà reçu notre accusé.
      // On la convertit en modification, sinon l'API la refuse.
      if (controle.accuse && m === 'reply') {
        if (editOrig && !controle.tardive) {
          controle.tardive = true;
          stats.converties += 1;
          return editOrig(...args);
        }
      }
      return orig(...args);
    };
  }

  minuteur = setTimeout(async () => {
    minuteur = null;
    if (controle.annule || dejaRepondu(i)) return;
    const ok = await accuser(i);
    if (!ok) return;
    controle.accuse = true;
    stats.anticipees += 1;
    stats.dernierAccuseAt = Date.now();
    try {
      require('../health').recordError(
        'accuse-anticipe',
        `${stats.dernierIdentifiant} : aucune réponse en ${delai} ms, accusé envoyé par la garde`,
      );
    } catch { /* la santé ne doit jamais bloquer un clic */ }
  }, delai);
  if (minuteur && typeof minuteur.unref === 'function') minuteur.unref();

  return controle;
}

function snapshot() {
  return { ...stats };
}

function reinitialiser() {
  stats = { armes: 0, anticipees: 0, converties: 0, dernierAccuseAt: 0, dernierIdentifiant: '' };
}

module.exports = { armer, accuser, snapshot, reinitialiser, ACK_DELAY_MS, FLAG_EPHEMERAL };
