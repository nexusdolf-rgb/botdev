// ============================================================
// Hoxera — 🎨 Système de tickets personnalisés (v3.16)
// Système INDÉPENDANT de l'ancien module tickets :
// - panneau en boutons simples OU menu déroulant ;
// - affichage vertical professionnel façon panneau Discord ;
// - plusieurs types ;
// - couleur par type dans l'embed du ticket ;
// - panneau précédent de CE système remplacé, jamais l'ancien ;
// - ouverture réutilisant la sécurité/transcription des tickets existants.
// ============================================================
const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
  StringSelectMenuBuilder, StringSelectMenuOptionBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle,
  ContainerBuilder, TextDisplayBuilder, SectionBuilder,
  SeparatorBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder,
  MessageFlags,
} = require('discord.js');
const store = require('../db');
const ui = require('./ui');

const DEFAULT_COLOR = '#e07a5f';
const DEFAULT_IMAGE = 'https://hoxera.is-a.dev/icons/support-banner.png';
const BUTTON_STYLES = {
  '1': ButtonStyle.Primary,
  '2': ButtonStyle.Secondary,
  '3': ButtonStyle.Success,
  '4': ButtonStyle.Danger,
};
const COLOR_SYMBOLS = { '1': '🔵', '2': '⚪', '3': '🟢', '4': '🔴' };

function validColor(value) {
  return /^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? String(value) : DEFAULT_COLOR;
}

function colorInt(value) {
  return parseInt(validColor(value).slice(1), 16);
}

function safeId(value, fallback) {
  const id = String(value || '').replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
  return id || fallback;
}

