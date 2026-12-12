// ============================================================
// v406i — « L'application n'a pas répondu à temps » ne peut plus arriver.
//
// Incident du 12 décembre : des membres cliquaient sur un bouton de ticket et
// voyaient le message d'erreur de DISCORD (affiché quand rien n'arrive en
// 3 secondes). Journaux Render : « ⏱️ Interaction trop lente
// (id=hx2-btn:1:1:t1) » à répétition — 7 fois en 24 h sur le même bouton.
//
// Correctifs vérifiés ici :
//   1. server/discord/interactionAck.js — accusé de réception GARANTI sous
//      1,2 s, et conversion automatique des réponses tardives ;
//   2. la garde est branchée dans guardInteraction (donc sur TOUTES les
//      interactions du bot, pas seulement les tickets) ;
//   3. les clics lents sont COMPTÉS et exposés dans /api/health/bot ;
//   4. la file d'envoi n'abandonne plus un message au bout de 10 s.
// ============================================================
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.BOTDEV_DATA_DIR = process.env.BOTDEV_DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'v406i-'));

let ok = 0;
const echecs = [];
const check = (nom, cond, detail) => {
  if (cond) { ok++; console.log('  ✅ ' + nom); }
  else { echecs.push(nom); console.log('  ❌ ' + nom + (detail !== undefined ? ' → ' + detail : '')); }
};
const racine = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const ack = require('../server/discord/interactionAck');

