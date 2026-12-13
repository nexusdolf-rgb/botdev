// ============================================================
// v406j — SÉCURITÉ : la sentinelle prévient-elle VRAIMENT, et le coffre
// garde-t-il vraiment des copies datées ?
//
// Ces deux modules sont des filets de sécurité : s'ils se trompent, on ne le
// découvre que le jour de la panne. Ce test les éprouve donc sans réseau,
// sans Discord et sans jeton :
//   1. la sentinelle ne crie pas au loup sur un système sain ;
//   2. elle détecte chaque panne réellement vécue (bot déconnecté, sauvegarde
//      qui n'est plus envoyée, mémoire, disque, réseau) ;
//   3. elle n'envoie qu'UNE alerte par problème, puis une seule fois le
//      retour à la normale — sinon le propriétaire la met en sourdine ;
//   4. le message est en français lisible (pas de clé technique brute) ;
//   5. le coffre refuse une archive corrompue (SHA-256) ;
//   6. le coffre ne crée qu'une archive par jour et n'en garde que 7.
// ============================================================
const crypto = require('node:crypto');
const sentinelle = require('../server/sentinelle');
const coffre = require('../server/coffre');

let ok = 0;
const echecs = [];
function check(nom, condition, detail) {
  if (condition) { ok++; console.log('  ✅ ' + nom); }
  else { echecs.push(nom); console.log('  ❌ ' + nom + (detail !== undefined ? ' → ' + detail : '')); }
}

// --- Fabrique d'observation : un système parfaitement sain ---
function sain(at = Date.parse('2026-12-13T10:00:00Z')) {
  return {
    at,
    bot: { attendus: 1, enLigne: 1, erreurLecture: '' },
    sauvegarde: { derniereAt: at - 5 * 60000, erreurLecture: '', bootRestore: 'ok' },
    memoire: { rss: 200 * 1024 * 1024, limite: 512 * 1024 * 1024, ratio: 200 / 512 },
    disque: { libreGo: 8.4, totalGo: 10 },
    reseau: { etat: 'ok', code: 200 },
  };
}

