// v406r — Défilement complet de la modale « Choisissez un serveur », de la barre latérale PC,
// du tiroir mobile, contraste mode clair et tri des serveurs (Hoxera présent en premier).
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const styleCss = fs.readFileSync(path.join(root, 'public', 'css', 'style.css'), 'utf8');
const dashCss = fs.readFileSync(path.join(root, 'public', 'css', 'dashboard.css'), 'utf8');
const dashJs = fs.readFileSync(path.join(root, 'public', 'js', 'dashboard.js'), 'utf8');

// 1. Modales et verrouillage du scroll arrière-plan
assert(styleCss.includes('body:has(.modal-overlay)'), 'body:has(.modal-overlay) manquant dans style.css');
assert(styleCss.includes('z-index: 1000;') && styleCss.includes('overscroll-behavior: contain;'), 'z-index/overscroll-behavior manquants sur .modal-overlay');
assert(styleCss.includes('-webkit-overflow-scrolling: touch;'), 'touch scrolling manquant sur .modal-body');

// 2. Modale .sp-picker : wrapper scrollable .sp-grid-wrap + grid-auto-rows: max-content
assert(dashJs.includes('class="modal-body sp-grid-wrap"'), 'openServerPicker doit envelopper .sp-grid dans .modal-body.sp-grid-wrap');
assert(dashCss.includes('.sp-grid-wrap') && dashCss.includes('grid-auto-rows: max-content;'), '.sp-grid-wrap ou grid-auto-rows: max-content manquant dans dashboard.css');

// 3. Mode clair : contraste .sp-head h2, .sp-search, .sp-close, .sp-card
assert(dashCss.includes('html.hx-light .sp-head h2 { color: #1c1e26; }'), 'contraste mode clair .sp-head h2 manquant');
assert(dashCss.includes('html.hx-light .sp-search { background: #f0f1f7; color: #1c1e26;'), 'contraste mode clair .sp-search manquant');
assert(dashCss.includes('html.hx-light .sp-card { background: #ffffff;'), 'contraste mode clair .sp-card manquant');

// 4. Sidebar PC sticky + mobile drawer scroll + ordre bouton fermer mobile
assert(dashCss.includes('height: calc(100dvh - 58px);') && /position:\s*sticky;\s*top:\s*58px;/.test(dashCss), 'hauteur sticky .dash-side incorrecte');
assert(dashCss.includes('.dash-mobile-server-rail') && dashCss.includes('touch-action: pan-y;'), 'touch-action manquant sur tiroir mobile');
assert(dashCss.includes('.sp-close { order: 2;'), 'ordre du bouton fermer .sp-close sur mobile manquant');

// 5. Tri des serveurs : exécution réelle de Dashboard.sortGuilds
const m = dashJs.match(/Dashboard\.sortGuilds\s*=\s*\(list\)\s*=>\s*\{[\s\S]*?\n\};/);
assert(m, 'méthode Dashboard.sortGuilds introuvable');
const ctx = { Dashboard: {} };
vm.runInNewContext(m[0], ctx);
const sorted = ctx.Dashboard.sortGuilds([
  { id: '1', name: 'Zeta', hasBot: false, canManage: false },
  { id: '2', name: 'Beta Bot RO', hasBot: true, canManage: false },
  { id: '3', name: 'Alpha Admin Sans Bot', hasBot: false, canManage: true },
  { id: '4', name: 'Support Official', hasBot: true, canManage: true },
  { id: '5', name: 'Accueil', hasBot: true, canManage: true },
]);
assert.deepStrictEqual(
  sorted.map((g) => g.id),
  ['5', '4', '2', '3', '1'],
  'ordre de tri attendu : hasBot+canManage (alpha) -> hasBot -> canManage -> lecture seule',
);

console.log('✅ v406r : scroll modale/sidebar/mobile, contraste clair et tri serveurs vérifiés');