function safeImage(value) {
  const image = String(value || '').trim().slice(0, 500);
  if (/^https:\/\//i.test(image)) return image;
  if (/^\/api\/uploads\/[a-zA-Z0-9._-]+\.(?:png|jpe?g|gif|webp)$/i.test(image)) return image;
  return '';
}

function normalizeType(raw = {}, index = 0) {
  const roles = Array.isArray(raw.staff_roles)
    ? raw.staff_roles.map((r) => String(r).trim()).filter(Boolean).slice(0, 10)
    : (raw.staff_role ? [String(raw.staff_role).trim()] : []);
  return {
    id: safeId(raw.id, `t${index + 1}`),
    label: String(raw.label || '').trim().slice(0, 80),
    button_label: String(raw.button_label || '').trim().slice(0, 80),
    emoji: String(raw.emoji || '').trim().slice(0, 100),
    description: String(raw.description || '').trim().slice(0, 100),
    questions: store.cleanTicketQuestions(raw.questions),
    category: String(raw.category || '').trim().slice(0, 100),
    color: validColor(raw.color),
    button_style: ['1', '2', '3', '4'].includes(String(raw.button_style)) ? String(raw.button_style) : '1',
    staff_roles: roles,
  };
}

function normalizeConfig(row = {}) {
  let types = row.types;
  if (typeof types === 'string') {
    try { types = JSON.parse(types || '[]'); } catch { types = []; }
  }
  return {
    ...row,
    mode: row.mode === 'menu' ? 'menu' : 'buttons',
    name: String(row.name || 'Créer un ticket').slice(0, 80),
    channel: String(row.channel || '').slice(0, 100),
    message: String(row.message || '').slice(0, 1900),
    // ✏️ v296 — placeholder du menu et pied du panneau (vide = textes par défaut)
    menu_placeholder: String(row.menu_placeholder || '').slice(0, 100),
    footer_text: String(row.footer_text || '').slice(0, 200),
    image_url: safeImage(row.image_url || DEFAULT_IMAGE),
    require_reason: (row.require_reason === 0 || row.require_reason === false) ? 0 : 1,
    types: (Array.isArray(types) ? types : []).map((t, i) => normalizeType(t, i)).filter((t) => t.label).slice(0, 25),
  };
}

function getConfig(botId, guildId) {
  const row = store.advancedTickets.get(botId, guildId);
  return row ? normalizeConfig(row) : null;
}

function typeById(config, typeId) {
  return config && config.types ? config.types.find((t) => t.id === String(typeId)) : null;
}

function descriptionFor(type) {
  return type.description || `Ouvrir un ticket « ${type.label} » en privé.`;
}

function buttonLabelFor(type) {
  return type.button_label || `Envoyer un ticket ${type.label.toLowerCase()}`;
}

function buildPanelPayload(config, opts = {}) {
  const cfg = normalizeConfig(config);
  if (!cfg.id) throw new Error('Le panneau personnalisé n\'est pas encore enregistré.');
  if (!cfg.types.length) throw new Error('Ajoutez au moins un type de ticket personnalisé.');

  const attachedRef = String((opts && opts.attachedImageRef) || '').trim();
  const resolvedImageUrl = attachedRef
    || (/^https:\/\//i.test(cfg.image_url) ? cfg.image_url : (cfg.image_url ? DEFAULT_IMAGE : ''));

  // Bouton placé sous chaque type (ActionRow) pour éviter toute troncature
  // sur mobile, et sans pastille couleur forcée ni bordure verticale colorée.
  // v308/v309 — AUCUNE ligne verticale colorée sur les panneaux du système de
  // tickets : le conteneur garde sa bordure neutre. Les boutons gardent leur style.
  const container = new ContainerBuilder();
  if (resolvedImageUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(resolvedImageUrl))
    );
  }
  container
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${cfg.name}`));
  // Contenu libre du serveur : chaque paragraphe devient un bloc texte séparé
  // par un séparateur natif PLEINE LARGEUR (v220) — pas un trait de texte qui
  // ne va pas jusqu'au bord du panneau.
  // cfg.message est déjà borné à 1900 caractères (normalizeConfig).
  const introParts = ui.paragraphs(cfg.message || 'Choisissez le type de ticket qui correspond à votre demande :');
  const footerAdded = Boolean(String(cfg.footer_text || '').trim());
  const baseFixed = 1 + (resolvedImageUrl ? 2 : 0) + 1 + (footerAdded ? 2 : 0);
  const minButtonsNeeded = cfg.mode === 'buttons'
    ? (1 + Math.ceil(cfg.types.length / 5) + cfg.types.length)
    : 3;
  const splitIntro = (baseFixed + introParts.length * 2 + minButtonsNeeded) <= 40;
  if (splitIntro) {
    introParts.forEach((part, index, all) => {
      container.addTextDisplayComponents(new TextDisplayBuilder().setContent(part));
      if (index < all.length - 1) container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
    });
  } else {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(introParts.join('\n\n').slice(0, 1900)));
  }
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

  const usedComponents = baseFixed + (splitIntro ? introParts.length * 2 : 2);
  const budget = Math.max(0, 40 - usedComponents);

  if (cfg.mode === 'menu') {
    // En mode menu, les descriptions restent visibles dans le panneau et le
    // sélecteur unique se trouve à la fin du conteneur. Chaque type est un
    // bloc affiché l'un sous l'autre, séparé par le séparateur natif PLEINE
    // LARGEUR (v220) — sans pastille forcée devant la description.
    const typeDisplay = (type) => {
      const qCount = type.questions ? type.questions.length : 0;
      const qHint = qCount ? ` · ❓ ${qCount} ${qCount > 1 ? 'questions' : 'question'}` : '';
      return `${type.emoji || '🎫'} **${type.label}**\n${descriptionFor(type)}${qHint}`;
    };
    const count = cfg.types.length;
    if ((count * 2 + 1) <= budget) {
      cfg.types.forEach((type, index) => {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(typeDisplay(type)));
        if (index < count - 1) {
          container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
        }
      });
    } else if ((count + 2) <= budget) {
      cfg.types.forEach((type) => {
        container.addTextDisplayComponents(new TextDisplayBuilder().setContent(typeDisplay(type)));
      });
    } else {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(cfg.types.map(typeDisplay).join('\n\n').slice(0, 3900))
      );
    }
    const select = new StringSelectMenuBuilder()
      .setCustomId(`hx2-menu:${cfg.bot_id}:${cfg.id}`)
      .setPlaceholder((String(cfg.menu_placeholder || '').trim() || '🗂️ Choisissez un type de ticket…').slice(0, 100))
      .setMinValues(1)
      .setMaxValues(1);
    for (const type of cfg.types) {
      const option = new StringSelectMenuOptionBuilder()
        .setLabel(`${type.label}`.slice(0, 100))
        .setDescription(descriptionFor(type).slice(0, 100))
        .setValue(type.id);
      const panels = require('./panels');
      const emoji = panels.safeEmoji(type.emoji);
      if (emoji) option.setEmoji(emoji);
      select.addOptions(option);
    }
    container.addActionRowComponents(new ActionRowBuilder().addComponents(select));
  } else {
    // Mode boutons : chaque type a son texte puis son bouton EN DESSOUS dans
    // une ActionRow dédiée — le libellé complet reste lisible sur mobile
    // sans troncature, fidèlement à l'aperçu du dashboard.
    const panels = require('./panels');
    const makeButton = (type) => {
      const button = new ButtonBuilder()
        .setCustomId(`hx2-btn:${cfg.bot_id}:${cfg.id}:${type.id}`)
        .setLabel(buttonLabelFor(type).slice(0, 80))
        .setStyle(BUTTON_STYLES[type.button_style] || ButtonStyle.Primary);
      const emoji = panels.safeEmoji(type.emoji);
      if (emoji) button.setEmoji(emoji);
      return button;
    };
    const typeText = (type) => {
      const qCount = type.questions ? type.questions.length : 0;
      const questionHint = qCount ? ` · ❓ ${qCount} ${qCount > 1 ? 'questions' : 'question'}` : '';
      return `### ${type.emoji || '🎫'} ${type.label}\n${descriptionFor(type)}${questionHint}`;
    };
    const count = cfg.types.length;
    const chunkRows = Math.ceil(count / 5);

    if ((count * 4 - 1) <= budget) {
      cfg.types.forEach((type, index) => {
        container
          .addTextDisplayComponents(new TextDisplayBuilder().setContent(typeText(type)))
          .addActionRowComponents(new ActionRowBuilder().addComponents(makeButton(type)));
        if (index < count - 1) {
          container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
        }
      });
    } else if ((count * 3) <= budget) {
      cfg.types.forEach((type) => {
        container
          .addTextDisplayComponents(new TextDisplayBuilder().setContent(typeText(type)))
          .addActionRowComponents(new ActionRowBuilder().addComponents(makeButton(type)));
      });
    } else if ((chunkRows * 2 + count) <= budget) {
      for (let i = 0; i < count; i += 5) {
        const chunk = cfg.types.slice(i, i + 5);
        container.addTextDisplayComponents(
          new TextDisplayBuilder().setContent(chunk.map(typeText).join('\n\n').slice(0, 3900))
        );
        container.addActionRowComponents(
          new ActionRowBuilder().addComponents(...chunk.map(makeButton))
        );
      }
    } else {
      // Grand nombre de types + longs paragraphes : un bloc récapitulatif puis
      // les boutons regroupés par 5 pour respecter strictement la limite de 40.
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(cfg.types.map(typeText).join('\n\n').slice(0, 3900))
      );
      for (let i = 0; i < count; i += 5) {
        const chunk = cfg.types.slice(i, i + 5);
        container.addActionRowComponents(
          new ActionRowBuilder().addComponents(...chunk.map(makeButton))
        );
      }
    }
  }
  // v312 — plus de signature par défaut. Un pied n'est ajouté que si
  // l'admin a saisi un texte personnalisé (footer_text).
  const customFooter = String(cfg.footer_text || '').trim();
  if (customFooter) {
    container
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${customFooter}`));
  }
  return { flags: MessageFlags.IsComponentsV2, components: [container] };
}

async function deletePreviousPanel(guild, config) {
  if (!guild || !config || !config.panel_message_id || !config.panel_channel) return;
  const channel = guild.channels.cache.get(String(config.panel_channel));
  if (!channel || !channel.messages || typeof channel.messages.fetch !== 'function') return;
  const message = await channel.messages.fetch(String(config.panel_message_id)).catch(() => null);
  if (message && typeof message.delete === 'function') await message.delete().catch(() => {});
}

async function sendPanel(botId, guildId, client) {
  const stored = getConfig(botId, guildId);
  if (!stored) throw new Error('Configurez d\'abord le nouveau système de tickets personnalisés.');
  if (!stored.channel) throw new Error('Choisissez le salon du nouveau panneau.');
  if (!stored.types.length) throw new Error('Ajoutez au moins un type de ticket personnalisé.');
  const guild = client && client.guilds && client.guilds.cache.get(String(guildId));
  if (!guild) throw new Error('Le bot n\'est pas présent sur ce serveur.');
  const panels = require('./panels');
  const channel = panels.findChannelInGuild(guild, stored.channel);
  if (!channel || typeof channel.send !== 'function') throw new Error('Salon du nouveau panneau introuvable ou non envoyable.');

  let files = [];
  let attachedImageRef = '';
  if (stored.image_url && stored.image_url.startsWith('/api/uploads/')) {
    try {
      const got = await require('../uploads').readBuffer(stored.image_url);
      if (got && got.buffer && got.buffer.length) {
        const attachName = `panel-${got.file}`;
        files = [{ attachment: got.buffer, name: attachName }];
        attachedImageRef = `attachment://${attachName}`;
      }
    } catch {}
  }

  const payload = buildPanelPayload(stored, { attachedImageRef });
  // Envoie d'abord le nouveau panneau : si Discord refuse, l'ancien reste
  // intact. On ne supprime que le précédent panneau de ce système.
  const sent = await channel.send({
    ...payload,
    ...(files.length ? { files } : {}),
  });
  await deletePreviousPanel(guild, stored);
  store.advancedTickets.setPanelMessage(botId, guildId, sent.id, channel.id);
  return sent;
}