(async () => {
  console.log('\n🛡️  v406j — sentinelle de sécurité\n');

  // 1. Système sain → silence. Une sentinelle qui parle à tort ne sert à rien.
  let d = sentinelle.decider(sain(), null, {});
  check('système sain → aucune anomalie', d.anomalies.size === 0, [...d.anomalies.keys()]);
  check('système sain → aucune alerte envoyée', d.actions.length === 0, d.actions.length);

  // 2. Chaque panne vécue est bien vue
  const cas = [
    ['bot déconnecté', (o) => { o.bot.enLigne = 0; }, 'bot-hors-ligne'],
    ['sauvegarde muette depuis 2 h', (o) => { o.sauvegarde.derniereAt = o.at - 120 * 60000; }, 'sauvegarde-perimee'],
    ['aucune sauvegarde connue', (o) => { o.sauvegarde.derniereAt = 0; }, 'sauvegarde-perimee'],
    ['mémoire à 97 %', (o) => { o.memoire.rss = 497 * 1024 * 1024; }, 'memoire'],
    ['disque à 0,2 Go', (o) => { o.disque.libreGo = 0.2; }, 'disque'],
    ['réseau Discord en panne', (o) => { o.reseau = { etat: 'discord-injoignable', code: 0 }; }, 'reseau-discord-injoignable'],
    ['lecture des bots impossible', (o) => { o.bot.erreurLecture = 'db verrouillée'; }, 'lecture-bots'],
  ];
  for (const [nom, abime, cle] of cas) {
    const o = sain();
    abime(o);
    const r = sentinelle.decider(o, null, {});
    check(`détecte « ${nom} »`, r.anomalies.has(cle), [...r.anomalies.keys()].join(','));
    check(`  → alerte immédiate`, r.actions.length === 1 && r.actions[0].type === 'alerte');
  }

  // 2 bis. Pas de fausse alerte après un redémarrage : la première sauvegarde
  // n'a pas encore eu lieu (elle part à 10 min). Sans cette marge, chaque
  // redémarrage enverrait « sauvegarde périmée ».
  const auBoot = sain();
  auBoot.sauvegarde.derniereAt = 0;
  auBoot.sauvegarde.bootRestore = 'ok';
  auBoot.depuisDemarrageMin = 2;
  check('2 min après le démarrage → aucune fausse alerte sauvegarde',
    sentinelle.decider(auBoot, null, {}).anomalies.size === 0,
    [...sentinelle.decider(auBoot, null, {}).anomalies.keys()].join(','));
  auBoot.depuisDemarrageMin = 20;
  check('20 min sans sauvegarde confirmée → alerte',
    sentinelle.decider(auBoot, null, {}).anomalies.has('sauvegarde-perimee'));

  // 2 ter. Fausse alerte constatée en production le 13/12 à 01:31 : la
  // sentinelle a signalé « bot hors ligne » 0,1 s après le démarrage, alors que
  // le bot était connecté (1/1). Au boot, Discord n'a pas encore répondu.
  const auBootBot = sain();
  auBootBot.bot.enLigne = 0;
  auBootBot.depuisDemarrageMin = 0;
  check('bot pas encore connecté au boot → aucune alerte',
    sentinelle.decider(auBootBot, null, {}).anomalies.size === 0,
    [...sentinelle.decider(auBootBot, null, {}).anomalies.keys()].join(','));
  auBootBot.depuisDemarrageMin = 10;
  check('bot toujours déconnecté 10 min après → alerte',
    sentinelle.decider(auBootBot, null, {}).anomalies.has('bot-hors-ligne'));

  // 2 quater. Le vrai chemin de production : observer() doit appliquer la
  // même marge. Le 13/12 à 02:14, la normalisation était protégée mais
  // observer() — le seul chemin utilisé en production — ne l'était pas :
  // fausse alerte « sauvegarde périmée » à la 3e minute après déploiement.
  // On appelle observer() avec une base factice et une horloge simulée.
  const settingsFaux = new Map([['last_backup', new Date(Date.parse('2026-12-13T00:00:00Z')).toISOString()]]);
  const deps = {
    maintenant: Date.parse('2026-12-13T00:03:00Z'),
    store: { db: { prepare: () => ({ all: () => [] }) }, settings: { get: (k) => settingsFaux.get(k) || '' } },
    botManager: { clients: new Map() },
    publicUrl: '',
    fetch: async () => ({ ok: true, status: 200 }),
  };
  const obsProd = await sentinelle.observer(deps);
  check('observer() juste après le démarrage → pas de fausse alerte',
    !obsProd.problemes.some((p) => p.cle === 'sauvegarde-perimee'),
    obsProd.problemes.map((p) => p.cle).join(','));

  // 3. Anti-spam : une alerte, puis silence, puis retour au calme
  const t0 = Date.parse('2026-12-13T10:00:00Z');
  let obs = sain(t0);
  obs.bot.enLigne = 0;
  const r1 = sentinelle.decider(obs, null, {});
  check('1er cycle : 1 alerte', r1.actions.length === 1);

  obs = sain(t0 + 5 * 60000);
  obs.bot.enLigne = 0;
  const r2 = sentinelle.decider(obs, r1.precedent, {});
  check('2e cycle, même panne : SILENCE', r2.actions.length === 0, JSON.stringify(r2.actions));

  // Retour à la normale : un seul message de rétablissement
  const r3 = sentinelle.decider(sain(t0 + 10 * 60000), r2.precedent, {});
  check('réparation : 1 message de retour à la normale',
    r3.actions.length === 1 && r3.actions[0].type === 'retour');

  // Rechute : on réalerte (ce n'est pas du bruit, c'est un nouveau incident)
  obs = sain(t0 + 15 * 60000);
  obs.bot.enLigne = 0;
  const r4 = sentinelle.decider(obs, r3.precedent, {});
  check('rechute : ré-alerte', r4.actions.length === 1 && r4.actions[0].type === 'alerte');

  // 4. Le message est lisible (aucune clé technique brute)
  const o = sain(t0);
  o.bot.enLigne = 0;
  o.sauvegarde.derniereAt = t0 - 180 * 60000;
  const r = sentinelle.decider(o, null, {});
  const texte = sentinelle.construireMessage(r.actions, o);
  check('message : pas de clé brute « bot-hors-ligne »', !texte.includes('bot-hors-ligne'), texte);
  check('message : pas de clé brute « sauvegarde-perimee »', !texte.includes('sauvegarde-perimee'));
  check('message : en français', /hors ligne|sauvegarde/i.test(texte));

  // 5 bis. La cause de l'échec est traduite : « jeton révoqué » et non « 401 »
  check('401 → cause « jeton révoqué »', /jeton/i.test(sentinelle.causeProbable('Bad credentials')));
  check('429 → cause « quota »', /quota/i.test(sentinelle.causeProbable('API rate limit exceeded')));
  const oEchec = sain(t0);
  oEchec.sauvegarde.erreurEnvoi = { at: new Date(t0).toISOString(), message: 'Bad credentials', code: 401 };
  const rEchec = sentinelle.decider(oEchec, null, {});
  check('échec d’envoi → alerte « sauvegarde-echec-401 »', rEchec.anomalies.has('sauvegarde-echec-401'),
    [...rEchec.anomalies.keys()].join(','));
  check('le message dit « jeton »',
    /jeton/i.test(sentinelle.construireMessage(rEchec.actions, oEchec) || ''));

  // 5 ter. Domaine mort (incident du 13/12) : service debout, adresse en erreur
  const oDom = sain(t0);
  oDom.domaine = { etat: 'domaine-en-erreur', code: 403, hote: 'hoxera.is-a.dev' };
  const rDom = sentinelle.decider(oDom, null, {});
  check('domaine en erreur → alerte', rDom.anomalies.has('domaine-en-erreur'), [...rDom.anomalies.keys()].join(','));
  const oDomOk = sain(t0);
  oDomOk.domaine = { etat: 'ok', code: 200, hote: 'hoxera.is-a.dev' };
  check('domaine qui répond → silence', sentinelle.decider(oDomOk, null, {}).anomalies.size === 0);

  // 5 quater. verifierDomaine ne lève jamais, même si fetch explose
  const dOk = await sentinelle.verifierDomaine(async () => ({ status: 200 }), 'https://x/api/health/bot');
  const dKo = await sentinelle.verifierDomaine(async () => ({ status: 403 }), 'https://x/api/health/bot');
  const dMort = await sentinelle.verifierDomaine(async () => { throw new Error('getaddrinfo ENOTFOUND'); }, 'https://x/api/health/bot');
  const dAucun = await sentinelle.verifierDomaine(async () => ({ status: 200 }), '');
  check('domaine : 200 → ok', dOk.etat === 'ok', JSON.stringify(dOk));
  check('domaine : 403 → erreur', dKo.etat === 'domaine-en-erreur', JSON.stringify(dKo));
  check('domaine : injoignable → injoignable', dMort.etat === 'domaine-injoignable', JSON.stringify(dMort));
  check('domaine : non configuré → ignoré', dAucun.etat === 'non-configuree');

  console.log('\n🗄️  v406j — coffre (archives datées)\n');

  // Premier jour : le dossier archives/ n'existe pas encore. GitHub répond 404,
  // ce n'est pas une panne — constaté en production le 13/12 (« GitHub : Not
  // Found » alors que la sauvegarde venait de réussir).
  check('coffre : 404 « dossier absent » reconnu',
    coffre.estDossierAbsent({ status: 404 }) === true);
  check('coffre : « GitHub : Not Found » reconnu',
    coffre.estDossierAbsent({ message: 'GitHub : Not Found' }) === true);
  check('coffre : une vraie panne n’est pas masquée',
    coffre.estDossierAbsent({ status: 401, message: 'Bad credentials' }) === false);


  const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const m1 = Buffer.from('morceau un '.repeat(200));
  const m2 = Buffer.from('morceau deux '.repeat(200));
  const manifeste = {
    parts: [{ sha256: sha(m1) }, { sha256: sha(m2) }],
    sha256: sha(Buffer.concat([m1, m2])),
  };
  check('archive intacte acceptée', coffre.verifierArchive(manifeste, [m1, m2]).ok === true);
  check('morceau modifié refusé',
    coffre.verifierArchive(manifeste, [m1, Buffer.from('faux')]).ok === false);
  check('morceau manquant refusé', coffre.verifierArchive(manifeste, [m1]).ok === false);
  check('manifeste sans empreinte refusé', coffre.verifierArchive({}, []).ok === false);

  // Une seule archive par jour, rotation à 7
  const jour = Date.parse('2026-12-13T03:00:00Z');
  const lire = async (n) => (n === 'botdev-backup.json'
    ? { ts: new Date(jour).toISOString(), parts: [{ name: 'p0', sha256: 'x' }] }
    : null);
  const ecrites = [];
  const ecrire = async (nom) => { ecrites.push(nom); };

  let a = await coffre.archiver({ maintenant: jour, lister: async () => [], lireFichier: lire, ecrire });
  check('dépôt vide → archive créée', a.ok === true && a.creee === true, JSON.stringify(a));

  a = await coffre.archiver({ maintenant: jour + 3600000, lister: async () => ['2026-12-13.json'], lireFichier: lire, ecrire });
  check('même jour → rien de neuf', a.ok === true && a.deja === true, JSON.stringify(a));
  check('même jour → le coffre se dit passé (at renseigné, pas de silence)',
    coffre.etat().at === jour + 3600000 && coffre.etat().deja === true,
    JSON.stringify(coffre.etat()));

  const anciennes = Array.from({ length: 8 }, (_, i) => `2026-12-${String(12 - i).padStart(2, '0')}.json`);
  const supprimees = [];
  a = await coffre.archiver({
    maintenant: Date.parse('2026-12-20T03:00:00Z'),
    lister: async () => anciennes,
    lireFichier: lire,
    ecrire,
    supprimer: async (n) => { supprimees.push(n); },
  });
  check('rotation : jamais plus de 7 archives', a.conservees <= coffre.ARCHIVE_MAX, a.conservees);
  check('rotation : les plus anciennes sont supprimées', supprimees.length === 2, supprimees.join(','));

  console.log(`\n${ok} vérification(s) OK${echecs.length ? `, ${echecs.length} échec(s)` : ''}\n`);
  if (echecs.length) {
    console.log('Échecs : ' + echecs.join(' | '));
    process.exitCode = 1;
  }
})();
