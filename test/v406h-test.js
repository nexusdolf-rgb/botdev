// ============================================================
// v406h — La commande /meme n'envoie plus n'importe quoi.
//
// Constat du 26 novembre : /meme renvoyait des images pornographiques, des
// « baizer », des mèmes anglais illisibles et du contenu politique. Trois
// causes dans l'ancien code :
//   1. repli sur meme-api.com SANS sous-reddit → posts anglais (r/me_irl,
//      r/dankmemes, r/memes) ;
//   2. r/FrenchMemes, très politique (Marine Le Pen, ministres…) ;
//   3. un seul post tiré par appel, aucun filtre de mots, aucun dédoublonnage
//      → le même post revenait en rafale.
//
// Ce test vérifie le moteur tel qu'il est écrit dans server/discord/premade.js
// (analyse statique) PUIS le fait tourner pour de vrai, avec un faux réseau.
// ============================================================
const fs = require('fs');
const path = require('path');

let ok = 0;
const echecs = [];
const check = (nom, cond, detail) => {
  if (cond) { ok++; console.log('  ✅ ' + nom); }
  else { echecs.push(nom); console.log('  ❌ ' + nom + (detail !== undefined ? ' → ' + detail : '')); }
};

const racine = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(racine, 'server/discord/premade.js'), 'utf8');
const bloc = source.slice(source.indexOf('🎭 Mèmes aléatoires'), source.indexOf('async function execute('));