function advancedConfigForOpen(config, type, interaction = null) {
  return {
    // Ces propriétés sont lues par panels.openTicket ; aucune écriture dans
    // la table historique `tickets` n'est faite.
    category: type.category || '',
    support_role: '',
    menu_category: '',
    require_reason: config.require_reason,
    types: [],
    advanced_panel_id: config.id,
    advanced_type_id: type.id,
    // Le salon réellement cliqué est transmis explicitement : le placement
    // ne dépend plus d'une déduction fragile lors de l'ouverture.
    // Dès qu'une catégorie est choisie, le nouveau système l'exige : aucune
    // création ni repli silencieux vers la catégorie du panneau.
    category_required: true,
    panel_channel_id: interaction && interaction.channel ? interaction.channel.id : (config.panel_channel || ''),
  };
}

// Discord limite une modale à cinq champs. Comme dans l'ancien système,
// les questions du type et la raison générale sont donc réunies dans une
// seule fenêtre lorsque cela tient (maximum quatre questions + la raison).
const ADVANCED_MODAL_TTL = 10 * 60000;
const pendingReasons = new Map();
const pendingQuestionnaires = new Map();
const pendingCombined = new Map();

function pendingKey(botId, guildId, userId) {
  return `${botId}:${guildId}:${userId}`;
}

