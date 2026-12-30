// Test v406v : Non-régression des boutons du dashboard (tickets tkFold,
// welcome/autoroles hors cfgZone sans pointer-events:none, routeur #dash-palette,
// et robustesse lockdown.js sans permissionOverwrites).
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hoxera-v406v-'));
process.env.BOTDEV_DATA_DIR = DATA_DIR;

const store = require('../server/db');
const botManager = require('../server/discord/botManager');
const lockdown = require('../server/discord/lockdown');

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) { passed += 1; }
  else { failed += 1; console.error('FAIL:', label); }
}

function makeCollection(items) {
  const m = new Map(items.map((x) => [x.id, x]));
  m.find = (fn) => { for (const v of m.values()) if (fn(v)) return v; return undefined; };
  m.filter = (fn) => makeCollection([...m.values()].filter(fn));
  m.map = (fn) => [...m.values()].map(fn);
  m.some = (fn) => [...m.values()].some(fn);
  return m;
}

(async () => {
  const dashSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'dashboard.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');

  // 1. tkFold ne doit plus détacher card (sinon ctp/c2/cdm/croom/ctmenu.querySelector(...) casse)
  const tkFoldMatch = dashSrc.match(/const tkFold = \(host, card, label\) => \{[\s\S]*?return d;\s*\};/);
  check('tkFold présent dans dashboard.js', Boolean(tkFoldMatch));
  if (tkFoldMatch) {
    check('tkFold conserve card dans body (body.appendChild(card))', tkFoldMatch[0].includes('body.appendChild(card)'));
    check('tkFold ne fait plus card.remove()', !tkFoldMatch[0].includes('card.remove()'));
    check('tkFold retire dash-card et card-head', tkFoldMatch[0].includes("card.classList.remove('dash-card'") && tkFoldMatch[0].includes('head.remove()'));
  }

  // 2. welcome / autoroles : aucun pointer-events:none sur cfgZone et actions hors cfgZone
  check('dashboard.js ne bloque plus pointer-events sur cfgZone', !/pointer-events\s*:\s*none|pointerEvents\s*=/.test(dashSrc));
  check('welcome/autoroles place save dans actionsRow hors cfgZone', dashSrc.includes('c.appendChild(cfgZone);\n    const actionsRow = App.el(') && dashSrc.includes('actionsRow.appendChild(save);'));

  // 3. Routeur : pas de double slash et fermeture de #dash-palette / dropdowns
  check('App.router.go normalise les slashs initiaux', appSrc.includes("replace(/^\\/+/, '')"));
  check('App.router.run nettoie #dash-palette et ddCloseAll', appSrc.includes("document.querySelector('#dash-palette')") && appSrc.includes('Dashboard.ddCloseAll'));

  // 4. Lockdown défensif si ch.permissionOverwrites est absent + endpoint /antiraid/test
  const { ChannelType } = require('discord.js');
  const everyone = { id: 'G1', name: '@everyone' };
  const chanSansPerms = {
    id: 'C_NO_PO',
    name: 'general',
    type: ChannelType.GuildText,
    isTextBased: () => true,
    permissionsFor: () => ({ has: () => true }),
  };
  const chanAvecPerms = {
    id: 'C_WITH_PO',
    name: 'annonces',
    type: ChannelType.GuildText,
    isTextBased: () => true,
    permissionsFor: () => ({ has: () => true }),
    permissionOverwrites: {
      edited: 0,
      deleted: 0,
      async edit() { this.edited += 1; },
      async delete() { this.deleted += 1; },
    },
  };
  const fakeGuild = {
    id: 'G1',
    name: 'TestGuild',
    roles: { everyone },
    channels: { cache: makeCollection([chanSansPerms, chanAvecPerms]) },
  };

  const uid = store.users.create('discord:406v@discord.botdev', 'hash', {});
  const botId = store.bots.create({ user_id: uid, name: 'Hoxera406v', token: 'tok', client_id: '111', prefix: '!' });
  store.users.updateDiscord(uid, {
    discord_id: 'D406V',
    discord_username: 'admin',
    discord_avatar: '',
    discord_guilds: JSON.stringify([{ id: 'G1', name: 'TestGuild', icon: '', owner: true, permissions: '8' }]),
  });
  const sid = store.sessions.create(uid);
  botManager.clients.set(botId, {
    bot: store.bots.get(botId),
    client: {
      isReady: () => true,
      user: { id: '111', username: 'Hoxera406v', displayAvatarURL: () => '' },
      guilds: { cache: makeCollection([fakeGuild]), fetch: async () => fakeGuild },
    },
  });

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());
  app.use('/api', require('../server/routes'));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const onRes = await lockdown.on(botId, fakeGuild, 'tester');
    check('lockdown.on sans permissionOverwrites ne plante pas', onRes && onRes.channels === 2 && chanAvecPerms.permissionOverwrites.edited === 1);
    const offRes = await lockdown.off(botId, fakeGuild, 'tester');
    check('lockdown.off sans permissionOverwrites ne plante pas', offRes && offRes.reopened === 1 && chanAvecPerms.permissionOverwrites.deleted === 1);

    const apiRes = await fetch(`http://127.0.0.1:${server.address().port}/api/bots/${botId}/guilds/G1/antiraid/test`, {
      method: 'POST',
      headers: { Cookie: `botdev_session=${sid}` },
    });
    check('POST /antiraid/test retourne HTTP 200', apiRes.status === 200);
  } finally {
    botManager.clients.delete(botId);
    server.close();
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
  }

  console.log(`v406v: ${passed} OK, ${failed} FAIL`);
  if (failed > 0) process.exit(1);
})();
