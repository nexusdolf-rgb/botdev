// Test v406u : Upload fichier (GIF / bannière / URL / bannière par défaut)
// sur Ticket avancé (#tk-adv) + pièce jointe Discord attachment://panel-*.gif
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert');
const express = require('express');
const cookieParser = require('cookie-parser');

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hoxera-v406u-'));
process.env.BOTDEV_DATA_DIR = DATA_DIR;

const store = require('../server/db');

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) { passed += 1; }
  else { failed += 1; console.error('FAIL:', label); }
}

(async () => {
  const app = express();
  app.use(express.json({ limit: '20mb' }));
  app.use(cookieParser());
  app.use('/api', require('../server/routes'));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  try {
    const uid = store.users.create('discord:406u@discord.botdev', 'hash', {});
    const botId = store.bots.create({ user_id: uid, name: 'HoxeraTest', token: 'tok', client_id: '111', prefix: '!' });
    const guildId = '999888777';
    store.users.updateDiscord(uid, {
      discord_id: 'D406U',
      discord_username: 'admin',
      discord_avatar: '',
      discord_guilds: JSON.stringify([{ id: guildId, name: 'Serveur Test', icon: '', owner: true, permissions: '0' }]),
    });
    const cookie = `botdev_session=${store.sessions.create(uid)}`;

    // 1. Upload d'un vrai GIF89a minimal sur la route /uploads
    const gifHeader = Buffer.from('GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;', 'binary');
    const upRes = await fetch(`${base}/bots/${botId}/guilds/${guildId}/uploads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ data: `data:image/gif;base64,${gifHeader.toString('base64')}` }),
    });
    const upJson = await upRes.json();
    check('Upload GIF retourne 200 et URL /api/uploads/*.gif', upRes.status === 200 && /^\/api\/uploads\/.+\.gif$/.test(upJson.url || ''));

    // 2. PUT /advanced-tickets accepte /api/uploads/*.gif
    const putRes = await fetch(`${base}/bots/${botId}/guilds/${guildId}/advanced-tickets`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        name: 'Tickets VIP',
        mode: 'buttons',
        channel: '123456',
        image_url: upJson.url,
        types: [{ id: 't1', label: 'Support', category: '777', emoji: '🎫' }],
      }),
    });
    const putJson = await putRes.json();
    check('PUT advanced-tickets retourne 200', putRes.status === 200);
    check('PUT advanced-tickets conserve le GIF uploadé', putJson.config && putJson.config.image_url === upJson.url);

    // 3. advancedTickets.buildPanelPayload + sendPanel attache le GIF en pièce jointe Discord
    const adv = require('../server/discord/advancedTickets');
    const norm = adv.normalizeConfig(putJson.config);
    check('normalizeConfig conserve /api/uploads/*.gif', norm.image_url === upJson.url);

    const payloadAttached = adv.buildPanelPayload(norm, { attachedImageRef: 'attachment://panel-test.gif' });
    const rawJson = JSON.stringify(payloadAttached.components.map((c) => c.toJSON()));
    check('buildPanelPayload utilise attachment://panel-test.gif dans MediaGallery', rawJson.includes('attachment://panel-test.gif'));

    const payloadFallback = adv.buildPanelPayload(norm);
    const rawFallback = JSON.stringify(payloadFallback.components.map((c) => c.toJSON()));
    check('buildPanelPayload sans attachedImageRef retombe proprement sur DEFAULT_IMAGE', rawFallback.includes('https://hoxera.is-a.dev/icons/support-banner.png'));

    let sentPayload = null;
    const fakeChannel = {
      id: '123456',
      name: 'tickets',
      isTextBased: () => true,
      send: async (p) => { sentPayload = p; return { id: 'msg-999' }; },
      messages: { fetch: async () => null },
    };
    const fakeGuild = {
      id: guildId,
      channels: {
        cache: new Map([['123456', fakeChannel]]),
        fetch: async () => fakeChannel,
      },
    };
    const fakeClient = {
      guilds: {
        cache: new Map([[guildId, fakeGuild]]),
      },
    };
    await adv.sendPanel(botId, guildId, fakeClient);
    check('sendPanel attache le fichier GIF dans files[]', sentPayload && Array.isArray(sentPayload.files) && sentPayload.files.length === 1 && /\.gif$/.test(sentPayload.files[0].name));
    const sentStr = JSON.stringify(sentPayload.components.map((c) => c.toJSON()));
    check('sendPanel référence attachment://panel-*.gif dans le panneau Discord', sentPayload && sentStr.includes(`attachment://${sentPayload.files[0].name}`));

    // 4. Vérification statique de public/js/dashboard.js
    const dashSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'dashboard.js'), 'utf8');
    check('dashboard.js contient #adv-upload-btn et #adv-image-file', dashSrc.includes('id="adv-upload-btn"') && dashSrc.includes('id="adv-image-file"'));
    check('dashboard.js contient #adv-reset-btn (Par défaut)', dashSrc.includes('id="adv-reset-btn"'));
    check('advRenderPreview accepte /api/uploads/...', dashSrc.includes('advIsDefaultImage') && dashSrc.includes('/^\\/api\\/uploads\\/[a-zA-Z0-9._-]+\\.(?:png|jpe?g|gif|webp)$/i.test(imageUrl)'));

    assert.strictEqual(failed, 0, `${failed} assertion(s) en échec`);
    console.log(`v406u-advanced-ticket-upload-test : ${passed} ✅ / ${failed} ❌`);
  } finally {
    server.close();
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  }
})();