function questionLabel(q) {
  if (typeof q === 'string') return String(q).slice(0, 45);
  return String((q && (q.text || q.q || '')) || '').slice(0, 45);
}
function questionMax(q) {
  const n = parseInt(q && typeof q === 'object' ? q.max : 500, 10);
  if (!Number.isFinite(n)) return 500;
  return Math.min(4000, Math.max(1, n));
}
function questionsFor(type) {
  return store.cleanTicketQuestions(type && type.questions);
}

function wantsReason(config) {
  return !(config.require_reason === 0 || config.require_reason === false);
}

function fieldValue(interaction, customId) {
  try {
    return interaction.fields && typeof interaction.fields.getTextInputValue === 'function'
      ? String(interaction.fields.getTextInputValue(customId) || '').trim()
      : '';
  } catch {
    return '';
  }
}

function expiredReply(interaction) {
  return interaction.reply({ content: '⏰ Votre demande a expiré, réessayez depuis le panneau.', ephemeral: true }).catch(() => {});
}

function reasonModal(botId, panelId, type) {
  return new ModalBuilder()
    .setCustomId(`hx2-reason:${botId}:${panelId}:${type.id}`)
    .setTitle(`📝 ${type.label}`.slice(0, 45))
    .addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('reason')
        .setLabel('Pourquoi ouvrez-vous ce ticket ?')
        .setPlaceholder('Expliquez brièvement votre demande…')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(1000),
    ));
}

