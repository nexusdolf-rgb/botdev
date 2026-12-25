const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const dashJs = fs.readFileSync(path.join(root, 'public/js/dashboard.js'), 'utf8');
const dashCss = fs.readFileSync(path.join(root, 'public/css/dashboard.css'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');

// 1) Vérifications statiques CSS & JS
assert(!dashJs.includes('dash-side-brand-status'), 'point vert sidebar retiré');
assert(!dashJs.includes('module-scope-dot'), 'point vert « Serveur sélectionné » retiré');
assert(!dashJs.includes('ov-health-dot'), 'point vert accueil retiré');
assert(!dashJs.includes('dash-side-foot'), 'pied de sidebar redondant retiré');
assert(!dashJs.includes('Control Center'), 'anglicisme « Control Center » retiré');
assert(!dashJs.includes('Synchronisé en temps réel'), 'cliché « Synchronisé en temps réel » retiré');
assert(!dashJs.includes('Bienvenue dans votre espace de gestion'), 'titre générique retiré');
assert(!dashJs.includes("'● Activé'") && !dashJs.includes("'○ Désactivé'"), 'puces IA sur modules pré-faits retirées');
assert(!dashJs.includes('● déjà envoyé'), 'puce verte panneau rôles retirée');
assert(dashCss.includes('.dashboard-shell-host .dash-topbar .dash-server-card.topbar-pick {\n  display: none !important;\n}'), 'boîte serveur dupliquée masquée définitivement dans la topbar');
assert(dashCss.includes('.dashboard-shell-host .module-status.is-online::before {\n  content: none !important; display: none !important;\n}'), 'point vert .module-status retiré');

// 2) Test DOM réel avec JSDOM : nom du bot dynamique + topbar épurée + tiroir mobile
const dom = new JSDOM('<!doctype html><html><body><div id="app"></div><div id="toasts"></div></body></html>', {
  url: 'https://hoxera.is-a.dev/#/dashboard',
  runScripts: 'outside-only',
});
const w = dom.window;
global.window = w;
global.document = w.document;
global.localStorage = w.localStorage;
w.fetch = async () => ({ ok: true, json: async () => ({}) });
w.eval(`${appJs}\n${dashJs}\nwindow.App=App;window.Dashboard=Dashboard;`);

w.App.state = { user: { id: 1, discord_username: '.sogoone', is_admin: true } };
w.Dashboard.state = {
  bot: { id: 1, name: 'Optimus Prime', online: true, avatar_url: '' },
  guildId: 'G1',
  module: 'blacklist',
  moduleHistory: ['overview'],
  discordGuilds: [{ id: 'G1', name: 'Support Official Optimus', canManage: true, hasBot: true }],
};

// Sidebar
const aside = w.document.createElement('aside');
w.Dashboard.renderSide(aside);
assert(!aside.querySelector('.dash-side-brand-status'), 'aucun point vert dans la sidebar');
assert(!aside.querySelector('.dash-side-foot'), 'aucun pied redondant');
assert(aside.textContent.includes('Gestion du bot'));

// Topbar
const topbar = w.document.createElement('div');
topbar.className = 'dash-topbar';
w.document.body.appendChild(topbar);
w.Dashboard.renderTopbar(topbar, w.Dashboard.state.discordGuilds);
assert(!topbar.querySelector('.dash-bot-chip'), 'pas de puce bot dans la topbar');
assert(!topbar.querySelector('.dash-account-chip'), 'pas de puce compte dans la topbar');
assert(topbar.querySelector('#d-bell') && topbar.querySelector('#d-accent'), 'outils rapides toujours là');
assert(w.document.querySelector('[data-mobile-logout]'), 'déconnexion mobile conservée dans le tiroir');
assert(w.document.querySelector('[data-mobile-home] svg'), 'icône SVG sur Accueil mobile');

// En-tête de module
const content = w.document.createElement('div');
w.Dashboard.header(content, '', 'Liste noire', 'Mots interdits');
assert(!content.querySelector('.module-scope-dot'), 'aucun point vert sur Serveur sélectionné');
const statusEl = content.querySelector('.module-status');
assert(statusEl && statusEl.textContent.trim() === 'Optimus Prime en ligne', `nom réel du bot attendu, reçu: ${statusEl && statusEl.textContent}`);

console.log('✅ v406m-ui-cleanup-test OK');
