// v406n — Nettoyage typographique anti-« · » et suppression du doublon de pied de page.
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const pubJs = read('public/js/public.js');
const appJs = read('public/js/app.js');
const dashJs = read('public/js/dashboard.js');

// 1. Source : aucun doublon de liens avec « · » sur la landing, la connexion ni la sidebar
assert(!pubJs.includes('pub-footer-links'), 'doublon .pub-footer-links encore présent');
assert(!pubJs.includes('pub-foot-dash-2'), 'doublon #pub-foot-dash-2 encore présent');
assert(!pubJs.includes('Hoxera · synchronisé'), 'badge hero « Hoxera · synchronisé » encore présent');
assert(!pubJs.includes('En ligne · ${App.fmtNumber'), 'chaîne « En ligne · ... · ... » encore présente');
assert(!/\.auth-legal[\s\S]{0,160}<span>·<\/span>/.test(appJs), 'séparateur « · » encore présent dans .auth-legal');
assert(!/dash-side-legal[\s\S]{0,160}<span>·<\/span>/.test(dashJs), 'séparateur « · » encore présent dans .dash-side-legal');

// 2. Rendu DOM réel de la page d'accueil
const dom = new JSDOM('<!doctype html><html><body><div id="app"></div><div id="toasts"></div><div id="modal-root"></div></body></html>', {
  url: 'https://hoxera.is-a.dev/#/',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const { window } = dom;
global.window = window;
global.document = window.document;
Object.defineProperty(global, 'navigator', { value: window.navigator, configurable: true, writable: true });
global.location = window.location;
window.fetch = async (url) => {
  if (String(url).includes('/public/bots')) {
    return { ok: true, status: 200, json: async () => ({ bots: [{ id: 1, name: 'Optimus Prime', username: 'OptimusPrime', online: true, servers: 2, members: 420 }] }) };
  }
  return { ok: true, status: 200, json: async () => ({ stats: { totalBots: 1, onlineBots: 1, servers: 2, members: 420 } }) };
};

window.eval(`${appJs}\n${pubJs}\nwindow.App=App;`);

(async () => {
  window.App.state.user = null;
  await window.App.renderPublicLanding();
  const bottom = window.document.querySelector('.hp-footer-bottom');
  assert(bottom, '.hp-footer-bottom manquant');
  assert(!bottom.querySelector('.pub-footer-links'), '.pub-footer-links ne doit plus être rendu dans .hp-footer-bottom');
  assert(!bottom.textContent.includes('·'), 'aucun point médian « · » attendu dans .hp-footer-bottom');
  assert(window.document.querySelector('.hp-footer-col a#pub-foot-dash'), 'le lien #pub-foot-dash dans la colonne Accès doit rester présent');

  const badge = window.document.querySelector('.pub-hero-badge');
  assert(badge && !badge.textContent.includes('·'), 'le badge hero ne doit plus contenir « · »');

  console.log('✅ v406n : pied de page sans doublon et chaînes « · » nettoyées');
  if (window.App.currentPublicTimer) clearInterval(window.App.currentPublicTimer);
  process.exit(0);
})().catch((err) => {
  console.error('❌ v406n :', err);
  process.exit(1);
});