function questionnaireModal(botId, panelId, type, questions) {
  const modal = new ModalBuilder()
    .setCustomId(`hx2-tquest:${botId}:${panelId}:${type.id}`)
    .setTitle(`📝 ${type.label} — questionnaire`.slice(0, 45));
  questions.forEach((question, index) => {
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(`q${index}`)
        .setLabel(questionLabel(question))
        .setPlaceholder('Écrivez votre réponse…')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(questionMax(question)),
    ));
  });
  return modal;
}

function combinedModal(botId, panelId, type, questions) {
  const modal = new ModalBuilder()
    .setCustomId(`hx2-tcomb:${botId}:${panelId}:${type.id}`)
    .setTitle(`📝 ${type.label} — ouverture`.slice(0, 45));
  questions.forEach((question, index) => {
    modal.addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(`q${index}`)
        .setLabel(questionLabel(question))
        .setPlaceholder('Écrivez votre réponse…')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(questionMax(question)),
    ));
  });
  modal.addComponents(new ActionRowBuilder().addComponents(
    new TextInputBuilder()
      .setCustomId('reason')
      .setLabel('📝 Pourquoi ouvrez-vous ce ticket ?')
      .setPlaceholder('Expliquez brièvement votre demande…')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(true)
      .setMaxLength(1000),
  ));
  return modal;
}

async function openForType(botId, interaction, config, type, reason = '', answers = []) {
  const panels = require('./panels');
  try {
    if (!interaction.deferred && !interaction.replied && typeof interaction.deferReply === 'function') {
      await interaction.deferReply({ ephemeral: true });
    }
  } catch {}
  await panels.openTicket(botId, interaction, type, reason, answers, advancedConfigForOpen(config, type, interaction));
}

async function startTypeInteraction(botId, interaction, panelId, typeId) {
  const guild = interaction.guild;
  const config = guild ? getConfig(botId, guild.id) : null;
  if (!config || Number(config.id) !== Number(panelId)) {
    await interaction.reply({ content: '⚠️ Ce panneau de tickets n\'est plus à jour. Demandez au staff de le renvoyer.', ephemeral: true }).catch(() => {});
    return;
  }
  const type = typeById(config, typeId);
  if (!type) {
    await interaction.reply({ content: '⚠️ Ce type de ticket n\'existe plus. Le panneau doit être renvoyé.', ephemeral: true }).catch(() => {});
    return;
  }

  const questions = questionsFor(type);
  const key = pendingKey(botId, guild.id, interaction.user.id);
  const reason = wantsReason(config);
  // Une modale unique : questions du type + raison générale, comme dans
  // l'ancien système. C'est important : Discord interdit modale → modale.
  if (questions.length && reason && questions.length < 5) {
    pendingCombined.set(key, { botId, guildId: guild.id, panelId, type, questions, ts: Date.now() });
    return interaction.showModal(combinedModal(botId, panelId, type, questions));
  }
  if (questions.length) {
    // Cinq questions remplissent déjà la limite Discord : la raison générale
    // n'est pas ajoutée dans ce cas, exactement comme l'ancien système.
    pendingQuestionnaires.set(key, { botId, guildId: guild.id, panelId, type, questions, ts: Date.now() });
    return interaction.showModal(questionnaireModal(botId, panelId, type, questions));
  }
  if (reason) {
    pendingReasons.set(key, { botId, guildId: guild.id, panelId, type, ts: Date.now() });
    return interaction.showModal(reasonModal(botId, panelId, type));
  }
  return openForType(botId, interaction, config, type);
}

function currentAdvancedType(botId, interaction, panelId, typeId) {
  const guild = interaction.guild;
  const config = guild ? getConfig(botId, guild.id) : null;
  const type = config && Number(config.id) === Number(panelId) ? typeById(config, typeId) : null;
  return { config, type };
}

async function handleCombinedSubmit(botId, interaction, panelId, typeId) {
  const guildId = interaction.guild && interaction.guild.id;
  const key = pendingKey(botId, guildId, interaction.user.id);
  const pending = pendingCombined.get(key);
  pendingCombined.delete(key);
  if (!pending || Date.now() - (pending.ts || 0) > ADVANCED_MODAL_TTL) return expiredReply(interaction);
  const { config, type } = currentAdvancedType(botId, interaction, panelId, typeId);
  if (!config || !type) {
    await interaction.reply({ content: '⚠️ Ce type de ticket n\'est plus disponible.', ephemeral: true }).catch(() => {});
    return;
  }
  const answers = pending.questions.map((question, index) => ({
    q: questionLabel(question),
    a: fieldValue(interaction, `q${index}`).slice(0, questionMax(question)) || '—',
  }));
  const reason = fieldValue(interaction, 'reason').slice(0, 1000);
  await openForType(botId, interaction, config, type, reason, answers);
}

