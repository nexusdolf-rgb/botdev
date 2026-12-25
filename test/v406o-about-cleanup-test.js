// v406o — Refonte humaine de #hp-about (zéro vide mort, 4 points concrets, frise 01-02-03 unifiée).
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const pubJs = read('public/js/public.js');
const styleCss = read('public/css/style.css');

assert(!pubJs.includes('Le bot et le tableau de bord sont le même service'), 'ancien titre robotique encore présent');
assert(!pubJs.includes('sans étape intermédiaire'), 'ancienne formule robotique encore présente');
assert(pubJs.includes('Tout se règle en ligne'), 'nouveau titre humain manquant');
assert(pubJs.includes('hp-about-tags') && pubJs.includes('Tickets & MP'), 'repères rapides .hp-about-tags manquants');
assert(pubJs.includes('Application directe') && pubJs.includes('Accès limités') && pubJs.includes('Pensé pour mobile') && pubJs.includes('Aperçu avant envoi'), 'les 4 points concrets sont requis');
assert(pubJs.includes('hp-step-head') && pubJs.includes('>01</span>') && pubJs.includes('>02</span>') && pubJs.includes('>03</span>'), 'frise 01-02-03 unifiée manquante');
assert(styleCss.includes('v406o') && styleCss.includes('#public-landing .hp-about-card::before {\n  content: none;\n  display: none;\n}'), 'règle CSS v406o supprimant le trait flottant manquante');

console.log('✅ v406o : section #hp-about structurée et vérifiée');