// Interaction simulée : journalise tout ce qui part vers Discord.
function mkInteraction({ type = 'bouton' } = {}) {
  const journal = [];
  const i = {
    customId: 'hx2-btn:1:1:t1', commandName: null,
    replied: false, deferred: false, journal,
    isButton: () => type === 'bouton',
    isModalSubmit: () => type === 'modale',
    isChatInputCommand: () => type === 'commande',
    isAutocomplete: () => type === 'autocomplete',
    deferUpdate: async () => { journal.push('deferUpdate'); i.deferred = true; },
    deferReply: async () => { journal.push('deferReply'); i.deferred = true; },
    reply: async (p) => { journal.push('reply:' + String((p && p.content) || 'embed')); i.replied = true; },
    editReply: async (p) => { journal.push('editReply:' + String((p && p.content) || 'embed')); },
    update: async () => { journal.push('update'); },
    followUp: async () => { journal.push('followUp'); },
    showModal: async () => { journal.push('showModal'); },
  };
  return i;
}
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  console.log('\n— 1. Le module existe et sa garde est branchée partout —');
  check('server/discord/interactionAck.js existe', fs.existsSync(path.join(__dirname, '../server/discord/interactionAck.js')));
  const bm = racine('server/discord/botManager.js');
  check('guardInteraction arme la garde d’accusé', /require\('\.\/interactionAck'\)\.armer\(i\)/.test(bm));
  check('la garde est annulée en fin de traitement', /ack\.annuler\(\)/.test(bm));
  check('guardInteraction est le point de passage UNIQUE des interactions',
    /client\.on\('interactionCreate', \(i\) => \{\s*guardInteraction\(/.test(bm));
  check('délai d’accusé sous les 3 s de Discord', ack.ACK_DELAY_MS <= 2000, ack.ACK_DELAY_MS + ' ms');

  console.log('\n— 2. Chemin rapide : la garde ne dit rien —');
  ack.reinitialiser();
  let i = mkInteraction();
  ack.armer(i, { delaiMs: 60 });
  await attendre(10);
  await i.reply({ content: 'réponse normale' });
  await attendre(120);
  check('un gestionnaire rapide répond normalement', i.journal.includes('reply:réponse normale'));
  check('aucun accusé d’urgence n’est envoyé', ack.snapshot().anticipees === 0);
  check('aucune conversion inutile', ack.snapshot().converties === 0);

  console.log('\n— 3. Gestionnaire LENT (le cas du 12 décembre) —');
  ack.reinitialiser();
  i = mkInteraction();
  ack.armer(i, { delaiMs: 60 });
  await attendre(150); // le gestionnaire bloque (rôles, salon, MP…)
  check('Discord reçoit un accusé AVANT les 3 s', i.journal[0] === 'deferUpdate', i.journal.join(' + '));
  await i.reply({ content: 'ticket créé' });
  check('la réponse tardive devient une modification', i.journal.includes('editReply:ticket créé'), i.journal.join(' + '));
  check('la garde ne provoque pas « already acknowledged »', ack.snapshot().converties === 1);
  check('l’incident est compté', ack.snapshot().anticipees === 1);

  console.log('\n— 4. Chaque type d’interaction a le bon accusé —');
  ack.reinitialiser();
  i = mkInteraction({ type: 'modale' });
  ack.armer(i, { delaiMs: 40 }); await attendre(90);
  check('modale → deferReply (éphémère)', i.journal[0] === 'deferReply');
  i = mkInteraction({ type: 'commande' });
  ack.armer(i, { delaiMs: 40 }); await attendre(90);
  check('commande → deferReply', i.journal[0] === 'deferReply');
  i = mkInteraction({ type: 'bouton' });
  ack.armer(i, { delaiMs: 40 }); await attendre(90);
  check('bouton → deferUpdate', i.journal[0] === 'deferUpdate');
  i = mkInteraction({ type: 'autocomplete' });
  ack.armer(i, { delaiMs: 40 }); await attendre(90);
  check('autocomplete → jamais d’accusé (Discord l’interdit)', i.journal.length === 0, i.journal.join(' + '));

  console.log('\n— 5. Une interaction déjà acquittée n’est jamais ré-accusée —');
  ack.reinitialiser();
  i = mkInteraction();
  i.deferred = true; // un gestionnaire a déjà différé
  ack.armer(i, { delaiMs: 40 }); await attendre(90);
  check('aucun double accusé', i.journal.length === 0, i.journal.join(' + '));

  console.log('\n— 6. Un accusé impossible ne casse rien —');
  ack.reinitialiser();
  i = mkInteraction();
  i.deferUpdate = async () => { throw new Error('40060 already acknowledged'); };
  ack.armer(i, { delaiMs: 40 });
  let fuite = false;
  try { await attendre(90); } catch { fuite = true; }
  check('une erreur Discord pendant l’accusé est absorbée', !fuite);

  console.log('\n— 7. Les clics lents sont mesurables sans les journaux Render —');
  const routes = racine('server/routes.js');
  check('/health/bot expose un bloc « interactions »', /interactions: interactionsSante\(\)/.test(routes));
  check('le bloc donne les accusés anticipés', /accuseAnticipe/.test(routes));
  check('le bloc donne le nombre de clics lents sur 24 h', /clicsLents/.test(routes) && /interaction-lente/.test(routes));
  check('la garde de 15 s alimente la santé', /recordError\('interaction-lente'/.test(bm));
  check('aucune donnée privée dans le bloc santé', !/guild_id|guildId|token|discord_id/i.test(
    routes.slice(routes.indexOf('function interactionsSante'), routes.indexOf("router.get('/health/bot'"))));

  console.log('\n— 8. La file d’envoi n’abandonne plus un message au bout de 10 s —');
  const file = racine('server/queue.js');
  const m = file.match(/TASK_TIMEOUT_MS\s*=\s*(\d+)/);
  check('délai porté à 30 s ou plus', m && Number(m[1]) >= 30000, m ? m[1] + ' ms' : 'introuvable');
  check('le commentaire explique l’incident', /limite de débit|débit/.test(file.slice(file.indexOf('TASK_TIMEOUT_MS') - 400, file.indexOf('TASK_TIMEOUT_MS'))));

  console.log('\n— 9. Une coupure de passerelle ne peut plus être silencieuse —');
  check('déconnexion journalisée avec son code Discord', /shardDisconnect/.test(bm) && /code \$\{code\}/.test(bm));
  check('reconnexion journalisée', /shardReconnecting/.test(bm));
  check('session reprise journalisée', /shardResume/.test(bm));
  check('erreur de passerelle journalisée', /shardError/.test(bm));
  check('une déconnexion alimente la santé', /recordError\('passerelle-deconnectee'/.test(bm));
  check('une connexion réussie remet le compteur d’échecs à zéro', /client\.on\('clientReady'[\s\S]{0,240}GW_KEY, '\{\}'/.test(bm));

  console.log('\n— 10. Une panne réseau Discord devient identifiable en une requête —');
  const netprobe = require('../server/netprobe');
  check('server/netprobe.js existe', fs.existsSync(path.join(__dirname, '../server/netprobe.js')));
  const repond = (statut) => async () => ({ status: statut });
  const muet = async () => { throw new Error('getaddrinfo ENOTFOUND gateway.discord.gg'); };

  let r = await netprobe.mesurer({ fetch: repond(200) });
  check('tout joignable → état « ok »', r.etat === 'ok', r.etat);
  r = await netprobe.mesurer({ fetch: muet });
  check('Discord totalement injoignable → « discord-injoignable »', r.etat === 'discord-injoignable', r.etat);
  r = await netprobe.mesurer({
    fetch: async (url) => {
      if (String(url).includes('gateway.discord.gg')) throw new Error('ECONNRESET');
      return { status: 200 };
    },
  });
  check('seule la passerelle tombe → « passerelle-injoignable »', r.etat === 'passerelle-injoignable', r.etat);
  check('un 400/426 de la passerelle compte comme JOIGNABLE (réponse normale)',
    (await netprobe.mesurer({ fetch: repond(426) })).etat === 'ok');
  // Cas réel du 12 décembre : Discord répond 429 à l'adresse IP de Render.
  r = await netprobe.mesurer({ fetch: repond(429) });
  check('un 429 est signalé comme limite de débit, pas comme panne', r.etat === 'discord-limite-de-debit', r.etat);
  check('le 429 explique la cause en clair', /429/.test(r.cibles[0].erreur) && /limitée/.test(r.cibles[0].erreur), r.cibles[0].erreur);
  check('une erreur 5xx côté API est signalée', (await netprobe.mesurer({
    fetch: async (url) => ({ status: String(url).includes('gateway.discord.gg') ? 200 : 503 }),
  })).etat === 'api-injoignable');
  check('chaque cible donne une latence', r.cibles.every((c) => typeof c.ms === 'number'));

  netprobe.reinitialiser();
  let appels = 0;
  const compte = async () => { appels += 1; return { status: 200 }; };
  await netprobe.etatReseau({ fetch: compte, maintenant: 1000 });
  await netprobe.etatReseau({ fetch: compte, maintenant: 2000 });
  check('le résultat est mis en cache (pas de sonde à chaque requête)', appels === 2, appels + ' appels réseau');
  await netprobe.etatReseau({ fetch: compte, maintenant: 1000 + netprobe.CACHE_MS + 1 });
  check('le cache expire au bout de 30 s', appels === 4, appels + ' appels réseau');

  const routes2 = racine('server/routes.js');
  check('/health/bot publie l’état du réseau', /reseau: etatReseauPublic\(\)/.test(routes2));
  check('la santé n’expose aucun jeton dans le diagnostic réseau',
    !/TOKEN|token/.test(routes2.slice(routes2.indexOf('function etatReseauPublic'), routes2.indexOf('function interactionsSante'))));
  check('un échec de connexion déclenche la sonde dans les journaux', /netprobe'\).mesurer\(\{ force: true \}\)/.test(bm));

  console.log(`\n${ok} vérifications réussies, ${echecs.length} échec(s)`);
  if (echecs.length) { console.log('Échecs : ' + echecs.join(' | ')); process.exit(1); }
})();
