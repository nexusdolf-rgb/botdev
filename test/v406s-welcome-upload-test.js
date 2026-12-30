// v406s — Upload fichier + deux systèmes autonomes (Message de bienvenue & Message de départ)
// + fond personnalisé sur la carte de bienvenue derrière la photo de profil
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hoxera-v406s-'));
process.env.BOTDEV_DATA_DIR = tempDir;

const sharp = require('sharp');
const store = require('../server/db');
const uploads = require('../server/uploads');
const community = require('../server/discord/community');
const events = require('../server/discord/events');
const imgproxy = require('../server/imgproxy');

(async () => {
  try {
    // 1. Deux uploads distincts (bienvenue + départ) + lecture locale sûre + anti-traversal
    const joinBgBuf = await sharp({
      create: { width: 400, height: 140, channels: 3, background: { r: 225, g: 95, b: 65 } },
    }).png().toBuffer();
    const leaveBgBuf = await sharp({
      create: { width: 400, height: 140, channels: 3, background: { r: 65, g: 125, b: 225 } },
    }).png().toBuffer();

    const savedJoin = await uploads.save(1, '987654321012345678', `data:image/png;base64,${joinBgBuf.toString('base64')}`);
    const savedLeave = await uploads.save(1, '987654321012345678', `data:image/png;base64,${leaveBgBuf.toString('base64')}`);
    assert(savedJoin.url.startsWith('/api/uploads/1-987654321012345678-'), 'URL upload bienvenue attendue');
    assert(savedLeave.url.startsWith('/api/uploads/1-987654321012345678-'), 'URL upload départ attendue');

    const loaded = await uploads.readBuffer(savedJoin.url);
    assert(loaded && loaded.buffer.equals(joinBgBuf), 'lecture locale fidèle');
    assert.strictEqual(await uploads.readBuffer('/api/uploads/../../etc/passwd'), null, 'traversal bloqué');

    // 2. SSRF : URL locales/privées bloquées dans resolveExternalImage
    assert.strictEqual(await uploads.resolveExternalImage('http://127.0.0.1/test.png'), null);
    assert.strictEqual(await uploads.resolveExternalImage('https://169.254.169.254/latest.png'), null);
    assert.strictEqual(await uploads.resolveExternalImage('https://localhost/test.png'), null);

    // 3. Carte de bienvenue avec image d'arrière-plan derrière l'avatar
    const avatarBuf = await sharp({
      create: { width: 128, height: 128, channels: 3, background: { r: 88, g: 101, b: 242 } },
    }).png().toBuffer();
    const origFetch = imgproxy.fetchDiscordImage;
    imgproxy.fetchDiscordImage = async () => ({ buffer: avatarBuf, type: 'image/png' });

    let sent = [];
    const botRow = store.bots.create({ user_id: 1, name: 'Hoxera', token: 'x', client_id: 'c', prefix: '!' });
    const botId = String(botRow.id || botRow);
    const guildId = 'G406S';

    const fakeMember = {
      id: '42',
      joinedTimestamp: Date.now() - 3600000,
      user: {
        tag: 'Alex#0001',
        globalName: 'Alex',
        username: 'alex',
        createdTimestamp: Date.now() - 86400000 * 30,
        displayAvatarURL: () => 'https://cdn.discordapp.com/avatars/42/demo.png',
      },
      guild: {
        id: guildId,
        name: 'Hoxera Guild',
        memberCount: 77,
        channels: {
          cache: {
            get: () => undefined,
            find: () => ({
              id: 'CH1',
              name: 'welcome',
              isTextBased: () => true,
              send: async (p) => { sent.push(p); return { id: 'MSG1' }; },
            }),
          },
        },
        roles: { cache: { find: () => null } },
      },
      roles: { cache: [] },
    };

    const defaultCard = await community.welcomeCard(fakeMember);
    const customCard = await community.welcomeCard(fakeMember, {
      backgroundUrl: savedJoin.url,
      accentColor: '#57F287',
    });
    const meta = await sharp(customCard).metadata();
    assert.strictEqual(meta.width, 880);
    assert.strictEqual(meta.height, 280);
    assert(!customCard.equals(defaultCard), 'la carte personnalisée doit différer de la carte par défaut');

    const rightCorner = await sharp(customCard).extract({ left: 780, top: 40, width: 40, height: 40 }).stats();
    assert(rightCorner.channels[0].mean > rightCorner.channels[2].mean + 20, 'la couleur du fond importé doit transparaître derrière le voile');

    // 4. Exécution RÉELLE et autonome des deux systèmes :
    // (a) Message de bienvenue avec carte + fond personnalisé
    store.events.set(botId, guildId, 'member_join', true, {
      channel: '#welcome', message: 'Bienvenue !', card: true, plain: false, color: '#57F287', image: savedJoin.url,
    });
    // (b) Message de départ avec sa propre image uploadée
    store.events.set(botId, guildId, 'member_leave', true, {
      channel: '#welcome', message: 'Au revoir !', plain: false, color: '#ED4245', image: savedLeave.url,
    });

    sent = [];
    await events.runJoinEvent(botId, fakeMember, { test: true });
    assert.strictEqual(sent.length, 1, 'runJoinEvent doit envoyer 1 message');
    assert(sent[0].files && sent[0].files[0] && sent[0].files[0].name === 'bienvenue.png', 'carte bienvenue.png jointe');
    assert(sent[0].files[0].attachment.length > 5000, 'carte générée non vide');

    // (c) Message de bienvenue SANS carte mais avec image uploadée → pièce jointe dans MediaGallery
    store.events.set(botId, guildId, 'member_join', true, {
      channel: '#welcome', message: 'Bienvenue !', card: false, plain: false, color: '#57F287', image: savedJoin.url,
    });
    sent = [];
    await events.runJoinEvent(botId, fakeMember, { test: true });
    assert.strictEqual(sent.length, 1, 'runJoinEvent sans carte doit envoyer 1 message');
    assert(sent[0].files && sent[0].files[0] && sent[0].files[0].attachment.equals(joinBgBuf), 'image bienvenue uploadée jointe directement');

    // (d) Message de départ autonome avec sa propre image uploadée
    sent = [];
    await events.runLeaveEvent(botId, fakeMember, { test: true });
    assert.strictEqual(sent.length, 1, 'runLeaveEvent doit envoyer 1 message');
    assert(sent[0].files && sent[0].files[0] && sent[0].files[0].name.startsWith('depart-'), 'image départ jointe en attachment');
    assert(sent[0].files[0].attachment.equals(leaveBgBuf), 'image départ distincte de l’image bienvenue');
    assert(JSON.stringify(sent[0]).includes('attachment://depart-'), 'MediaGallery départ référence attachment://depart-…');

    imgproxy.fetchDiscordImage = origFetch;

    // 5. Dashboard front : bouton Upload fichier + aperçu dynamique
    const dashJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'dashboard.js'), 'utf8');
    const dashCss = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'dashboard.css'), 'utf8');
    assert(dashJs.includes('dash-welcome-img-field') && dashJs.includes('Upload fichier'), 'bouton Upload fichier manquant');
    assert(dashJs.includes('dc-welcome-card-pv'), 'aperçu dynamique de la carte avec fond manquant');
    assert(dashCss.includes('.dash-welcome-dropzone'), 'CSS zone upload fichier manquant');
    assert(typeof events.EVENT_DEFS.member_join === 'object' && typeof events.EVENT_DEFS.member_leave === 'object', 'EVENT_DEFS intact');

    console.log('✅ v406s : Upload fichier, systèmes autonomes Bienvenue & Départ et fond de carte vérifiés');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
})();