async function handleQuestionnaireSubmit(botId, interaction, panelId, typeId) {
  const guildId = interaction.guild && interaction.guild.id;
  const key = pendingKey(botId, guildId, interaction.user.id);
  const pending = pendingQuestionnaires.get(key);
  pendingQuestionnaires.delete(key);
  if (!pending || Date.now() - (pending.ts || 0) > ADVANCED_MODAL_TTL) return expiredReply(interaction);
  const { config, type } = currentAdvancedType(botId, interaction, panelId, typeId);
  if (!config || !type) {
    await interaction.reply({ content: '⚠️ Ce type de ticket n\'est plus disponible.', ephemeral: true }).catch(() => {});
    return;
  }
  const answers = pending.questions.map((question, index) => ({
    q: questionLabel(question),
    a: fieldValue(interaction, `q${index}`).slice(0, questionMax(question)) || '—',
  }));
  await openForType(botId, interaction, config, type, '', answers);
}

async function handleReasonSubmit(botId, interaction, panelId, typeId) {
  const guild = interaction.guild;
  const config = guild ? getConfig(botId, guild.id) : null;
  const type = config && Number(config.id) === Number(panelId) ? typeById(config, typeId) : null;
  const key = guild ? pendingKey(botId, guild.id, interaction.user.id) : '';
  const pending = key ? pendingReasons.get(key) : null;
  if (pending) {
    pendingReasons.delete(key);
    if (Date.now() - (pending.ts || 0) > ADVANCED_MODAL_TTL) return expiredReply(interaction);
  }
  if (!config || !type) {
    await interaction.reply({ content: '⚠️ Ce type de ticket n\'est plus disponible.', ephemeral: true }).catch(() => {});
    return;
  }
  const reason = fieldValue(interaction, 'reason').slice(0, 1000);
  await openForType(botId, interaction, config, type, reason);
}

// Retourne true uniquement pour les interactions du nouveau panneau.
async function handleInteraction(botId, interaction) {
  const cid = String(interaction && interaction.customId || '');
  const isButton = interaction && typeof interaction.isButton === 'function' && interaction.isButton();
  const isSelect = interaction && typeof interaction.isStringSelectMenu === 'function' && interaction.isStringSelectMenu();
  const isModal = interaction && typeof interaction.isModalSubmit === 'function' && interaction.isModalSubmit();
  if (!cid.startsWith('hx2-')) return false;

  const parts = cid.split(':');
  if (isModal && parts[1] === String(botId) && ['hx2-tcomb', 'hx2-tquest'].includes(parts[0])) {
    const panelId = Number(parts[2]);
    const typeId = parts.slice(3).join(':');
    if (parts[0] === 'hx2-tcomb') await handleCombinedSubmit(botId, interaction, panelId, typeId);
    else await handleQuestionnaireSubmit(botId, interaction, panelId, typeId);
    return true;
  }
  if (isModal && parts[0] === 'hx2-reason' && parts[1] === String(botId)) {
    await handleReasonSubmit(botId, interaction, Number(parts[2]), parts.slice(3).join(':'));
    return true;
  }
  if (isButton && parts[0] === 'hx2-btn' && parts[1] === String(botId)) {
    await startTypeInteraction(botId, interaction, Number(parts[2]), parts.slice(3).join(':'));
    return true;
  }
  if (isSelect && parts[0] === 'hx2-menu' && parts[1] === String(botId)) {
    await startTypeInteraction(botId, interaction, Number(parts[2]), interaction.values && interaction.values[0]);
    return true;
  }
  return true; // préfixe réservé : aucune autre couche ne doit le traiter.
}

module.exports = {
  normalizeType,
  normalizeConfig,
  buildPanelPayload,
  sendPanel,
  handleInteraction,
  advancedConfigForOpen,
};