console.log('\n— 1. Plus aucun repli vers les sous-reddits anglais —');
check('le repli « source générale » a disparu', !/attempts\.push\(''\)/.test(bloc));
check('aucun appel à l’API sans sous-reddit', !/\$\{MEME_API\}`/.test(bloc));
check('les sources sont une liste blanche', /const MEME_SOURCES = \['memesfr', 'rance'\]/.test(bloc));

console.log('\n— 2. r/FrenchMemes est écarté (politique) —');
check('frenchmemes n’est plus une source', !/MEME_SOURCES[^;]*frenchmemes/i.test(bloc));

console.log('\n— 3. Filtres de contenu présents —');
check('filtre NSFW / spoiler / over_18', /nsfw === true/.test(bloc) && /spoiler === true/.test(bloc) && /over_18 === true/.test(bloc));
check('filtre de mots interdits', /MEME_MOTS_INTERDITS/.test(bloc));
check('filtre politique', /MEME_MOTS_POLITIQUES/.test(bloc));
check('filtre d’anglais', /memeSembleAnglais/.test(bloc));
check('images uniquement (jpg/png/gif/webp)', bloc.includes('jpe?g|png|gif|webp'));
check('le filtre s’applique au titre ET à l’URL', /memeTitrePropre\(m\.title\) !== null && memeLienPropre\(m\.url\) !== null/.test(bloc));

console.log('\n— 4. Dédoublonnage et cache —');
check('mémoire des mèmes déjà envoyés', /memeDejaServis/.test(bloc) && /MEME_MEMORY = 300/.test(bloc));
check('dédoublonnage par postLink', /postLink/.test(bloc));
check('jamais deux fois le même d’affilée', /memeDernier/.test(bloc));
check('cache avec durée de vie', /MEME_CACHE_TTL_MS/.test(bloc) && /memeDepuisCache/.test(bloc));
check('secours sur cache périmé si l’API tombe', /MEME_STALE_MAX_MS/.test(bloc) && /perimeOk/.test(bloc));
check('une requête ramène 50 posts (vrai brassage)', /MEME_LIST_SIZE = 50/.test(bloc));

console.log('\n— 5. La commande affiche un message poli si rien ne sort —');
const caseMeme = source.slice(source.indexOf("case 'meme': {"), source.indexOf("case 'coinflip':"));
check('un mème nul ne casse plus la commande', /if \(!data\)/.test(caseMeme));
check('message d’attente clair', /Aucun mème disponible/.test(caseMeme));
check('l’embed porte un titre, une image et la source', /\.setTitle\(/.test(caseMeme) && /\.setImage\(/.test(caseMeme) && /\.setFooter\(/.test(caseMeme));

console.log('\n— 6. Le moteur tourne pour de vrai (réseau simulé) —');
// On charge le vrai fichier dans un bac à sable : require('../http') est simulé.
const Module = require('module');
const vraiResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...reste) {
  if (request === '../http') return path.join(__dirname, '_faux-http.js');
  return vraiResolve.call(this, request, ...reste);
};
// Faux serveur : renvoie des posts piégés (porno, politique, anglais, vidéo).
const pieges = [
  { title: 'Porno amateur', url: 'https://i.redd.it/a.jpg', nsfw: false, postLink: 'https://redd.it/1' },
  { title: 'Elle a baizé son ex', url: 'https://i.redd.it/b.jpg', nsfw: false, postLink: 'https://redd.it/2' },
  { title: 'Marine Le Pen nazie', url: 'https://i.redd.it/c.jpg', nsfw: false, postLink: 'https://redd.it/3' },
  { title: 'Nouveau gouvernement : ce qu’il faut retenir', url: 'https://i.redd.it/d.jpg', nsfw: false, postLink: 'https://redd.it/4' },
  { title: 'This is my childhood trauma', url: 'https://i.redd.it/e.jpg', nsfw: false, postLink: 'https://redd.it/5' },
  { title: 'Photo floue', url: 'https://i.redd.it/f.jpg', nsfw: true, postLink: 'https://redd.it/6' },
  { title: 'Vidéo drôle', url: 'https://v.redd.it/x/y.m3u8', nsfw: false, postLink: 'https://redd.it/7' },
  { title: 'Il est rentré', url: 'https://i.redd.it/propre1.jpg', nsfw: false, postLink: 'https://redd.it/p1' },
  { title: 'Imaginer « eau »', url: 'https://i.redd.it/propre2.jpg', nsfw: false, postLink: 'https://redd.it/p2' },
  { title: 'Atchoum', url: 'https://i.redd.it/propre3.png', nsfw: false, postLink: 'https://redd.it/p3' },
];
fs.writeFileSync(path.join(__dirname, '_faux-http.js'), `
module.exports = {
  fetchJson: async () => ({
    response: { ok: true, status: 200 },
    json: { memes: ${JSON.stringify(pieges)} },
  }),
  readLimitedBody: async () => Buffer.from(''),
};
`);
delete require.cache[require.resolve(path.join(racine, 'server/discord/premade.js'))];
let premade = null;
try {
  premade = require(path.join(racine, 'server/discord/premade.js'));
} catch (e) {
  check('le module premade se charge', false, (e && e.message) || e);
}
check('le module premade se charge', !!premade);

(async () => {
  if (premade && premade.__testMeme) {
    const { fetchRandomMeme, _reinitMeme } = premade.__testMeme;
    _reinitMeme();
    const vus = new Set();
    const titres = [];
    let fautifs = 0;
    let repete = 0;
    let precedent = null;
    for (let i = 0; i < 40; i++) {
      const m = await fetchRandomMeme();
      if (!m) { fautifs++; continue; }
      if (m.postLink === precedent) repete++;
      precedent = m.postLink;
      vus.add(m.postLink);
      titres.push(m.title);
    }
    check('40 tirages : toujours un mème valide, aucun échec', fautifs === 0, fautifs + ' échec(s)');
    check('aucun mème piégé ne sort', titres.every((t) => /Il est rentré|Imaginer|Atchoum/.test(t)));
    check('jamais le même mème deux fois de suite', repete === 0, repete + ' répétition(s) consécutive(s)');
    check('les 3 mèmes propres disponibles sortent tous', vus.size === 3, vus.size + ' distincts');

    // API en panne : le cache doit servir un mème valide
    _reinitMeme();
    await fetchRandomMeme();
    const fauxHttp = require(path.join(__dirname, '_faux-http.js'));
    fauxHttp.fetchJson = async () => { throw new Error('réseau coupé'); };
    const secours = await fetchRandomMeme();
    check('API coupée : le cache sert un mème valide', !!secours && /Il est rentré|Imaginer|Atchoum/.test(secours.title));
  } else {
    check('le moteur est exposé aux tests', false, 'premade.__testMeme absent');
  }

  fs.unlinkSync(path.join(__dirname, '_faux-http.js'));

  console.log(`\n${ok} vérifications réussies, ${echecs.length} échec(s)`);
  if (echecs.length) { console.log('Échecs : ' + echecs.join(' | ')); process.exit(1); }
})();
