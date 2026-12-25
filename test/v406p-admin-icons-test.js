// v406p — Icônes nettes 16 px dans l'Espace fondateur (engrenage symétrique, Journal, Bots, Comptes).
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const appJs = read('public/js/app.js');
const dashCss = read('public/css/dashboard.css');

assert(!appJs.includes('m19.4 15 .1.1a1.7 1.7'), 'ancien tracé engrenage déformé encore présent');
assert(appJs.includes("['audit', 'journal', 'Journal']"), 'onglet Journal doit utiliser l’icône journal');
assert(appJs.includes('M10.63 6.16 L10.61 2.6'), 'tracé engrenage 6 dents symétrique manquant');
assert(appJs.includes('circle cx="9" cy="8.6" r="3.2"'), 'icône Comptes propre manquante');
assert(appJs.includes('circle cx="12" cy="3.2" r="1.1" fill="currentColor"'), 'icône Bots lisible manquante');
assert(dashCss.includes('.admin-tab-icon { width: 16px; height: 16px;'), '.admin-tab-icon doit mesurer 16 px');

console.log('✅ v406p : icônes Espace fondateur vérifiées');
