// ============================================================
// v406k — PRÉSENCE ROTATIVE DU BOT (Regarde hoxera.is-a.dev →
// X serveurs protégés → Y personnes protégées) mise à jour en direct
// ============================================================
const assert = require('node:assert');
const botManager = require('../server/discord/botManager');

const seen = [];
const guilds = new Map([
  ['g1', { id: 'g1', memberCount: 420 }],
  ['g2', { id: 'g2', memberCount: 830 }],
]);

const fakeClient = {
  user: {
    setPresence(payload) {
      seen.push(payload);
    },
  },
  guilds: { cache: guilds },
  destroy() {},
};

// 1) Trames de base : pluriel + formatage français
const f1 = botManager.presenceFrames(fakeClient, 'HOXERA');
assert.deepStrictEqual(f1, [
  'hoxera.is-a.dev',
  '2 serveurs protégés',
  '1 250 personnes protégées',
]);
console.log('✅ rotation par défaut : hoxera.is-a.dev / 2 serveurs protégés / 1 250 personnes protégées');

// 2) Singulier (1 serveur, 1 personne)
const oneGuildClient = {
  guilds: { cache: new Map([['g1', { id: 'g1', memberCount: 1 }]]) },
};
assert.deepStrictEqual(botManager.presenceFrames(oneGuildClient, ''), [
  'hoxera.is-a.dev',
  '1 serveur protégé',
  '1 personne protégée',
]);
console.log('✅ singulier géré : 1 serveur protégé / 1 personne protégée');

// 3) Rotation automatique et mise à jour live quand un serveur rejoint
const origSetInterval = global.setInterval;
const origClearInterval = global.clearInterval;
let capturedCb = null;
let clearedCount = 0;
global.setInterval = (fn, ms) => {
  assert.strictEqual(ms, 3000);
  assert.strictEqual(ms, botManager.PRESENCE_ROTATE_MS);
  capturedCb = fn;
  return { unref() {} };
};
global.clearInterval = () => { clearedCount += 1; };

try {
  botManager.clients.set(999, { client: fakeClient });
  botManager.applyPresence({ id: 999, status_text: 'HOXERA', status_type: 'online' });
  assert.strictEqual(seen.length, 1);
  assert.strictEqual(seen[0].activities[0].name, 'hoxera.is-a.dev');
  assert.strictEqual(seen[0].activities[0].type, 3);

  capturedCb();
  assert.strictEqual(seen[1].activities[0].name, '2 serveurs protégés');

  // Un nouveau serveur ajoute le bot → le compteur monte tout seul au tick suivant
  guilds.set('g3', { id: 'g3', memberCount: 500 });
  capturedCb();
  assert.strictEqual(seen[2].activities[0].name, '1 750 personnes protégées');

  // Boucle infinie : revient à hoxera.is-a.dev puis 3 serveurs protégés
  capturedCb();
  assert.strictEqual(seen[3].activities[0].name, 'hoxera.is-a.dev');
  capturedCb();
  assert.strictEqual(seen[4].activities[0].name, '3 serveurs protégés');
  console.log('✅ boucle infinie + incrémentation automatique dès ajout d’un serveur');

  // 4) Ancien texte fixe en base → déclenche quand même la boucle par défaut
  assert.deepStrictEqual(botManager.presenceFrames(fakeClient, 'Optimus Prime'), [
    'hoxera.is-a.dev',
    '3 serveurs protégés',
    '1 750 personnes protégées',
  ]);

  // 5) Texte personnalisé avec variables, séparateur | et static:
  const custom = botManager.presenceFrames(fakeClient, 'Site web | {servers} protégés | {members} aidées');
  assert.deepStrictEqual(custom, ['Site web', '3 serveurs protégés', '1 750 personnes aidées']);
  assert.deepStrictEqual(botManager.presenceFrames(fakeClient, 'static:En maintenance'), ['En maintenance']);
  console.log('✅ boucle garantie même sur ancien texte DB + variables / static:');

  // 5) Nettoyage du minuteur à l’arrêt complet
  botManager.stopAll();
  assert.ok(clearedCount >= 1, 'minuteur nettoyé à stopAll()');
  console.log('✅ minuteur proprement libéré à la déconnexion');
} finally {
  global.setInterval = origSetInterval;
  global.clearInterval = origClearInterval;
  botManager.clients.delete(999);
}
