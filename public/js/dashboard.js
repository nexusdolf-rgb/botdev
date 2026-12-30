// ============================================================
// Hoxera — Dashboard v2 (inspiré DraftBot)
// Shell à sidebar + sélecteur de serveur + modules par serveur.
// ============================================================
const Dashboard = {
  state: { bot: null, guildId: null, guildData: null, module: 'overview', moduleHistory: [], discordGuilds: [] },
};

Dashboard.moduleIds = () => [...Dashboard.MODULES, ...Dashboard.BOT_MODULES].map(([id]) => id);
Dashboard.MODULE_ALIASES = { community: 'invites' };
Dashboard.persistedModule = () => {
  try {
    let saved = localStorage.getItem('hx-module');
    saved = Dashboard.MODULE_ALIASES[saved] || saved;
    if (!Dashboard.moduleIds().includes(saved)) return 'overview';
    if (Dashboard.BOT_MODULES.some(([id]) => id === saved) && !(App.state.user && App.state.user.is_admin)) return 'overview';
    return saved;
  } catch { return 'overview'; }
};
Dashboard.scrollToTop = () => {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  try { window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); } catch { try { window.scrollTo(0, 0); } catch {} }
};

Dashboard.api = App.api;

// ---------------------- Références Discord ----------------------
// Les valeurs historiques peuvent être des noms (#salon, rôle, catégorie)
// alors que les modules récents utilisent parfois les IDs. Ces helpers
// reconnaissent les deux formats et affichent toujours une sélection native.
Dashboard.discordRefMatches = (current, item) => {
  const value = String(current || '').trim();
  if (!value || !item) return false;
  const id = String(item.id || '').trim();
  const name = String(item.name || '').trim();
  const lower = value.toLowerCase();
  return value === id || lower === name.toLowerCase() || lower === `#${name.toLowerCase()}`;
};

Dashboard.currentDiscordOption = (current, items, icon = '', label = 'configuration actuelle, élément introuvable') => {
  const value = String(current || '').trim();
  if (!value || (items || []).some((item) => Dashboard.discordRefMatches(value, item))) return '';
  return `<option value="${App.escapeHtml(value)}" selected>${icon} ${App.escapeHtml(value)} (${label})</option>`;
};

Dashboard.noDiscordChoice = (label) => `<option value="" disabled>— ${App.escapeHtml(label)} —</option>`;

// v244 — Sélecteur à préréglages.
//
// Remplace les cases numériques libres partout où la valeur est en réalité un
// CHOIX et non une mesure : une durée, un palier. « 1440 » dans une case ne
// parle à personne ; « 1 jour » dans une liste si. C'est aussi ce que font
// Dyno et Security Bot, qui affichent des valeurs par défaut explicites.
//
// Une valeur déjà enregistrée qui ne figure pas dans les préréglages est
// ajoutée comme option supplémentaire ET reste sélectionnée : aucun réglage
// existant n'est modifié à l'insu de l'utilisateur. Sans cette précaution,
// ouvrir la page puis enregistrer aurait écrasé une valeur personnelle.
Dashboard.presetOptions = (presets, current, fallbackLabel) => {
  const paires = presets.map(([v, l]) => [String(v), l]);
  const cur = String(current === undefined || current === null ? '' : current);
  if (!paires.some(([v]) => v === cur)) {
    paires.push([cur, fallbackLabel ? String(fallbackLabel(current)) : (cur || '—')]);
  }
  return paires.map(([v, l]) => `<option value="${App.escapeHtml(v)}"${v === cur ? ' selected' : ''}>${App.escapeHtml(l)}</option>`).join('');
};

// Durées exprimées en MINUTES. 0 = désactivé quand le réglage le permet.
Dashboard.PRESETS_MIN = [[5, '5 min'], [10, '10 min'], [15, '15 min'], [30, '30 min'], [60, '1 h'],
  [120, '2 h'], [360, '6 h'], [720, '12 h'], [1440, '1 jour'], [4320, '3 jours'], [10080, '7 jours']];
Dashboard.PRESETS_MIN_0 = [[0, 'Désactivé'], ...Dashboard.PRESETS_MIN];
// Durées exprimées en SECONDES (fenêtres de détection).
Dashboard.PRESETS_SEC = [[5, '5 s'], [10, '10 s'], [15, '15 s'], [30, '30 s'], [60, '1 min'],
  [120, '2 min'], [300, '5 min'], [600, '10 min']];
// Fenêtres courtes (bonus de quiz, réactions).
Dashboard.PRESETS_SEC_COURTES = [[3, '3 s'], [5, '5 s'], [8, '8 s'], [10, '10 s'], [15, '15 s'],
  [20, '20 s'], [30, '30 s'], [60, '1 min']];
// Étiquette de repli pour une durée en secondes hors préréglages.
Dashboard.labelSecondes = (v) => {
  const x = parseInt(v, 10);
  if (!Number.isFinite(x)) return String(v);
  return x < 60 ? `${x} s` : `${Math.round((x / 60) * 10) / 10} min`;
};
// Paliers de répétition (avertissements, blacklist automatique).
Dashboard.PRESETS_PALIER = [[0, 'Désactivé'], [1, '1 fois'], [2, '2 fois'], [3, '3 fois'],
  [4, '4 fois'], [5, '5 fois'], [10, '10 fois'], [20, '20 fois']];
// v249 — XP vocale. Trois jeux de préréglages plutôt que des cases numériques
// libres, conformément à la décision v244 : une durée ou un taux se choisit dans
// une liste de valeurs sensées, on ne la saisit pas. Chaque liste porte la
// valeur recommandée, et le réglage conseillé est celui du marché (10 XP/min,
// versement toutes les 3 min — Arcane et PeakBot).
Dashboard.PRESETS_XP_MIN = [[0, 'Aucun gain'], [5, '5 XP / min'], [10, '10 XP / min · conseillé'],
  [15, '15 XP / min'], [20, '20 XP / min'], [25, '25 XP / min'], [50, '50 XP / min']];
Dashboard.PRESETS_VERSEMENT = [[1, 'toutes les minutes'], [2, 'toutes les 2 min'],
  [3, 'toutes les 3 min · conseillé'], [5, 'toutes les 5 min'], [10, 'toutes les 10 min'],
  [15, 'toutes les 15 min'], [30, 'toutes les 30 min']];
Dashboard.PRESETS_MEMBRES = [[1, '1 · même seul'], [2, '2 membres · conseillé'], [3, '3 membres'],
  [4, '4 membres'], [5, '5 membres'], [10, '10 membres']];
// Étiquette de repli si la valeur enregistrée sort des préréglages.
Dashboard.labelXpParMinute = (v) => `${parseInt(v, 10) || 0} XP / min`;
Dashboard.labelVersement = (v) => `toutes les ${parseInt(v, 10) || 1} min`;
Dashboard.labelMembres = (v) => App.pluriel(parseInt(v, 10) || 1, 'membre', 'membres');

// Durées exprimées en HEURES (giveaways).
Dashboard.PRESETS_HEURES = [[1, '1 h'], [2, '2 h'], [6, '6 h'], [12, '12 h'], [24, '1 jour'],
  [48, '2 jours'], [72, '3 jours'], [168, '7 jours']];
// Étiquette de repli pour une durée en minutes hors préréglages.
Dashboard.labelMinutes = (v) => {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return String(v);
  if (n === 0) return 'Désactivé';
  if (n < 60) return `${n} min`;
  if (n < 1440) return `${Math.round((n / 60) * 10) / 10} h`;
  return `${Math.round((n / 1440) * 10) / 10} j`;
};

// Sélecteur multi-valeurs commun aux réglages Discord.
// Un bouton « ＋ Ajouter » ouvre le menu déroulant custom (avec recherche
// dès que la liste est longue), puis chaque choix apparaît avec un bouton
// Retirer. Les anciennes références introuvables restent visibles avec un
// avertissement jusqu'à leur retrait explicite.
Dashboard.renderDiscordMultiSelect = (host, {
  items = [],
  selected = new Set(),
  icon = '•',
  placeholder = 'Ajouter un élément',
  emptyText = 'Aucun élément reçu de Discord.',
  selectedEmptyText = 'Aucun élément sélectionné.',
  getValue = (item) => item && (item.id || item.name),
  getLabel = (item) => item && (item.name || item.id),
  selectedClass = 'discord-multi-choice',
  onChange = () => {},
} = {}) => {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  const chosen = selected instanceof Set ? selected : new Set(Array.isArray(selected) ? selected : []);
  const refFor = (item) => String(getValue(item) || '').trim();
  const labelFor = (item) => String(getLabel(item) || refFor(item));
  const findItem = (ref) => list.find((item) => Dashboard.discordRefMatches(ref, item));

  // Une valeur historique enregistrée avec le nom est convertie vers l'ID
  // quand Discord nous fournit l'élément. Les références absentes restent
  // intactes et seront affichées avec l'avertissement « introuvable ».
  const normalized = [...chosen].map((ref) => {
    const item = findItem(ref);
    return item ? refFor(item) : String(ref || '').trim();
  }).filter(Boolean);
  chosen.clear();
  [...new Set(normalized)].forEach((ref) => chosen.add(ref));

  host.innerHTML = '';
  host.classList.add('discord-multi-host');
  const picker = App.el(`<div class="discord-multi-picker"><div class="discord-multi-values" aria-live="polite"></div><button type="button" class="dd-add-btn" aria-label="${App.escapeHtml(placeholder)}">＋ ${App.escapeHtml(placeholder)}</button></div>`);
  const addBtn = picker.querySelector('.dd-add-btn');
  const values = picker.querySelector('.discord-multi-values');

  const availableItems = () => {
    const chosenKnown = new Set([...chosen].map((ref) => {
      const item = findItem(ref);
      return item ? refFor(item) : null;
    }).filter(Boolean));
    return list.filter((item) => !chosenKnown.has(refFor(item)));
  };

  const render = () => {
    const available = availableItems();
    addBtn.innerHTML = available.length
      ? `${App.glyphe('plus', { taille: 12, classe: 'g-plus' })}${App.escapeHtml(placeholder)}`
      : `✓ ${App.escapeHtml(list.length ? 'Tout est sélectionné' : emptyText)}`;
    addBtn.classList.toggle('is-done', !available.length);

    values.innerHTML = '';
    if (!chosen.size) {
      values.appendChild(App.el(`<span class="discord-multi-empty">${App.escapeHtml(selectedEmptyText)}</span>`));
      return;
    }
    [...chosen].forEach((ref) => {
      const item = findItem(ref);
      const known = !!item;
      const label = known ? labelFor(item) : `${ref} (introuvable)`;
      const chip = App.el(`<span class="${selectedClass} selected ${known ? '' : 'is-missing'}"><span class="discord-multi-icon">${known ? icon : '⚠️'}</span><b>${App.escapeHtml(label)}</b><button type="button" class="discord-multi-remove" aria-label="Retirer ${App.escapeHtml(label)}">×</button></span>`);
      chip.querySelector('.discord-multi-remove').onclick = () => {
        chosen.delete(ref);
        render();
        onChange(chosen);
      };
      values.appendChild(chip);
    });
  };

  Dashboard.dropdownMenu({
    trigger: addBtn,
    searchable: () => list.length > 7,
    getOptions: () => {
      const available = availableItems();
      if (!available.length) {
        const message = list.length ? 'Tous les éléments disponibles sont sélectionnés.' : emptyText;
        return [{ value: '', label: message, disabled: true }];
      }
      return available.map((item) => {
        const ref = refFor(item);
        return { value: ref || '', label: labelFor(item), icon: String(icon || '•'), selected: false };
      }).filter((o) => o.value);
    },
    onSelect: (ref) => {
      ref = String(ref || '').trim();
      if (!ref) return;
      chosen.add(ref);
      render();
      onChange(chosen);
    },
  });
  render();
  host.appendChild(picker);
  host.__discordSelected = chosen;
  host.__discordRender = render;
  return { host, picker, addBtn, values, selected: chosen, render };
};

// ---------------------- 🎛️ Menu déroulant custom (façon panel pro) ----------------------
// Un vrai dropdown comme les grands panels : options bien visibles (icône +
// libellé + indice), recherche instantanée, option courante cochée ✓ et
// navigation clavier. Le panneau vit en « portail » (position fixed sur
// <body>) : il n'est jamais rogné, ni par la sidebar scrollable ni par les
// cartes ; sur mobile il devient une feuille qui monte du bas.
Dashboard.ddCloseAll = () => {
  document.querySelectorAll('.dd-panel[data-open="1"]').forEach((p) => {
    p.hidden = true;
    p.dataset.open = '0';
    if (p._ddCleanup) { p._ddCleanup(); p._ddCleanup = null; }
  });
  document.querySelectorAll('[aria-expanded="true"][data-dd-trigger]').forEach((t) => t.setAttribute('aria-expanded', 'false'));
};

// v327 — recherche « lettres simples » : un salon «【🌸】général » ou un rôle
// « 『STAFF』 » se trouve en tapant « general » / « staff ». On ignore
// crochets japonais, emojis, lettres décoratives (unicode), accents.
Dashboard.foldSearch = (s) => {
  let t = String(s == null ? '' : s);
  try { t = t.normalize('NFKC'); } catch { /* navigateurs très anciens */ }
  try { t = t.normalize('NFD').replace(/\p{M}+/gu, ''); } catch { /* pas de unicode property */ }
  t = t.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, '');
  try {
    t = t.replace(/\p{Extended_Pictographic}/gu, ' ');
    t = t.replace(/[\p{P}\p{S}\p{C}]+/gu, ' ');
  } catch {
    t = t.replace(/[^a-zA-Z0-9\u00C0-\u024F\s]+/g, ' ');
  }
  return t.replace(/\s+/g, ' ').trim().toLowerCase();
};
Dashboard.searchMatch = (query, ...fields) => {
  const q = String(query || '').trim();
  if (!q) return true;
  const hay = fields.map((f) => String(f || '')).join(' ');
  if (hay.toLowerCase().includes(q.toLowerCase())) return true;
  const qf = Dashboard.foldSearch(q);
  if (!qf) return false;
  const hf = Dashboard.foldSearch(hay);
  if (hf.includes(qf)) return true;
  const qc = qf.replace(/\s+/g, '');
  const hc = hf.replace(/\s+/g, '');
  return qc.length >= 1 && hc.includes(qc);
};

// dropdownMenu({ trigger, getOptions, onSelect, searchable, minPanelWidth })
//   trigger    : élément cliquable qui ouvre le menu (bouton, carte…)
//   getOptions : () => [{ value, label, icon, img, fallback, hint, disabled, selected }]
//   onSelect   : (value) appelé quand l'utilisateur choisit une option
//   searchable : bool ou () => bool (affiche le champ de recherche)
Dashboard.dropdownMenu = ({ trigger, getOptions, onSelect, searchable = false, minPanelWidth = 0 }) => {
  const panel = App.el('<div class="dd-panel" role="listbox" aria-label="Options" hidden></div>');
  document.body.appendChild(panel);
  panel._ddTrigger = trigger;
  trigger.setAttribute('data-dd-trigger', 'true');
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  let activeIndex = -1;

  const position = () => {
    const r = trigger.getBoundingClientRect();
    // v366 — LE MÊME critère que le CSS (Dashboard.MQ_ECRAN_ETROIT, documenté en
    // v253 : « les critères sont EXACTEMENT ceux du CSS »). Le « (max-width:
    // 700px) » brut laissait un téléphone à l'horizontale (812 × 375) et une
    // tablette (768 × 1024) avec la mise en page mobile et un sélecteur desktop.
    // Mesuré dans Chromium à 812 × 375 : panneau de 336 px dont 66 px hors
    // écran — inatteignables, le panneau étant en position fixed — et champ de
    // recherche à 13 px, ce qui déclenche le zoom d'iOS à la prise de focus.
    const etroit = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia(Dashboard.MQ_ECRAN_ETROIT).matches;
    if (etroit) {
      panel.classList.add('is-sheet');
      panel.style.left = panel.style.right = panel.style.top = panel.style.width = '';
      // v325 — remonter la feuille au-dessus du clavier (sinon le champ
      // de recherche passe derrière et iOS ferme le clavier, surtout
      // quand on tape un chiffre).
      const vv = window.visualViewport;
      const kb = vv ? Math.max(0, (window.innerHeight || 0) - vv.height - (vv.offsetTop || 0)) : 0;
      panel.style.bottom = (10 + kb) + 'px';
      if (vv && vv.height) panel.style.maxHeight = Math.round(Math.min(vv.height * 0.7, (window.innerHeight || 800) * 0.62)) + 'px';
      return;
    }
    panel.classList.remove('is-sheet');
    panel.style.maxHeight = '';
    // v313 — le menu a la MÊME largeur que le sélecteur (DraftBot).
    // L'ancien plafond de 360 px laissait un petit menu sous un champ
    // pleine largeur. On ne bride plus que par la fenêtre (10 px de marge).
    const width = Math.max(minPanelWidth || 0, r.width, 236);
    const maxW = Math.max(236, (window.innerWidth || 1200) - 20);
    const clamped = Math.min(width, maxW);
    const spaceBelow = window.innerHeight - r.bottom;
    const est = Math.min(panel.offsetHeight || 300, 336);
    const up = spaceBelow < Math.min(est + 10, 240) && r.top > spaceBelow;
    panel.classList.toggle('is-up', up);
    panel.style.width = clamped + 'px';
    panel.style.left = Math.max(10, Math.min(r.left, window.innerWidth - clamped - 10)) + 'px';
    if (up) { panel.style.top = 'auto'; panel.style.bottom = (window.innerHeight - r.top + 8) + 'px'; }
    else { panel.style.bottom = 'auto'; panel.style.top = (r.bottom + 8) + 'px'; }
    // v366 — en mode flottant, la hauteur du panneau est limitée à la place QUI
    // RESTE à l'écran (sous le déclencheur, ou au-dessus quand il bascule), moins
    // 16 px d'air. Sans ça, un écran court gardait le plafond de 336 px du CSS :
    // mesuré à 812 × 375, 66 px de liste sous le bord, inatteignables puisque le
    // panneau est en position fixed et que la page ne défile pas avec lui.
    const dispo = Math.max(150, (up ? r.top : spaceBelow) - 16);
    panel.style.maxHeight = Math.min(336, dispo) + 'px';
  };

  // v325 — on NE recrée PAS le champ de recherche à chaque lettre :
  // sur mobile, innerHTML = '' retire le focus et le clavier disparaît
  // (pire avec les chiffres : le pavé 123 se referme).
  const renderList = (filter) => {
    const wantSearch = (typeof searchable === 'function' ? searchable() : searchable) || (getOptions() || []).length > 7;
    let input = panel.querySelector('.dd-search input');
    if (wantSearch) {
      if (!input) {
        const search = App.el(`<div class="dd-search"><span aria-hidden="true">${App.glyphe('recherche', { taille: 16 })}</span><input type="text" placeholder="Rechercher…" aria-label="Rechercher une option" inputmode="text" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" /></div>`);
        input = search.querySelector('input');
        input.addEventListener('input', () => renderList());
        input.addEventListener('keydown', (e) => {
          const rows = Array.from(panel.querySelectorAll('.dd-option:not(.is-disabled)'));
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            activeIndex = e.key === 'ArrowDown' ? Math.min(activeIndex + 1, rows.length - 1) : Math.max(activeIndex - 1, 0);
            rows.forEach((row, i) => row.classList.toggle('is-active', i === activeIndex));
            if (rows[activeIndex] && typeof rows[activeIndex].scrollIntoView === 'function') rows[activeIndex].scrollIntoView({ block: 'nearest' });
          } else if (e.key === 'Enter') {
            e.preventDefault();
            const row = rows[activeIndex] || rows[0];
            if (row) choose(String(row.dataset.value));
          } else if (e.key === 'Escape') { e.stopPropagation(); close(); trigger.focus(); }
        });
        panel.insertBefore(search, panel.firstChild);
      }
      if (typeof filter === 'string' && document.activeElement !== input) input.value = filter;
    } else if (panel.querySelector('.dd-search')) {
      panel.querySelector('.dd-search').remove();
      input = null;
    }
    const q = String((input && input.value) || filter || '').trim().toLowerCase();
    let opts = getOptions() || [];
    if (q) opts = opts.filter((o) => Dashboard.searchMatch(q, o.label, o.hint));
    let list = panel.querySelector('.dd-list');
    if (!list) {
      list = App.el('<div class="dd-list"></div>');
      panel.appendChild(list);
    }
    list.innerHTML = '';
    if (!opts.length) list.appendChild(App.el('<div class="dd-empty">Aucun résultat</div>'));
    opts.forEach((o) => {
      // La pastille d'icône n'est créée que si l'option en a une (img, emoji
      // ou lettre) : jamais de case vide en tête de ligne — un placeholder
      // « — Choisir… — » reste propre, sans trou.
      const icoContent = o.img
        ? `<img src="${App.escapeHtml(o.img)}" alt="" />`
        : (o.icon ? App.escapeHtml(String(o.icon)) : (o.fallback ? `<span class="dd-opt-fallback">${App.escapeHtml(String(o.fallback))}</span>` : ''));
      const row = App.el(`<div class="dd-option${o.selected ? ' is-selected' : ''}${o.disabled ? ' is-disabled' : ''}${icoContent ? '' : ' no-ico'}" role="option" aria-selected="${o.selected ? 'true' : 'false'}" data-value="${App.escapeHtml(String(o.value))}">
        ${icoContent ? `<span class="dd-opt-ico">${icoContent}</span>` : ''}
        <span class="dd-opt-txt"><b>${App.escapeHtml(String(o.label))}</b>${o.hint ? `<small>${App.escapeHtml(String(o.hint))}</small>` : ''}</span>
        ${o.selected ? '<span class="dd-check" aria-hidden="true">✓</span>' : ''}
      </div>`);
      if (!o.disabled) row.onclick = () => choose(String(o.value));
      list.appendChild(row);
    });
    activeIndex = -1;
  };

  const open = () => {
    if (trigger.disabled || trigger.classList.contains('is-disabled')) return;
    Dashboard.ddCloseAll();
    renderList('');
    panel.hidden = false;
    panel.dataset.open = '1';
    trigger.setAttribute('aria-expanded', 'true');
    position();
    const searchInput = panel.querySelector('.dd-search input');
    if (searchInput) {
      searchInput.value = '';
      renderList('');
      searchInput.focus();
    }
    const reposition = () => { if (panel.dataset.open === '1') position(); };
    const onDocDown = (e) => {
      if (panel.dataset.open !== '1') return;
      if (panel.contains(e.target) || trigger.contains(e.target)) return;
      close();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    const vv = window.visualViewport;
    if (vv) { vv.addEventListener('resize', reposition); vv.addEventListener('scroll', reposition); }
    // pointerdown couvre souris ET tactile ; mousedown est conservé pour les
    // navigateurs anciens (iOS n'émet pas toujours d'événements souris).
    document.addEventListener('pointerdown', onDocDown);
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    panel._ddCleanup = () => {
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
      if (vv) { vv.removeEventListener('resize', reposition); vv.removeEventListener('scroll', reposition); }
      document.removeEventListener('pointerdown', onDocDown);
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  };
  const close = () => {
    panel.hidden = true;
    panel.dataset.open = '0';
    trigger.setAttribute('aria-expanded', 'false');
    if (panel._ddCleanup) { panel._ddCleanup(); panel._ddCleanup = null; }
  };
  const choose = (value) => { close(); onSelect(value); };

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (panel.dataset.open === '1') close(); else open();
  });
  trigger.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && panel.dataset.open !== '1') { e.preventDefault(); open(); }
    else if (e.key === 'ArrowDown' && panel.dataset.open !== '1') { e.preventDefault(); open(); }
    else if (e.key === 'Escape' && panel.dataset.open === '1') close();
  });
  return { open, close, panel, position };
};

// Améliore un <select> natif : le champ garde sa sémantique (valeur +
// handlers onchange existants intacts) mais s'ouvre désormais dans un vrai
// menu déroulant avec options visibles et recherche.
Dashboard.enhanceSelect = (select) => {
  if (!select || select.dataset.dd === '1' || select.closest('.dd-host')) return;
  select.dataset.dd = '1';
  const host = App.el('<div class="dd-host"></div>');
  select.parentNode.insertBefore(host, select);
  host.appendChild(select);
  // v326 — le bouton reprend la largeur prévue du <select> (sinon, une fois
  // le select masqué, le host s’étire sur toute la carte : « grand truc »
  // surtout sur mobile, lignes compactes réactions / paliers XP).
  if (select.style.maxWidth) host.style.maxWidth = select.style.maxWidth;
  if (select.style.width) host.style.width = select.style.width;
  if (select.style.flex) host.style.flex = select.style.flex;
  const trigger = App.el('<button type="button" class="dd-trigger" aria-haspopup="listbox"></button>');
  host.appendChild(trigger);

  const currentLabel = () => {
    const o = select.options[select.selectedIndex];
    return o ? o.textContent.trim() : (select.dataset.ddPlaceholder || '—');
  };
  const renderTrigger = () => {
    trigger.innerHTML = `<span class="dd-value">${App.escapeHtml(currentLabel())}</span><span class="dd-caret" aria-hidden="true">⌄</span>`;
    trigger.classList.toggle('is-empty', !String(select.value || '').trim());
    trigger.classList.toggle('is-disabled', !!select.disabled);
    trigger.disabled = !!select.disabled;
  };

  Dashboard.dropdownMenu({
    trigger,
    searchable: () => select.options.length > 7,
    getOptions: () => Array.from(select.options).map((o) => {
      // Chaque option porte son icône (💬 salon, 🛡️ rôle, 📁 catégorie,
      // référence introuvable…) : la pastille de gauche n'est plus jamais
      // une case vide. L'emoji de tête quitte le label (pas de doublon).
      const raw = String(o.textContent || '').trim();
      let label = raw;
      let icon = '';
      const em = raw.match(/^((?:\p{Extended_Pictographic}\uFE0F?)+)(?:\s+|$)([\s\S]*)$/u);
      if (em) { icon = em[1]; label = (em[2] || '').trim() || raw; }
      else if (/^#/.test(raw)) icon = '';
      return {
        value: o.value,
        label,
        icon,
        disabled: o.disabled,
        selected: o.value === select.value,
      };
    }),
    onSelect: (value) => {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      renderTrigger();
    },
  });

  // Libellé toujours à jour : les options sont souvent régénérées en direct.
  const mo = new MutationObserver(renderTrigger);
  mo.observe(select, { childList: true, attributes: true, attributeFilter: ['disabled'] });
  select.addEventListener('change', renderTrigger);
  renderTrigger();
};

Dashboard.enhanceSelects = (root) => {
  if (!root) return;
  // v326 — tous les <select> du dashboard (dash-select, dash-input, input)
  // deviennent le MÊME menu custom : plus de roulette native iOS d’un côté
  // et feuille Hoxera de l’autre.
  root.querySelectorAll('select.dash-select:not([data-dd]), select.dash-input:not([data-dd]), select.input:not([data-dd])').forEach((s) => Dashboard.enhanceSelect(s));
};

// ---------------------- Shell ----------------------
Dashboard.mount = async (shell, bot) => {
  shell.classList.add('dashboard-shell-host');
  Dashboard.state.bot = bot;
  Dashboard.state.shell = shell;
  Dashboard.state.guildId = null;
  Dashboard.state.guildData = null;
  Dashboard.state.module = Dashboard.persistedModule();
  Dashboard.state.moduleHistory = [];
  shell.innerHTML = '';

  const { discordGuilds, needLink } = await Dashboard.loadDiscordGuilds();

  const layout = App.el(`
    <div class="dash-shell">
      <aside class="dash-side" id="dash-side"></aside>
      <main class="dash-main">
        <div class="dash-topbar" id="dash-topbar"></div>
        <div id="dash-content"><div class="spinner"></div></div>
      </main>
      <nav class="dash-bnav" id="dash-bnav"></nav>
    </div>
  `);
  shell.appendChild(layout);

  Dashboard.renderSide(layout.querySelector('#dash-side'));
  Dashboard.renderBottomNav(layout.querySelector('#dash-bnav'));
  Dashboard.renderTopbar(layout.querySelector('#dash-topbar'), discordGuilds, needLink);
  const content = layout.querySelector('#dash-content');

  // Sélecteurs façon panel pro : chaque <select> du contenu (et des
  // modales) devient un vrai menu déroulant dès qu'il apparaît dans le DOM,
  // y compris ceux rendus plus tard en asynchrone.
  [content, document.querySelector('#modal-root')].filter(Boolean).forEach((zone) => {
    Dashboard.enhanceSelects(zone);
    Dashboard.plierTextesLongs(zone);
    Dashboard.rendreCartesPliables(zone);
    // v245 — ces post-traitements modifient le DOM, ce qui rappelle cet
    // observateur. Ils sont idempotents (gardes data-pliable, data-carte-pliable
    // et closest('details')), donc la seconde passe ne change plus rien et la
    // boucle s'arrête d'elle-même.
    const ddObserver = new MutationObserver(() => {
      Dashboard.enhanceSelects(zone);
      Dashboard.plierTextesLongs(zone);
      Dashboard.rendreCartesPliables(zone);
    });
    ddObserver.observe(zone, { childList: true, subtree: true });
  });

  if (needLink) {
    content.innerHTML = `
      <div class="dash-card" style="max-width:560px;margin:20px auto">
        <h3>Liez votre compte Discord</h3>
        <div class="desc">Pour configurer vos serveurs depuis le tableau de bord, connectez votre compte Discord. On vérifiera automatiquement vos serveurs et votre permission Discord « Administrateur ».</div>
        <button class="dash-btn dash-btn-primary" id="d-link">Lier mon compte Discord</button>
      </div>`;
    content.querySelector('#d-link').onclick = async () => {
      try { const { url } = await App.api('/auth/discord/url'); window.location.href = url; }
      catch (e) { App.toast(e.message, 'error'); }
    };
    return;
  }

  // Dernier serveur utilisé mémorisé → on y retourne directement.
  // Sinon : GRILLE DE CARTES SERVEURS (le pattern signature des dashboards pro).
  let saved = null;
  try { saved = localStorage.getItem('hx-guild'); } catch {}
  const savedGuild = discordGuilds.find((g) => g.id === saved && g.hasBot && g.canManage);
  const usable = discordGuilds.filter((g) => g.hasBot);
  if (savedGuild) {
    await Dashboard.selectGuild(savedGuild.id);
  } else if (usable.length === 1 && usable[0].canManage) {
    await Dashboard.selectGuild(usable[0].id);
  } else if (discordGuilds.length) {
    Dashboard.renderServerGrid(content);
  } else {
    content.innerHTML = `
      <div class="dash-card" style="max-width:560px;margin:20px auto">
        <h3>Aucun serveur à configurer</h3>
        <div class="desc">Ajoutez ${App.escapeHtml(bot.name)} à l'un de vos serveurs Discord (bouton « ➕ Ajouter le bot »), puis revenez ici pour tout configurer.</div>
        <button class="dash-btn dash-btn-primary" id="d-invite">Ajouter le bot</button>
      </div>`;
    content.querySelector('#d-invite').onclick = () => App.openInvite(bot.invite_url);
  }
};

Dashboard.sortGuilds = (list) => {
  const rank = (g) => {
    if (g && g.hasBot && g.canManage) return 0;
    if (g && g.hasBot) return 1;
    if (g && g.canManage) return 2;
    return 3;
  };
  return (Array.isArray(list) ? list : []).slice().sort((a, b) => {
    const d = rank(a) - rank(b);
    if (d !== 0) return d;
    return String((a && a.name) || '').localeCompare(String((b && b.name) || ''), 'fr', { sensitivity: 'base' });
  });
};

Dashboard.loadDiscordGuilds = async () => {
  try {
    const data = await App.api('/discord/guilds');
    const sorted = Dashboard.sortGuilds(data.guilds || []);
    Dashboard.state.discordGuilds = sorted;
    return { discordGuilds: sorted, needLink: false };
  } catch (e) {
    if (e.message === 'Compte Discord non lié') return { discordGuilds: [], needLink: true };
    throw e;
  }
};

// ============================================================
// Fiche de lecture du module (v361)
// ------------------------------------------------------------
// Quand on clique sur un module, on doit comprendre en trois secondes :
// ce qu'il fait, ce que les membres verront sur Discord, et où le régler
// depuis Discord. La fiche est construite à partir du catalogue : les 39
// modules y ont droit sans code dupliqué. Elle ne porte PAS la classe
// `.dash-card`, pour que les découpages de pages (keepCards / hideCards, qui
// ne travaillent que sur les cartes) la laissent intacte.
// ============================================================
Dashboard.GUIDE_OFF = ['overview', 'help'];

Dashboard.MODULE_LABEL_OF = (moduleId) => Dashboard.MODULE_LABEL[moduleId] || moduleId;

// Aperçu « façon Discord » : message, encadré, boutons. Texte seulement,
// aucune donnée du serveur n'est injectée ici.
Dashboard.discordPreviewHtml = (apercu, options = {}) => {
  if (!apercu) return '';
  const esc = (v) => App.escapeHtml(String(v == null ? '' : v));
  const md = (v) => esc(v).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  const emb = apercu.embed || null;
  const couleur = emb && /^#[0-9a-f]{6}$/i.test(String(emb.color || '')) ? emb.color : '';
  const boutons = Array.isArray(apercu.buttons) ? apercu.buttons : [];
  const styleBouton = (s) => ({ vert: 'is-green', rouge: 'is-red', bleu: 'is-blurple', violet: 'is-purple', gris: 'is-grey' }[String(s || 'gris')] || 'is-grey');
  return `
    <div class="dprev${options.compact ? ' is-compact' : ''}" role="img" aria-label="Aperçu du message que le bot enverra sur Discord">
      ${apercu.message ? `<div class="dprev-text">${md(apercu.message)}</div>` : ''}
      ${apercu.poll ? Dashboard.discordPollHtml(apercu.poll) : ''}
      ${emb ? `<div class="dprev-embed"${couleur ? ` style="--dprev-bar:${esc(couleur)}"` : ''}>
        <div class="dprev-body">
          ${emb.title ? `<div class="dprev-title">${md(emb.title)}</div>` : ''}
          ${emb.desc ? `<div class="dprev-desc">${md(emb.desc)}</div>` : ''}
          ${emb.footer ? `<div class="dprev-foot">${md(emb.footer)}</div>` : ''}
        </div>
      </div>` : ''}
      ${boutons.length ? `<div class="dprev-btns">${boutons.map((b) => `<span class="dprev-btn ${styleBouton(b.style)}">${md(b.label)}</span>`).join('')}</div>` : ''}
    </div>`;
};

Dashboard.mountModuleGuide = (content) => {
  const moduleId = Dashboard.state.module;
  if (!moduleId || Dashboard.GUIDE_OFF.includes(moduleId)) return;
  const meta = Dashboard.moduleMeta(moduleId);
  // Un module qui possède DÉJÀ son propre mode d'emploi avec aperçu vivant
  // (Liens, Embed Builder) n'a pas besoin d'une seconde fiche au-dessus.
  if (!meta || meta.notice === false || (!meta.aide && !meta.apercu)) return;
  if (content.querySelector('[data-module-guide]')) return;
  const label = Dashboard.MODULE_LABEL_OF(moduleId);
  const famille = Dashboard.CATEGORY_LABEL[meta.cat] || '';
  const apercu = meta.apercu ? Dashboard.discordPreviewHtml(meta.apercu, { compact: true }) : '';
  // La fiche est utile une fois ; au quotidien elle prend la place des réglages.
  // On la replie dans un accordéon : le titre reste, le contenu s'ouvre au clic.
  const guide = App.el(`
    <details class="mod-guide mg-shell" data-module-guide>
      <summary class="mg-summary">
        <span>Comment ça marche</span>
        <small>${famille ? App.escapeHtml(famille) : ''}</small>
        <svg class="mg-chev" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
      </summary>
      <div class="mg-body">
      <div class="mg-main">
        <div class="mg-cols">
          <div class="mg-col"><span class="mg-kicker">Ce que fait ce module</span><p>${App.escapeHtml(meta.aide || '')}</p></div>
          <div class="mg-col"><span class="mg-kicker">Ce que voient les membres</span><p>${App.escapeHtml(meta.voit || '')}</p></div>
          <div class="mg-col"><span class="mg-kicker">Aussi réglable sur Discord</span><p>${App.escapeHtml(meta.slash || '')}</p></div>
        </div>
        <div class="mg-foot">
          ${famille ? `<span class="mg-cat">${App.escapeHtml(famille)}</span>` : ''}
          <div class="mg-actions">
            ${apercu ? '<button type="button" class="dash-btn dash-btn-sm" data-guide-preview>Agrandir l\'aperçu</button>' : ''}
            <button type="button" class="dash-btn dash-btn-sm" data-guide-jump>Vers les réglages</button>
          </div>
        </div>
      </div>
      ${apercu ? `<div class="mg-side"><span class="mg-kicker">Aperçu du message du bot</span>${apercu}</div>` : ''}
      </div>
    </details>`);
  const header = content.querySelector('[data-module-header]');
  if (header) header.after(guide); else content.prepend(guide);
  const previewBtn = guide.querySelector('[data-guide-preview]');
  if (previewBtn) previewBtn.onclick = () => Dashboard.openModulePreview(moduleId);
  const jump = guide.querySelector('[data-guide-jump]');
  if (jump) jump.onclick = () => {
    const cible = [...content.children].find((el) => el.classList && el.classList.contains('dash-card'));
    if (cible) cible.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
};

Dashboard.openModulePreview = (moduleId) => {
  const meta = Dashboard.moduleMeta(moduleId);
  if (!meta || !meta.apercu) return;
  App.modal(`
    <div class="modal-header" style="border:none">
      <h3><span class="ico-inline">${Dashboard.emoteFor(moduleId)}</span> Aperçu Discord — ${App.escapeHtml(Dashboard.MODULE_LABEL_OF(moduleId))}</h3>
      <button class="x-btn" data-close aria-label="Fermer" type="button">×</button>
    </div>
    <div class="modal-body" style="padding-top:0">
      <div class="dash-label" style="margin-top:0">Ce que le bot enverra, une fois vos réglages enregistrés</div>
      ${Dashboard.discordPreviewHtml(meta.apercu)}
      <div class="mg-modal-note">Modèle de présentation : le texte réel vient des champs enregistrés plus bas, et l'envoi dépend des permissions du bot sur le serveur.</div>
    </div>`, true);
  document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = App.closeModal; });
};

// ---------------------- Sidebar ----------------------
Dashboard.MODULES = [
  ['overview', '', 'Vue d\'ensemble'],
  ['tickets', '', 'Tickets'],
  ['modmail', '', 'Modmail'],
  ['transcripts', '', 'Transcriptions'],
  ['welcome', '', 'Bienvenue'],
  ['autoroles', '', 'Rôles automatiques'],
  ['verification', '', 'Vérification'],
  ['rules', '', 'Règles'],
  ['levels', '', 'Niveaux'],
  ['economy', '', 'Économie'],
  ['shop', '', 'Boutique'],
  ['moderation', '', 'Modération'],
  ['blacklist', '', 'Liste noire'],
  ['antiraid', '', 'Anti-raid'],
  ['antinuke', '', 'Anti-nuke'],
  ['roles', '', 'Rôles-réactions'],
  ['suggestions', '', 'Suggestions'],
  ['giveaways', '', 'Giveaways'],
  ['events', '', 'Événements'],
  ['quiz', '', 'Quiz'],
  ['polls', '', 'Sondages'],
  ['voicetemp', '', 'Salons vocaux'],
  ['starboard', '', 'Starboard'],
  ['invites', '', 'Invitations'],
  ['lives', '', 'Annonces de live'],
  ['announcements', '', 'Annonces'],
  ['sticky', '', 'Message épinglé'],
  ['birthdays', '', 'Anniversaires'],
  ['links', '', 'Liens'],
  ['embeds', '', 'Embed Builder'],
  ['members', '', 'Membres'],
  ['stats', '', 'Statistiques'],
  ['logs', '', 'Journaux'],
  ['autoclean', '', 'Nettoyage auto'],
  ['server', '', 'Réglages serveur'],
];
Dashboard.BOT_MODULES = [
  ['commands', '', 'Commandes'],
  ['modules', '', 'Modules'],
  ['health', '', 'Santé du bot'],
  ['botsettings', '', 'Réglages du bot'],
  ['help', '', 'Aide & Guide'],
];

// ============================================================
// Catalogue des modules (v361)
// ------------------------------------------------------------
// Une seule source de vérité pour : l'émoticône dessinée pour le module,
// sa famille dans le menu, sa phrase d'accroche, ce qu'il fait, ce que les
// membres voient sur Discord, où le régler depuis Discord, et l'aperçu
// affiché quand on ouvre le module. Les menus (barre latérale, feuille
// mobile, palette Ctrl+K, vue d'ensemble) lisent tous ce catalogue.
// ============================================================
Dashboard.CATEGORIES = [
  ['decouvrir', 'Démarrer'],
  ['support', 'Communauté & support'],
  ['vie', 'Vie du serveur'],
  ['securite', 'Sécurité & modération'],
  ['publier', 'Publication & contenu'],
  ['reglages', 'Réglages du serveur'],
  ['bot', 'Administration du bot'],
];
Dashboard.CATEGORY_LABEL = Object.fromEntries(Dashboard.CATEGORIES);

Dashboard.MODULE_META = {
  overview: { e: '📊', emote: 'hox_vue', icon: 'overview', cat: 'decouvrir', tag: 'Tout l’état du serveur, d’un coup d’œil',
    aide: 'Réunit ce qui demande une attention immédiate : tickets ouverts, activité du jour, membres et annonces à venir.',
    voit: 'Rien sur Discord : cette page est faite pour vous.',
    slash: 'Aucune commande · c’est la page d’accueil du tableau de bord.' },

  tickets: { e: '🎫', emote: 'hox_ticket', icon: 'tickets', cat: 'support', tag: 'Un canal privé entre un membre et votre équipe',
    aide: 'Trois systèmes au choix : Ticket classique (un bouton), Ticket menu (un panneau avec plusieurs motifs) ou Ticket avancé (motifs, questions et rôles du staff).',
    voit: 'Un bouton « Ouvrir un ticket ». Après le clic, le membre obtient un salon privé où l’équipe peut répondre.',
    slash: '/config ➜ Tickets',
    apercu: { message: 'Besoin d’aide ? Ouvrez un ticket, l’équipe vous répond en privé.',
      embed: { title: 'Support du serveur', desc: 'Choisissez un motif, puis cliquez sur « Ouvrir un ticket ». Votre question reste confidentielle.', color: '#3ba55d', footer: 'Hoxera' },
      buttons: [{ label: 'Ouvrir un ticket', style: 'vert' }, { label: 'Lire la FAQ', style: 'gris' }] } },

  welcome: { e: '👋', emote: 'hox_bienvenue', icon: 'welcome', cat: 'support', tag: 'Le premier message que reçoit un nouvel arrivant',
    aide: 'Message d’accueil dans le salon de votre choix, avec le nom du membre, le compteur de membres et un bouton optionnel.',
    voit: '« Bienvenue @Membre ! Vous êtes la 1 248ᵉ personne du serveur. » avec le message que vous avez écrit.',
    slash: '/config ➜ Bienvenue',
    apercu: { embed: { title: '👋 Bienvenue sur le serveur !', desc: 'Ravi de vous compter parmi nous. Faites un tour du côté des règles, puis dites bonjour dans le salon de présentation.', color: '#5865f2', footer: 'Hoxera' },
      buttons: [{ label: 'Lire le règlement', style: 'bleu' }, { label: 'Se présenter', style: 'gris' }] } },

  autoroles: { e: '🏷️', emote: 'hox_autoroles', icon: 'autoroles', cat: 'support', tag: 'Un rôle offert automatiquement à l’arrivée',
    aide: 'Attribue un ou plusieurs rôles dès qu’un membre rejoint le serveur · et, si vous le voulez, un rôle temporaire qui se retire tout seul.',
    voit: 'Rien de visible : le rôle apparaît dans la liste des rôles du membre.',
    slash: '/config ➜ Rôles automatiques' },

  verification: { e: '✅', emote: 'hox_verification', icon: 'verification', cat: 'support', tag: 'Stoppez les comptes robots avant qu’ils n’écrivent',
    aide: 'Un portail d’entrée : bouton, captcha ou question. Tant que le membre n’est pas vérifié, il ne voit pas le serveur.',
    voit: 'Un message « Cliquez sur le bouton pour entrer » avec un rôle « Vérifié » accordé après réussite.',
    slash: '/config ➜ Vérification',
    apercu: { embed: { title: '✅ Vérification requise', desc: 'Cliquez sur le bouton ci-dessous pour accéder au serveur. Vous recevrez le rôle « Vérifié ».', color: '#eb459e', footer: 'Hoxera' },
      buttons: [{ label: 'Je vérifie mon compte', style: 'vert' }] } },

  roles: { e: '📋', emote: 'hox_roles', icon: 'roles', cat: 'support', tag: 'Menus et boutons pour choisir ses rôles',
    aide: 'Un panneau où les membres prennent eux-mêmes leurs rôles : menu déroulant pour en cumuler plusieurs, boutons pour un rôle par clic.',
    voit: 'Un encadré avec un menu « Choisir vos rôles » ou une rangée de boutons.',
    slash: '/config ➜ Rôles-réactions',
    apercu: { embed: { title: '🎭 Choisissez vos rôles', desc: 'Un clic sur un bouton ajoute ou retire le rôle correspondant.', color: '#eb459e', footer: 'Hoxera' },
      buttons: [{ label: 'Annonces', style: 'gris' }, { label: 'Joueurs', style: 'gris' }, { label: 'Couleurs', style: 'gris' }] } },

  members: { e: '👥', emote: 'hox_membres', icon: 'members', cat: 'support', tag: 'Retrouver un membre et agir en un clic',
    aide: 'Recherche par nom ou identifiant, fiche du membre, rôles, sanctions et actions rapides.',
    voit: 'Rien sur Discord : la fiche du membre s’affiche dans le tableau de bord.',
    slash: '/profil @Membre pour voir la carte publique' },

  birthdays: { e: '🎂', emote: 'hox_birthdays', icon: 'birthdays', cat: 'support', tag: 'L’anniversaire de chaque membre, annoncé à l’heure dite',
    aide: 'Les membres donnent leur date avec /birthday set ; Hoxera félicite tout le monde dans le salon choisi.',
    voit: '« 🎂 Aujourd’hui, c’est l’anniversaire de @Membre ! Souhaitez-lui une bonne journée. »',
    slash: '/birthday set (membre) · /config ➜ Anniversaires (réglage)',
    apercu: { embed: { title: '🎂 Joyeux anniversaire !', desc: 'Aujourd’hui, c’est l’anniversaire de **@Membre**. On sort le gâteau et les confettis !', color: '#fee75c', footer: 'Hoxera' } } },

  modmail: { e: '💬', emote: 'hox_modmail', icon: 'modmail', cat: 'support', tag: 'Les messages privés de vos membres, au même endroit',
    aide: 'Un membre écrit au bot en MP ; la conversation arrive dans un salon de votre serveur et votre réponse repart en privé.',
    voit: 'Le membre n’a qu’à écrire au bot en message privé.',
    slash: 'Message privé au bot' },

  transcripts: { e: '🔎', emote: 'hox_transcript', icon: 'transcripts', cat: 'support', tag: 'La copie de chaque conversation, archivée',
    aide: 'À la fermeture d’un ticket ou d’un modmail, une copie lisible est enregistrée et envoyée aux modérateurs.',
    voit: 'Un lien « Voir la transcription » posté dans le salon de journal.',
    slash: '/config ➜ Tickets ➜ Transcriptions' },

  levels: { e: '📈', emote: 'hox_niveaux', icon: 'levels', cat: 'vie', tag: 'L’activité récompensée en XP, niveaux et rôles',
    aide: 'XP par message et en vocal, classement, paliers et récompenses (rôles, pièces, objets) à chaque niveau atteint.',
    voit: '« @Membre vient de passer niveau 12 ! » avec sa carte de progression.',
    slash: '/niveau pour consulter · /config ➜ Niveaux pour régler',
    apercu: { embed: { title: '🎉 Niveau 12 atteint !', desc: '**@Membre** passe au niveau 12 avec 3 480 XP. Nouvelle récompense débloquée : rôle « Habitué ».', color: '#57f287', footer: 'Hoxera' } } },

  economy: { e: '💰', emote: 'hox_eco', icon: 'economy', cat: 'vie', tag: 'Une monnaie interne, un classement, des cadeaux',
    aide: 'Récompense périodique, /daily, transferts entre membres et classement du serveur.',
    voit: '« @Membre a reçu 250 💰 pour sa semaine active. »',
    slash: '/balance · /daily · /pay · /config ➜ Économie' },

  shop: { e: '🛒', emote: 'hox_boutique', icon: 'shop', cat: 'vie', tag: 'Vendez des rôles et des objets contre vos pièces',
    aide: 'Vous créez les articles (nom, prix, rôle ou objet donné), le bot gère l’achat et le stock.',
    voit: 'Une liste d’articles achetables avec /shop.',
    slash: '/config ➜ Boutique',
    apercu: { embed: { title: '🛒 Boutique du serveur', desc: '**Rôles à vendre**\n▪️ Membre VIP · 5 000 💰\n▪️ Couleur rose · 1 200 💰\n▪️ Accès salon cinéma · 800 💰', color: '#f1c40f', footer: 'Hoxera' },
      buttons: [{ label: 'Acheter Membre VIP', style: 'vert' }, { label: 'Voir mon solde', style: 'gris' }] } },

  giveaways: { e: '🎁', emote: 'hox_cadeau', icon: 'giveaways', cat: 'vie', tag: 'Un tirage au sort propre, avec date et gagnants',
    aide: 'Vous fixez le lot, la durée et le nombre de gagnants ; le bot compte les participants et annonce le résultat.',
    voit: 'Un message « Giveaway · cliquez pour participer » qui se termine tout seul.',
    slash: '/giveaway lancer · /config ➜ Giveaways',
    apercu: { embed: { title: '🎁 Giveaway · Nitro 1 mois', desc: 'Cliquez sur le bouton pour participer. **2 gagnants** dans 3 jours.', color: '#eb459e', footer: 'Se termine dans 3 jours' },
      buttons: [{ label: 'Participer', style: 'gris' }] } },

  events: { e: '🎮', emote: 'hox_events', icon: 'events', cat: 'vie', tag: 'Vos soirées, tournois et animations suivis',
    aide: 'Suivi des événements du serveur, inscriptions et rappels avant le début.',
    voit: 'Un événement Discord avec bouton « Participer » et un rappel automatique.',
    slash: '/config ➜ Événements' },

  quiz: { e: '🧠', emote: 'hox_quiz', icon: 'quiz', cat: 'vie', tag: 'Un questionnaire, des points, un classement',
    aide: 'Créez vos séries de questions (bonne réponse, temps, bonus) et lancez la partie dans un salon.',
    voit: '« Question 3/10 · répondez avec les boutons. » puis le score final.',
    slash: '/quiz lancer · /config ➜ Quiz' },

  suggestions: { e: '💡', emote: 'hox_suggestion', icon: 'suggestions', cat: 'support', tag: 'Vos membres proposent, le serveur vote',
    aide: 'Boîte à idées : les membres publient une suggestion, la communauté vote, et vous répondez (acceptée, en pause, refusée).',
    voit: 'Un encadré avec le vote 👍 / 👎 et votre réponse de l’équipe.',
    slash: '/suggestion · /config ➜ Suggestions',
    apercu: { embed: { title: '💡 Idée n°24 · Un salon cinéma le vendredi', desc: 'Ajouter un salon vocal “soirée film” ouvert le vendredi soir.', color: '#5865f2', footer: 'Hoxera · 18 pour · 2 contre' },
      buttons: [{ label: 'Accepter', style: 'vert' }, { label: 'Refuser', style: 'rouge' }, { label: 'Voir les commentaires', style: 'gris' }] } },

  stats: { e: '📊', emote: 'hox_stats', icon: 'stats', cat: 'vie', tag: 'Messages, arrivées et membres les plus actifs',
    aide: 'Courbes des 7 derniers jours, salons les plus animés, classement des membres les plus actifs.',
    voit: 'Des salons de compteur (membres, messages) si vous les activez.',
    slash: '/config ➜ Statistiques' },

  starboard: { e: '⭐', emote: 'hox_starboard', icon: 'starboard', cat: 'vie', tag: 'Les meilleurs messages, publiés sur un mur',
    aide: 'À partir de X réactions, un message est recopié dans le salon du starboard avec son compteur.',
    voit: '« ⭐ 12 · le message de @Membre » dans le salon choisi.',
    slash: '/config ➜ Starboard',
    apercu: { embed: { title: '⭐ 12 · mur de la gloire', desc: '« J’ai enfin monté mon PC de rêve, merci vos conseils ici ! » — @Membre, dans #entraide', color: '#fee75c', footer: 'Hoxera' } } },

  invites: { e: '📨', emote: 'hox_invites', icon: 'invites', cat: 'vie', tag: 'Qui amène qui, et ce que ça rapporte',
    aide: 'Suit les invitations de chaque membre, les récompense par paliers et tient un classement.',
    voit: '« @Membre a atteint 10 invitations : rôle « Ambassadeur » obtenu ! »',
    slash: '/invites · /config ➜ Invitations' },

  voicetemp: { e: '🎙️', emote: 'hox_vocal', icon: 'voicetemp', cat: 'vie', tag: 'Un salon vocal temporaire dans chaque catégorie',
    aide: 'Le membre crée son salon en rejoignant le salon modèle ; il disparaît quand tout le monde est parti.',
    voit: '« 🎙️ Vocal de @Membre » apparaît dans la catégorie, avec réglage du nom et du débit.',
    slash: '/config ➜ Vocaux temporaires' },

  lives: { e: '🔴', emote: 'hox_lives', icon: 'lives', cat: 'vie', tag: 'Twitch, YouTube, Kick et TikTok annoncés',
    aide: 'Surveillez vos streameurs et publiez un message dès qu’ils passent en direct.',
    voit: '« 🔴 @Pseudo est en live : « Soirée RP » — cliquez pour regarder. »',
    slash: '/config ➜ Annonces de live',
    apercu: { embed: { title: '🔴 En direct maintenant', desc: '**@Pseudo** — « Soirée RP » sur Twitch', color: '#9146ff', footer: 'Hoxera' },
      buttons: [{ label: 'Regarder le direct', style: 'violet' }] } },

  moderation: { e: '🛡️', emote: 'hox_mod', icon: 'moderation', cat: 'securite', tag: 'Auto-Mod, sanctions et échelle progressive',
    aide: 'Filtres automatiques (liens, majuscules, spam, mentions), liste de mots, sanctions progressives et exemptions.',
    voit: 'Le membre fautif reçoit un avertissement ; le salon reçoit la trace de la sanction.',
    slash: '/avertir · /bannir · /expulser · /config ➜ Modération' },

  blacklist: { e: '🔇', emote: 'hox_blacklist', icon: 'blacklist', cat: 'securite', tag: 'Des mots que personne n’a le droit d’écrire',
    aide: 'Liste de mots interdits, seuil par mot, suppression du message et sanction éventuelle.',
    voit: 'Le message disparaît et le membre reçoit « Votre message a été retiré. »',
    slash: '/config ➜ Liste noire' },

  antiraid: { e: '🚧', emote: 'hox_antiraid', icon: 'antiraid', cat: 'securite', tag: 'Verrouiller le serveur quand ça part en vrille',
    aide: 'Détecte les arrivées anormalement rapides et ferme les salons, puis rouvre quand le calme revient.',
    voit: '« 🚧 Serveur verrouillé par sécurité » pendant la crise.',
    slash: '/config ➜ Anti-raid',
    apercu: { embed: { title: '🚧 Serveur temporairement verrouillé', desc: 'Trop d’arrivées simultanées. Les salons sont fermés le temps de vérifier. Réessayez dans quelques minutes.', color: '#ed4245', footer: 'Hoxera' } } },

  antinuke: { e: '🚨', emote: 'hox_antinuke', icon: 'antinuke', cat: 'securite', tag: 'Un admin compromis ne peut rien casser',
    aide: 'Surveille les actions dangereuses (rôles supprimés, salons effacés, webhooks) et retire les pouvoirs en cas de dérive.',
    voit: 'Rien pour les membres ; l’équipe reçoit une alerte dans le salon de journal.',
    slash: '/config ➜ Anti-nuke' },

  logs: { e: '📜', emote: 'hox_journal', icon: 'logs', cat: 'securite', tag: 'Tout ce qui se passe, écrit au même endroit',
    aide: 'Un salon (ou plusieurs) par nature d’événement : messages, rôles, sanctions, connexion, configuration.',
    voit: 'Rien pour les membres ; les journaux vont aux modérateurs.',
    slash: '/config ➜ Journaux' },

  autoclean: { e: '🧹', emote: 'hox_autoclean', icon: 'autoclean', cat: 'securite', tag: 'Vider un salon sans faire exploser les limites',
    aide: 'Supprime les messages un par un, à intervalle réglable, jusqu’à la date choisie. La lenteur volontaire réduit fortement le risque de limitation par Discord.',
    voit: 'Le salon se vide progressivement, sans message du bot.',
    slash: '/config ➜ Nettoyage auto' },

  announcements: { e: '📅', emote: 'hox_annonce', icon: 'announcements', cat: 'publier', tag: 'Des annonces qui partent à la minute dite',
    aide: 'Rédigez une annonce, choisissez les salons et une date : le bot publie tout seul à l’heure prévue.',
    voit: 'Un message d’annonce dans les salons choisis, avec @role si vous l’autorisez.',
    slash: '/config ➜ Annonces',
    apercu: { embed: { title: '📅 Nouvelle édition ce soir', desc: 'Rassemblement à 21 h dans le salon général. Au programme : annonces, jeux et récompenses.', color: '#e07a5f', footer: 'Hoxera' },
      buttons: [{ label: 'Je serai là', style: 'vert' }, { label: 'Voir le programme', style: 'gris' }] } },

  sticky: { e: '📌', emote: 'hox_sticky', icon: 'sticky', cat: 'publier', tag: 'Un message qui reste en bas du salon',
    aide: 'Le message épinglé « vivant » est renvoyé en bas dès qu’on écrit, pour que l’info importante reste visible.',
    voit: 'Le rappel reste la dernière ligne visible du salon.',
    slash: '/config ➜ Message épinglé' },

  links: { e: '🔗', emote: 'hox_links', icon: 'links', cat: 'publier', notice: false, tag: 'Un panneau de liens cliquables, deux par ligne',
    aide: 'Titre, texte, image et boutons vers TikTok, YouTube, Instagram… dans l’encadré Discord.',
    voit: 'Un encadré avec vos boutons de liens.',
    slash: '/config ➜ Panneau de liens',
    apercu: { embed: { title: '🔗 Liens utiles', desc: 'N’hésitez pas à me suivre de partout !', color: '#e07a5f', footer: 'Hoxera' },
      buttons: [{ label: 'TikTok', style: 'gris' }, { label: 'YouTube', style: 'gris' }, { label: 'Instagram', style: 'gris' }, { label: 'Twitch', style: 'gris' }] } },

  embeds: { e: '🧱', emote: 'hox_embed', icon: 'embeds', cat: 'publier', notice: false, tag: 'Fabriquez vos encadrés, envoyez-les proprement',
    aide: 'Constructeur d’embed : titre, description, couleurs, image, pieds de page, boutons, puis envoi dans un salon.',
    voit: 'Le message que vous avez composé, tel quel.',
    slash: '/config ➜ Embed Builder' },

  server: { e: '⚙️', emote: 'hox_reglages', icon: 'server', cat: 'reglages', tag: 'Le socle : salons, rôles protégés, garde-fous',
    aide: 'Le socle commun à tous les modules : salons de référence, rôles protégés, sanctions de base et comportement du bot sur ce serveur.',
    voit: 'Rien directement : ce sont les règles appliquées par le bot.',
    slash: '/config ➜ Réglages serveur' },

  commands: { e: '🧩', emote: 'hox_commands', icon: 'commands', cat: 'bot', tag: 'Vos propres commandes, construites par blocs',
    aide: 'Déclencheur (préfixe, slash ou mot-clé), actions en glisser-déposer, restrictions par rôle, salon et temps d’attente.',
    voit: 'La commande que vous avez inventée, dans la liste /aide du serveur.',
    slash: '/config ➜ Commandes personnalisées' },

  modules: { e: '📦', emote: 'hox_modules', icon: 'modules', cat: 'bot', tag: 'Activez un paquet de commandes en un interrupteur',
    aide: 'Chaque module regroupe des commandes prêtes à l’emploi : vous l’allumez, il s’installe sur tous les serveurs.',
    voit: 'Les commandes correspondantes apparaissent dans le client Discord.',
    slash: '/config ➜ Modules' },

  health: { e: '🩺', emote: 'hox_health', icon: 'health', cat: 'bot', tag: 'Mémoire, base, sauvegardes, file d’attente',
    aide: 'L’état en direct du processus et les garde-fous, actualisés toutes les 30 secondes.',
    voit: 'Rien sur Discord : cet écran est pour vous.',
    slash: 'Aucune commande' },

  botsettings: { e: '⚙️', emote: 'hox_botsettings', icon: 'botsettings', cat: 'bot', tag: 'Préfixe, langue, token, sauvegardes du bot',
    aide: 'Réglages globaux du bot : préfixe par défaut, sauvegarde des données et redémarrage.',
    voit: 'Rien sur Discord : réglage global du bot.',
    slash: 'Aucune commande' },

  help: { e: '❓', emote: 'hox_aide', icon: 'help', cat: 'bot', tag: 'Bien démarrer et trouver de l’aide',
    aide: 'Trois étapes pour démarrer, la liste des modules et le lien du support.',
    voit: 'Rien sur Discord : ce guide est dans le tableau de bord.',
    slash: '/aide sur Discord' },

  rules: { e: '📖', emote: 'hox_rules', icon: 'rules', cat: 'support', tag: 'Le règlement que les membres acceptent avant d’entrer',
    aide: 'Vous écrivez vos règles en Markdown Discord, ou vous partez d’un modèle livré : le bot publie le panneau dans le salon que vous choisissez, avec un bouton, et donne le rôle à qui accepte.',
    voit: 'Un encadré de règlement dans le salon, un bouton « J’accepte les règles » en dessous, le rôle qui arrive au clic.',
    slash: 'Aucune commande · le panneau se publie et se met à jour depuis le tableau de bord',
    apercu: { embed: { title: '📜 Règlement · votre serveur',
      desc: '**1.** Restez courtois : insultes, harcèlement et propos haineux sont interdits.\n**2.** Pas de spam, pas de publicité en message privé.\n**3.** Un seul compte, un pseudo lisible.\n> Le staff tranche en dernier ressort.',
      color: '#5865F2',
      footer: 'En acceptant, vous obtenez le rôle vérifié et vous reconnaissez avoir lu ce règlement.' },
      buttons: [{ label: 'J’accepte les règles', style: 'vert' }] } },

  polls: { e: '🗳️', emote: 'hox_poll', icon: 'polls', cat: 'vie', tag: 'Le vrai sondage Discord, préparé et publié d’ici',
    aide: 'Question, jusqu’à 10 choix, durée de 1 heure à 32 jours, réponses multiples autorisées : le bot envoie le widget de vote natif de Discord, relit les résultats à la source et peut les clôturer plus tôt.',
    voit: 'Un message Discord avec ses cases à cocher, le compteur de votes, puis les barres de résultats à la fin.',
    slash: 'Aucune commande · le sondage se publie ici ; /poll reste le sondage rapide à boutons',
    apercu: { poll: { question: 'Soirée cinéma vendredi : quel film ?',
      options: ['Un film d’horreur', 'Un film de science-fiction', 'Un animé pour toute la famille', 'Peu importe, je viens pour l’ambiance'],
      duration: 48, allowMultiselect: false } } },
};

// ============================================================
// Jeu d'icônes de l'interface — Lucide (licence ISC), version 1.81.0
// ------------------------------------------------------------
// Contours uniquement, grille 24 × 24, trait 1,75, bouts arrondis.
// Aucune couleur en dur : tout est en `currentColor`, donc l'icône suit
// --ui-text-2 au repos, --ui-text au survol et l'orange à l'état actif,
// dans le thème sombre comme dans le thème clair.
//
// Un seul sprite, un seul rendu : plus de requête réseau, plus de PNG à
// charger. Les tracés sont copiés de `lucide-static/icons/<nom>.svg`.
//
// Trois noms demandés n'existent pas dans cette version ; l'équivalent
// le plus proche est indiqué en commentaire.
// ============================================================
Dashboard.ICONES_LUCIDE = {
  overview: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  tickets: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
  modmail: '<path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"/><rect x="2" y="4" width="20" height="16" rx="2"/>',
  transcripts: '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  welcome: '<path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  autoroles: '<path d="M10 15H6a4 4 0 0 0-4 4v2"/><path d="m14.305 16.53.923-.382"/><path d="m15.228 13.852-.923-.383"/><path d="m16.852 12.228-.383-.923"/><path d="m16.852 17.772-.383.924"/><path d="m19.148 12.228.383-.923"/><path d="m19.53 18.696-.382-.924"/><path d="m20.772 13.852.924-.383"/><path d="m20.772 16.148.924.383"/><circle cx="18" cy="15" r="3"/><circle cx="9" cy="7" r="4"/>',
  verification: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  rules: '<path d="M15 12h-5"/><path d="M15 8h-5"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/>',
  roles: '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m16 9-5.5 5.5L8 12"/>',
  suggestions: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  birthdays: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3"/><path d="M12 8v3"/><path d="M17 8v3"/><path d="M7 4h.01"/><path d="M12 4h.01"/><path d="M17 4h.01"/>',
  members: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/>',
  levels: '<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>',
  economy: '<path d="M13.744 17.736a6 6 0 1 1-7.48-7.48"/><path d="M15 6h1v4"/><path d="m6.134 14.768.866-.5 2 3.464"/><circle cx="16" cy="8" r="6"/>',
  shop: '<path d="m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18"/><path d="M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25"/><circle cx="18" cy="20" r="2"/><circle cx="8" cy="20" r="2"/>',
  giveaways: '<path d="M12 7v14"/><path d="M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8"/><path d="M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5"/><rect x="3" y="7" width="18" height="4" rx="1"/>',
  events: '<path d="M8 2v3"/><path d="M16 2v3"/><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M8 13h.01"/><path d="M12 13h.01"/><path d="M16 13h.01"/><path d="M8 17h.01"/><path d="M12 17h.01"/><path d="M16 17h.01"/>',
  quiz: '<path d="M12 18V5"/><path d="M15 13a4.17 4.17 0 01-3-4 4.17 4.17 0 01-3 4"/><path d="M17.707 6.294A3 3 0 1012 5a3 3 0 10-5.707 1.294"/><path d="M17.996 5.125a4 4 0 012.526 5.77"/><path d="M18 18a4 4 0 002-7.465"/><path d="M19.967 17.482a4 4 0 11-7.967.517 4 4 0 11-7.967-.517"/><path d="M6 18a4 4 0 01-2-7.465"/><path d="M6.004 5.125a4 4 0 00-2.526 5.77"/>',
  polls: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><rect x="7" y="13" width="9" height="4" rx="1"/><rect x="7" y="5" width="12" height="4" rx="1"/>',   // demandé « bar-chart-horizontal » (absent de 1.81.0)
  voicetemp: '<path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/>',
  starboard: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  invites: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
  lives: '<path d="M16.247 7.761a6 6 0 0 1 0 8.478"/><path d="M19.075 4.933a10 10 0 0 1 0 14.134"/><path d="M4.925 19.067a10 10 0 0 1 0-14.134"/><path d="M7.753 16.239a6 6 0 0 1 0-8.478"/><circle cx="12" cy="12" r="2"/>',
  stats: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  moderation: '<path d="m14 13-8.381 8.38a1 1 0 0 1-3.001-3l8.384-8.381"/><path d="m16 16 6-6"/><path d="m21.5 10.5-8-8"/><path d="m8 8 6-6"/><path d="m8.5 7.5 8 8"/>',
  blacklist: '<circle cx="12" cy="12" r="10"/><path d="M4.929 4.929 19.07 19.071"/>',
  antiraid: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',   // demandé « shield-alert » (absent de 1.81.0)
  antinuke: '<path d="M7 18v-6a5 5 0 1 1 10 0v6"/><path d="M5 21a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2z"/><path d="M21 12h1"/><path d="M18.5 4.5 18 5"/><path d="M2 12h1"/><path d="M12 2v1"/><path d="m4.929 4.929.707.707"/><path d="M12 12v6"/>',
  logs: '<path d="M14 2v5a1 1 0 001 1h5"/><path d="M14.5 22H18a2 2 0 002-2V8a2.4 2.4 0 00-.706-1.706l-3.588-3.588A2.4 2.4 0 0014 2H6a2 2 0 00-2 2v4.512"/><path d="M7 15.5v1.7l1 .625"/><circle cx="7" cy="17" r="5"/>',
  autoclean: '<path d="m16 22-1-4"/><path d="M19 14a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2h-3a1 1 0 0 1-1-1V4a2 2 0 0 0-4 0v5a1 1 0 0 1-1 1H6a2 2 0 0 0-2 2v1a1 1 0 0 0 1 1"/><path d="M19 14H5l-1.973 6.767A1 1 0 0 0 4 22h16a1 1 0 0 0 .973-1.233z"/><path d="m8 22 1-4"/>',
  announcements: '<path d="M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><path d="M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14"/><path d="M8 6v8"/>',
  sticky: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  links: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  embeds: '<rect width="18" height="7" x="3" y="3" rx="1"/><rect width="9" height="7" x="3" y="14" rx="1"/><rect width="5" height="7" x="16" y="14" rx="1"/>',
  server: '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>',
  commands: '<path d="M12 19h8"/><path d="m4 17 6-6-6-6"/>',
  modules: '<path d="M10 22V7a1 1 0 0 0-1-1H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5a1 1 0 0 0-1-1H2"/><rect x="14" y="2" width="8" height="8" rx="1"/>',
  health: '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/><path d="M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/>',
  botsettings: '<path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9 9.5a3 2.5 0 016 0c0 2-2 2-3 3.5"/><path d="M12 17h.01"/>',   // demandé « circle-help » (absent de 1.81.0)
  // Hors modules, mais même style : couronne, chevron du sélecteur, éclair.
  admin: '<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  avatar: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
};

// Rend une icône du sprite. `taille` en pixels, jamais d'émoji de secours.
Dashboard.svgIcone = (nom, taille = 20) => {
  const trace = Dashboard.ICONES_LUCIDE[nom] || Dashboard.ICONES_LUCIDE.help;
  return `<svg viewBox="0 0 24 24" width="${taille}" height="${taille}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${trace}</svg>`;
};

// Libellé lisible de chaque module (titres, recherche, aperçus).
Dashboard.MODULE_LABEL = Object.fromEntries(
  [...Dashboard.MODULES, ...Dashboard.BOT_MODULES].map(([id, ico, label]) => [id, label]));

// Icône du module, en SVG inline. Le nom `emoteFor` est conservé parce que
// dix-sept endroits l'appellent ; elle ne retourne plus d'image distante.
Dashboard.emoteFor = (moduleId) => {
  const meta = Dashboard.MODULE_META[moduleId];
  return meta && meta.icon ? Dashboard.svgIcone(meta.icon) : '';
};
// Une valeur absente ou illisible s'affiche « 0 », jamais « undefined ».
Dashboard.nombre = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
// v400 — Les tableaux economy et quiz_scores ne stockent QUE l'identifiant
// Discord (aucun pseudo en base). Afficher « <@123…> » brut ressemblait à un
// bug de gabarit ; on l'affiche donc comme un identifiant technique, en code,
// et on préfère le pseudo quand la ligne en contient un.
Dashboard.nomMembreTable = (ligne) => {
  const r = ligne || {};
  const nom = String(r.tag || r.username || '').trim();
  if (nom) return App.escapeHtml(nom);
  const id = String(r.user_id || '').trim();
  if (!id) return '—';
  return '<code class="dash-id">' + App.escapeHtml(id) + '</code>';
};
Dashboard.moduleMeta = (moduleId) => Dashboard.MODULE_META[Dashboard.MODULE_ALIASES[moduleId] || moduleId] || null;
Dashboard.categoryOf = (moduleId) => (Dashboard.moduleMeta(moduleId) || {}).cat || 'decouvrir';
Dashboard.modulesOf = (category, list = Dashboard.MODULES) => list.filter(([id]) => Dashboard.categoryOf(id) === category);
// Pastille d'icône d'un module : un seul SVG, aucun repli et aucun émoji.
Dashboard.iconCell = (moduleId, _emoji, cls = 'ico') => {
  const meta = Dashboard.MODULE_META[moduleId];
  const nom = meta && meta.icon ? meta.icon : 'help';
  return `<span class="${cls}">${Dashboard.svgIcone(nom)}</span>`;
};

// Composant partagé : carte de sélection du serveur (style DraftBot).
// Grille de sélection de serveurs (façon DraftBot) : grandes cartes avec
// bannière, icône en recouvrement, stats et état du bot. Recherche dès 9 serveurs.
Dashboard.openServerPicker = () => {
  const guilds = Dashboard.state.discordGuilds || [];
  const wantSearch = guilds.length > 8;
  const initialOf = (name) => (String(name || '?').trim()[0] || '?').toUpperCase();
  App.modal(`
    <div class="sp-picker" id="sp-picker">
      <div class="sp-head">
        <div class="sp-head-copy">
          <h2>Choisissez un serveur</h2>
          <p>${guilds.length} serveur${guilds.length > 1 ? 's' : ''}, ${guilds.filter((g) => g.hasBot).length} avec Hoxera</p>
        </div>
        ${wantSearch ? '<input type="text" class="sp-search" placeholder="🔍 Rechercher un serveur…" aria-label="Rechercher un serveur" />' : ''}
        <button type="button" class="sp-close" aria-label="Fermer">×</button>
      </div>
      <div class="modal-body sp-grid-wrap">
        <div class="sp-grid">
          ${guilds.map((g) => `
          <button type="button" class="sp-card${g.id === Dashboard.state.guildId ? ' is-current' : ''}" data-gid="${App.escapeHtml(g.id)}" data-name="${App.escapeHtml(String(g.name || '').toLowerCase())}">
            <span class="sp-banner" style="${g.banner ? `background-image:url('${App.escapeHtml(g.banner)}')` : ''}">
              ${g.id === Dashboard.state.guildId ? '<span class="sp-current-tag">✓ Serveur actif</span>' : ''}
              ${g.canManage ? '' : '<span class="sp-ro">Lecture seule</span>'}
            </span>
            <span class="sp-body">
              <span class="sp-ico">${g.icon ? `<img src="${App.escapeHtml(g.icon)}" alt="" data-fb-text="${App.escapeHtml(g.name)}" />` : `<span>${App.escapeHtml(initialOf(g.name))}</span>`}</span>
              <span class="sp-txt">
                <b title="${App.escapeHtml(g.name)}">${App.escapeHtml(g.name)}</b>
                <small>${g.hasBot ? (g.members ? `${App.escapeHtml(String(g.members))} membres` : 'Hoxera présent') : 'Hoxera absent (inviter)'}</small>
              </span>
              <span class="sp-mark">${g.hasBot ? '→' : '＋'}</span>
            </span>
          </button>`).join('')}
        </div>
      </div>
    </div>`, true);
  const picker = document.querySelector('#sp-picker');
  if (!picker) return;
  picker.querySelector('.sp-close').onclick = () => App.closeModal();
  picker.closest('.modal-overlay')?.addEventListener('mousedown', (e) => {
    if (e.target.classList && e.target.classList.contains('modal-overlay')) App.closeModal();
  });
  const search = picker.querySelector('.sp-search');
  if (search) {
    search.oninput = () => {
      const q = search.value.trim().toLowerCase();
      picker.querySelectorAll('.sp-card').forEach((card) => {
        card.style.display = !q || (card.dataset.name || '').includes(q) ? '' : 'none';
      });
    };
  }
  picker.querySelectorAll('.sp-card').forEach((card) => {
    card.onclick = async () => {
      const g = guilds.find((x) => x.id === card.dataset.gid);
      if (!g) return;
      if (!g.hasBot) { App.openInvite(Dashboard.state.bot.invite_url); App.toast('Ajoutez le bot sur ce serveur pour le configurer.'); return; }
      if (!g.canManage) { App.toast('Lecture seule : il vous faut la permission Discord « Administrateur » ou être propriétaire du serveur.', 'error'); return; }
      App.closeModal();
      await Dashboard.selectGuild(g.id);
    };
  });
};

// La carte serveur de la sidebar ouvre la grande grille de sélection.
Dashboard.serverPicker = () => {
  const guilds = Dashboard.state.discordGuilds || [];
  const cur = guilds.find((g) => g.id === Dashboard.state.guildId);
  const initial = cur ? (cur.name || '?').trim()[0].toUpperCase() : '';
  const pick = App.el(`
    <div class="dash-server-card" title="Changer de serveur" role="button" tabindex="0">
      ${cur && cur.icon
        ? `<img src="${App.escapeHtml(cur.icon)}" alt="" data-fb-text="${App.escapeHtml(cur.name || 'S')}" />`
        : `<span class="srv-fallback">${App.escapeHtml(initial)}</span>`}
      <div class="srv-txt">
        <span class="srv-label">Serveur</span>
        <b title="${cur ? App.escapeHtml(cur.name) : 'Choisir un serveur…'}">${cur ? App.escapeHtml(cur.name) : 'Choisir un serveur…'}</b>
      </div>
      <span class="srv-caret" aria-hidden="true"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16"><path d="M6.4 9.6 12 15.2l5.6-5.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
    </div>`);
  const open = () => Dashboard.openServerPicker();
  pick.addEventListener('click', open);
  pick.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
  });
  return pick;
};

// ▼ v170 — Indicateur « la liste continue en dessous » : sans lui, une liste
// défilable (sidebar desktop, tiroir des modules mobile) paraît coupée net
// et les éléments du bas semblent « cachés ». Le bouton colle au bas de la
// zone visible, indique qu'il y a une suite et y amène d'un simple toucher.
Dashboard.mountScrollHint = (container, label) => {
  if (!container) return;
  let hint = null;
  for (const child of container.children) { if (child.classList && child.classList.contains('scroll-hint')) { hint = child; break; } }
  if (!hint) {
    hint = App.el('<button class="scroll-hint" type="button"></button>');
    hint.onclick = () => container.scrollTo({ top: container.scrollTop + container.clientHeight * 0.85, behavior: 'smooth' });
    // Le contenu est fabriqué UNE fois. update() ne touche plus qu'à la classe :
    // avant, chaque événement de défilement reconstruisait l'icône et le texte,
    // donc le navigateur refaisait la mise en page du SVG à chaque pixel.
    hint.innerHTML = `<span class="scroll-hint-grad" aria-hidden="true"></span>`
      + Dashboard.svgIcone('chevron', 14)
      + `<span>${App.texte(label)}</span>`;
    container.appendChild(hint);
  }
  const update = () => {
    const reste = container.scrollHeight - container.clientHeight - container.scrollTop;
    hint.classList.toggle('on', reste > 60);
  };
  if (!container.__scrollHintBound) {
    container.addEventListener('scroll', update, { passive: true });
    container.__scrollHintBound = true;
  }
  // La barre est reconstruite (donc sa hauteur change) à chaque changement de
  // serveur, de mode compact ou d'orientation : on réévalue sans minuterie.
  if (typeof ResizeObserver === 'function') {
    // renderSide vide la barre puis la reconstruit : on repose l'observation
    // à chaque passage, sinon elle garde une référence aux nœuds supprimés.
    if (container.__scrollHintObserve) container.__scrollHintObserve.disconnect();
    const ro = new ResizeObserver(update);
    ro.observe(container);
    for (const n of container.children) { if (n !== hint) ro.observe(n); }
    container.__scrollHintObserve = ro;
  }
  container.__scrollHintUpdate = update;
  update();
};

Dashboard.renderSide = (aside) => {
  // La position de lecture est conservée : rendre la barre ne doit pas ramener
  // en haut. On la relit après reconstruction, au même endroit de la liste.
  const scrollAvant = aside.scrollTop;
  aside.innerHTML = '';

  // Une seule source : la variable locale. Plus aucun Dashboard.state.bot.xxx
  // en direct, sinon un bot renommé ou sans avatar laissait des trous.
  const bot = Dashboard.state.bot || {};
  const nomBot = bot.name || 'Hoxera';

  const brandAvatar = bot.avatar_url
    ? `<img class="dash-side-brand-avatar" src="${App.escapeHtml(bot.avatar_url)}" alt="" />`
    : `<span class="dash-side-brand-avatar fallback">${Dashboard.svgIcone('avatar', 16)}</span>`;
  aside.appendChild(App.el(`<div class="dash-side-brand">${brandAvatar}<div class="dash-side-brand-copy"><b>${App.escapeHtml(nomBot)}</b><span>Gestion du bot</span></div></div>`));
  const sideBrandImage = aside.querySelector('.dash-side-brand-avatar:not(.fallback)');
  if (sideBrandImage) sideBrandImage.onerror = () => sideBrandImage.replaceWith(App.el(`<span class="dash-side-brand-avatar fallback">${Dashboard.svgIcone('avatar', 16)}</span>`));
  aside.appendChild(Dashboard.serverPicker());

  // Une seule fabrique pour les entrées de module : aria-current, libellé
  // enveloppé dans .lbl (masqué en mode compact) et icône du sprite.
  const entree = (id, label, extraClasse = '') => {
    const actif = Dashboard.state.module === id;
    const b = App.el(`<button class="dash-side-item ${extraClasse} ${actif ? 'active' : ''}"${actif ? ' aria-current="page"' : ''} data-m="${id}">${Dashboard.iconCell(id)}<span class="lbl">${App.escapeHtml(label)}</span></button>`);
    b.onclick = () => Dashboard.setModule(id);
    return b;
  };

  // Le menu suit les familles du catalogue. Les modules d'administration ne
  // sont pas dans cette boucle : ils ont leur bloc, une seule fois, plus bas.
  Dashboard.CATEGORIES.forEach(([cle, titre]) => {
    const items = Dashboard.modulesOf(cle, Dashboard.MODULES);
    if (!items.length) return;
    aside.appendChild(App.el(`<div class="dash-side-section">${App.escapeHtml(titre)}</div>`));
    items.forEach(([id, , label]) => aside.appendChild(entree(id, label)));
  });

  // Administrateur global : dépend du compte fondateur, jamais du serveur.
  if (App.state.user && App.state.user.is_admin) {
    const platformAdmin = App.el(`<button class="dash-side-item dash-global-admin" data-platform-admin="true" title="Administration globale de Hoxera"><span class="ico">${Dashboard.svgIcone('admin')}</span><span class="lbl">Administrateur global</span></button>`);
    platformAdmin.onclick = () => App.router.go('/admin');
    aside.appendChild(platformAdmin);

    aside.appendChild(App.el(`<div class="dash-side-section">Administration du bot</div>`));
    Dashboard.BOT_MODULES.forEach(([id, , label]) => aside.appendChild(entree(id, label)));
  }

  // v396 — les deux pages légales, discrètes, sous la liste des modules.
  aside.appendChild(App.el(`<div class="dash-side-legal">
    <a href="/terms" target="_blank" rel="noopener">Conditions</a>
    <a href="/privacy" target="_blank" rel="noopener">Confidentialité</a>
  </div>`));

  Dashboard.mountScrollHint(aside, 'La suite des modules');
  aside.scrollTop = scrollAvant;
};

Dashboard.setModule = (id, options = {}) => {
  let next = String(id || 'overview');
  next = Dashboard.MODULE_ALIASES[next] || next;
  if (Dashboard.BOT_MODULES.some((m) => m.id === next) && !(App.state.user && App.state.user.is_admin)) {
    next = 'overview';
  }
  const current = String(Dashboard.state.module || 'overview');
  if (next === current) return;
  if (!options.fromBack) {
    if (next === 'overview') {
      Dashboard.state.moduleHistory = [];
    } else {
      const history = Array.isArray(Dashboard.state.moduleHistory) ? Dashboard.state.moduleHistory : [];
      if (history[history.length - 1] !== current) history.push(current);
      Dashboard.state.moduleHistory = history.slice(-20);
    }
  }
  Dashboard.state.module = next;
  try { localStorage.setItem('hx-module', next); } catch {}
  Dashboard.scrollToTop();
  Dashboard.refresh();
};

Dashboard.goBack = () => {
  const history = Array.isArray(Dashboard.state.moduleHistory) ? Dashboard.state.moduleHistory : [];
  const previous = history.pop() || 'overview';
  Dashboard.state.moduleHistory = history;
  Dashboard.setModule(previous, { fromBack: true });
};

// ---------------------- Navigation basse (mode Android) ----------------------
// 4 destinations principales + « Plus » qui ouvre la liste complète
// des modules dans une feuille glissante (comme une app Android).
Dashboard.BNav = [
  ['overview', '', 'Accueil'],
  ['tickets', '', 'Tickets'],
  ['members', '', 'Membres'],
  ['stats', '', 'Stats'],
];

Dashboard.renderBottomNav = (nav) => {
  if (!nav) return;
  nav.innerHTML = '';
  const cur = Dashboard.state.module;
  Dashboard.BNav.forEach(([id, ico, label]) => {
    const b = App.el(`
      <button class="bnav-item ${cur === id ? 'active' : ''}" data-bnav="${id}" aria-label="${label}" ${cur === id ? 'aria-current="page"' : ''}>
        ${Dashboard.iconCell(id, ico, 'bnav-ico')}
        <span class="bnav-label">${label}</span>
      </button>`);
    b.onclick = () => Dashboard.setModule(id);
    nav.appendChild(b);
  });
  const more = App.el(`
    <button class="bnav-item" data-more aria-label="Plus de modules">
      <span class="bnav-ico" aria-hidden="true">${App.glyphe('menu', { taille: 18 })}</span>
      <span class="bnav-label">Plus</span>
    </button>`);
  more.onclick = () => Dashboard.openMoreSheet();
  nav.appendChild(more);
};

// Feuille « Plus » : tous les modules, groupés, en bas de l'écran.
Dashboard.openMoreSheet = () => {
  const bot = Dashboard.state.bot;
  const isAdmin = App.state.user && App.state.user.is_admin;
  const row = ([id, ico, label]) => `
    <button class="sheet-item ${Dashboard.state.module === id ? 'active' : ''}" data-sheet="${id}">
      ${Dashboard.iconCell(id, ico, 'sheet-ico')}<span class="lbl">${App.escapeHtml(label)}</span>
    </button>`;
  const groupes = Dashboard.CATEGORIES
    .map(([cle, titre]) => [titre, Dashboard.modulesOf(cle)])
    .filter(([, items]) => items.length);
  App.modal(`
    <div class="modal-header" style="border:none">
      <h3>Modules</h3>
      <button class="x-btn" data-close aria-label="Fermer" type="button">×</button>
    </div>
    <div class="modal-body" style="padding-top:0">
      <div class="dash-label" style="margin-top:0">Serveur sélectionné${bot && bot.guildName ? ` (${App.escapeHtml(bot.guildName)})` : ''}</div>
      ${groupes.map(([titre, items]) => `
        <div class="dash-label" style="margin-top:16px">${titre}</div>
        <div class="sheet-grid">${items.map(row).join('')}</div>`).join('')}
      ${isAdmin ? `
        <div class="dash-label" style="margin-top:16px">Administration du bot</div>
        <div class="sheet-grid">${Dashboard.BOT_MODULES.map(row).join('')}</div>` : ''}
    </div>
  `);
  document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = App.closeModal; });
  document.querySelectorAll('[data-sheet]').forEach((b) => {
    b.onclick = () => {
      App.closeModal();
      Dashboard.setModule(b.dataset.sheet);
    };
  });
};

// Re-rend le module courant (après une sauvegarde)
Dashboard.refresh = () => {
  const shell = Dashboard.state.shell || document.querySelector('.bot-shell');
  if (!shell) return;
  const aside = shell.querySelector('.dash-side');
  if (aside) Dashboard.renderSide(aside);
  const bnav = shell.querySelector('.dash-bnav');
  if (bnav) Dashboard.renderBottomNav(bnav);
  const topbar = shell.querySelector('.dash-topbar');
  if (topbar && Dashboard.state.discordGuilds) Dashboard.renderTopbar(topbar, Dashboard.state.discordGuilds);
  Dashboard.renderContent(shell.querySelector('#dash-content'));
};

// ---------------------- 🔍 Palette de commandes (Ctrl+K) ----------------------
// Le raccourci des pros : cherche un module ou un serveur et saute dessus.
Dashboard.openPalette = () => {
  if (document.querySelector('#dash-palette')) return;
  const guilds = (Dashboard.state.discordGuilds || []).filter((g) => g.hasBot && g.canManage);
  const entries = [
    ...Dashboard.MODULES.map(([id, ico, label]) => ({ kind: 'module', id, ico, label, sub: Dashboard.CATEGORY_LABEL[Dashboard.categoryOf(id)] || 'Module' })),
    ...((App.state.user && App.state.user.is_admin) ? Dashboard.BOT_MODULES.map(([id, ico, label]) => ({ kind: 'module', id, ico, label, sub: 'Administration du bot' })) : []),
    ...guilds.map((g) => ({ kind: 'guild', id: g.id, ico: '', label: g.name, sub: 'Changer de serveur' })),
  ];
  const ov = App.el(`
    <div id="dash-palette" class="dash-palette-overlay">
      <div class="dash-palette">
        <input type="text" placeholder="Chercher un module ou un serveur…" />
        <div class="dp-list"></div>
        <div class="dp-hint">↑↓ naviguer, Entrée pour ouvrir, Échap pour fermer</div>
      </div>
    </div>`);
  document.body.appendChild(ov);
  const input = ov.querySelector('input');
  const list = ov.querySelector('.dp-list');
  let sel = 0; let shown = [];
  const close = () => ov.remove();
  const go = (e) => {
    close();
    if (!e) return;
    if (e.kind === 'guild') Dashboard.selectGuild(e.id);
    else Dashboard.setModule(e.id);
  };
  const renderList = () => {
    const q = input.value.trim().toLowerCase();
    shown = entries.filter((e) => !q || e.label.toLowerCase().includes(q)).slice(0, 9);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    list.innerHTML = '';
    if (!shown.length) { list.appendChild(App.el(`<div class="dp-empty">Aucun résultat</div>`)); return; }
    shown.forEach((e, i) => {
      const row = App.el(`<button class="dp-item ${i === sel ? 'sel' : ''}"><span class="dp-ico">${Dashboard.svgIcone((Dashboard.MODULE_META[e.id] || {}).icon || 'help', 18)}</span><span class="dp-label">${App.escapeHtml(e.label)}</span><span class="dp-sub">${App.escapeHtml(e.sub)}</span></button>`);
      row.onclick = () => go(e);
      row.onmouseenter = () => { sel = i; renderList(); };
      list.appendChild(row);
    });
  };
  input.oninput = () => { sel = 0; renderList(); };
  input.onkeydown = (ev) => {
    if (ev.key === 'Escape') { close(); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); sel = Math.min(sel + 1, shown.length - 1); renderList(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); sel = Math.max(sel - 1, 0); renderList(); }
    else if (ev.key === 'Enter') { ev.preventDefault(); go(shown[sel]); }
  };
  ov.onclick = (ev) => { if (ev.target === ov) close(); };
  renderList();
  setTimeout(() => input.focus(), 30);
};
if (!window.__hxPaletteKey) {
  window.__hxPaletteKey = true;
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && Dashboard.state && Dashboard.state.shell) {
      e.preventDefault();
      Dashboard.openPalette();
    }
  });
}

// ---------------------- 🎨 Accent personnalisable ----------------------
Dashboard.ACCENTS = [
  ['Argile', '#E07A5F', '#C95B49'],
  ['Océan', '#3B82F6', '#1677B7'],
  ['Sauge', '#57A773', '#2D8A68'],
  ['Moutarde', '#D99A32', '#B96D2E'],
  ['Prune', '#9B6BB3', '#70458E'],
  ['Rouge', '#D95459', '#A93642'],
];
Dashboard.applyAccent = (name) => {
  const acc = Dashboard.ACCENTS.find((a) => a[0] === name) || Dashboard.ACCENTS[0];
  const r = document.documentElement;
  const hex = String(acc[1] || '#e07a5f').replace('#', '');
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  const n = parseInt(full, 16);
  const rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  r.style.setProperty('--d-accent', acc[1]);
  r.style.setProperty('--d-accent2', acc[2]);
  r.style.setProperty('--d-accent-rgb', rgb);
  r.style.setProperty('--d-glow', acc[1] + '59');
  try {
    localStorage.setItem('hx-accent', acc[0]);
    localStorage.setItem('hx-accent-v2', acc[0]);
  } catch {}
};
// La nouvelle direction visuelle démarre en Argile. L'ancien choix Blurple
// ne doit pas réinjecter automatiquement l'ancienne palette violette ; les
// choix faits depuis cette version restent ensuite mémorisés.
try {
  const legacyAccent = localStorage.getItem('hx-accent');
  const savedAccent = localStorage.getItem('hx-accent-v2') || (legacyAccent && legacyAccent !== 'Blurple' ? legacyAccent : 'Argile');
  Dashboard.applyAccent(savedAccent);
} catch {}

// /🔔 Popovers : un clic sur l'icône ouvre, un second clic ou un clic
// ailleurs ferme. Le gestionnaire unique évite les panneaux « collés » lors
// des re-rendus de la topbar et fonctionne aussi sur écran tactile.
Dashboard.closePopovers = (except = null) => {
  document.querySelectorAll('.dash-accent-pop, .dash-bell-pop').forEach((pop) => {
    if (pop !== except) {
      pop.hidden = true;
      if (pop.id === 'dash-bell-pop') document.querySelector('#d-bell')?.setAttribute('aria-expanded', 'false');
      if (pop.id === 'dash-accent-pop') document.querySelector('#d-accent')?.setAttribute('aria-expanded', 'false');
    }
  });
};

// Un panneau ouvert sur ordinateur reste sous son bouton quand la fenêtre
// change de taille ou défile. En mode téléphone, le CSS le transforme en
// feuille flottante pleine largeur au-dessus de la navigation basse.
if (!window.__hxTopbarPopoverPosition) {
  window.__hxTopbarPopoverPosition = true;
  const reposition = () => {
    Dashboard.positionTopbarPopover(document.querySelector('#dash-bell-pop:not([hidden])'), document.querySelector('#d-bell'));
    Dashboard.positionTopbarPopover(document.querySelector('#dash-accent-pop:not([hidden])'), document.querySelector('#d-accent'));
  };
  window.addEventListener('resize', reposition, { passive: true });
  window.addEventListener('scroll', reposition, { passive: true, capture: true });
}
if (!window.__hxPopoverDismiss) {
  window.__hxPopoverDismiss = true;
  document.addEventListener('click', (event) => {
    const inside = event.target && event.target.closest
      ? event.target.closest('#d-bell, .dash-bell-pop, #d-accent, .dash-accent-pop')
      : null;
    if (!inside) Dashboard.closePopovers();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') Dashboard.closePopovers();
  });
}

// ---------------------- 🌍 Centre serveurs (choix visuel, façon panel pro) ----------------------
Dashboard.renderServerGrid = (content) => {
  const guilds = Dashboard.state.discordGuilds || [];
  const botName = (Dashboard.state.bot && Dashboard.state.bot.name) || 'Hoxera';
  const withBot = guilds.filter((g) => g.hasBot).length;
  const ready = guilds.filter((g) => g.hasBot && g.canManage).length;
  const toInvite = guilds.filter((g) => !g.hasBot).length;
  content.innerHTML = '';
  const wrap = App.el(`
    <div class="srv-grid-page srv-center">
      <div class="srv-grid-head">
        <span class="srv-kicker">Mes serveurs</span>
        <h2>Choisissez un serveur</h2>
        <p>Cliquez sur un serveur pour le configurer, ou invitez ${App.escapeHtml(botName)}.</p>
        <div class="srv-head-meta">
          <span><b>${guilds.length}</b> serveur${guilds.length > 1 ? 's' : ''}</span>
          <span><b>${withBot}</b> avec le bot</span>
          <span><b>${ready}</b> prêt${ready > 1 ? 's' : ''} à configurer</span>
        </div>
        <div class="srv-toolbar">
          <input type="search" class="srv-search" placeholder="🔍 Rechercher un serveur…" aria-label="Rechercher un serveur" ${guilds.length ? '' : 'disabled'} />
          <button type="button" class="dash-btn dash-btn-primary" id="srv-invite">Ajouter le bot</button>
        </div>
        <div class="srv-filters" role="tablist" aria-label="Filtrer les serveurs">
          <button type="button" class="srv-filter is-on" data-f="all">Tous <small>${guilds.length}</small></button>
          <button type="button" class="srv-filter" data-f="ready">À configurer <small>${ready}</small></button>
          <button type="button" class="srv-filter" data-f="invite">À inviter <small>${toInvite}</small></button>
        </div>
      </div>
      <div class="srv-grid"></div>
      <div class="srv-empty" hidden>Aucun serveur ne correspond.</div>
    </div>`);
  const grid = wrap.querySelector('.srv-grid');
  const empty = wrap.querySelector('.srv-empty');
  const search = wrap.querySelector('.srv-search');
  let filter = 'all';
  const inviteBtn = wrap.querySelector('#srv-invite');
  if (inviteBtn) inviteBtn.onclick = () => App.openInvite(Dashboard.state.bot.invite_url);

  const matches = (g, q) => {
    if (filter === 'ready' && !(g.hasBot && g.canManage)) return false;
    if (filter === 'invite' && g.hasBot) return false;
    if (q && !(g.name || '').toLowerCase().includes(q)) return false;
    return true;
  };

  const paint = () => {
    const q = String(search.value || '').trim().toLowerCase();
    grid.innerHTML = '';
    let shown = 0;
    guilds.forEach((g) => {
      if (!matches(g, q)) return;
      shown += 1;
      const initial = (g.name || '?').trim()[0].toUpperCase();
      const members = g.members ? `${g.members} membre${g.members > 1 ? 's' : ''}` : (g.hasBot ? `${botName} présent` : 'Bot absent');
      const boosts = g.boosts ? `, ${g.boosts} boost${g.boosts > 1 ? 's' : ''}` : '';
      const card = App.el(`
        <button type="button" class="srv-card ${g.hasBot ? '' : 'no-bot'}" data-gid="${App.escapeHtml(g.id)}" data-name="${App.escapeHtml(String(g.name || '').toLowerCase())}">
          <span class="srv-card-banner">
            ${g.banner ? '' : `<span class="srv-card-fallback-bg">${App.escapeHtml(initial)}</span>`}
          </span>
          <span class="srv-card-body">
            ${g.icon
              ? `<img src="${App.escapeHtml(g.icon)}" alt="" data-fb-text="${App.escapeHtml(g.name)}" />`
              : `<span class="srv-card-fallback">${App.escapeHtml(initial)}</span>`}
            <span class="srv-card-txt">
              <b title="${App.escapeHtml(g.name)}">${App.escapeHtml(g.name)}</b>
              <small>${App.escapeHtml(members + boosts)}</small>
            </span>
            ${g.hasBot
              ? (g.canManage ? '<span class="srv-badge ok">Configurer</span>' : '<span class="srv-badge">Lecture seule</span>')
              : '<span class="srv-badge invite">Inviter le bot</span>'}
          </span>
        </button>`);
      if (g.banner) {
        const bannerEl = card.querySelector('.srv-card-banner');
        if (bannerEl) bannerEl.style.backgroundImage = 'url("' + String(g.banner).replace(/["'()\\]/g, '') + '")';
      }
      card.onclick = () => {
        if (!g.hasBot) { App.openInvite(Dashboard.state.bot.invite_url); App.toast('Ajoutez le bot puis revenez : le serveur sera configurable.'); return; }
        if (!g.canManage) { App.toast('Il vous faut la permission Discord « Administrateur » ou être propriétaire du serveur.', 'error'); return; }
        Dashboard.selectGuild(g.id);
      };
      grid.appendChild(card);
    });
    empty.hidden = shown > 0;
  };

  wrap.querySelectorAll('.srv-filter').forEach((btn) => {
    btn.onclick = () => {
      filter = btn.dataset.f || 'all';
      wrap.querySelectorAll('.srv-filter').forEach((b) => b.classList.toggle('is-on', b === btn));
      paint();
    };
  });
  search.oninput = paint;
  paint();
  content.appendChild(wrap);
};

// ---------------------- 🔔 Centre de notifications ----------------------
Dashboard.loadNotifications = async () => {
  const { bot, guildId } = Dashboard.state;
  if (!guildId) return { warnings: [], infos: [] };
  try { return await App.api(`/bots/${bot.id}/guilds/${guildId}/notifications`); }
  catch { return { warnings: [], infos: [] }; }
};

// ---------------------- Barre du haut ----------------------
// Les panneaux de la topbar sont montés dans le body (portal) : sur téléphone
// ils ne sont jamais coupés par la barre d'actions horizontale ni cachés sous
// le contenu. Sur ordinateur, leur position est recalée sous le bouton.
Dashboard.removeTopbarPortals = () => {
  document.querySelectorAll('[data-dash-topbar-popover="true"]').forEach((node) => node.remove());
};

Dashboard.removeMobileDrawers = () => {
  document.querySelectorAll('[data-dash-mobile-layer="true"]').forEach((node) => node.remove());
};

Dashboard.positionTopbarPopover = (popover, button) => {
  if (!popover || popover.hidden || !button) return;
  // Interface compacte : écran étroit OU appareil tactile en paysage
  // (téléphone tourné : la sidebar desktop y coupe la liste des modules)
  const isMobile = window.matchMedia
    ? window.matchMedia(Dashboard.MQ_ECRAN_ETROIT).matches
    : window.innerWidth <= 700;
  if (isMobile) {
    ['top', 'right', 'bottom', 'left'].forEach((property) => popover.style.removeProperty(property));
    return;
  }
  const rect = button.getBoundingClientRect();
  popover.style.top = `${Math.round(rect.bottom + 8)}px`;
  popover.style.right = `${Math.max(12, Math.round(window.innerWidth - rect.right))}px`;
};

Dashboard.renderTopbar = (topbar, discordGuilds) => {
  if (!topbar) return;
  Dashboard.removeTopbarPortals();
  Dashboard.removeMobileDrawers();
  const bot = Dashboard.state.bot;
  const cur = discordGuilds.find((g) => g.id === Dashboard.state.guildId);
  const needsInvite = discordGuilds.some((g) => g.canManage && !g.hasBot);
  const all = [...Dashboard.MODULES, ...Dashboard.BOT_MODULES];
  const mod = all.find(([id]) => id === Dashboard.state.module) || ['', '', 'Vue d\'ensemble'];
  // La pastille du fil d'Ariane reprend le pictogramme du module. Avant, elle
  // recevait la colonne 2 du catalogue — vide depuis la refonte — et restait
  // une case grise sans contenu.
  const crumbIco = Dashboard.svgIcone((Dashboard.MODULE_META[mod[0]] || {}).icon || 'help', 22);
  topbar.innerHTML = `
    <div class="dash-mobile-bar" aria-label="Navigation mobile">
      <button class="dash-mobile-navbtn" id="d-mobile-menu" type="button" aria-label="Ouvrir le menu principal" aria-expanded="false">${App.glyphe('menu', { taille: 26 })}</button>
      <div class="dash-mobile-brand">
        ${bot.avatar_url ? `<img src="${App.escapeHtml(bot.avatar_url)}" alt="" data-fb-text="${App.escapeHtml(bot.name || 'Hoxera')}" />` : '<img src="/icons/hoxera-robot-mark.svg" alt="Logo Hoxera" />'}
        <b>${App.escapeHtml(bot.name || 'Hoxera')}</b>
      </div>
      <button class="dash-mobile-navbtn" id="d-mobile-modules" type="button" aria-label="Ouvrir les serveurs et modules" aria-expanded="false">${App.glyphe('grille', { taille: 26 })}</button>
    </div>
    <div class="dash-crumb">
      ${crumbIco ? `<span class="crumb-ico">${crumbIco}</span>` : ''}
      <div class="crumb-txt">
        <b>${App.escapeHtml(mod[2])}</b>
        <span>${cur ? App.escapeHtml(cur.name) : 'Aucun serveur sélectionné'}</span>
      </div>
    </div>
    <div class="dash-topbar-actions" aria-label="Actions rapides du tableau de bord">
      <div class="dash-accent-wrap">
        <button class="dash-iconbtn" id="d-bell" data-tip="Notifications" aria-label="Notifications" aria-controls="dash-bell-pop" aria-expanded="false">${App.glyphe('cloche', { taille: 16 })}<span class="bell-badge" hidden></span></button>
      </div>
      <button class="dash-iconbtn" id="d-theme" data-tip="Mode clair / sombre" aria-label="Changer le thème"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M12 3.8a8.2 8.2 0 0 1 0 16.4Z" fill="currentColor" stroke="none"/></svg></button>
      <button class="dash-iconbtn" id="d-palette" data-tip="Recherche rapide (Ctrl+K)" aria-label="Rechercher un module ou un serveur"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="10.6" cy="10.6" r="6.2"/><path d="M15.2 15.2 20 20"/></svg></button>
      <button class="dash-iconbtn" id="d-refresh" data-tip="Actualiser le module" aria-label="Actualiser le module"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M19.4 12a7.4 7.4 0 1 1-2.2-5.3"/><path d="M18.2 3.4v3.6h-3.6"/></svg></button>
      <div class="dash-accent-wrap">
        <button class="dash-iconbtn" id="d-accent" data-tip="Couleur du tableau de bord" aria-label="Choisir la couleur du tableau de bord" aria-controls="dash-accent-pop" aria-expanded="false"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.6a8.4 8.4 0 0 0 0 16.8c1.4 0 2-.9 2-1.9s-.7-1.6-.7-2.4c0-1 .8-1.7 1.9-1.7h1.7a3.5 3.5 0 0 0 3.5-3.6A8.3 8.3 0 0 0 12 3.6Z"/><circle cx="8.2" cy="9.2" r="1.1"/><circle cx="12.6" cy="7.2" r="1.1"/><circle cx="16.6" cy="9.8" r="1.1"/></svg></button>
      </div>
      ${needsInvite ? `<button class="dash-btn" id="d-invite2" aria-label="Ajouter le bot au serveur">Ajouter le bot</button>` : ''}
    </div>
  `;

  // Sur mobile la sidebar est masquée : le sélecteur de serveur vit ici
  const mobilePick = Dashboard.serverPicker();
  mobilePick.classList.add('topbar-pick');
  topbar.appendChild(mobilePick);

  // Portals : sortir les panneaux de la ligne scrollable évite tout clipping
  // sur les petits écrans et permet un vrai panneau lisible au-dessus du contenu.
  const bellPop = App.el(`
    <div id="dash-bell-pop" class="dash-bell-pop dash-topbar-popover" data-dash-topbar-popover="true" hidden role="dialog" aria-label="Notifications" aria-live="polite">
      <div class="bp-head"><b>Notifications</b><button class="bp-close" type="button" aria-label="Fermer les notifications">×</button></div>
      <div class="bp-list"><div class="dp-empty">Chargement…</div></div>
    </div>`);
  const accPop = App.el(`
    <div id="dash-accent-pop" class="dash-accent-pop dash-topbar-popover" data-dash-topbar-popover="true" hidden role="dialog" aria-label="Couleur du tableau de bord">
      ${Dashboard.ACCENTS.map(([n, c1, c2]) => `<button class="acc-dot" type="button" data-acc="${n}" aria-label="Thème ${n}" title="${n}" style="background:linear-gradient(135deg,${c1},${c2})"></button>`).join('')}
    </div>`);
  document.body.appendChild(bellPop);
  document.body.appendChild(accPop);

  // Navigation mobile inspirée d'un vrai panel : un menu général et un
  // tiroir séparé pour les serveurs/modules. Sur desktop, ces éléments sont
  // masqués ; la sidebar classique reste la navigation principale.
  const mobileUser = App.state.user || {};
  const mobileUserName = mobileUser.discord_username || mobileUser.email || 'Compte Discord';
  const mobileLayer = App.el(`
    <div class="dash-mobile-layer" data-dash-mobile-layer="true">
      <div class="dash-mobile-backdrop" id="dash-mobile-backdrop" hidden></div>
      <aside class="dash-mobile-drawer dash-mobile-site-drawer" id="dash-mobile-site-drawer" hidden aria-label="Menu principal">
        <div class="dash-mobile-drawer-head"><b>Menu ${App.escapeHtml((Dashboard.state.bot && Dashboard.state.bot.name) ? Dashboard.state.bot.name : 'Hoxera')}</b><button class="dash-mobile-close" id="d-mobile-site-close" type="button" aria-label="Fermer le menu">×</button></div>
        <nav class="dash-mobile-site-links">
          <button type="button" data-mobile-home><span>${Dashboard.svgIcone('overview', 16)}</span>Accueil</button>
          <button type="button" data-mobile-open-modules><span>${App.glyphe('grille', { taille: 16 })}</span>Serveurs et modules</button>
          ${mobileUser.is_admin ? '<button type="button" data-mobile-admin><span><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4.4 18.2h15.2M5 17.6 3.6 8.4l4.5 3.3L12 5.2l3.9 6.5 4.5-3.3-1.4 9.2"/></svg></span>Administration globale</button>' : ''}
        </nav>
        <div class="dash-mobile-drawer-account">
          ${mobileUser.discord_avatar
            ? Dashboard.decoWrap(`<img class="dash-mobile-account-avatar" src="/api/img?u=${encodeURIComponent(`https://cdn.discordapp.com/avatars/${mobileUser.discord_id}/${mobileUser.discord_avatar}.png?size=64`)}" alt="" data-fb-text="${App.escapeHtml(String(mobileUserName).slice(0, 1).toUpperCase())}" />`, Dashboard.userDecoUrl(mobileUser.discord_deco))
            : `<span class="dash-mobile-account-avatar">${App.escapeHtml(String(mobileUserName).slice(0, 1).toUpperCase())}</span>`}
          <div><b>${App.escapeHtml(mobileUserName)}</b><small>Compte connecté</small></div>
          <button type="button" data-mobile-logout aria-label="Se déconnecter du tableau de bord"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9.4 20.4H5.6a2 2 0 0 1-2-2V5.6a2 2 0 0 1 2-2h3.8"/><path d="M15.6 16.8 20.4 12l-4.8-4.8"/><path d="M20.4 12H9.4"/></g></svg></button>
        </div>
      </aside>
      <aside class="dash-mobile-drawer dash-mobile-modules-drawer" id="dash-mobile-modules-drawer" hidden aria-label="Serveurs et modules">
        <div class="dash-mobile-drawer-head"><b>Serveurs et modules</b><button class="dash-mobile-close" id="d-mobile-modules-close" type="button" aria-label="Fermer les modules">×</button></div>
        <div class="dash-mobile-modules-body"><div class="dash-mobile-server-rail" id="dash-mobile-server-rail"></div><div class="dash-mobile-module-list" id="dash-mobile-module-list"></div></div>
      </aside>
    </div>`);
  document.body.appendChild(mobileLayer);

  const mobileBackdrop = mobileLayer.querySelector('#dash-mobile-backdrop');
  const siteDrawer = mobileLayer.querySelector('#dash-mobile-site-drawer');
  const modulesDrawer = mobileLayer.querySelector('#dash-mobile-modules-drawer');
  const mobileMenuButton = topbar.querySelector('#d-mobile-menu');
  const mobileModulesButton = topbar.querySelector('#d-mobile-modules');
  const closeMobileDrawers = () => {
    siteDrawer.hidden = true;
    modulesDrawer.hidden = true;
    mobileBackdrop.hidden = true;
    document.body.classList.remove('dash-mobile-drawer-open');
    mobileMenuButton?.setAttribute('aria-expanded', 'false');
    mobileModulesButton?.setAttribute('aria-expanded', 'false');
  };
  const openMobileDrawer = (drawer, button) => {
    Dashboard.closePopovers();
    siteDrawer.hidden = drawer !== siteDrawer;
    modulesDrawer.hidden = drawer !== modulesDrawer;
    mobileBackdrop.hidden = false;
    document.body.classList.add('dash-mobile-drawer-open');
    mobileMenuButton?.setAttribute('aria-expanded', String(drawer === siteDrawer));
    mobileModulesButton?.setAttribute('aria-expanded', String(drawer === modulesDrawer));
  };
  const moduleRail = mobileLayer.querySelector('#dash-mobile-server-rail');
  const moduleList = mobileLayer.querySelector('#dash-mobile-module-list');
  const renderMobileModules = () => {
    const currentGuild = (discordGuilds || []).find((guild) => guild.id === Dashboard.state.guildId);
    moduleRail.innerHTML = '';
    (discordGuilds || []).forEach((guild) => {
      const initial = String(guild.name || '?').trim().slice(0, 1).toUpperCase() || '?';
      const item = App.el(`<button type="button" class="dash-mobile-server-item ${guild.id === Dashboard.state.guildId ? 'active' : ''}" data-mobile-guild="${App.escapeHtml(guild.id)}" title="${App.escapeHtml(guild.name)}">${guild.icon ? `<img src="${App.escapeHtml(guild.icon)}" alt="" data-fb-text="${App.escapeHtml(guild.name)}" />` : `<span>${App.escapeHtml(initial)}</span>`}</button>`);
      item.onclick = async () => {
        if (!guild.hasBot) { App.openInvite(Dashboard.state.bot.invite_url); return; }
        if (!guild.canManage) { App.toast('Lecture seule : permission Administrateur requise.', 'error'); return; }
        closeMobileDrawers();
        await Dashboard.selectGuild(guild.id);
      };
      moduleRail.appendChild(item);
    });
    moduleList.innerHTML = `<div class="dash-mobile-current-server"><small>Serveur actif</small><b>${App.escapeHtml(currentGuild ? currentGuild.name : 'Choisissez un serveur')}</b></div>`;
    if (!currentGuild) {
      moduleList.appendChild(App.el('<div class="dash-mobile-module-empty">Sélectionnez un serveur à gauche.</div>'));
      return;
    }
    const groups = [
      ...Dashboard.CATEGORIES
        .map(([cle, titre]) => [titre, Dashboard.modulesOf(cle)])
        .filter(([, entries]) => entries.length),
      ...(mobileUser.is_admin ? [['Administration du bot', Dashboard.BOT_MODULES]] : []),
    ];
    groups.forEach(([label, entries]) => {
      moduleList.appendChild(App.el(`<div class="dash-mobile-module-group">${App.escapeHtml(label)}</div>`));
      entries.forEach(([id, icon, name]) => {
        const button = App.el(`<button type="button" class="dash-mobile-module-item ${Dashboard.state.module === id ? 'active' : ''}" data-mobile-module="${App.escapeHtml(id)}">${Dashboard.iconCell(id, icon, 'mmi-ico')}<b>${App.escapeHtml(name)}</b><i>›</i></button>`);
        button.onclick = () => { closeMobileDrawers(); Dashboard.setModule(id); };
        moduleList.appendChild(button);
      });
    });
    Dashboard.mountScrollHint(moduleList, 'La suite des modules');
  };
  renderMobileModules();
  mobileBackdrop.onclick = closeMobileDrawers;
  mobileMenuButton?.addEventListener('click', (event) => { event.stopPropagation(); openMobileDrawer(siteDrawer, mobileMenuButton); });
  mobileModulesButton?.addEventListener('click', (event) => { event.stopPropagation(); renderMobileModules(); openMobileDrawer(modulesDrawer, mobileModulesButton); });
  mobileLayer.querySelector('#d-mobile-site-close').onclick = closeMobileDrawers;
  mobileLayer.querySelector('#d-mobile-modules-close').onclick = closeMobileDrawers;
  mobileLayer.querySelector('[data-mobile-home]').onclick = () => { closeMobileDrawers(); Dashboard.setModule('overview'); };
  mobileLayer.querySelector('[data-mobile-open-modules]').onclick = () => { renderMobileModules(); openMobileDrawer(modulesDrawer, mobileModulesButton); };
  mobileLayer.querySelector('[data-mobile-admin]')?.addEventListener('click', () => { closeMobileDrawers(); App.router.go('/admin'); });
  mobileLayer.querySelector('[data-mobile-logout]').onclick = async () => {
    await App.api('/auth/logout', { method: 'POST' }).catch(() => {});
    location.hash = '#/';
    location.reload();
  };

  const inviteBtn = topbar.querySelector('#d-invite2');
  if (inviteBtn) inviteBtn.onclick = () => App.openInvite(bot.invite_url);
  topbar.querySelector('#d-palette').onclick = () => { Dashboard.closePopovers(); Dashboard.openPalette(); };
  // Mode clair / sombre
  topbar.querySelector('#d-theme').onclick = () => {
    const light = !document.documentElement.classList.contains('hx-light');
    document.documentElement.classList.toggle('hx-light', light);
    try { localStorage.setItem('hx-theme', light ? 'light' : 'dark'); } catch {}
    if (typeof App !== 'undefined' && App.syncThemeColor) App.syncThemeColor(); // v364
    App.toast(light ? 'Mode clair activé' : 'Mode sombre activé');
  };
  // Notifications : badge + panneau, dans un portal hors de la topbar
  const bellBtn = topbar.querySelector('#d-bell');
  const bellBadge = topbar.querySelector('.bell-badge');
  Dashboard.loadNotifications().then(({ warnings = [], infos = [] }) => {
    if (warnings.length) { bellBadge.textContent = warnings.length; bellBadge.hidden = false; }
    const list = bellPop.querySelector('.bp-list');
    list.innerHTML = '';
    if (!warnings.length && !infos.length) { list.appendChild(App.el(`<div class="dp-empty">✅ Tout va bien, aucune alerte !</div>`)); return; }
    warnings.forEach((w) => list.appendChild(App.el(`<div class="bp-item warn"><span>${w.icon || ''}</span><div>${App.escapeHtml(w.text)}</div>`)));
    infos.forEach((i2) => list.appendChild(App.el(`<div class="bp-item"><span>${i2.icon || 'ℹ️'}</span><div>${App.escapeHtml(i2.text)}</div>`)));
  });
  bellBtn.onclick = (e) => {
    e.stopPropagation();
    const open = bellPop.hidden;
    Dashboard.closePopovers(open ? bellPop : null);
    bellPop.hidden = !open;
    bellBtn.setAttribute('aria-expanded', String(open));
    if (open) Dashboard.positionTopbarPopover(bellPop, bellBtn);
  };
  bellPop.querySelector('.bp-close').onclick = (e) => {
    e.stopPropagation();
    bellPop.hidden = true;
    bellBtn.setAttribute('aria-expanded', 'false');
  };
  topbar.querySelector('#d-refresh').onclick = () => { Dashboard.closePopovers(); App.toast('Module actualisé.'); Dashboard.refresh(); };
  const accBtn = topbar.querySelector('#d-accent');
  accBtn.onclick = (e) => {
    e.stopPropagation();
    const open = accPop.hidden;
    Dashboard.closePopovers(open ? accPop : null);
    accPop.hidden = !open;
    accBtn.setAttribute('aria-expanded', String(open));
    if (open) Dashboard.positionTopbarPopover(accPop, accBtn);
  };
  accPop.querySelectorAll('[data-acc]').forEach((d) => {
    d.onclick = () => {
      Dashboard.applyAccent(d.dataset.acc);
      accPop.hidden = true;
      accBtn.setAttribute('aria-expanded', 'false');
      App.toast(`Thème « ${d.dataset.acc} » appliqué.`);
    };
  });
};

// ---------------------- Chargement serveur ----------------------
Dashboard.selectGuild = async (guildId) => {
  Dashboard.state.guildId = guildId;
  try { localStorage.setItem('hx-guild', guildId); } catch {}
  const shell = Dashboard.state.shell || document.querySelector('.bot-shell');
  if (shell) {
    Dashboard.renderTopbar(shell.querySelector('.dash-topbar'), Dashboard.state.discordGuilds);
    Dashboard.renderSide(shell.querySelector('.dash-side'));
  }
  await Dashboard.renderContent(shell ? shell.querySelector('#dash-content') : null);
};

Dashboard.loadGuild = async () => {
  const { bot, guildId } = Dashboard.state;
  const data = await App.api(`/bots/${bot.id}/guilds/${guildId}`);
  Dashboard.state.guildData = data;
  return data;
};

// ============================================================
// Barre de sauvegarde intelligente (v2.7)
// Dès qu'un champ est modifié, une barre flottante apparaît :
// « Tout enregistrer » déclenche TOUS les boutons 💾 du module d'un
// coup (avec un seul récap), « Annuler » recharge le module.
// Plus JAMAIS de réglage perdu parce qu'un 💾 était resté oublié.
// ============================================================
Dashboard.saveBar = () => {
  let bar = document.querySelector('#dash-savebar');
  if (bar) return bar;
  bar = App.el(`
    <div id="dash-savebar" class="dash-savebar" hidden>
      <span class="sb-txt">Modifications non enregistrées</span>
      <div class="sb-actions">
        <button class="dash-btn dash-btn-sm" id="sb-cancel">Annuler</button>
        <button class="dash-save-action dash-btn dash-btn-primary dash-btn-sm" id="sb-save">Tout enregistrer</button>
      </div>
    </div>`);
  document.body.appendChild(bar);
  bar.querySelector('#sb-cancel').onclick = () => { Dashboard.hideSaveBar(); Dashboard.refresh(); };
  bar.querySelector('#sb-save').onclick = async () => {
    const content = document.querySelector('#dash-content');
    if (!content) return;
    const btns = [...content.querySelectorAll('button')]
      .filter((b) => b.classList.contains('dash-save-action') || /💾/.test(b.textContent || ''));
    if (!btns.length) { Dashboard.hideSaveBar(); return; }
    const saveBtn = bar.querySelector('#sb-save');
    saveBtn.disabled = true; saveBtn.textContent = 'Enregistrement…';
    // Les confirmations individuelles sont regroupées en UN seul récap
    const orig = App.toast;
    const msgs = [];
    App.toast = (m, t) => { msgs.push({ m, t }); };
    try {
      for (const b of btns) { b.click(); await new Promise((r) => setTimeout(r, 450)); }
      await new Promise((r) => setTimeout(r, 450));
    } finally { App.toast = orig; }
    const errs = msgs.filter((x) => x.t === 'error');
    if (errs.length) App.toast(`${errs[0].m}`, 'error');
    else App.toast('Tout est enregistré.');
    saveBtn.disabled = false; saveBtn.textContent = 'Tout enregistrer';
    if (!errs.length) Dashboard.hideSaveBar();
  };
  return bar;
};
Dashboard.showSaveBar = () => { const b = Dashboard.saveBar(); b.hidden = false; requestAnimationFrame(() => b.classList.add('on')); };
Dashboard.hideSaveBar = () => { const b = document.querySelector('#dash-savebar'); if (b) { b.classList.remove('on'); b.hidden = true; } };
Dashboard.watchDirty = (content) => {
  const mark = (e) => {
    const t = e.target;
    if (!t || !(t.matches && (t.matches('input, select, textarea')))) return;
    Dashboard.showSaveBar();
  };
  content.addEventListener('input', mark);
  content.addEventListener('change', mark);
};

Dashboard.renderContent = async (content) => {
  if (!content) return;
  const { bot, guildId, module } = Dashboard.state;
  content.innerHTML = `
    <div class="dash-skeleton">
      <div class="sk-header"><div class="sk-ico"></div><div style="flex:1"><div class="sk-line w40"></div><div class="sk-line w60 thin"></div></div></div>
      <div class="sk-stats"><div class="sk-stat"></div><div class="sk-stat"></div><div class="sk-stat"></div></div>
      <div class="sk-card"><div class="sk-line w30"></div><div class="sk-line w90 thin"></div><div class="sk-line w75 thin"></div><div class="sk-line w50 thin"></div></div>
      <div class="sk-card"><div class="sk-line w25"></div><div class="sk-line w80 thin"></div></div>
    </div>`;
  // Nouveau module = page propre : barre de sauvegarde masquée + surveillance
  Dashboard.hideSaveBar();
  if (!content.dataset.dirtyWatched) { Dashboard.watchDirty(content); content.dataset.dirtyWatched = '1'; }

  // On coupe l'actualisation automatique de la page Santé si on la quitte
  if (module !== 'health' && Dashboard.state.healthTimer) {
    clearInterval(Dashboard.state.healthTimer);
    Dashboard.state.healthTimer = null;
  }
  // Idem pour le flux d'activité de la Vue d'ensemble
  if (module !== 'overview' && Dashboard.state.feedTimer) {
    clearInterval(Dashboard.state.feedTimer);
    Dashboard.state.feedTimer = null;
  }

  const botLevel = ['commands', 'modules', 'health', 'botsettings', 'help'].includes(module);
  if (botLevel && !(App.state.user && App.state.user.is_admin)) {
    Dashboard.state.module = 'overview';
    return Dashboard.refresh();
  }
  if (!botLevel && !guildId) return;

  try {
    const data = botLevel ? null : await Dashboard.loadGuild();
    const fn = Dashboard.renderers[module];
    if (fn) {
      await fn(content, data);
      // Mise en page des réglages en lignes (libellé à gauche, contrôle à droite)
      Dashboard.layoutSettingRows(content);
      // v245 — Repli des longs textes d'explication. APRES la mise en rows :
      // celle-ci déplace des éléments, il faut donc plier sur le DOM final.
      Dashboard.plierTextesLongs(content);
      // v245 — Cartes pliables, en dernier : la mise en rows crée
      // .card-actions, et le repli des textes ajoute des <details>.
      Dashboard.rendreCartesPliables(content);
    }
    else content.innerHTML = `<div class="dash-empty">Module introuvable.</div>`;
  } catch (e) {
    content.innerHTML = `
      <div class="dash-state-card is-error" role="alert">
        <div class="state-icon"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.6 21.4 20H2.6L12 3.6Z"/><path d="M12 9.4v4.4"/><circle cx="12" cy="16.8" r=".9" fill="currentColor" stroke="none"/></svg></div>
        <div class="state-copy"><h2>Impossible de charger ce module</h2><p>${App.escapeHtml(e.message || 'Une erreur temporaire est survenue.')}</p></div>
        <div class="state-actions"><button class="dash-btn" id="dash-error-back">Retour</button><button class="dash-btn dash-btn-primary" id="dash-retry">Réessayer</button></div>
      </div>`;
    content.querySelector('#dash-retry')?.addEventListener('click', () => Dashboard.renderContent(content));
    content.querySelector('#dash-error-back')?.addEventListener('click', () => Dashboard.goBack());
  }
};

// ============================================================
// Modules
// ============================================================
Dashboard.header = (content, icon, title, sub) => {
  content.innerHTML = '';
  const isBotScope = ['commands', 'modules', 'health', 'botsettings', 'help'].includes(Dashboard.state.module);
  const isGuildScope = Boolean(Dashboard.state.guildId) && !isBotScope;
  const bot = Dashboard.state.bot || {};
  const botName = bot.name || 'Hoxera';
  const statusLabel = bot.online === false ? `${botName} hors ligne` : `${botName} en ligne`;
  const statusClass = bot.online === false ? 'is-offline' : 'is-online';
  const canGoBack = Dashboard.state.module !== 'overview' && Array.isArray(Dashboard.state.moduleHistory) && Dashboard.state.moduleHistory.length > 0;
  const header = App.el(`
    <div class="dash-module-header" data-module-header>
      <div class="module-header-lead">
        ${canGoBack ? '<button class="module-back" type="button" data-module-back aria-label="Retour au module précédent"><span aria-hidden="true">←</span><span class="module-back-label">Retour</span></button>' : '<span class="module-back-placeholder" aria-hidden="true"></span>'}
        ${Dashboard.iconCell(Dashboard.state.module, icon, 'm-icon')}
      </div>
      <div class="module-header-copy"><h1>${title}</h1><div class="sub">${sub}</div></div>
      <div class="module-header-meta">
        ${(() => {
          const meta = Dashboard.moduleMeta(Dashboard.state.module);
          const famille = meta && Dashboard.CATEGORY_LABEL[meta.cat];
          return famille ? `<span class="module-cat">${App.escapeHtml(famille)}</span>` : '';
        })()}
        <span class="module-scope">${isGuildScope ? 'Serveur sélectionné' : 'Configuration globale'}</span>
        <span class="module-status ${statusClass}">${App.escapeHtml(statusLabel)}</span>
      </div>
    </div>
  `);
  content.appendChild(header);
  // L'en-tête est posé : on greffe la fiche de lecture du module (notice +
  // aperçu Discord) sous l'en-tête, pour tous les modules du catalogue.
  Dashboard.mountModuleGuide(content);
  const back = header.querySelector('[data-module-back]');
  if (back) back.onclick = () => Dashboard.goBack();
  return content;
};

Dashboard.card = (content, title, desc, inner = '') => {
  // v367 — titre et description passent par App.sansPicto : 28 en-tetes de carte
  // et 7 descriptions portaient un pictogramme de decoratif herite des premiers
  // gabarits. On ne corrige pas 43 appels un par un, on ferme la porte a l'entree.

  const c = App.el(`<div class="dash-card" data-dash-card><div class="card-head"><div class="card-heading"><h3>${App.sansPicto(title)}</h3><div class="desc">${App.sansPicto(desc)}</div></div></div>${inner}</div>`);
  content.appendChild(c);
  return c;
};

// v298 — Décorations d'avatar Discord (anneau Nitro, cadres d'événement…).
// La décoration est une image SÉPARÉE avec un trou central : on la superpose
// à l'avatar, exactement comme sur Discord. Vide = aucun changement de rendu.
Dashboard.decoWrap = (avatarHtml, deco) => (String(deco || '').trim()
  ? `<span class="deco-wrap">${avatarHtml}<img class="deco-img" src="${App.escapeHtml(deco)}" alt="" loading="lazy" /></span>`
  : avatarHtml);
// Le compte dashboard connaît l'ASSET de la décoration (stocké à la connexion) :
// on reconstruit l'URL CDN (servie via notre proxy /api/img).
Dashboard.userDecoUrl = (asset) => (String(asset || '').trim()
  ? `/api/img?u=${encodeURIComponent(`https://cdn.discordapp.com/avatar-decoration-presets/${String(asset).slice(0, 100)}.png?size=160`)}`
  : '');

Dashboard.renderers = {};

// ============================================================
// Mise en page des réglages façon Discord/DraftBot (v159)
// ============================================================
// v245 — Textes longs repliés dans « En savoir plus ».
//
// Constat mesuré dans Chromium à 360 px (banc test/tools/audit-mobile.js,
// mode --textes) : 115 blocs d'explication de plus de 70 caractères,
// 12 864 caractères, soit 5 914 px de hauteur = 7,6 écrans de scroll sur
// mobile. Modération (26 blocs) et Tickets (20) concentraient l'essentiel.
//
// Rien n'est supprimé ni raccourci : le texte reste dans le DOM, simplement
// replié derrière un <details> natif. Il reste donc accessible au clavier,
// aux lecteurs d'écran et à la recherche dans la page.
//
// LISTE BLANCHE, pas liste noire. L'audit a montré que plusieurs textes
// longs ne doivent JAMAIS être repliés, et une liste noire les aurait ratés :
//   • .dash-badge           → « ⚠️ AUCUN salon choisi — les annonces sont
//                              DÉSACTIVÉES » : un avertissement critique.
//   • .dash-label           → les libellés de formulaire.
//   • .am-threshold-controls→ un conteneur de CONTRÔLES : le replier
//                              masquerait des champs de saisie.
//   • .dash-card            → des cartes entières.
//   • .dash-empty           → les états vides, qui expliquent quoi faire.
//   • l'aperçu du message Discord → l'utilisateur doit voir ce qu'il envoie.
// On ne replie donc que les classes dont le rôle EST l'explication.
// ============================================================

// Classes dont le rôle est d'expliquer, et rien d'autre.
Dashboard.PLIABLE_CLASSES = ['.desc', '.sub', '.am-help', '.ca-editor-help', '.adv-category-help'];

// Zones où même une classe de la liste blanche doit rester visible :
// aperçus (ce que l'utilisateur est en train de composer) et modales.
Dashboard.PLIABLE_EXCLUS = '.ca-preview, .eb-preview, .discord-preview, .dash-preview, [data-apercu], .card-head, .card-heading';

// Longueur à partir de laquelle un texte mérite d'être replié. En dessous,
// une ou deux lignes se lisent d'un coup d'œil : les replier ferait cliquer
// pour rien. Choix validé par l'utilisateur : 120 caractères.
Dashboard.PLIABLE_SEUIL = 120;

// Un texte qui alerte d'un problème ne se replie pas, même s'il est long et
// même s'il porte une classe d'explication : le masquer pourrait faire rater
// une désactivation ou un réglage manquant.
Dashboard.PLIABLE_ALERTE = /⚠️|🚨|❌|🔴|désactivé|désactivée|aucun salon|erreur|échec/i;

Dashboard.plierTextesLongs = (root, seuil) => {
  if (!root || !root.querySelectorAll) return 0;
  // v255 : sur OS de bureau, le tableau de bord garde son visage v241 —
  // TOUT ouvert, sans flèches de pliage ni « En savoir plus ». Le pliage
  // reste disponible sur mobile, où il a été demandé.
  if (typeof document !== 'undefined' && document.documentElement
    && document.documentElement.classList.contains('hx-os-pc')) return 0;
  const limite = Number.isFinite(seuil) ? seuil : Dashboard.PLIABLE_SEUIL;
  let plies = 0;
  root.querySelectorAll(Dashboard.PLIABLE_CLASSES.join(',')).forEach((el) => {
    // Garde d'idempotence : ce post-traitement est rappelé par un
    // MutationObserver, et il modifie lui-même le DOM. Sans ces deux gardes il
    // se relancerait indéfiniment.
    if (el.dataset.pliable === 'oui') return;
    if (el.closest('details')) return;
    if (Dashboard.PLIABLE_EXCLUS && el.closest(Dashboard.PLIABLE_EXCLUS)) return;
    // Un texte porteur de contrôle (champ, bouton, lien d'action) n'est pas
    // une simple explication : le replier pourrait masquer un élément utile.
    if (el.querySelector('input, select, textarea, button')) return;

    const texte = (el.textContent || '').replace(/\s+/g, ' ').trim();
    el.dataset.pliable = 'oui';
    if (texte.length < limite) return;
    if (Dashboard.PLIABLE_ALERTE.test(texte)) return;

    const bloc = document.createElement('details');
    bloc.className = 'dash-details';
    const titre = document.createElement('summary');
    titre.textContent = 'En savoir plus';
    bloc.appendChild(titre);
    // v400 — On remplace l'élément SUR PLACE au lieu d'insérer le bloc
    // devant lui : dans l'en-tête d'un module, « sub » vit juste après le
    // <h1>. Le bloc s'intercalait ENTRE les deux, l'icône descendait de
    // 55 px et la pastille de catégorie se retrouvait sous le texte
    // (visible sur « Nettoyage auto »). Le pliage reste le même.
    el.parentNode.replaceChild(bloc, el);
    bloc.appendChild(el);
    plies++;
  });
  return plies;
};

// ============================================================
// v245 — Cartes pliables.
//
// Les textes d'explication ne pèsent que 21 % de la hauteur d'un onglet
// (mesuré : 12 905 px sur 62 282 px). Les CARTES en pèsent 82 % : 98 cartes
// pour 50 768 px. La plus grosse seule — « 🛡️ Auto-modération » — fait
// 5 004 px, soit 6,4 écrans de scroll sur mobile. C'est donc le vrai levier.
//
// Choix validé par l'utilisateur : TOUT reste ouvert par défaut, on plie ce
// qui gêne, et le choix est mémorisé le temps de la session.
//
// Aucune restructuration du DOM. Emballer le contenu dans un <div>
// « card-body » aurait cassé six règles CSS existantes qui ciblent les
// enfants DIRECTS d'une carte (.dash-card > .card-actions, .dash-card
// [data-dash-card] > .dash-input, etc.). On se contente d'ajouter une classe
// et de masquer par CSS : les sélecteurs en place continuent de fonctionner.
// ============================================================

// Mémoire de session, par carte : onglet + titre.
//
// On stocke les choix EXPLICITES de l'utilisateur (ouverte / pliée), et non un
// simple ensemble de cartes pliées. Depuis la v245 l'état par défaut n'est plus
// « tout ouvert » : sans cette distinction, ouvrir une carte repliée par défaut
// aurait été oublié au changement d'onglet.
//
// sessionStorage et non localStorage : un repli ne doit pas survivre à une
// fermeture du navigateur. L'utilisateur ne doit jamais retrouver un tableau de
// bord partiellement masqué des jours plus tard sans savoir pourquoi.
Dashboard.ETAT_CARTES_CLE = 'hoxera-cartes-etat';
Dashboard.etatCartes = (() => {
  try {
    const brut = JSON.parse(sessionStorage.getItem(Dashboard.ETAT_CARTES_CLE) || '{}');
    // On ne garde que des booléens : une valeur corrompue ne doit pas pouvoir
    // imposer un état.
    const propre = {};
    Object.keys(brut || {}).forEach((k) => { if (typeof brut[k] === 'boolean') propre[k] = brut[k]; });
    return propre;
  } catch { return {}; }
})();

Dashboard.enregistrerEtatCartes = () => {
  try {
    sessionStorage.setItem(Dashboard.ETAT_CARTES_CLE, JSON.stringify(Dashboard.etatCartes));
  } catch { /* navigation privée, quota : les choix restent alors temporaires */ }
};

// Clé de mémorisation : onglet + titre de la carte.
//
// Le chevron injecté doit être EXCLU du titre. Sans ça, la clé dépendait du
// moment de l'appel : calculée avant l'injection elle valait « …Auto-modération »,
// et après « …Auto-modération ▾ ». L'état mémorisé sous la première clé devenait
// alors introuvable, et le choix de l'utilisateur était perdu.
Dashboard.cleCarte = (carte) => {
  const head = carte.querySelector(':scope > .card-head');
  if (!head) return `${Dashboard.state.module || '?'}::`;
  const copie = head.cloneNode(true);
  copie.querySelectorAll('.card-fold').forEach((b) => b.remove());
  const titre = (copie.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  return `${Dashboard.state.module || '?'}::${titre}`;
};

// Hauteur au-delà de laquelle même la PREMIÈRE carte est repliée par défaut.
//
// Mesuré : la première carte de Modération (« 🛡️ Auto-modération ») fait
// 4 997 px, soit 6,4 écrans de scroll mobile à elle seule. La laisser ouverte
// parce qu'elle est première ne réglait donc rien pour l'onglet le plus long.
// 1 500 px ≈ 2 écrans : en dessous, une première carte ouverte reste lisible
// d'un coup d'œil ; au-dessus, elle noie l'arrivée sur l'onglet.
Dashboard.HAUTEUR_MAX_PREMIERE = 1500;

// Le repli AUTOMATIQUE ne concerne que les écrans étroits.
//
// Erreur de la v246 : la règle s'appliquait à toutes les largeurs. Sur un
// ordinateur, où la place ne manque pas, tout plier cachait les réglages et
// donnait au tableau de bord l'aspect d'une liste de barres fermées — le même
// rendu que sur mobile. Mesuré à 1 440 px : Modération passait de 8,4 écrans à
// 1,9, sans aucun bénéfice puisqu'il n'y a pas de problème de scroll à régler.
//
// Les critères sont EXACTEMENT ceux du CSS (dashboard.css, règle de bascule
// `.dash-side { display: none }`) : la mise en page et le repli basculent donc
// au même moment, et on ne peut pas se retrouver avec une disposition de
// bureau mais des cartes pliées, ni l'inverse.
Dashboard.MQ_ECRAN_ETROIT = '(max-width: 700px), (max-width: 900px) and (hover: none) and (pointer: coarse) and (any-pointer: coarse), (hover: none) and (pointer: coarse) and (max-height: 800px) and (any-pointer: coarse)';

Dashboard.ecranEtroit = () => {
  // v253 : un OS de bureau n'est JAMAIS « écran étroit » au-delà de 480 px,
  // quelles que soient les mesures — sinon le repli mobile des cartes
  // reviendrait hanter les PC à largeur réduite.
  if (typeof document !== 'undefined' && document.documentElement
    && document.documentElement.classList.contains('hx-os-pc')
    && typeof window !== 'undefined' && window.innerWidth > 480) return false;
  // matchMedia peut manquer (environnements de test, très vieux navigateurs) :
  // dans ce cas on suppose un écran large, c'est-à-dire le comportement le
  // plus sûr — rien n'est caché.
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return !!window.matchMedia(Dashboard.MQ_ECRAN_ETROIT).matches;
  } catch {
    return false;                       // requête invalide : idem, on n'isole rien
  }
};

// État par défaut d'une carte.
//   • écran large (ordinateur) → tout ouvert, comme avant la v246 ;
//   • écran étroit ou tactile  → la première carte ouverte, les autres pliées,
//     sauf si la première est elle-même trop haute.
// Le chevron reste injecté dans les deux cas : plier une carte sur ordinateur
// reste possible, c'est seulement le défaut qui change.
Dashboard.carteOuverteParDefaut = (index, hauteur) => {
  if (!Dashboard.ecranEtroit()) return true;
  return index === 0 && hauteur <= Dashboard.HAUTEUR_MAX_PREMIERE;
};

Dashboard.rendreCartesPliables = (root) => {
  if (!root || !root.querySelectorAll) return 0;
  // v255 : sur OS de bureau, le tableau de bord garde son visage v241 —
  // TOUT ouvert, sans flèches de pliage ni « En savoir plus ». Le pliage
  // reste disponible sur mobile, où il a été demandé.
  if (typeof document !== 'undefined' && document.documentElement
    && document.documentElement.classList.contains('hx-os-pc')) return 0;
  const pliables = [...root.querySelectorAll('.dash-card')]
    .filter((carte) => carte.dataset.cartePliable !== 'oui')
    .filter((carte) => {
      const head = carte.querySelector(':scope > .card-head');
      if (!head) return false;                                  // pas d'en-tête : rien à plier
      // Un en-tête qui contient déjà un contrôle n'est pas un simple titre :
      // c'est le cas de l'onglet Modules, dont chaque carte porte un
      // interrupteur. Les tuiles de navigation de la Vue d'ensemble n'ont pas
      // de .card-head du tout et sont donc exclues elles aussi.
      return !head.querySelector('input, select, textarea, button, a');
    });
  if (!pliables.length) return 0;

  // Mesurer les hauteurs AVANT d'appliquer le moindre repli : une carte
  // déjà pliée ne mesure plus que son en-tête, et la décision serait faussée.
  const hauteurs = pliables.map((carte) => carte.getBoundingClientRect().height);
  const dejaPliees = root.querySelectorAll('.dash-card.is-folded').length;

  pliables.forEach((carte, index) => {
    carte.dataset.cartePliable = 'oui';
    const cle = Dashboard.cleCarte(carte);
    const head = carte.querySelector(':scope > .card-head');

    const bouton = document.createElement('button');
    bouton.type = 'button';
    bouton.className = 'card-fold';
    bouton.setAttribute('aria-label', 'Replier ou déplier cette section');
    bouton.innerHTML = '<span aria-hidden="true">▾</span>';
    head.appendChild(bouton);

    // Le choix explicite de l'utilisateur l'emporte toujours sur le défaut.
    const ouverte = Object.prototype.hasOwnProperty.call(Dashboard.etatCartes, cle)
      ? Dashboard.etatCartes[cle]
      : Dashboard.carteOuverteParDefaut(index, hauteurs[index]);

    const appliquer = (etat) => {
      carte.classList.toggle('is-folded', !etat);
      bouton.setAttribute('aria-expanded', etat ? 'true' : 'false');
      head.setAttribute('aria-expanded', etat ? 'true' : 'false');
    };
    const basculer = () => {
      const suivante = carte.classList.contains('is-folded');   // pliée → on ouvre
      Dashboard.etatCartes[cle] = suivante;
      Dashboard.enregistrerEtatCartes();
      appliquer(suivante);
    };

    bouton.addEventListener('click', (e) => { e.stopPropagation(); basculer(); });
    // Toute la barre de titre est cliquable, comme sur un accordéon classique.
    head.addEventListener('click', (e) => {
      if (e.target.closest('button, a, input, select, textarea')) return;
      basculer();
    });
    head.classList.add('card-head-pliable');
    appliquer(ouverte);
  });

  return root.querySelectorAll('.dash-card.is-folded').length - dejaPliees;
};

// Après le rendu d'un module, chaque couple « libellé + contrôle »
// devient une ligne : texte à gauche, contrôle à droite. Les boutons
// en fin de carte sont regroupés dans un pied de carte aligné à droite.
// ============================================================
Dashboard.SETTING_ROW_CONTROLS = 'select.dash-select, input.dash-input, textarea.dash-input, label.switch, .dash-roles-multi, .discord-multi-host, .dd-host';

// Conteneurs qui doivent rester en BLOC pleine largeur sous leur libellé, et
// ne jamais être compressés en colonne « libellé → contrôle ».
//
// Chacun a été ajouté après un débordement MESURÉ :
//
//   .dash-channelsmulti — éditeur multi-lignes « salons à détailler ». Compressé
//     en colonne, ses lignes s'empilaient à l'horizontale et débordaient.
//
//   .nk-limit-list — liste des limites anti-nuke par type d'action (v244). C'est
//     une GRILLE à quatre colonnes dont le plancher est de 392 px
//     (3 champs × 112 px + 3 gouttières de 10 px + rembourrage + bordure).
//     Or le rendeur émet `<div class="dash-label nk-group-title">` suivi de
//     `<div class="nk-limit-list">` : le critère « DIV contenant un
//     select.dash-select » ci-dessous la prenait donc pour un simple contrôle et
//     l'enfermait dans une colonne de 300 px. Résultat mesuré entre 901 et
//     ~1 350 px de large : 44 débordements horizontaux, le libellé de la
//     première colonne réduit à 0 px.
//
//     Invisible jusqu'ici parce que la bascule CSS de cette grille se fait sur
//     `max-width: 900px` — le VIEWPORT — alors qu'entre 901 et 1 350 px la
//     barre latérale (260 à 300 px) et les marges ne laissent que 581 à 1 050 px
//     au contenu. Le banc d'audit ne construisait pas la sidebar : il mesurait
//     un contenu pleine largeur et ne voyait rien.
Dashboard.SETTING_ROW_PLEINE_LARGEUR = '.dash-channelsmulti, .nk-limit-list';

// ============================================================
// Variables de message : affichées, jamais déformées, insérables
// ------------------------------------------------------------
// Les formulaires se contentaient d'écrire « {member} {user} » en
// petit sous le champ. On ne savait donc ni à quoi correspondait
// chaque variable, ni comment l'insérer sans la taper. Chaque
// variable devient ici une puce cliquable qui écrit la syntaxe
// EXACTE (toujours en minuscules, jamais transformée par une
// classe CSS) à l'endroit du curseur.
// ============================================================
Dashboard.VARIABLES = {
  'user': 'mention du membre (@pseudo)',
  'user.name': 'pseudo du membre',
  'user.tag': 'pseudo complet du membre',
  'user.id': 'identifiant du membre',
  'server': 'nom du serveur',
  'count': 'nombre de membres du serveur',
  'channels': 'liste des salons choisis, sur plusieurs lignes',
  'channel': 'mention du salon où le message est envoyé',
  'role': 'mention du rôle concerné',
  'coins': 'solde de coins du membre',
  'level': 'niveau du membre',
  'prefix': 'préfixe des commandes',
  'bot': 'mention du bot',
};

Dashboard.varChips = (host, names, cible) => {
  if (!host || !names || !names.length) return null;
  const boite = App.el('<div class="var-chips" role="group" aria-label="Variables disponibles"></div>');
  boite.appendChild(App.el('<span class="var-chips-lbl">Insérer une variable</span>'));
  names.forEach((nom) => {
    const bouton = App.el(`<button type="button" class="var-chip" data-var="${App.escapeHtml(nom)}" title="${App.escapeHtml(Dashboard.VARIABLES[nom] || nom)}">{${App.escapeHtml(nom)}}</button>`);
    bouton.addEventListener('click', () => {
      const champ = typeof cible === 'function' ? cible() : (host.querySelector(cible) || host.parentElement.querySelector(cible));
      if (!champ) return App.toast('Champ introuvable : la variable n’a pas été insérée.', 'error');
      const texte = `{${nom}}`;
      const debut = typeof champ.selectionStart === 'number' ? champ.selectionStart : champ.value.length;
      const fin = typeof champ.selectionEnd === 'number' ? champ.selectionEnd : champ.value.length;
      const valeur = String(champ.value || '');
      champ.value = valeur.slice(0, debut) + texte + valeur.slice(fin);
      champ.focus();
      try { champ.setSelectionRange(debut + texte.length, debut + texte.length); } catch {}
      // Un vrai « input » : la barre de sauvegarde le voit comme une modification.
      champ.dispatchEvent(new Event('input', { bubbles: true }));
      champ.dispatchEvent(new Event('change', { bubbles: true }));
    });
    boite.appendChild(bouton);
  });
  host.appendChild(boite);
  return boite;
};

Dashboard.layoutSettingRows = (root) => {
  if (!root || !root.querySelectorAll) return;
  // 1) Lignes « libellé → contrôle »
  root.querySelectorAll('.dash-label').forEach((label) => {
    const parent = label.parentElement;
    if (!parent || parent.classList.contains('setting-row')) return;
    if (parent.style && parent.style.display === 'flex') {
      // Déjà une ligne construite en inline (ex : « Activer ») → harmonisation
      const next = label.nextElementSibling;
      if (next && (next.classList.contains('switch') || next.matches(Dashboard.SETTING_ROW_CONTROLS))) parent.classList.add('setting-row');
      return;
    }
    const next = label.nextElementSibling;
    if (!next) return;
    // Conteneurs PLEINE LARGEUR à ne jamais compresser en colonne
    // « libellé → contrôle ». Voir Dashboard.SETTING_ROW_PLEINE_LARGEUR.
    if (next.matches(Dashboard.SETTING_ROW_PLEINE_LARGEUR)) return;
    // v400 — Un <div> n'est un « contrôle » que s'il en contient UN SEUL.
    // Avant, n'importe quel div contenant un <select> était pris pour un
    // contrôle : les paliers d'invitations (#irc-rows, une LISTE de lignes)
    // se retrouvaient écrasés dans la colonne de droite de la ligne, chaque
    // ligne à moitié hors écran. Une liste doit rester en pleine largeur.
    const nbControles = (el) => el.querySelectorAll('select, input, textarea, button, label.switch').length;
    const isControl = next.matches(Dashboard.SETTING_ROW_CONTROLS)
      || (next.tagName === 'DIV' && nbControles(next) <= 2 && (
        next.querySelector('input[type="color"]')
        || next.querySelector('.discord-multi-picker')
        || next.querySelector('select.dash-select')));
    if (!isControl) return;
    const row = document.createElement('div');
    row.className = 'setting-row';
    parent.insertBefore(row, label);
    row.appendChild(label);
    row.appendChild(next);
  });
  // 2) Boutons en fin de zone → pied de carte aligné à droite
  root.querySelectorAll('.dash-card .dash-btn').forEach((btn) => {
    const parent = btn.parentElement;
    if (!parent || parent.classList.contains('card-actions') || parent.closest('.card-actions') || parent.closest('.setting-row') || parent.closest('.card-head')) return;
    // v400 — Ne JAMAIS déplacer le bouton d'une LIGNE DE LISTE.
    // « Retirer » (salons à détailler), « Supprimer » (paliers d'invitations,
    // réactions→rôles, niveaux, membres blacklistés) appartiennent à leur
    // ligne : les remonter dans un pied de carte les détachait de la donnée
    // concernée, on ne savait plus quelle ligne on supprimait.
    //
    // Critère simple et vérifié sur les 41 modules : un pied de carte ne se
    // construit que si le conteneur est la carte elle-même, ou un bloc
    // anonyme (sans classe). Dès que le conteneur porte un nom — cm-row,
    // irc-row, rr-map-row, am-member-blacklist-row, am-save-actions — c'est
    // une ligne ou un groupe d'actions voulu par le module : on n'y touche pas.
    const classesParent = [...parent.classList];
    if (classesParent.length && !parent.classList.contains('dash-card')) return;
    // v400 — Un div SANS CLASSE n'est pas forcément un corps de carte : c'est
    // aussi l'usage pour une LIGNE (saisie, liste, commande personnalisée).
    // Deux garde-fous, appris en cassant les deux cas :
    //   • un champ vit dans la ligne  → le bouton lui appartient ;
    //   • la ligne a d'autres enfants (texte, badge) → idem.
    // Seul un conteneur qui est la CARTE elle-même, ou son enfant direct,
    // est un corps de carte dont on peut faire un pied.
    const kids = Array.from(parent.children);
    const trailing = [];
    for (let i = kids.length - 1; i >= 0; i--) {
      if (kids[i].classList && kids[i].classList.contains('dash-btn')) trailing.unshift(kids[i]);
      else break;
    }
    if (!trailing.length || !trailing.includes(btn)) return;
    // v400 — Un div SANS CLASSE n'est pas forcément un corps de carte : c'est
    // aussi l'usage pour une LIGNE (saisie, liste, commande personnalisée).
    // Deux garde-fous, appris en cassant les deux cas :
    //   • un champ vit dans la ligne  → le bouton lui appartient ;
    //   • la ligne a d'autres enfants (texte, badge) → idem.
    // Seul un conteneur qui est la CARTE elle-même, ou son enfant direct,
    // est un corps de carte dont on peut faire un pied.
    if (!parent.classList.contains('dash-card')) {
      if (parent.querySelector('input, select, textarea')) return;
      const estEnfantDirectDeCarte = parent.parentElement
        && parent.parentElement.classList.contains('dash-card');
      if (!estEnfantDirectDeCarte) return;
      if (parent.children.length !== trailing.length) return;
    }
    const foot = document.createElement('div');
    foot.className = 'card-actions';
    // v400 — Un div sans classe qui ne contient QUE ces boutons n'est pas le
    // corps de la carte : c'est un simple groupe d'actions (anti-raid, par
    // exemple : « Enregistrer les filtres » + « Tester »). Poser le pied
    // DEDANS l'enfermait dans un conteneur de 188 px, collé à gauche, alors
    // que la carte en fait 324 : les boutons avaient l'air perdus au milieu.
    // On remonte donc le pied au niveau du conteneur parent.
    let hote = parent;
    if (!parent.classList.length
        && parent.children.length === trailing.length
        && parent.parentElement
        && parent.parentElement.id !== 'dash-content') {
      hote = parent.parentElement;
    }
    hote.insertBefore(foot, hote === parent ? trailing[0] : parent);
    trailing.forEach((b) => foot.appendChild(b));
  });
};

// ---------- Vue d'ensemble ----------
Dashboard.renderers.overview = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const botName = (bot && bot.name) || 'Hoxera';
  const g = data.guild || { name: 'Serveur', members: 0 };
  const ts = data.tickets_stats || { total: 0, open: 0 };
  ts.open = Dashboard.nombre(ts.open); ts.total = Dashboard.nombre(ts.total);
  const root = Dashboard.header(content, '⌂', 'Tableau de bord', `${App.escapeHtml(g.name)} (${g.members} membres)`);
  const workspace = App.el('<div class="ov-workspace ov-draft-home"></div>');
  root.appendChild(workspace);

  const greeting = new Date().getHours() < 18 ? 'Bonjour' : 'Bonsoir';
  const pseudo = App.state.user && App.state.user.discord_username ? String(App.state.user.discord_username).slice(0, 32) : '';
  const serverInitial = String(g.name || '?').trim().slice(0, 1).toUpperCase() || '?';
  const serverIcon = g.icon || g.icon_url || '';
  const serverBanner = g.banner || '';
  const statusText = bot.online === false ? `${botName} hors ligne` : `${botName} en ligne`;
  const statusClass = bot.online === false ? 'is-offline' : 'is-online';
  // Stats riches du serveur (bannière, boosts, salons, rôles, création)
  const createdLabel = g.createdAt
    ? new Date(g.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
    : '';
  const heroChips = [
    g.members ? `<span class="ov-hero-chip"><span>${App.glyphe('personnes', { taille: 16 })}</span><b>${App.escapeHtml(String(g.members))}</b><small>membres</small></span>` : '',
    g.boosts ? `<span class="ov-hero-chip"><span>${App.glyphe('fusee', { taille: 16 })}</span><b>${App.escapeHtml(String(g.boosts))}</b><small>boost${g.boosts > 1 ? 's' : ''}</small></span>` : '',
    g.channelsCount ? `<span class="ov-hero-chip"><span>${App.glyphe('diise', { taille: 16 })}</span><b>${App.escapeHtml(String(g.channelsCount))}</b><small>salons</small></span>` : '',
    g.rolesCount ? `<span class="ov-hero-chip"><span>${App.glyphe('etiquette', { taille: 16 })}</span><b>${App.escapeHtml(String(g.rolesCount))}</b><small>rôles</small></span>` : '',
    createdLabel ? `<span class="ov-hero-chip"><span>${App.glyphe('calendrier', { taille: 16 })}</span><small>créé en ${App.escapeHtml(createdLabel)}</small></span>` : '',
  ].filter(Boolean).join('');
  const overviewIntro = App.el(`
    <section class="ov-intro ov-welcome-panel${serverBanner ? ' has-banner' : ''}" aria-label="Résumé du serveur">
      ${serverBanner ? `<span class="ov-hero-bg" style="background-image:url('${App.escapeHtml(serverBanner)}')" aria-hidden="true"></span>` : ''}
      <div class="ov-intro-server">
        ${serverIcon
          ? `<img class="ov-server-avatar" src="${App.escapeHtml(serverIcon)}" alt="" data-fb-text="${App.escapeHtml(g.name || 'S')}" />`
          : `<span class="ov-server-avatar fallback">${App.escapeHtml(serverInitial)}</span>`}
        <div class="ov-intro-copy">
          <span class="ov-eyebrow">${greeting}${pseudo ? ', ' + App.escapeHtml(pseudo) : ''}</span>
          <h2>${App.escapeHtml(g.name)}</h2>
          <p>${g.description ? App.escapeHtml(g.description) : `${App.escapeHtml(String(g.members || 0))} membres, réglages de ${App.escapeHtml(botName)}.`}</p>
        </div>
      </div>
      <div class="ov-intro-health ${statusClass}">
        <div><b>${App.escapeHtml(statusText)}</b></div>
        <button class="ov-welcome-settings" data-go="server" type="button">Réglages <span>→</span></button>
      </div>
      ${heroChips ? `<div class="ov-hero-stats">${heroChips}</div>` : ''}
    </section>`);
  overviewIntro.querySelector('[data-go]').onclick = () => Dashboard.setModule('server');
  workspace.appendChild(overviewIntro);

  const quickActions = App.el(`
    <div class="ov-quick-actions ov-access-bar" aria-label="Accès rapides">
      <span class="ov-quick-label">Accès rapides</span>
      <button class="ov-quick-action" data-go="tickets"><span><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M2 9a3 3 0 0 0 0 6v4a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-4a3 3 0 0 1 0-6V5a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 11v2M13 17v2"/></svg></span><div class="ov-qa-txt"><b>Tickets</b><small>Configurer</small></div><i>→</i></button>
      <button class="ov-quick-action" data-go="welcome"><span><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6.6 3.6h10.8v16.8H6.6z"/><path d="M14.6 12h1"/><path d="M4.6 20.4h15"/></svg></span><div class="ov-qa-txt"><b>Bienvenue</b><small>Préparer</small></div><i>→</i></button>
      <button class="ov-quick-action" data-go="moderation"><span><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2l7 2.8v5.6c0 4.2-2.9 7.3-7 8.6-4.1-1.3-7-4.4-7-8.6V6l7-2.8Z"/><path d="M9 12.1l2 2 4-4"/></g></svg></span><div class="ov-qa-txt"><b>Modération</b><small>Protéger</small></div><i>→</i></button>
      <button class="ov-quick-action" data-go="logs"><span><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 4h16v2H4zM4 10h16v2H4zM4 16h10v2H4z"/></svg></span>Journaux</button>
    </div>`);
  quickActions.querySelectorAll('[data-go]').forEach((button) => { button.onclick = () => Dashboard.setModule(button.dataset.go); });
  workspace.appendChild(quickActions);

  const checklist = Array.isArray(data.checklist) ? data.checklist : [];
  const doneCount = checklist.filter((item) => item.done).length;
  const pct = checklist.length ? Math.round((doneCount / checklist.length) * 100) : 0;
  const columns = App.el('<div class="ov-home-columns"></div>');
  const mainColumn = App.el('<div class="ov-home-main"></div>');
  const sideColumn = App.el('<aside class="ov-home-side"></aside>');
  columns.appendChild(mainColumn);
  columns.appendChild(sideColumn);

  const configPanel = App.el(`
    <section class="ov-config-panel ov-checklist-card">
      <div class="ov-section-heading"><b>Configuration du serveur</b><span>${App.pluriel(doneCount, 'étape terminée', 'étapes terminées')} sur ${checklist.length || 0}</span></div>
      <div class="ov-progress-head">
        <div class="ov-progress-copy"><b>${pct === 100 ? 'Serveur prêt' : 'Progression de la configuration'}</b><span>Étapes recommandées</span></div>
        <strong>${pct}%</strong>
      </div>
      <div class="ov-progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progression de la configuration"><div class="ov-progress-value" style="width:${pct}%"></div></div>
      <div class="ov-config-list"></div>
    </section>`);
  const configList = configPanel.querySelector('.ov-config-list');
  if (!checklist.length) configList.appendChild(App.el('<div class="ov-config-empty">Aucune étape à afficher pour le moment.</div>'));
  checklist.forEach((item) => {
    const row = App.el(`
      <button class="ov-config-row check-item ${item.done ? 'done' : ''}" type="button">
        <span class="ov-config-check">${item.done ? '✓' : '○'}</span>
        <span class="ov-config-copy"><b>${App.escapeHtml(item.label)}</b><small>${item.done ? 'Actif' : 'À régler'}</small></span>
        <span class="ov-config-arrow">→</span>
      </button>`);
    row.onclick = () => Dashboard.setModule(item.module);
    configList.appendChild(row);
  });
  mainColumn.appendChild(configPanel);

  if (pct < 25) {
    const onboarding = App.el(`
      <section class="dash-hero ov-onboarding">
        <div class="hero-badge">Premiers réglages</div>
        <h2>Mettons ${App.escapeHtml(g.name)} en place</h2>
        <p>Votre bot est prêt. Commencez par le support, l'accueil et la sécurité.</p>
        <div class="hero-steps">
          <button class="hero-step" data-go="tickets"><span class="hs-num">1</span><span class="hs-emoji"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M2 9a3 3 0 0 0 0 6v4a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-4a3 3 0 0 1 0-6V5a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 11v2M13 17v2"/></svg></span><b>Support</b><span>Tickets et catégories</span></button>
          <button class="hero-step" data-go="welcome"><span class="hs-num">2</span><span class="hs-emoji"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6.6 3.6h10.8v16.8H6.6z"/><path d="M14.6 12h1"/><path d="M4.6 20.4h15"/></svg></span><b>Accueil</b><span>Bienvenue et auto-rôles</span></button>
          <button class="hero-step" data-go="starboard"><span class="hs-num">3</span><span class="hs-emoji"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3.6l2.55 5.4 5.85.72-4.35 4.05 1.17 5.79L12 16.74l-5.22 2.82 1.17-5.79L3.6 9.72l5.85-.72L12 3.6Z"/></svg></span><b>Communauté</b><span>Starboard, lives et annonces</span></button>
        </div>
      </section>`);
    onboarding.querySelectorAll('[data-go]').forEach((button) => { button.onclick = () => Dashboard.setModule(button.dataset.go); });
    mainColumn.appendChild(onboarding);
  }

  // Une réponse partielle ne doit jamais peindre « undefined » dans une case.
  const nb = Dashboard.nombre;
  const stats = [
    ['', nb(g.members), 'Membres', 'Communauté suivie'],
    ['', ts.open, 'Tickets ouverts', 'À traiter maintenant'],
    ['', data.tickets && data.tickets.types ? data.tickets.types.length : 0, 'Types de tickets', 'Support organisé'],
    ['', (data.xp_roles || []).length, 'Récompenses de niveau', 'Progression des membres'],
    ['', (data.role_menus || []).length, 'Menus de rôles', 'Accès simplifiés'],
    ['', (data.scheduled || []).length, 'Annonces programmées', 'Prochains envois'],
  ];
  const statsSection = App.el('<section class="ov-home-side-section ov-summary-section"><div class="ov-side-heading"><b>Résumé du serveur</b><span>État actuel</span></div><div class="dash-stats ov-stats"></div></section>');
  const statsEl = statsSection.querySelector('.ov-stats');
  stats.forEach(([icon, value, label, note]) => {
    statsEl.appendChild(App.el(`<div class="dash-stat ov-stat" title="${App.escapeHtml(note)}"><div class="val">${App.escapeHtml(String(nb(value)))}</div><div class="lbl">${label}</div></div>`));
  });
  sideColumn.appendChild(statsSection);

  const feedSection = App.el('<section class="ov-home-side-section ov-home-feed"><div class="ov-side-heading"><b>Activité récente</b><span>En direct</span></div><div id="ov-feed"><div class="ov-feed-empty">Chargement de l’activité…</div></div></section>');
  sideColumn.appendChild(feedSection);
  const feedList = feedSection.querySelector('#ov-feed');
  const relTime = (iso) => {
    const t = new Date(String(iso).replace(' ', 'T') + (String(iso).includes('Z') ? '' : 'Z')).getTime();
    const minutes = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (minutes < 1) return 'à l’instant';
    if (minutes < 60) return `il y a ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `il y a ${hours} h`;
    return `il y a ${Math.floor(hours / 24)} j`;
  };
  const loadFeed = async () => {
    try {
      const { items } = await App.api(`/bots/${bot.id}/guilds/${guildId}/activity`);
      feedList.innerHTML = '';
      if (!items.length) {
        feedList.appendChild(App.el(`<div class="ov-feed-empty">Le flux s’affichera dès la première action de ${App.escapeHtml(botName)}.</div>`));
        return;
      }
      items.forEach((item) => feedList.appendChild(App.el(`<div class="feed-item"><span class="feed-emoji">${App.escapeHtml(item.emoji || '•')}</span><span class="feed-text">${App.escapeHtml(item.text)}</span><span class="feed-time">${relTime(item.created_at)}</span></div>`)));
    } catch { feedList.innerHTML = '<div class="ov-feed-empty">Activité indisponible pour le moment.</div>'; }
  };
  loadFeed();
  if (Dashboard.state.feedTimer) clearInterval(Dashboard.state.feedTimer);
  Dashboard.state.feedTimer = setInterval(loadFeed, 30000);

  const briefSection = App.el('<section class="ov-home-side-section ov-home-brief"><div class="ov-side-heading"><b>Votre serveur en bref</b><span>7 derniers jours</span></div><div class="ov-brief-content"><span class="ov-feed-empty">Chargement des statistiques…</span></div></section>');
  sideColumn.appendChild(briefSection);
  try {
    const st = await App.api(`/bots/${bot.id}/guilds/${guildId}/stats`);
    const totalMsgs = (st.activity || []).reduce((sum, day) => sum + Number(day.messages || 0), 0);
    const totalJoins = (st.joins || []).reduce((sum, day) => sum + Number(day.members || 0), 0);
    const top3 = (st.top_active || []).slice(0, 3);
    const brief = briefSection.querySelector('.ov-brief-content');
    brief.innerHTML = `<div class="ov-brief-badges"><span class="dash-badge ok">${App.pluriel(totalMsgs, 'message', 'messages')}</span><span class="dash-badge">${App.pluriel(totalJoins, 'arrivée', 'arrivées')}</span><span class="dash-badge warn">${App.pluriel(ts.open, 'ticket ouvert', 'tickets ouverts')}</span></div>`;
    if (top3.length) {
      brief.innerHTML += '<div class="dash-label ov-top-label">Membres actifs</div>';
      top3.forEach((member, index) => { brief.innerHTML += `<div class="ov-top-member"><span>${['', '', ''][index]}</span><b>${App.escapeHtml(member.tag)}</b><small>${member.messages} msg</small></div>`; });
    }
  } catch {
    briefSection.querySelector('.ov-brief-content').innerHTML = '<div class="ov-feed-empty">Statistiques indisponibles pour le moment.</div>';
  }

  workspace.appendChild(columns);
  const moduleSection = App.el('<section class="ov-module-section"><div class="ov-section-heading"><b>Modules du serveur</b><span>Accès direct aux réglages</span></div><div class="dash-grid ov-module-grid"></div></section>');
  const grid = moduleSection.querySelector('.ov-module-grid');
  // Une carte par module du catalogue, rangée par famille : accroche courte,
  // émoticône dessinée pour le module et un seul verbe d'action.
  Dashboard.CATEGORIES.forEach(([cle, titreFamille]) => {
    const items = Dashboard.modulesOf(cle).filter(([id]) => id !== 'overview');
    if (!items.length) return;
    grid.appendChild(App.el(`<div class="ov-module-cat">${App.escapeHtml(titreFamille)}<small>${items.length}</small></div>`));
    items.forEach(([id, ico, label]) => {
      const meta = Dashboard.MODULE_META[id] || {};
      const card = App.el(`<div class="dash-card ov-module-card" data-module-card="${id}"><span class="ov-module-icon">${Dashboard.svgIcone(meta.icon || 'help', 22)}</span><span class="ov-module-copy"><b>${App.escapeHtml(label)}</b><small>${App.escapeHtml(meta.tag || '')}</small></span><button class="ov-module-go" type="button" data-go="${id}"><span class="ov-sr">Configurer ${App.escapeHtml(label)}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></div>`);
      card.onclick = (event) => { if (!event.target.closest('button')) Dashboard.setModule(id); };
      card.querySelector('[data-go]').onclick = () => Dashboard.setModule(id);
      grid.appendChild(card);
    });
  });
  workspace.appendChild(moduleSection);
};

// ---------- Tickets ----------
Dashboard.renderers.tickets = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const t = data.tickets;
  let advancedConfig = null;
  try { advancedConfig = (await App.api(`/bots/${bot.id}/guilds/${guildId}/advanced-tickets`)).config || null; } catch {}
  const qNorm = (q) => {
    if (q && typeof q === 'object') {
      const text = String(q.text || q.q || '').slice(0, 45);
      let max = parseInt(q.max, 10);
      if (!Number.isFinite(max)) max = 500;
      return { text, max: Math.min(4000, Math.max(1, max)) };
    }
    return { text: String(q || '').slice(0, 45), max: 500 };
  };
  const typesData = (t.types || []).map((x) => ({ label: x.label, emoji: x.emoji || '', description: x.description || '', category: x.category || '', questions: (Array.isArray(x.questions) && x.questions.length) ? x.questions.map(qNorm) : [], staff_roles: (x.staff_roles && x.staff_roles.length) ? [...x.staff_roles] : [] }));
  const root = Dashboard.header(content, '', 'Système de tickets', 'Trois systèmes, un seul à choisir : Ticket classique, Ticket menu, ou Ticket avancé.');
  const ts = data.tickets_stats || { total: 0, open: 0 };
  ts.open = Dashboard.nombre(ts.open); ts.total = Dashboard.nombre(ts.total);
  root.appendChild(App.el(`
    <div class="dash-stats" style="margin-bottom:14px">
      <div class="dash-stat"><div class="val">${ts.open}</div><div class="lbl">Ouverts en ce moment</div></div>
      <div class="dash-stat"><div class="val">${ts.total}</div><div class="lbl">Tickets au total</div></div>
      <div class="dash-stat"><div class="val">${typesData.length}</div><div class="lbl">Types configurés</div></div>
      <div class="dash-stat"><div class="val" id="t-rating-val">…</div><div class="lbl">Note du support</div></div>
    </div>`));
  (async () => {
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/tickets/rating`);
      const el = document.getElementById('t-rating-val');
      if (el) el.textContent = r.count ? `${r.avg}/5 (${r.count} avis)` : '—';
    } catch {
      const el = document.getElementById('t-rating-val');
      if (el) el.textContent = '—';
    }
  })();
  // Filet : si la route ne répond jamais, la case affiche un tiret, pas des points.
  setTimeout(() => {
    const el = document.getElementById('t-rating-val');
    if (el && el.textContent === '…') el.textContent = '—';
  }, 4000);

  const textChannels = (data.channels || []).filter((ch) => !ch.category && !ch.voice);
  const categories = (data.channels || []).filter((ch) => ch.category);
  const rolesList = (data.roles || []).filter((role) => role.name !== '@everyone');
  const curStyle = String(t.button_style || '1');
  const reqReason = !(t.require_reason === 0 || t.require_reason === false);

  const c = Dashboard.card(root, 'Ticket classique', 'Un bouton. Un clic ouvre un ticket. Exemple : « Ouvrir un ticket ».');
  c.classList.add('tk-classic-card', 'adv-builder-card');
  c.id = 'tk-classic';

  // État actuel (data-status pour le retrouver après innerHTML +=)
  c.appendChild(App.el(`<div data-status style="margin-bottom:12px"></div>`));

  c.innerHTML += `
    <label class="dash-label">Salon du Ticket classique</label>
    <select class="dash-select" id="t-channel">
      ${textChannels.length ? '<option value="">— Choisir un salon —</option>' : Dashboard.noDiscordChoice('Aucun salon texte reçu de Discord')}
      ${textChannels.map((ch) => `<option value="#${App.escapeHtml(ch.name)}" ${Dashboard.discordRefMatches(t.channel, ch) ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`).join('')}
      ${Dashboard.currentDiscordOption(t.channel, textChannels)}
    </select>

    <label class="dash-label">Texte du bouton</label>
    <input class="dash-input" id="t-label" value="${App.escapeHtml(t.button_label || '')}" placeholder="🎫 Ouvrir un ticket" />

    <label class="dash-label">Couleur du bouton</label>
    <select class="dash-select" id="t-style" style="max-width:240px">
      <option value="1" ${curStyle === '1' ? 'selected' : ''}>Bleu (défaut)</option>
      <option value="2" ${curStyle === '2' ? 'selected' : ''}>Gris</option>
      <option value="3" ${curStyle === '3' ? 'selected' : ''}>Vert</option>
      <option value="4" ${curStyle === '4' ? 'selected' : ''}>Rouge</option>
    </select>

    <div class="setting-row">
      <label class="dash-label" for="t-reason">Questionnaire d'ouverture</label>
      <label class="switch"><input type="checkbox" id="t-reason" ${reqReason ? 'checked' : ''} /><span class="slider"></span></label>
      <span class="switch-state" id="t-reason-state">${reqReason ? 'Raison obligatoire' : 'Sans raison'}</span>
    </div>

    <label class="dash-label">Rôle staff global</label>
    <select class="dash-select" id="t-role">
      ${rolesList.length ? '<option value="">— Choisir un rôle —</option>' : Dashboard.noDiscordChoice('Aucun rôle reçu de Discord')}
      ${rolesList.map((r) => `<option value="${App.escapeHtml(r.name)}" ${Dashboard.discordRefMatches(t.support_role, r) ? 'selected' : ''}>${App.escapeHtml(r.name)}</option>`).join('')}
      ${Dashboard.currentDiscordOption(t.support_role, rolesList, '', 'configuration actuelle · rôle introuvable')}
    </select>

    <label class="dash-label">Catégorie par défaut du Ticket classique</label>
    <select class="dash-select" id="t-cat">
      ${categories.length ? '<option value="">— Choisir une catégorie —</option>' : Dashboard.noDiscordChoice('Aucune catégorie reçue de Discord')}
      ${categories.map((ch) => `<option value="${App.escapeHtml(ch.name)}" ${Dashboard.discordRefMatches(t.category, ch) ? 'selected' : ''}>${App.escapeHtml(ch.name)}</option>`).join('')}
      ${Dashboard.currentDiscordOption(t.category, categories, '', 'configuration actuelle · catégorie introuvable')}
    </select>

    <label class="dash-label">Message du Ticket classique (vide = automatique)</label>
    <textarea class="dash-input" id="t-msg" rows="3">${App.escapeHtml(t.message || '')}</textarea>
    <div style="margin-top:14px" data-panel-img></div>

    <label class="dash-label">Journal des tickets</label>
    <select class="dash-select" id="t-logchan">
      <option value="">— Désactivé (choisir un salon pour activer) —</option>
      ${textChannels.map((ch) => `<option value="#${App.escapeHtml(ch.name)}" ${Dashboard.discordRefMatches((data.settings || {}).ticket_log_channel, ch) ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`).join('')}
      ${Dashboard.currentDiscordOption((data.settings || {}).ticket_log_channel, textChannels, '', 'configuration actuelle · salon introuvable')}
    </select>

    <div style="margin-top:14px;display:flex;gap:9px;flex-wrap:wrap">
      <button class="dash-save-action dash-btn dash-btn-primary" id="t-save">Enregistrer le panneau</button>
      <button class="dash-btn" id="t-send">Envoyer le Ticket classique</button>
    </div>
`;
  // Carte PANNEAU MENU DÉROULANT — indépendante du panneau bouton :
  // son salon, son message, son 💾 et son 📨.
  const cm = Dashboard.card(root, 'Ticket menu', 'Le membre choisit le type dans une liste. Exemple : Support, Partenariat, Signalement.');
  cm.classList.add('tk-classic-card', 'adv-builder-card');
  cm.id = 'tk-menu';
  const menuChanOpts = ['<option value="">— Même salon que le Ticket classique —</option>']
    .concat(textChannels.map((ch) => `<option value="#${App.escapeHtml(ch.name)}" ${Dashboard.discordRefMatches(t.menu_channel, ch) ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`));
  if (t.menu_channel && !textChannels.some((ch) => Dashboard.discordRefMatches(t.menu_channel, ch))) {
    menuChanOpts.push(Dashboard.currentDiscordOption(t.menu_channel, textChannels, '', 'configuration actuelle · salon introuvable'));
  }
  cm.innerHTML += `
    <label class="dash-label">Salon du Ticket menu</label>
    <select class="dash-select" id="tm-channel">${App.assainir(menuChanOpts.join(''))}</select>
    <label class="dash-label">Catégorie où créer les salons de tickets du MENU (Ticket menu)</label>
    <select class="dash-select" id="tm-cat">
      <option value="">— Automatique (catégorie du type, sinon celle par défaut) —</option>
      ${categories.map((ch) => `<option value="${App.escapeHtml(ch.name)}" ${Dashboard.discordRefMatches(t.menu_category, ch) ? 'selected' : ''}>${App.escapeHtml(ch.name)}</option>`).join('')}
      ${Dashboard.currentDiscordOption(t.menu_category, categories, '', 'configuration actuelle · catégorie introuvable')}
    </select>
    <label class="dash-label">Message du Ticket menu</label>
    <textarea class="dash-input" id="tm-msg" rows="3">${App.escapeHtml(t.menu_message || '')}</textarea>
    <div style="margin-top:14px;display:flex;gap:9px;flex-wrap:wrap">
      <button class="dash-save-action dash-btn dash-btn-primary" id="tm-save">Enregistrer le journal des tickets</button>
      <button class="dash-btn" id="tm-send">Envoyer le Ticket menu</button>
    </div>`;
  cm.querySelector('#tm-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/tickets`, { method: 'PUT', body: {
        guild_id: guildId,
        menu_channel: cm.querySelector('#tm-channel').value,
        menu_message: cm.querySelector('#tm-msg').value,
        menu_category: cm.querySelector('#tm-cat').value,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Ticket menu enregistré.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
  cm.querySelector('#tm-send').onclick = async () => {
    try { await App.api(`/bots/${bot.id}/tickets/send`, { method: 'POST', body: { guild_id: guildId, mode: 'menu' } }); App.toast('Ticket menu envoyé.'); }
    catch (e) { App.toast(e.message, 'error'); }
  };

  // ---- ✏️ v297 : textes SÉPARÉS — une carte pour le panneau bouton, une carte pour le panneau menu ----
  let pt = {};
  try { pt = JSON.parse(t.panel_texts || '{}') || {}; } catch {}
  const ctp = Dashboard.card(root, 'Textes du panneau à un bouton', 'UNIQUEMENT au panneau bouton (Ticket classique). Vide = texte par défaut. {server} = nom du serveur.');
  ctp.innerHTML += `
    <label class="dash-label">Titre du panneau</label>
    <input class="dash-input" id="tp-title" maxlength="100" placeholder="👑 Support | {server}" value="${App.escapeHtml(pt.title || '')}" />
    <label class="dash-label">Phrase de bienvenue</label>
    <input class="dash-input" id="tp-welcome" maxlength="200" placeholder="Bienvenue sur le support officiel de {server}" value="${App.escapeHtml(pt.welcome || '')}" />
    <label class="dash-label">Titre du bloc d'informations</label>
    <input class="dash-input" id="tp-info" maxlength="100" placeholder="__ⓘ Informations importantes :__" value="${App.escapeHtml(pt.info_title || '')}" />
    <label class="dash-label">Informations importantes (une ligne = une puce)</label>
    <textarea class="dash-input" id="tp-rules" rows="4" maxlength="1000" placeholder="• Soyez clair et précis dans votre demande.&#10;• Le manque de respect envers le staff est strictement interdit.&#10;• Évitez les mentions inutiles.">${App.escapeHtml(pt.rules || '')}</textarea>
    <label class="dash-label">Message de patience (pied du panneau)</label>
    <input class="dash-input" id="tp-patience" maxlength="300" placeholder="*⏳ Merci de votre patience, un membre du staff prendra votre ticket en charge dès que possible.*" value="${App.escapeHtml(pt.patience || '')}" />
    <div style="margin-top:14px;display:flex;gap:9px;flex-wrap:wrap">
      <button class="dash-save-action dash-btn dash-btn-primary" id="tp-save">Enregistrer les textes du panneau bouton</button>
      <button class="dash-btn" id="tp-reset">Revenir aux textes par défaut</button>
    </div>`;
  const tpSave = async (obj) => {
    try {
      await App.api(`/bots/${bot.id}/tickets`, { method: 'PUT', body: { guild_id: guildId, panel_texts: obj } });
      App.toast('Textes du panneau bouton enregistrés ! Renvoyez le panneau pour voir le résultat.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
  ctp.querySelector('#tp-save').onclick = () => tpSave({
    title: ctp.querySelector('#tp-title').value,
    welcome: ctp.querySelector('#tp-welcome').value,
    info_title: ctp.querySelector('#tp-info').value,
    rules: ctp.querySelector('#tp-rules').value,
    patience: ctp.querySelector('#tp-patience').value,
  });
  ctp.querySelector('#tp-reset').onclick = async () => {
    ['tp-title', 'tp-welcome', 'tp-info', 'tp-rules', 'tp-patience'].forEach((id) => { ctp.querySelector('#' + id).value = ''; });
    await tpSave({});
  };

  // ---- ✏️ v297 : Textes du panneau MENU déroulant (indépendants du panneau bouton) ----
  let mpt = {};
  try { mpt = JSON.parse(String(t.menu_panel_texts || '').trim() || String(t.panel_texts || '') || '{}') || {}; } catch {}
  const ctmenu = Dashboard.card(root, 'Textes du panneau avec menu', 'UNIQUEMENT au panneau menu (Ticket menu). Vide = texte par défaut.');
  ctmenu.innerHTML += `
    <label class="dash-label">Titre du panneau menu</label>
    <input class="dash-input" id="mp-title" maxlength="100" placeholder="👑 Support | {server}" value="${App.escapeHtml(mpt.title || '')}" />
    <label class="dash-label">Phrase de bienvenue</label>
    <input class="dash-input" id="mp-welcome" maxlength="200" placeholder="Bienvenue sur le support officiel de {server}" value="${App.escapeHtml(mpt.welcome || '')}" />
    <label class="dash-label">Texte du menu déroulant (l'invitation à choisir)</label>
    <input class="dash-input" id="mp-placeholder" maxlength="100" placeholder="🗂️ Choisissez le type de ticket…" value="${App.escapeHtml(mpt.menu_placeholder || '')}" />
    <label class="dash-label">Titre du bloc d'informations</label>
    <input class="dash-input" id="mp-info" maxlength="100" placeholder="__ⓘ Informations importantes :__" value="${App.escapeHtml(mpt.info_title || '')}" />
    <label class="dash-label">Informations importantes (une ligne = une puce)</label>
    <textarea class="dash-input" id="mp-rules" rows="4" maxlength="1000" placeholder="• Soyez clair et précis dans votre demande.&#10;• Le manque de respect envers le staff est strictement interdit.&#10;• Évitez les mentions inutiles.">${App.escapeHtml(mpt.rules || '')}</textarea>
    <label class="dash-label">Message de patience (pied du panneau)</label>
    <input class="dash-input" id="mp-patience" maxlength="300" placeholder="*⏳ Merci de votre patience, un membre du staff prendra votre ticket en charge dès que possible.*" value="${App.escapeHtml(mpt.patience || '')}" />
    <div style="margin-top:14px;display:flex;gap:9px;flex-wrap:wrap">
      <button class="dash-save-action dash-btn dash-btn-primary" id="mp-save">Enregistrer les textes du panneau menu</button>
      <button class="dash-btn" id="mp-reset">Revenir aux textes par défaut</button>
    </div>`;
  const mpSave = async (obj) => {
    try {
      await App.api(`/bots/${bot.id}/tickets`, { method: 'PUT', body: { guild_id: guildId, menu_panel_texts: obj } });
      App.toast('Textes du panneau menu enregistrés ! Renvoyez le panneau menu pour voir le résultat.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
  ctmenu.querySelector('#mp-save').onclick = () => mpSave({
    title: ctmenu.querySelector('#mp-title').value,
    welcome: ctmenu.querySelector('#mp-welcome').value,
    menu_placeholder: ctmenu.querySelector('#mp-placeholder').value,
    info_title: ctmenu.querySelector('#mp-info').value,
    rules: ctmenu.querySelector('#mp-rules').value,
    patience: ctmenu.querySelector('#mp-patience').value,
  });
  ctmenu.querySelector('#mp-reset').onclick = async () => {
    ['mp-title', 'mp-welcome', 'mp-placeholder', 'mp-info', 'mp-rules', 'mp-patience'].forEach((id) => { ctmenu.querySelector('#' + id).value = ''; });
    await mpSave({});
  };

  // Image personnalisée du panneau principal (vide = bannière générée par défaut)
  let panelImage = String(t.image_url || '');
  c.querySelector('[data-panel-img]').appendChild(Dashboard.imageField('Image du panneau (importée)', panelImage, (v) => { panelImage = v; }, 'Vide = bannière « SUPPORT » générée automatiquement. Importez une image (PNG/JPG/GIF/WebP) pour l\'afficher en bas du panneau.'));

  // Message privé après fermeture (v198) — personnalisable, vide = défaut
  const cdm = Dashboard.card(root, 'Message privé après fermeture', 'Vide = message automatique du bot.');
  let dmImage = String((data.settings || {}).close_dm_image || '');
  cdm.innerHTML += `
    <label class="dash-label">Message personnalisé (vide = message automatique)</label>
    <textarea class="dash-input" id="tdm-msg" rows="4" placeholder="${App.escapeHtml('Ex : Merci d\'avoir contacté le support ! Votre demande #12 est traitée.')}">${App.escapeHtml((data.settings || {}).close_dm_message || '')}</textarea>
    <div style="margin-top:12px" data-dm-img></div>
    <div style="margin-top:14px"><button class="dash-save-action dash-btn dash-btn-primary" id="tdm-save">Enregistrer le message privé</button></div>`;
  cdm.querySelector('[data-dm-img]').appendChild(Dashboard.imageField('Image du message privé', dmImage, (v) => { dmImage = v; }, 'Vide = image par défaut du bot. Importez la vôtre pour personnaliser le message de fermeture.'));
  cdm.querySelector('#tdm-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/tickets/dm`, { method: 'PUT', body: {
        message: cdm.querySelector('#tdm-msg').value,
        image: dmImage,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Message de fermeture enregistré.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // v212 — Embed du SALON PRIVÉ du ticket : textes + couleur modifiables.
  // Posté à l'ouverture du ticket (visible membre + staff). Vide = texte court
  // automatique du bot. Le menu déroulant des actions du staff reste sous l'embed.
  let roomCfg = {};
  try { roomCfg = JSON.parse(String((data.settings || {}).ticket_room || '{}')) || {}; } catch {}
  const roomHexOk = (v) => /^#[0-9a-fA-F]{6}$/.test(String(v || '').trim());
  const croom = Dashboard.card(root, 'Embed du salon privé (à l’ouverture du ticket)', 'Vide = texte automatique.');
  croom.innerHTML += `
    <label class="dash-label">Couleur de l’embed</label>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <input type="color" id="tr-color" value="${roomHexOk(roomCfg.color) ? App.escapeHtml(roomCfg.color) : '#57F287'}" style="width:52px;height:36px;border-radius:8px;border:1px solid var(--d-border);background:transparent;padding:2px;cursor:pointer" />
      <input class="dash-input" id="tr-color-hex" value="${roomHexOk(roomCfg.color) ? App.escapeHtml(roomCfg.color) : ''}" placeholder="#57F287 · vide = couleur du type" style="max-width:240px" />
      <span id="tr-color-note" style="font-size:12px;color:var(--d-dim)"></span>
    </div>
    <label class="dash-label">Titre du panneau (par défaut : « Ticket ouvert »)</label>
    <input class="dash-input" id="tr-title" maxlength="100" value="${App.escapeHtml(roomCfg.title || '')}" placeholder="🎫 Ticket ouvert" />
    <label class="dash-label">Message d’accueil</label>
    <textarea class="dash-input" id="tr-welcome" rows="3" maxlength="1500" placeholder="Bienvenue {member} ! Un membre de l’équipe va vous répondre ici même…">${App.escapeHtml(roomCfg.welcome || '')}</textarea>
    <label class="dash-label">Déroulement personnalisé (facultatif)</label>
    <textarea class="dash-input" id="tr-steps" rows="2" maxlength="1200" placeholder="Vide = pas de déroulement détaillé · une ligne discrète annonce la transcription en MP.">${App.escapeHtml(roomCfg.steps || '')}</textarea>
    <div style="font-size:12px;color:var(--d-dim);margin-top:4px">{member} {user} {server} {type} {number}</div>
    <div style="margin-top:12px;display:flex;gap:9px;flex-wrap:wrap;align-items:center">
      <button class="dash-save-action dash-btn dash-btn-primary" id="tr-save">Enregistrer ces réglages</button>
      <button class="dash-btn" id="tr-default">Réinitialiser les valeurs</button>
    </div>
    <div data-room-preview style="margin-top:14px"></div>`;
  const autoWelcome = () => 'Bienvenue {member} ! Un membre de l’équipe va vous répondre ici même.\n\n✍️ Décrivez votre demande : texte, captures d’écran ou fichiers.';
  // v220 : plus d'« étapes » par défaut — le panneau réel n'affiche qu'une
  // ligne discrète de transcription quand aucun déroulement n'est configuré.
  const roomPreview = () => {
    const hexIn = croom.querySelector('#tr-color-hex');
    const colorIn = croom.querySelector('#tr-color');
    const hv = hexIn.value.trim();
    if (roomHexOk(hv)) colorIn.value = hv;
    const color = colorIn.value;
    croom.querySelector('#tr-color-note').textContent = hv ? 'Couleur personnalisée enregistrée.' : 'Vide → couleur du type de ticket (ou vert par défaut).';
    const fill = (s) => String(s || '').replace(/\{member\}/g, '@pseudo').replace(/\{user\}/g, 'pseudo').replace(/\{server\}/g, 'Mon serveur').replace(/\{type\}/g, 'Support').replace(/\{number\}/g, '12');
    const title = fill(croom.querySelector('#tr-title').value.trim()) || 'Ticket ouvert';
    const welcome = fill(croom.querySelector('#tr-welcome').value.trim()) || autoWelcome().replace(/\{member\}/g, '@pseudo');
    const steps = fill(croom.querySelector('#tr-steps').value.trim());
    const box = croom.querySelector('[data-room-preview]');
    const stepsPreview = steps
      ? `<div class="tk-room-steps">
          <div class="tk-room-steps-title">Déroulement de la prise en charge</div>
          <div class="tk-room-steps-body">${App.escapeHtml(steps)}</div>
        </div>`
      : `<div class="tk-room-steps-empty">À la fermeture définitive, la transcription vous est envoyée en MP.</div>`;
    box.innerHTML = `
      <div class="dash-label" style="margin:0 0 8px">Aperçu de l’embed du salon privé</div>
      <div style="background:#313338;border-radius:8px;overflow:hidden;color:#DBDEE1;font-size:13px">
        <div style="height:4px;background:${App.texte(color)}"></div>
        <div style="padding:12px 15px">
          <div style="font-size:11px;color:#949BA4;margin-bottom:6px">Ticket de @pseudo · #12</div>
          <div style="font-weight:700;margin-bottom:8px">${App.escapeHtml(title)}</div>
          <div style="white-space:pre-wrap">${App.escapeHtml(welcome)}</div>
          ${App.assainir(stepsPreview)}
          <div style="margin-top:10px;border-top:1px solid #1E1F22;padding:8px 0 0;color:#A8ABAF;font-size:12px">Menu « Actions du staff » — réservé au staff du serveur.</div>
        </div>
      </div>`;
  };
  croom.querySelector('#tr-color').addEventListener('input', () => {
    croom.querySelector('#tr-color-hex').value = croom.querySelector('#tr-color').value;
    roomPreview();
  });
  croom.querySelector('#tr-color-hex').addEventListener('input', roomPreview);
  croom.querySelector('#tr-title').addEventListener('input', roomPreview);
  croom.querySelector('#tr-welcome').addEventListener('input', roomPreview);
  croom.querySelector('#tr-steps').addEventListener('input', roomPreview);
  roomPreview();
  croom.querySelector('#tr-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/ticket-room`, { method: 'PUT', body: {
        color: croom.querySelector('#tr-color-hex').value.trim(),
        title: croom.querySelector('#tr-title').value.trim(),
        welcome: croom.querySelector('#tr-welcome').value,
        steps: croom.querySelector('#tr-steps').value,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Embed du salon privé enregistré.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
  croom.querySelector('#tr-default').onclick = () => {
    croom.querySelector('#tr-title').value = '';
    croom.querySelector('#tr-welcome').value = '';
    croom.querySelector('#tr-steps').value = '';
    croom.querySelector('#tr-color-hex').value = '';
    croom.querySelector('#tr-color').value = '#57F287';
    roomPreview();
  };

  // Rafraîchit l'état affiché (re-query : innerHTML += a recréé le DOM)
  const renderStatus = () => {
    const zone = c.querySelector('[data-status]');
    const selected = c.querySelector('#t-channel').value.trim();
    const selectedChannel = textChannels.find((ch) => Dashboard.discordRefMatches(selected, ch));
    zone.innerHTML = selectedChannel
      ? `<span class="dash-badge ok">Panneau configuré dans #${App.escapeHtml(selectedChannel.name)} — salon trouvé ✅`
      : (selected
          ? `<span class="dash-badge warn">Le salon enregistré n'est plus disponible dans Discord</span>`
          : `<span class="dash-badge warn">Aucun salon défini · choisissez-en un puis « Envoyer le panneau »</span>`);
  };
  renderStatus();
  c.querySelector('#t-channel').onchange = renderStatus;
  // v400 — le libellé d'état s'écrivait via nextElementSibling.nextElementSibling :
  // le <label> imbriqué rendait la chaîne fausse, donc `.textContent` d'un null
  // levait une TypeError à chaque bascule et le libellé ne changeait jamais.
  // On cible maintenant le texte par son identifiant.
  c.querySelector('#t-reason').onchange = () => {
    const on = c.querySelector('#t-reason').checked;
    const etat = c.querySelector('#t-reason-state');
    if (etat) etat.textContent = on ? 'Raison obligatoire' : 'Sans raison';
  };

  c.querySelector('#t-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/tickets`, { method: 'PUT', body: {
        guild_id: guildId,
        channel: c.querySelector('#t-channel').value.trim(),
        button_label: c.querySelector('#t-label').value.trim() || 'Ouvrir un ticket',
        button_style: c.querySelector('#t-style').value,
        require_reason: c.querySelector('#t-reason').checked ? 1 : 0,
        support_role: c.querySelector('#t-role').value.trim(),
        category: c.querySelector('#t-cat').value.trim() || 'Tickets',
        message: c.querySelector('#t-msg').value,
        image_url: panelImage,
        types: typesData.filter((x) => x.label).map((x) => ({ label: x.label, emoji: x.emoji, description: x.description, category: x.category, questions: (x.questions || []).map(qNorm).filter((q) => q.text).slice(0, 5), staff_roles: x.staff_roles.filter(Boolean) })),
      }});
      // Journal des tickets : réglage serveur (indépendant de la config du panneau)
      // v377 — On n'envoie QUE le champ de ce formulaire. Recopier ici le
      // préfixe et les sanctions lus au chargement de la page écrasait ce
      // qu'un autre onglet venait de régler.
      await App.api(`/bots/${bot.id}/guilds/${guildId}/settings`, { method: 'PUT', body: {
        ticket_log_channel: c.querySelector('#t-logchan').value,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Tickets enregistrés.');
      renderStatus();
    } catch (e) { App.toast(e.message, 'error'); }
  };
  c.querySelector('#t-send').onclick = async () => {
    try { await App.api(`/bots/${bot.id}/tickets/send`, { method: 'POST', body: { guild_id: guildId, mode: 'button' } }); App.toast('Ticket classique envoyé.'); }
    catch (e) { App.toast(e.message, 'error'); }
  };

  // Aperçu en direct du panneau (bouton + menu déroulant des types)
  const btnColors = { '1': '#5865F2', '2': '#4E5058', '3': '#3BA55D', '4': '#ED4245' };
  const preview = App.el(`<div id="t-preview" style="margin-top:16px;border:1px dashed var(--d-border);border-radius:12px;padding:14px 16px;background:var(--d-card2)"></div>`);
  c.appendChild(preview);
  const renderPreview = () => {
    const label = c.querySelector('#t-label').value.trim() || 'Ouvrir un ticket';
    const style = c.querySelector('#t-style').value;
    const btnToneClass = style === 'Success' ? 'is-success' : style === 'Danger' ? 'is-danger' : style === 'Secondary' ? 'is-secondary' : 'is-primary';
    const msgText = (c.querySelector('#t-msg') && c.querySelector('#t-msg').value.trim()) || t.message || 'Besoin d\'aide ? Ouvrez un ticket !';
    const typesListe = typesData.filter((x) => x.label);
    // v397 — deux fragments HTML volontaires : la liste des types et le
    // panneau entier. Chacun est construit avec des champs déjà échappés,
    // puis passé au nettoyeur avant d'être écrit dans la page.
    const typesBlocHtml = App.assainir(`<div class="tk-preview-types">${typesListe.map((x) => `<div class="tk-preview-type-row">${App.escapeHtml(x.emoji || '')} <b>${App.escapeHtml(x.label)}</b>${(x.questions || []).length ? ` <span class="tk-preview-qbadge">${App.pluriel(x.questions.length, 'question', 'questions')}</span>` : ''}${x.description ? `<div class="tk-preview-tdesc">${App.escapeHtml(x.description.slice(0, 70))}${x.description.length > 70 ? '…' : ''}</div>` : ''}</div>`).join('')}</div>`);
    const aucunTypeHtml = '<div class="tk-preview-empty">Aucun type → un simple bouton s\'affichera.</div>';
    preview.innerHTML = App.assainir(`
      <div class="dash-label tk-preview-heading">Aperçu du panneau sur Discord</div>
      <div class="tk-preview-box">
        <div class="tk-preview-msg">${App.escapeHtml(msgText)}</div>
        <span class="tk-preview-btn ${btnToneClass}">${App.escapeHtml(label)}</span>
        ${typesListe.length ? typesBlocHtml : aucunTypeHtml}
      </div>`);
  };
  c.querySelector('#t-label').addEventListener('input', renderPreview);
  c.querySelector('#t-style').addEventListener('change', renderPreview);
  c.querySelector('#t-msg').addEventListener('input', renderPreview);
  renderPreview();

  const c2 = Dashboard.card(root, 'Types de tickets (bouton et menu)', 'Pour le Ticket classique et le Ticket menu. Le Ticket avancé a les siens.');
  c2.classList.add('tk-classic-card');
  c2.appendChild(App.el(`<div id="t-types"></div>`));
  const addBtn = App.el(`<button class="dash-btn dash-btn-sm" id="t-add">＋ Ajouter un type</button>`);
  c2.appendChild(addBtn);

  const renderTypes = () => {
    const el = c2.querySelector('#t-types');
    el.innerHTML = '';
    if (!typesData.length) el.appendChild(App.el(`<div class="dash-empty">Aucun type · le panneau n\'affichera qu\'un bouton.</div>`));
    typesData.forEach((x, i) => {
      const row = App.el(`
        <div class="adv-type-card" style="margin-bottom:10px">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input class="dash-input" data-k="emoji" value="${App.escapeHtml(x.emoji)}" placeholder="🤝" style="max-width:64px;text-align:center" />
            <input class="dash-input" data-k="label" value="${App.escapeHtml(x.label)}" placeholder="Nom du type" style="flex:1;min-width:140px" />
            <button class="dash-btn dash-btn-danger dash-btn-sm" data-del>Supprimer</button>
          </div>
          <div data-emojierr style="color:#ff8a8d;font-size:12px;margin-top:3px;display:none">Emoji invalide · utilise un vrai emoji (ex : 🤝)</div>
          <label class="dash-label">Description (affichée sous le type dans le menu)</label>
          <!-- v400 : le champ ET son compteur vivent dans le même bloc : la
               mise en page « libellé → contrôle » déplace l'input dans une
               nouvelle ligne, ce qui laissait le compteur orphelin et figé. -->
          <div class="input-counted">
            <input class="dash-input" data-k="description" maxlength="100" value="${App.escapeHtml(x.description)}" placeholder="Ex : signalez un abus du staff, en toute confidentialité" />
            <div class="input-counted-num">${String(x.description || '').length}/100</div>
          </div>
          <label class="dash-label">Catégorie</label>
          <select class="dash-select" data-k="categorySel">
            ${categories.length ? '<option value="">— Catégorie par défaut (Tickets) —</option>' : Dashboard.noDiscordChoice('Aucune catégorie reçue de Discord')}
            ${categories.map((ch) => `<option value="${App.escapeHtml(ch.name)}" ${Dashboard.discordRefMatches(x.category, ch) ? 'selected' : ''}>${App.escapeHtml(ch.name)}</option>`).join('')}
            ${Dashboard.currentDiscordOption(x.category, categories, '', 'configuration actuelle · catégorie introuvable')}
          </select>
          <label class="dash-label">Rôles staff</label>
          <div class="t-roles" style="display:flex;flex-direction:column;gap:6px"></div>
          <button class="dash-btn dash-btn-sm" data-addrole style="margin-top:6px">＋ Ajouter un rôle staff</button>
          <label class="dash-label" style="margin-top:12px">Questionnaire (max 5)</label>
          <div class="t-questions" style="display:flex;flex-direction:column;gap:6px"></div>
          <button class="dash-btn dash-btn-sm" data-addq style="margin-top:6px">＋ Ajouter une question</button>
          <div style="color:var(--d-dim);font-size:11px;margin-top:5px">Vide = par défaut (seule la raison est demandée).</div>
        </div>`);
      const emojiInp = row.querySelector('[data-k="emoji"]');
      const emojiErr = row.querySelector('[data-emojierr]');
      const emojiOk = (s) => {
        const str = String(s || '').trim();
        if (!str) return true;
        return /^<a?:[a-zA-Z0-9_]+:\d{15,21}>$/.test(str) || /^[\p{Extended_Pictographic}\u200D\uFE0F\u20E3\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}]+$/u.test(str);
      };
      emojiInp.addEventListener('input', () => {
        x.emoji = emojiInp.value.trim();
        emojiErr.style.display = emojiOk(x.emoji) ? 'none' : 'block';
        renderPreview();
      });
      const labelInp = row.querySelector('[data-k="label"]');
      labelInp.addEventListener('input', () => { x.label = labelInp.value; renderPreview(); });
      const descInp = row.querySelector('[data-k="description"]');
      descInp.addEventListener('input', () => {
        x.description = descInp.value;
        // v400 — compteur retrouvé par sa classe : il n'est plus le frère
        // direct de l'input une fois la carte mise en page.
        const bloc = descInp.closest('.input-counted');
        const cnt = bloc && bloc.querySelector('.input-counted-num');
        if (cnt) cnt.textContent = `${String(x.description || '').length}/100`;
        renderPreview();
      });
      const catSel = row.querySelector('[data-k="categorySel"]');
      catSel.addEventListener('change', () => {
        x.category = catSel.value;
        renderPreview();
      });
      row.querySelector('[data-del]').onclick = () => { typesData.splice(i, 1); renderTypes(); renderPreview(); };
      const rolesEl = row.querySelector('.t-roles');
      const renderRoles = () => {
        rolesEl.innerHTML = '';
        x.staff_roles.forEach((r, j) => {
          const rr = App.el(`
            <div style="display:flex;gap:7px">
              <select class="dash-select t-role-sel">
                ${rolesList.length ? '<option value="">— Choisir un rôle —</option>' : Dashboard.noDiscordChoice('Aucun rôle reçu de Discord')}
                ${rolesList.map((role) => `<option value="${App.escapeHtml(role.name)}" ${Dashboard.discordRefMatches(r, role) ? 'selected' : ''}>${App.escapeHtml(role.name)}</option>`).join('')}
                ${r && !rolesList.some((role) => Dashboard.discordRefMatches(r, role)) ? `<option value="${App.escapeHtml(r)}" selected>${App.escapeHtml(r)} (configuration actuelle · rôle introuvable)</option>` : ''}
              </select>
              <button class="dash-btn dash-btn-danger dash-btn-sm">Supprimer</button>
            </div>`);
          rr.querySelector('select').addEventListener('change', (e) => { x.staff_roles[j] = e.target.value; });
          rr.querySelector('button').onclick = () => { x.staff_roles.splice(j, 1); renderRoles(); };
          rolesEl.appendChild(rr);
        });
        if (!x.staff_roles.length) rolesEl.appendChild(App.el(`<div style="color:var(--d-dim);font-size:12px">Aucun · rôle staff global utilisé.</div>`));
      };
      renderRoles();
      row.querySelector('[data-addrole]').onclick = () => { x.staff_roles.push(''); renderRoles(); };
      const qEl = row.querySelector('.t-questions');
      const renderQs = () => {
        qEl.innerHTML = '';
        x.questions.forEach((q, j) => {
          const qq = qNorm(q);
          const rq = App.el(`
            <div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap">
              <input class="dash-input" data-qtext value="${App.escapeHtml(qq.text)}" placeholder="Ex : Non RP ?" maxlength="45" style="flex:1;min-width:160px" />
              <input class="dash-input" data-qmax type="number" min="1" max="4000" value="${qq.max}" title="Caractères max de la réponse" style="width:92px" />
              <button class="dash-btn dash-btn-danger dash-btn-sm">Supprimer</button>
            </div>`);
          const syncQ = () => { x.questions[j] = { text: rq.querySelector('[data-qtext]').value, max: parseInt(rq.querySelector('[data-qmax]').value, 10) || 500 }; };
          rq.querySelector('[data-qtext]').addEventListener('input', syncQ);
          rq.querySelector('[data-qmax]').addEventListener('input', syncQ);
          rq.querySelector('button').onclick = () => { x.questions.splice(j, 1); renderQs(); };
          qEl.appendChild(rq);
        });
        if (!x.questions.length) qEl.appendChild(App.el(`<div style="color:var(--d-dim);font-size:12px">Aucune question · questionnaire par défaut (juste la raison).</div>`));
      };
      renderQs();
      row.querySelector('[data-addq]').onclick = () => {
        if (x.questions.length >= 5) return App.toast('Maximum 5 questions par type.', 'error');
        x.questions.push({ text: '', max: 500 });
        renderQs();
      };
      el.appendChild(row);
    });
  };
  renderTypes();
  c2.querySelector('#t-add').onclick = () => { typesData.push({ label: '', emoji: '', category: '', description: '', questions: [], staff_roles: [] }); renderTypes(); };

  // ============================================================
  // NOUVEAU système indépendant : Tickets personnalisés
  // Il est volontairement placé SOUS l'ancien système et possède sa propre
  // table, ses propres IDs d'interaction et son propre panneau Discord.
  // ============================================================
  const adv = advancedConfig || { id: null, name: 'Créer un ticket', mode: 'buttons', channel: '', message: '', image_url: '/icons/support-banner.png', require_reason: 1, types: [] };
  const advancedData = {
    ...adv,
    name: String(adv.name || 'Créer un ticket'),
    mode: adv.mode === 'menu' ? 'menu' : 'buttons',
    channel: String(adv.channel || ''),
    message: String(adv.message || ''),
    image_url: String(adv.image_url || '/icons/support-banner.png'),
    require_reason: adv.require_reason === 0 ? 0 : 1,
    types: (Array.isArray(adv.types) && adv.types.length ? adv.types : [{ id: 't1', label: 'Support', emoji: '🎫', button_label: '', description: 'Demande générale au staff', category: '', questions: [], color: '#5865F2', button_style: '1', staff_roles: [] }]).map((x, i) => ({
      id: String(x.id || `t${i + 1}`), label: String(x.label || ''), emoji: String(x.emoji || ''), button_label: String(x.button_label || ''),
      description: String(x.description || ''), category: String(x.category || ''),
      questions: (Array.isArray(x.questions) ? x.questions : []).map(qNorm).filter((q) => q.text).slice(0, 5),
      color: /^#[0-9a-fA-F]{6}$/.test(String(x.color || '')) ? String(x.color) : '#5865F2',
      button_style: ['1', '2', '3', '4'].includes(String(x.button_style)) ? String(x.button_style) : '1',
      staff_roles: Array.isArray(x.staff_roles) ? [...x.staff_roles] : [],
    })),
  };
  const c3 = Dashboard.card(root, 'Ticket avancé', 'Système à part : ses propres types, couleurs et questions. Ce n’est PAS le Ticket menu.');
  c3.classList.add('adv-builder-card');
  c3.id = 'tk-adv';
  const advChannelOptions = ['<option value="">— Choisir un salon —</option>']
    .concat(textChannels.map((ch) => {
      const selected = advancedData.channel === ch.id || advancedData.channel === `#${ch.name}`;
      return `<option value="${App.escapeHtml(ch.id)}" ${selected ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`;
    }));
  if (advancedData.channel && !textChannels.some((ch) => advancedData.channel === ch.id || advancedData.channel === `#${ch.name}`)) {
    advChannelOptions.push(`<option value="${App.escapeHtml(advancedData.channel)}" selected>${App.escapeHtml(advancedData.channel)} (actuel)</option>`);
  }
  const DEFAULT_ADV_IMAGE = '/icons/support-banner.png';
  const advIsDefaultImage = (u) => {
    const val = String(u || '').trim();
    return !val || val === DEFAULT_ADV_IMAGE || val.endsWith(DEFAULT_ADV_IMAGE);
  };
  const advIsCustomImage = !advIsDefaultImage(advancedData.image_url);
  c3.innerHTML += `
    <div class="adv-builder-status"><span class="dash-badge ok">Ticket avancé</span><span class="adv-status-copy">${advancedData.id ? 'Configuration enregistrée' : 'Pas encore configuré'}</span></div>
    <label class="dash-label">Nom du Ticket avancé</label>
    <input class="dash-input" id="adv-name" value="${App.escapeHtml(advancedData.name)}" placeholder="Tickets personnalisés" maxlength="80" />
    <label class="dash-label">Type d'affichage</label>
    <select class="dash-select" id="adv-mode" style="max-width:360px">
      <option value="buttons" ${advancedData.mode === 'buttons' ? 'selected' : ''}>Boutons : un bouton par type</option>
      <option value="menu" ${advancedData.mode === 'menu' ? 'selected' : ''}>Liste : le membre choisit le type</option>
    </select>
    <label class="dash-label">Salon du Ticket avancé</label>
    <select class="dash-select" id="adv-channel" style="max-width:360px">${advChannelOptions.join('')}</select>
    <label class="dash-label">Image en haut du panneau (GIF, bannière ou URL, optionnelle)</label>
    <div class="dash-welcome-img-field">
      <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" id="adv-image-file" hidden />
      <div class="dash-welcome-dropzone ${advIsCustomImage ? 'has-file' : ''}" id="adv-dropzone">
        <div class="dash-welcome-drop-copy">
          <span class="dash-welcome-drop-ico" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          </span>
          <div class="dash-welcome-drop-text">
            <strong id="adv-drop-title">${advIsCustomImage ? 'Fichier uploadé' : 'Glissez-déposez un GIF ou une image ici'}</strong>
            <small id="adv-drop-hint">${advIsCustomImage ? 'Affiché en haut du panneau Discord ci-dessous (pensez à enregistrer).' : 'PNG, JPG, GIF, WebP (2 Mo max) · s’affiche en haut du panneau sur Discord (bannière par défaut active sinon)'}</small>
          </div>
        </div>
        <div class="dash-welcome-drop-actions">
          <button class="dash-btn dash-welcome-upload" type="button" id="adv-upload-btn">Upload fichier</button>
          <button class="dash-btn dash-btn-ghost" type="button" id="adv-reset-btn" ${advIsCustomImage ? '' : 'hidden'}>Par défaut</button>
        </div>
      </div>
      <div class="dash-welcome-url-row">
        <span class="dash-welcome-url-lbl">Ou lien URL :</span>
        <input class="dash-input" id="adv-image" value="${App.escapeHtml(advancedData.image_url)}" placeholder="https://.../image.png ou .gif" />
      </div>
    </div>
    <label class="dash-label">Message au-dessus du panneau (optionnel)</label>
    <textarea class="dash-input" id="adv-message" rows="2" maxlength="1900" placeholder="Choisissez le service dont vous avez besoin…">${App.escapeHtml(advancedData.message)}</textarea>
    <label class="dash-label">Texte du menu déroulant (par défaut : « Choisissez un type de ticket… »)</label>
    <input class="dash-input" id="adv-placeholder" value="${App.escapeHtml(advancedData.menu_placeholder || '')}" placeholder="🗂️ Choisissez un type de ticket…" maxlength="100" />
    <label class="dash-label">Ligne de pied du panneau (vide = texte par défaut)</label>
    <input class="dash-input" id="adv-footer" value="${App.escapeHtml(advancedData.footer_text || '')}" placeholder="Hoxera · Support privé · Choisissez une option pour commencer" maxlength="200" />
    <label class="adv-check-row"><input type="checkbox" id="adv-reason" ${advancedData.require_reason ? 'checked' : ''} /><span><b>Demander une raison avant de créer le ticket</b><small>La raison sera ajoutée au questionnaire si Discord a encore un champ disponible.</small></span></label>
    <div class="adv-placement-notice"><span><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M3.4 6.6h5.4l1.8 2.2h9.8v9.6a1.6 1.6 0 0 1-1.6 1.6H5a1.6 1.6 0 0 1-1.6-1.6V6.6Z"/></svg></span><div><b>Placement simple et prévisible</b><small>Chaque type doit avoir une catégorie existante. Le même salon privé sera visible uniquement par son créateur et le staff autorisé à ce type.</small></div></div>
    <div class="adv-builder-grid">
      <div class="adv-types-panel">
        <div class="adv-panel-heading"><div><b>Types du Ticket avancé</b><small>Chaque type a sa couleur, son bouton, ses rôles staff et jusqu’à 5 questions.</small></div><span class="adv-count" id="adv-type-count"></span></div>
        <div id="adv-types"></div>
        <button class="dash-btn dash-btn-sm adv-add-type" id="adv-add-type">＋ Ajouter un type</button>
      </div>
      <div id="adv-preview" class="adv-preview-shell"></div>
    </div>
    <div class="adv-builder-actions">
      <button class="dash-save-action dash-btn dash-btn-primary" id="adv-save">Enregistrer le Ticket avancé</button>
      <button class="dash-btn" id="adv-send">Envoyer le Ticket avancé</button>
    </div>
    <div id="adv-status" class="desc adv-status-line"></div>`;

  const advTypesEl = c3.querySelector('#adv-types');
  const advTypeCountEl = c3.querySelector('#adv-type-count');
  const updateAdvTypeCount = () => {
    if (advTypeCountEl) advTypeCountEl.textContent = `${advancedData.types.filter((type) => type.label.trim()).length}/25`;
  };
  const advEmojiHtml = (raw, fallback = '') => {
    const val = String(raw || '').trim();
    const custom = val.match(/^<(a?):[a-zA-Z0-9_]+:(\d{15,22})>$/);
    if (custom) {
      const ext = custom[1] ? 'gif' : 'png';
      return `<img class="adv-dc-emoji" src="/api/img?u=${encodeURIComponent(`https://cdn.discordapp.com/emojis/${custom[2]}.${ext}?size=48`)}" alt="" />`;
    }
    const text = val || fallback;
    return text ? `${App.escapeHtml(text)} ` : '';
  };
  const advRenderPreview = () => {
    const mode = c3.querySelector('#adv-mode').value;
    const rawImageUrl = c3.querySelector('#adv-image').value.trim();
    const imageUrl = rawImageUrl || DEFAULT_ADV_IMAGE;
    const imageOk = /^https:\/\//i.test(imageUrl)
      || /^\/icons\/[a-zA-Z0-9._-]+$/i.test(imageUrl)
      || /^\/api\/uploads\/[a-zA-Z0-9._-]+\.(?:png|jpe?g|gif|webp)$/i.test(imageUrl);
    const effectiveImg = imageOk ? imageUrl : DEFAULT_ADV_IMAGE;
    const isGif = /\.gif(?:$|\?)/i.test(effectiveImg);
    const isCustom = !advIsDefaultImage(effectiveImg);
    const previewTag = isGif ? 'GIF animé · en direct' : (isCustom ? 'Bannière personnalisée' : 'Mis à jour en direct');
    const imagePreview = `<img class="adv-dc-banner" src="${App.escapeHtml(effectiveImg)}" alt="" />`;
    const titleText = c3.querySelector('#adv-name').value.trim() || 'Créer un ticket';
    const rawMsg = c3.querySelector('#adv-message').value.trim() || 'Choisissez le type de ticket qui correspond à votre demande :';
    const msgParts = rawMsg.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const sepHtml = '<div class="adv-dc-sep"></div>';
    const introHtml = msgParts.map((part, idx) =>
      `${idx > 0 ? sepHtml : ''}<div class="adv-dc-intro">${App.escapeHtml(part)}</div>`
    ).join('');
    const placeholder = c3.querySelector('#adv-placeholder').value.trim() || '🗂️ Choisissez un type de ticket…';
    const footerText = c3.querySelector('#adv-footer').value.trim();
    const validTypes = advancedData.types.filter((x) => String(x.label || '').trim());
    const typeDesc = (x) => String(x.description || '').trim() || `Ouvrir un ticket « ${String(x.label || '').trim()} » en privé.`;
    const questionHint = (x) => {
      const n = (x.questions || []).filter((q) => String(typeof q === 'string' ? q : (q && (q.text || q.q)) || '').trim()).length;
      return n ? ` <span class="adv-dc-qhint">· ❓ ${App.pluriel(n, 'question', 'questions')}</span>` : '';
    };

    let body = '<div class="adv-dc-empty">Ajoutez un type pour voir l’aperçu.</div>';
    if (validTypes.length) {
      if (mode === 'menu') {
        const blocksHtml = validTypes.map((x, idx) =>
          `${idx > 0 ? sepHtml : ''}<div class="adv-dc-type-block"><div class="adv-dc-type-title">${advEmojiHtml(x.emoji, '🎫')}${App.escapeHtml(x.label)}</div><div class="adv-dc-type-desc is-menu">${App.escapeHtml(typeDesc(x))}${questionHint(x)}</div></div>`
        ).join('');
        const optsHtml = validTypes.map((x) =>
          `<div class="adv-dc-select-opt"><b>${advEmojiHtml(x.emoji)}${App.escapeHtml(x.label)}</b><small>${App.escapeHtml(typeDesc(x))}</small></div>`
        ).join('');
        body = `${blocksHtml}<div class="adv-dc-select"><span>${App.escapeHtml(placeholder)}</span><span>▾</span></div><div class="adv-dc-select-list">${optsHtml}</div>`;
      } else {
        body = validTypes.map((x, idx) => {
          const btnLabel = String(x.button_label || '').trim() || `Envoyer un ticket ${String(x.label || '').trim().toLowerCase()}`;
          const styleId = ['1', '2', '3', '4'].includes(String(x.button_style)) ? String(x.button_style) : '1';
          return `${idx > 0 ? sepHtml : ''}<div class="adv-dc-type-block"><div class="adv-dc-type-title">${advEmojiHtml(x.emoji, '🎫')}${App.escapeHtml(x.label)}</div><div class="adv-dc-type-desc">${App.escapeHtml(typeDesc(x))}${questionHint(x)}</div><span class="adv-dc-btn adv-dc-btn-${styleId}">${advEmojiHtml(x.emoji)}${App.escapeHtml(btnLabel)}</span></div>`;
        }).join('');
      }
    }
    const footerHtml = footerText
      ? `${sepHtml}<div class="adv-dc-footer">${App.escapeHtml(footerText)}</div>`
      : '';
    const previewBox = c3.querySelector('#adv-preview');
    previewBox.innerHTML = App.assainir(`<div class="adv-preview-title">👀 Aperçu Discord <span>${previewTag}</span></div><div class="adv-discord-preview">${imagePreview}<div class="adv-discord-title">${App.escapeHtml(titleText)}</div>${introHtml}${sepHtml}${body}${footerHtml}</div>`);
    const bannerEl = previewBox.querySelector('.adv-dc-banner');
    if (bannerEl) bannerEl.addEventListener('error', () => {
      if (bannerEl.getAttribute('src') !== DEFAULT_ADV_IMAGE) bannerEl.src = DEFAULT_ADV_IMAGE;
      else bannerEl.style.display = 'none';
    });
  };
  const advRenderTypes = () => {
    advTypesEl.innerHTML = '';
    updateAdvTypeCount();
    advancedData.types.forEach((type, index) => {
      const availableRoles = rolesList.filter((r) => r.name !== '@everyone');
      const row = App.el(`
        <div class="adv-type-card">
          <div class="adv-type-head">
            <span class="adv-type-number">${String(index + 1).padStart(2, '0')}</span>
            <input class="dash-input" data-k="emoji" value="${App.escapeHtml(type.emoji)}" placeholder="🎫" style="max-width:60px;text-align:center" />
            <input class="dash-input" data-k="label" value="${App.escapeHtml(type.label)}" placeholder="Nom du type" maxlength="80" style="flex:1;min-width:150px" />
            <input class="dash-input" data-k="color" type="color" value="${type.color}" title="Couleur de l'embed" style="width:48px;height:38px;padding:3px" />
            <button class="dash-btn dash-btn-danger dash-btn-sm" data-del>Supprimer</button>
          </div>
          <div class="dash-fields-grid" style="gap:8px;margin-top:9px">
            <div><label class="dash-label">Style du bouton</label><select class="dash-select" data-k="button_style">
              <option value="1" ${type.button_style === '1' ? 'selected' : ''}>Bleu</option>
              <option value="2" ${type.button_style === '2' ? 'selected' : ''}>Gris</option>
              <option value="3" ${type.button_style === '3' ? 'selected' : ''}>Vert</option>
              <option value="4" ${type.button_style === '4' ? 'selected' : ''}>Rouge</option>
            </select></div>
            <div><label class="dash-label">Catégorie de création du ticket</label><select class="dash-select" data-k="category">
              <option value="">— Choisir une catégorie (obligatoire) —</option>
              ${categories.map((cat) => `<option value="${App.escapeHtml(cat.id)}" ${Dashboard.discordRefMatches(type.category, cat) ? 'selected' : ''}>${App.escapeHtml(cat.name)}</option>`).join('')}
              ${Dashboard.currentDiscordOption(type.category, categories, '', 'configuration actuelle · catégorie introuvable')}
            </select><small class="adv-category-help">Le salon privé sera créé directement ici. Hoxera ne créera jamais de catégorie.</small></div>
          </div>
          <label class="dash-label">Description du type</label>
          <input class="dash-input" data-k="description" value="${App.escapeHtml(type.description)}" placeholder="Ex : demande privée au staff" maxlength="100" />
          <label class="dash-label">Texte du bouton (vide = « Envoyer un ticket + nom »)</label>
          <input class="dash-input" data-k="button_label" value="${App.escapeHtml(type.button_label)}" placeholder="Envoyer un ticket ${App.escapeHtml(type.label || 'support')}" maxlength="80" />
          <label class="dash-label" style="margin-top:12px">Questionnaire de ce type (réponses obligatoires · max 5)</label>
          <div data-questions style="display:flex;flex-direction:column;gap:6px"></div>
          <button class="dash-btn dash-btn-sm" data-addquestion style="margin-top:6px">＋ Ajouter une question</button>
          <div style="color:var(--d-dim);font-size:11px;margin-top:5px">Au clic sur ce type, le membre devra répondre à ces questions avant la création du ticket.</div>
          <label class="dash-label">Rôles staff autorisés (sélection)</label>
          <div data-roles></div>
          <button class="dash-btn dash-btn-sm" data-addrole style="margin-top:6px">＋ Ajouter un rôle staff</button>
        </div>`);
      const rolesEl = row.querySelector('[data-roles]');
      const renderTypeRoles = () => {
        rolesEl.innerHTML = '';
        if (!type.staff_roles.length) rolesEl.appendChild(App.el(`<div style="font-size:12px;color:var(--d-dim)">Aucun rôle spécifique · gestionnaire du serveur uniquement.</div>`));
        type.staff_roles.forEach((roleName, roleIndex) => {
          const roleOptions = [availableRoles.length ? '<option value="">— Choisir un rôle staff —</option>' : Dashboard.noDiscordChoice('Aucun rôle reçu de Discord')]
            .concat(availableRoles.map((role) => `<option value="${App.escapeHtml(role.name)}" ${Dashboard.discordRefMatches(roleName, role) ? 'selected' : ''}>${App.escapeHtml(role.name)}</option>`));
          if (roleName && !availableRoles.some((role) => Dashboard.discordRefMatches(roleName, role))) roleOptions.push(`<option value="${App.escapeHtml(roleName)}" selected>${App.escapeHtml(roleName)} (configuration actuelle · rôle introuvable)</option>`);
          const rr = App.el(`<div style="display:flex;gap:7px;margin-top:6px"><select class="dash-select" style="flex:1">${roleOptions.join('')}</select><button class="dash-btn dash-btn-danger dash-btn-sm">Supprimer</button></div>`);
          const sel = rr.querySelector('select');
          if (roleName && [...sel.options].some((option) => option.value === roleName)) sel.value = roleName;
          sel.onchange = () => { type.staff_roles[roleIndex] = sel.value; };
          rr.querySelector('button').onclick = () => { type.staff_roles.splice(roleIndex, 1); renderTypeRoles(); };
          rolesEl.appendChild(rr);
        });
      };
      renderTypeRoles();
      const questionsEl = row.querySelector('[data-questions]');
      const renderTypeQuestions = () => {
        questionsEl.innerHTML = '';
        if (!type.questions.length) {
          questionsEl.appendChild(App.el(`<div style="font-size:12px;color:var(--d-dim)">Aucune question · seule la raison générale sera demandée si elle est activée.</div>`));
        }
        type.questions.forEach((question, questionIndex) => {
          const qq = qNorm(question);
          const questionRow = App.el(`
            <div class="adv-question-row">
              <span style="font-size:11px;color:var(--d-dim);min-width:17px">${questionIndex + 1}.</span>
              <input class="dash-input" data-qtext value="${App.escapeHtml(qq.text)}" placeholder="Ex : Quel est votre pseudo ?" maxlength="45" style="flex:1" />
              <input class="dash-input" data-qmax type="number" min="1" max="4000" value="${qq.max}" title="Caractères max de la réponse" style="width:92px" />
              <button class="dash-btn dash-btn-danger dash-btn-sm">Supprimer</button>
            </div>`);
          const syncQ = () => {
            type.questions[questionIndex] = { text: questionRow.querySelector('[data-qtext]').value, max: parseInt(questionRow.querySelector('[data-qmax]').value, 10) || 500 };
            advRenderPreview();
          };
          questionRow.querySelector('[data-qtext]').addEventListener('input', syncQ);
          questionRow.querySelector('[data-qmax]').addEventListener('input', syncQ);
          questionRow.querySelector('button').onclick = () => {
            type.questions.splice(questionIndex, 1);
            renderTypeQuestions();
            advRenderPreview();
          };
          questionsEl.appendChild(questionRow);
        });
      };
      renderTypeQuestions();
      row.querySelectorAll('[data-k]').forEach((input) => {
        const event = input.type === 'color' || input.tagName === 'SELECT' ? 'change' : 'input';
        input.addEventListener(event, () => {
          type[input.dataset.k] = input.value;
          if (input.dataset.k === 'label') updateAdvTypeCount();
          advRenderPreview();
        });
      });
      row.querySelector('[data-addrole]').onclick = () => { type.staff_roles.push(''); renderTypeRoles(); };
      row.querySelector('[data-addquestion]').onclick = () => {
        if (type.questions.length >= 5) return App.toast('Maximum 5 questions par type.', 'error');
        type.questions.push({ text: '', max: 500 });
        renderTypeQuestions();
        advRenderPreview();
      };
      row.querySelector('[data-del]').onclick = () => { advancedData.types.splice(index, 1); advRenderTypes(); advRenderPreview(); };
      advTypesEl.appendChild(row);
    });
  };
  advRenderTypes();
  advRenderPreview();
  const advImgInput = c3.querySelector('#adv-image');
  const advFileInput = c3.querySelector('#adv-image-file');
  const advDropzone = c3.querySelector('#adv-dropzone');
  const advDropTitle = c3.querySelector('#adv-drop-title');
  const advDropHint = c3.querySelector('#adv-drop-hint');
  const advUploadBtn = c3.querySelector('#adv-upload-btn');
  const advResetBtn = c3.querySelector('#adv-reset-btn');
  const advDefaultHint = 'PNG, JPG, GIF, WebP (2 Mo max) · s’affiche en haut du panneau sur Discord (bannière par défaut active sinon)';
  const advSyncDropzone = (fromUpload = false) => {
    const val = String(advImgInput.value || '').trim();
    const isCustom = !advIsDefaultImage(val);
    if (advResetBtn) advResetBtn.hidden = !isCustom;
    if (advDropzone) advDropzone.classList.toggle('has-file', isCustom);
    if (advDropTitle) {
      if (!isCustom) advDropTitle.textContent = 'Glissez-déposez un GIF ou une image ici';
      else advDropTitle.textContent = fromUpload ? 'Fichier uploadé' : (/^\/api\/uploads\//i.test(val) ? 'Fichier uploadé' : 'Lien / image configurée');
    }
    if (advDropHint) {
      advDropHint.textContent = isCustom ? 'Affiché en haut du panneau Discord ci-dessous (pensez à enregistrer).' : advDefaultHint;
    }
  };
  const advHandleFile = async (file) => {
    if (!file) return;
    advUploadBtn.disabled = true;
    advUploadBtn.textContent = 'Upload…';
    advDropzone.classList.add('is-uploading');
    try {
      const url = await Dashboard.uploadImage(file);
      if (!url) throw new Error('image refusée par le serveur');
      advImgInput.value = url;
      advSyncDropzone(true);
      advRenderPreview();
      App.toast('Fichier uploadé ! Regardez l’aperçu ci-dessous puis enregistrez.');
    } catch (err) {
      App.toast('Erreur : ' + (err.message || 'image refusée'), 'error');
    } finally {
      advUploadBtn.disabled = false;
      advUploadBtn.textContent = 'Upload fichier';
      advDropzone.classList.remove('is-uploading');
      advFileInput.value = '';
    }
  };
  if (advUploadBtn && advFileInput) {
    advUploadBtn.onclick = () => advFileInput.click();
    advFileInput.onchange = () => advHandleFile(advFileInput.files && advFileInput.files[0]);
  }
  if (advDropzone) {
    advDropzone.addEventListener('dragover', (e) => { e.preventDefault(); advDropzone.classList.add('is-dragover'); });
    advDropzone.addEventListener('dragleave', (e) => { if (!advDropzone.contains(e.relatedTarget)) advDropzone.classList.remove('is-dragover'); });
    advDropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      advDropzone.classList.remove('is-dragover');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) advHandleFile(file);
    });
  }
  if (advResetBtn) {
    advResetBtn.onclick = () => {
      advImgInput.value = DEFAULT_ADV_IMAGE;
      advSyncDropzone(false);
      advRenderPreview();
    };
  }
  c3.querySelector('#adv-name').oninput = advRenderPreview;
  advImgInput.oninput = () => { advSyncDropzone(false); advRenderPreview(); };
  c3.querySelector('#adv-message').oninput = advRenderPreview;
  c3.querySelector('#adv-placeholder').oninput = advRenderPreview;
  c3.querySelector('#adv-footer').oninput = advRenderPreview;
  c3.querySelector('#adv-mode').onchange = advRenderPreview;
  c3.querySelector('#adv-add-type').onclick = () => {
    if (advancedData.types.length >= 25) return App.toast('Discord limite ce panneau à 25 types.', 'error');
    advancedData.types.push({ id: `t${Date.now()}`, label: '', emoji: '🎫', button_label: '', description: '', category: '', questions: [], color: '#5865F2', button_style: '1', staff_roles: [] });
    advRenderTypes(); advRenderPreview();
  };
  c3.querySelector('#adv-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    const validTypes = advancedData.types.filter((x) => x.label.trim());
    if (!validTypes.length) return App.toast('Ajoutez au moins un type de ticket.', 'error');
    const missingCategory = validTypes.find((type) => !String(type.category || '').trim());
    if (missingCategory) return App.toast(`Choisissez une catégorie Discord pour le type « ${missingCategory.label} ».`, 'error');
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/advanced-tickets`, { method: 'PUT', body: {
        name: c3.querySelector('#adv-name').value.trim(), mode: c3.querySelector('#adv-mode').value,
        channel: c3.querySelector('#adv-channel').value, message: c3.querySelector('#adv-message').value,
        image_url: c3.querySelector('#adv-image').value.trim(),
        menu_placeholder: c3.querySelector('#adv-placeholder').value, footer_text: c3.querySelector('#adv-footer').value,
        require_reason: c3.querySelector('#adv-reason').checked ? 1 : 0, types: validTypes,
      }});
      advancedData.id = r.config && r.config.id;
      c3.querySelector('#adv-status').textContent = 'Ticket avancé enregistré. Vous pouvez maintenant envoyer son panneau.';
      App.retourEnregistrement(bouton);
      App.toast('Ticket avancé enregistré.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
  c3.querySelector('#adv-send').onclick = async () => {
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/advanced-tickets/send`, { method: 'POST' });
      c3.querySelector('#adv-status').textContent = 'Ticket avancé envoyé. Le Ticket classique et le Ticket menu n’ont pas été touchés.';
      App.toast('Ticket avancé envoyé ! Les autres systèmes n’ont pas été touchés.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // v322 — guide + ordre lisible (bouton, ses textes, menu, ses textes, types, puis l’autre système).
  const ticketGuide = App.el(`<div class="dash-card ticket-guide" data-dash-card>
      <div class="card-head"><div class="card-heading">
        <h3>Par où commencer ?</h3>
        <div class="desc">Choisissez un seul système. Cliquez une case pour descendre jusqu’à lui.</div>
      </div></div>
      <div class="tg-sys">
        <div class="tg-box" data-jump="tk-classic" role="button" tabindex="0">
          <b>Ticket classique</b>
          <small>Un bouton. Un clic.</small>
          <p>Exemple : « Ouvrir un ticket ».</p>
        </div>
        <div class="tg-box" data-jump="tk-menu" role="button" tabindex="0">
          <b>Ticket menu</b>
          <small>Une liste de types.</small>
          <p>Exemple : Support, Partenariat, Signalement.</p>
        </div>
        <div class="tg-box tg-box-alt" data-jump="tk-adv" role="button" tabindex="0">
          <b>Ticket avancé</b>
          <small>Types colorés et questions à la création.</small>
          <p>Exemple : types avec couleurs et questions.</p>
        </div>
      </div>
    </div>`);
  // v328 — autres panneaux menu (chacun ses types), après le menu principal.
  const extraMenus = Array.isArray(data.ticket_menus) ? data.ticket_menus : [];
  const cxm = Dashboard.card(root, 'Autres panneaux menu', 'Autres Ticket menu, chacun avec ses types. En plus du Ticket menu principal.');
  cxm.classList.add('tk-classic-card');
  if (!extraMenus.length) {
    cxm.appendChild(App.el('<div class="dash-empty">Aucun autre menu pour l’instant.</div>'));
  }
  extraMenus.forEach((m) => {
    const n = Array.isArray(m.types) ? m.types.length : 0;
    const row = App.el(`<div style="display:flex;align-items:center;gap:10px;border:1px solid var(--d-border);border-radius:8px;padding:10px 14px;margin-bottom:8px">
      <div style="flex:1"><b>${App.escapeHtml(m.name || 'Menu')}</b><div style="color:var(--d-dim);font-size:12px">${App.pluriel(n, 'type', 'types')} · ${App.escapeHtml(m.channel || 'salon non défini')}</div></div>
      <button class="dash-btn dash-btn-sm" data-xm-edit>Modifier</button>
      <button class="dash-btn dash-btn-sm" data-xm-send>Envoyer</button>
      <button class="dash-btn dash-btn-danger dash-btn-sm" data-xm-del>Supprimer</button>
    </div>`);
    row.querySelector('[data-xm-edit]').onclick = () => BotViews.openTicketMenuModal(bot, guildId, m);
    row.querySelector('[data-xm-send]').onclick = async () => {
      try { await App.api(`/ticket-menus/${m.id}/send`, { method: 'POST' }); App.toast('Panneau menu extra envoyé.'); }
      catch (e) { App.toast(e.message, 'error'); }
    };
    row.querySelector('[data-xm-del]').onclick = async () => {
      if (!(await App.confirm(`Supprimer le panneau « ${m.name || 'Menu'} » ?`))) return;
      try { await App.api(`/ticket-menus/${m.id}`, { method: 'DELETE' }); App.toast('Panneau supprimé.'); Dashboard.refresh(); }
      catch (e) { App.toast(e.message, 'error'); }
    };
    cxm.appendChild(row);
  });
  const xmNew = App.el('<button class="dash-btn dash-btn-primary" style="margin-top:8px">＋ Nouveau panneau menu</button>');
  xmNew.onclick = () => {
    if (extraMenus.length >= 10) return App.toast('Maximum 10 menus supplémentaires.', 'error');
    BotViews.openTicketMenuModal(bot, guildId, null);
  };
  cxm.appendChild(xmNew);

  // v331 — comme le système avancé : tout ce qui sert à un panneau
  // est DANS sa carte, rien en dessous.
  const tkFold = (host, card, label) => {
    const d = App.el('<details class="tk-inner tk-fold"></details>');
    d.appendChild(App.el(`<summary class="tk-fold-sum">${label}</summary>`));
    const body = App.el('<div class="tk-fold-body"></div>');
    const head = card.querySelector(':scope > .card-head');
    if (head) head.remove();
    card.classList.remove('dash-card', 'tk-classic-card', 'adv-builder-card', 'is-folded');
    card.removeAttribute('data-dash-card');
    card.removeAttribute('data-carte-pliable');
    body.appendChild(card);
    d.appendChild(body);
    const previewEl = host.querySelector('#t-preview');
    if (previewEl) host.insertBefore(d, previewEl);
    else host.appendChild(d);
    return d;
  };
  tkFold(c, ctp, 'Textes du Ticket classique');
  tkFold(c, c2, 'Types de tickets');
  tkFold(c, cdm, 'Message privé après fermeture');
  tkFold(c, croom, 'Message dans le salon du ticket');
  tkFold(cm, ctmenu, 'Textes du Ticket menu');
  tkFold(cm, cxm, 'Autres panneaux menu');
  [c, cm, c3].forEach((el) => root.appendChild(el));
  const ticketStats = root.querySelector('.dash-stats');
  if (ticketStats) ticketStats.insertAdjacentElement('afterend', ticketGuide);
  else root.insertBefore(ticketGuide, c);
  ticketGuide.querySelectorAll('[data-jump]').forEach((box) => {
    const go = () => {
      const el = document.getElementById(box.dataset.jump);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    box.onclick = go;
    box.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
  });
};

// ---------- Bienvenue ----------
// v377 — Variables que le moteur sait réellement remplacer, par champ.
const EVENT_VARS = {
  message: ['user', 'user.name', 'server', 'count', 'channels'],
  steps: ['member', 'user', 'server', 'type', 'number'],
};

Dashboard.renderers.welcome = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Bienvenue & auto-rôles', 'Accueillez les nouveaux membres et donnez-leur un rôle automatiquement.');
  // v400 — blindage : si l'API omet « events » (ancienne version du serveur
  // pendant un déploiement, réponse partielle), le module affichait
  // « Impossible de charger ce module · Cannot convert undefined or null to
  // object ». Un écran vide explique mieux qu'un écran mort.
  const defs = (data.events && data.events.defs) || {};
  const state = (data.events && data.events.state) || {};
  const textChannels = (data.channels || []).filter((c) => !c.category && !c.voice);
  const categories = (data.channels || []).filter((c) => c.category);
  const rolesList = (data.roles || []).filter((role) => role.name !== '@everyone');

  Object.entries(defs).forEach(([key, def]) => {
    const ev = state[key] || { enabled: false, config: {} };
    const c = Dashboard.card(root, `${def.emoji} ${def.label}`, def.description);

    // Interrupteur Activer
    const toggleRow = App.el(`<div style="display:flex;align-items:center;justify-content:space-between;margin:8px 0 4px"><label class="dash-label" style="margin:0">Activer</label><label class="switch"><input type="checkbox" ${ev.enabled ? 'checked' : ''} /><span class="slider"></span></label></div>`);
    c.appendChild(toggleRow);
    const toggle = toggleRow.querySelector('input');
    // Événement coupé : on atténue visuellement les réglages, tout en
    // gardant la saisie et les boutons d'enregistrement/test cliquables.
    const cfgZone = App.el(`<div style="${ev.enabled ? '' : 'opacity:.62'}"></div>`);

    (Array.isArray(def.config) ? def.config : []).forEach((f) => {
      if (f.type === 'checkbox') {
        cfgZone.appendChild(App.el(`<label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;color:var(--d-dim);cursor:pointer"><input type="checkbox" data-k="${f.key}" ${ev.config[f.key] ? 'checked' : ''} /> ${f.label}</label>`));
        return;
      }
      if (f.type === 'rolesmulti') {
        // Sélecteur multiple de rôles : l'événement historique attend
        // des noms séparés par des virgules, donc on conserve volontairement
        // le nom comme valeur de compatibilité.
        cfgZone.appendChild(App.el(`<label class="dash-label">${f.label}</label>`));
        const selected = new Set(String(ev.config[f.key] || '').split(',').map((value) => value.trim()).filter(Boolean));
        const box = App.el(`<div class="dash-roles-multi" data-k="${f.key}"></div>`);
        Dashboard.renderDiscordMultiSelect(box, {
          items: rolesList,
          selected,
          icon: '🛡️',
          placeholder: 'Ajouter un rôle automatique',
          emptyText: 'Aucun rôle reçu de Discord.',
          selectedEmptyText: 'Aucun rôle automatique sélectionné.',
          getValue: (role) => role.name,
          selectedClass: 'discord-multi-choice',
        });
        cfgZone.appendChild(box);
        return;
      }
      cfgZone.appendChild(App.el(`<label class="dash-label">${f.label}</label>`));

      if (f.type === 'channel') {
        // Un salon Discord se choisit toujours dans la liste. Une ancienne
        // valeur introuvable reste visible pour éviter de l'effacer sans
        // avertissement, mais ne redevient jamais un champ libre.
        const current = String(ev.config[f.key] || '');
        const opts = [textChannels.length ? '<option value="">— Choisir un salon —</option>' : Dashboard.noDiscordChoice('Aucun salon texte reçu de Discord')]
          .concat(textChannels.map((ch) => `<option value="#${App.escapeHtml(ch.name)}" ${Dashboard.discordRefMatches(current, ch) ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`))
          .concat(Dashboard.currentDiscordOption(current, textChannels));
        cfgZone.appendChild(App.el(`<select class="dash-select" data-k="${f.key}">${opts.join('')}</select>`));
        return;
      }

      if (f.type === 'role') {
        const current = String(ev.config[f.key] || '');
        const opts = [rolesList.length ? '<option value="">— Choisir un rôle —</option>' : Dashboard.noDiscordChoice('Aucun rôle reçu de Discord')]
          .concat(rolesList.map((r) => `<option value="${App.escapeHtml(r.name)}" ${Dashboard.discordRefMatches(current, r) ? 'selected' : ''}>${App.escapeHtml(r.name)}</option>`))
          .concat(Dashboard.currentDiscordOption(current, rolesList, '', 'configuration actuelle · rôle introuvable'));
        cfgZone.appendChild(App.el(`<select class="dash-select" data-k="${f.key}">${opts.join('')}</select>`));
        return;
      }

      if (f.type === 'color') {
        const current = String(ev.config[f.key] || f.default || '#5865F2');
        cfgZone.appendChild(App.el(`<div style="display:flex;gap:10px;align-items:center"><input type="color" data-k="${f.key}" value="${App.escapeHtml(current)}" style="width:52px;height:40px;border:1px solid var(--d-border);border-radius:8px;background:var(--d-card2);padding:3px" /><input class="dash-input" data-k-hex="${f.key}" value="${App.escapeHtml(current)}" style="max-width:110px" /></div>`));
        return;
      }

      if (f.type === 'multiline') {
        const zone = App.el(`<textarea class="dash-input" rows="3" data-k="${f.key}">${App.escapeHtml(ev.config[f.key] ?? f.default ?? '')}</textarea>`);
        cfgZone.appendChild(zone);
        // v377 — Les variables réellement comprises par le moteur pour cet
        // événement, en puces cliquables : la syntaxe est écrite telle quelle,
        // jamais recopiée à la main ni mise en majuscules.
        const dispo = EVENT_VARS[f.key] || ['user', 'server', 'count'];
        Dashboard.varChips(cfgZone, dispo, () => cfgZone.querySelector(`textarea[data-k="${f.key}"]`));
        return;
      }

      if (f.type === 'channelsmulti') {
        // Sélecteur de salons à détailler : on choisit les salons dans la
        // liste déroulante (➕ Ajouter), chacun reçoit une phrase où {salon}
        // devient la mention cliquable du salon. La variable {channels} dans
        // le message affiche toutes les phrases, une par ligne.
        let current = [];
        try { current = JSON.parse(String(ev.config[f.key] || '') || '[]') || []; } catch {}
        const labels = new Map(); // ref '#nom' → phrase
        const order = [];         // refs dans l'ordre d'ajout
        current.forEach((x) => {
          if (x && x.channel && !labels.has(String(x.channel))) {
            order.push(String(x.channel));
            labels.set(String(x.channel), String(x.label || ''));
          }
        });
        // Recaler les anciennes configs (ID Discord) sur le nom « #nom »
        textChannels.forEach((ch) => {
          const ref = '#' + ch.name;
          if (labels.has(String(ch.id)) && !labels.has(ref)) {
            labels.set(ref, labels.get(String(ch.id)));
            labels.delete(String(ch.id));
            const i = order.indexOf(String(ch.id));
            if (i >= 0) order[i] = ref;
          }
        });
        // Le libellé du champ est déjà posé par la boucle commune, juste
        // au-dessus : le reposer ici l'affichait deux fois de suite.
        const box = App.el(`<div class="dash-channelsmulti" data-k="${f.key}" data-channelsmulti="1" style="margin-top:8px"></div>`);
        cfgZone.appendChild(box);
        cfgZone.appendChild(App.el(`<div style="font-size:12px;color:var(--d-dim);margin-top:6px;line-height:1.6"><b>Comment ça marche :</b><br/>• Dans le message, écrivez <b>{channels}</b> à l'endroit où les salons doivent apparaître.<br/>• Pour chaque salon ajouté, écrivez une phrase avec <b>{salon}</b> : la mention cliquable du salon est insérée à la place.<br/>• Exemple : « 📜 Je vous invite à prendre connaissance de {salon} » → « 📜 Je vous invite à prendre connaissance de #regles »</div>`));
        let addRow = null;
        const refresh = () => {
          box.querySelectorAll('.cm-row').forEach((r) => r.remove());
          if (addRow) {
            const taken = new Set(order);
            // L'option « — Ajouter un salon — » est un simple intitulé, PAS un
            // vrai salon : désactivée pour qu'elle ne soit pas cliquable dans
            // le menu déroulant custom (sinon clic = rien ne se passe).
            addRow.querySelector('[data-cm-add]').innerHTML = ['<option value="" disabled>— Ajouter un salon —</option>']
              .concat(textChannels.filter((ch) => !taken.has('#' + ch.name)).map((ch) => `<option value="${App.escapeHtml('#' + ch.name)}">#${App.escapeHtml(ch.name)}</option>`))
              .join('');
          }
          order.forEach((ref) => {
            const row = App.el(`
            <div class="cm-row">
              <span class="cm-name"><b>#${App.escapeHtml(String(ref).replace(/^#/, ''))}</b></span>
              <input class="dash-input cm-label" data-cm-label="${App.escapeHtml(ref)}" placeholder="Ex : découvrez {salon}" value="${App.escapeHtml(labels.get(ref) || '')}" />
              <button class="dash-btn cm-remove" type="button" data-cm-remove="${App.escapeHtml(ref)}" title="Retirer ce salon">Retirer</button>
            </div>`);
            // La phrase tapée est mémorisée en direct : si on ajoute ou retire
            // un autre salon ensuite (refresh), elle ne disparaît pas.
            row.querySelector('[data-cm-label]').addEventListener('input', (e) => {
              labels.set(ref, e.target.value);
              box.dispatchEvent(new Event('change', { bubbles: true }));
            });
            row.querySelector('[data-cm-remove]').onclick = () => {
              labels.delete(ref);
              const i = order.indexOf(ref);
              if (i >= 0) order.splice(i, 1);
              refresh();
              box.dispatchEvent(new Event('change', { bubbles: true }));
            };
            if (addRow) box.insertBefore(row, addRow); else box.appendChild(row);
          });
        };
        if (!textChannels.length) {
          box.appendChild(App.el(Dashboard.noDiscordChoice('Aucun salon texte reçu de Discord')));
        } else {
          addRow = App.el(`<div class="cm-add-row">
            <select class="dash-select" data-cm-add></select>
            <button class="dash-btn" type="button" data-cm-addbtn>Ajouter</button>
          </div>`);
          box.appendChild(addRow);
          addRow.querySelector('[data-cm-addbtn]').onclick = () => {
            const ref = addRow.querySelector('[data-cm-add]').value;
            if (!ref) { App.toast('Choisissez d\u0027abord un salon dans la liste.', 'error'); return; }
            if (!labels.has(ref)) { order.push(ref); labels.set(ref, ''); }
            refresh();
            box.dispatchEvent(new Event('change', { bubbles: true }));
          };
        }
        refresh();
        return;
      }

      if (f.key === 'image') {
        const initUrl = String(ev.config[f.key] ?? '').trim();
        const wrap = App.el(`
          <div class="dash-welcome-img-field">
            <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" data-file hidden />
            <div class="dash-welcome-dropzone" data-dropzone>
              <div class="dash-welcome-drop-copy">
                <span class="dash-welcome-drop-ico" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                </span>
                <div class="dash-welcome-drop-text">
                  <strong data-droptitle>${initUrl ? 'Fichier uploadé' : 'Glissez-déposez un fichier ici'}</strong>
                  <small data-filename>${key === 'member_join'
                    ? 'PNG, JPG, GIF, WebP (2 Mo max) · s’affiche dans l’aperçu Discord ci-dessous derrière la photo de profil'
                    : 'PNG, JPG, GIF, WebP (2 Mo max) · s’affiche dans l’aperçu Discord ci-dessous'}</small>
                </div>
              </div>
              <div class="dash-welcome-drop-actions">
                <button class="dash-btn dash-welcome-upload" type="button" data-browse>Upload fichier</button>
                <button class="dash-btn dash-btn-ghost" type="button" data-clear ${initUrl ? '' : 'hidden'}>Retirer</button>
              </div>
            </div>
            <div class="dash-welcome-url-row">
              <span class="dash-welcome-url-lbl">Ou lien URL :</span>
              <input class="dash-input" data-k="${f.key}" value="${App.escapeHtml(initUrl)}" placeholder="https://…" />
            </div>
          </div>`);
        const fileInput = wrap.querySelector('[data-file]');
        const dropzone = wrap.querySelector('[data-dropzone]');
        const dropTitle = wrap.querySelector('[data-droptitle]');
        const browseBtn = wrap.querySelector('[data-browse]');
        const clearBtn = wrap.querySelector('[data-clear]');
        const fileLabel = wrap.querySelector('[data-filename]');
        const urlInput = wrap.querySelector(`input[data-k="${f.key}"]`);
        const defaultTitle = 'Glissez-déposez un fichier ici';
        const defaultHint = fileLabel ? fileLabel.textContent : '';

        const syncClear = () => {
          const has = !!String(urlInput.value || '').trim();
          clearBtn.hidden = !has;
          dropzone.classList.toggle('has-file', has);
          if (!has && dropTitle) dropTitle.textContent = defaultTitle;
        };
        syncClear();

        const handleFile = async (file) => {
          if (!file) return;
          browseBtn.disabled = true;
          browseBtn.textContent = 'Upload…';
          dropzone.classList.add('is-uploading');
          try {
            const url = await Dashboard.uploadImage(file);
            if (!url) throw new Error('image refusée par le serveur');
            urlInput.value = url;
            if (dropTitle) dropTitle.textContent = 'Fichier uploadé';
            if (fileLabel) fileLabel.textContent = 'Affiché dans l’aperçu Discord ci-dessous (pensez à enregistrer).';
            syncClear();
            urlInput.dispatchEvent(new Event('input', { bubbles: true }));
            urlInput.dispatchEvent(new Event('change', { bubbles: true }));
            App.toast('Fichier uploadé ! Regardez l’aperçu ci-dessous puis enregistrez.');
          } catch (e) {
            App.toast('Erreur : ' + (e.message || 'image refusée'), 'error');
          } finally {
            browseBtn.disabled = false;
            browseBtn.textContent = 'Upload fichier';
            dropzone.classList.remove('is-uploading');
            fileInput.value = '';
          }
        };

        browseBtn.onclick = () => fileInput.click();
        fileInput.onchange = () => handleFile(fileInput.files && fileInput.files[0]);

        dropzone.addEventListener('dragover', (e) => {
          e.preventDefault();
          dropzone.classList.add('is-dragover');
        });
        dropzone.addEventListener('dragleave', (e) => {
          if (!dropzone.contains(e.relatedTarget)) dropzone.classList.remove('is-dragover');
        });
        dropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          dropzone.classList.remove('is-dragover');
          const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
          if (file) handleFile(file);
        });

        clearBtn.onclick = () => {
          urlInput.value = '';
          if (fileLabel) fileLabel.textContent = defaultHint;
          syncClear();
          urlInput.dispatchEvent(new Event('input', { bubbles: true }));
          urlInput.dispatchEvent(new Event('change', { bubbles: true }));
        };
        urlInput.addEventListener('input', (e) => {
          syncClear();
          if (e && e.isTrusted && urlInput.value.trim() && dropTitle) dropTitle.textContent = 'Lien / image configurée';
          if (fileLabel && !urlInput.value.trim()) fileLabel.textContent = defaultHint;
        });
        cfgZone.appendChild(wrap);
        return;
      }

      cfgZone.appendChild(App.el(`<input class="dash-input" data-k="${f.key}" value="${App.escapeHtml(ev.config[f.key] ?? '')}" placeholder="${f.placeholder || ''}" />`));
    });

    // Aperçu Discord en direct (arrivée + départ), avec les vraies données du serveur
    if (key === 'member_join' || key === 'member_leave') {
      // Modèle prêt à l'emploi : message bien organisé avec mention du membre
      // ({user} → @membre) et salons détaillés ({channels} + {salon} par phrase).
      const tmplBtn = App.el(`<button class="dash-btn" style="margin-top:10px">Modèle ${key === 'member_join' ? '« bienvenue pro »' : '« départ pro »'}</button>`);
      tmplBtn.onclick = () => {
        const msgEl = cfgZone.querySelector('[data-k="message"]');
        if (!msgEl) return;
        // v241 — le titre du panneau dit déjà « 👋 Bienvenue sur {serveur} ! »,
        // l'en-tête porte le pseudo, et la rubrique « 👥 Membre n° » porte le
        // compteur : le modèle ne les répète plus.
        // `{channels}` est sur sa propre ligne, précédée de son introduction :
        // si aucun salon n'est détaillé, engine.js retire les DEUX lignes
        // (sinon la phrase restait suspendue sur ses deux points).
        msgEl.value = (key === 'member_join')
          ? "Pour bien commencer, découvrez les salons utiles :\n{channels}\n\nPassez un bon moment parmi nous · l'équipe est là pour vous aider ! 🚀"
          : "Merci d'avoir fait partie de {server}.\nBonne continuation · la porte reste ouverte si vous revenez ! 💛";
        msgEl.dispatchEvent(new Event('input', { bubbles: true }));
      };
      cfgZone.appendChild(tmplBtn);
      const pv = App.el(`<div class="dc-preview" style="margin-top:12px"><div class="dash-label" style="margin:0 0 8px">Aperçu sur Discord</div><div class="dc-msg"></div></div>`);
      const renderPv = () => {
        const msgEl = pv.querySelector('.dc-msg');
        const get = (k) => { const el = cfgZone.querySelector(`[data-k="${k}"]`); return el ? (el.type === 'checkbox' ? el.checked : el.value) : ''; };
        const serverName = (data.guild && data.guild.name) || 'Votre serveur';
        const memberCount = String((data.guild && data.guild.members) || '?');
        // nom de salon (normalisé) → ID, pour afficher de VRAIS pings <#id>
        // dans l'aperçu (comme sur Discord).
        const chanIdByName = new Map();
        (data.channels || []).forEach((ch) => {
          if (ch && ch.id && ch.name && !chanIdByName.has(ch.name.toLowerCase())) chanIdByName.set(ch.name.toLowerCase(), ch.id);
        });
        let channelsPv = '';
        try {
          const cm = cfgZone.querySelector('[data-channelsmulti]');
          if (cm) {
            const sel = [];
            cm.querySelectorAll('.cm-row [data-cm-label]').forEach((lbl) => {
              let line = lbl.value.trim();
              const chName = String(lbl.dataset.cmLabel || '').replace(/^#/, '');
              if (!chName) return;
              const mention = chanIdByName.has(chName.toLowerCase()) ? `<#${chanIdByName.get(chName.toLowerCase())}>` : '#' + chName;
              if (line.includes('{salon}')) line = line.split('{salon}').join(mention);
              else if (line) line += ' → ' + mention;
              else line = mention;
              sel.push(line);
            });
            channelsPv = sel.join('\n');
          }
        } catch {}
        // v377 — l'aperçu montre le nom que le bot écrit réellement quand il
        // n'a pas encore le pseudo : « Nouveau membre » (server/discord/events.js).
        // L'ancien « NouveauMembre#0001 » utilisait un discriminateur que
        // Discord n'affiche plus depuis 2023 : l'aperçu montrait un format
        // qui n'existe plus dans aucun salon.
        const EXEMPLE_MEMBRE = 'Nouveau membre';
        let txt = String(get('message') || 'Bienvenue {user} !').replace('{user}', `@${EXEMPLE_MEMBRE}`).replace('{server}', serverName).replace('{count}', memberCount);
        if (txt.includes('{channels}')) txt = txt.replace('{channels}', channelsPv || '(aucun salon sélectionné)');
        // Auto-mention côté aperçu : les noms de salons collés depuis Discord
        // (« #nom » ou « ⁠nom ») deviennent des pings <#id>, comme l'envoi réel.
        if (chanIdByName.size) {
          txt = txt.replace(/(?<![<\w])((?:#|[\u200B-\u200D\u2060\uFEFF])?)([^\s#<>{}|*_`~]+)/g, (full, prefix, token) => {
            const id = chanIdByName.get(token.toLowerCase());
            if (!id) return full;
            const forced = !!prefix && (prefix === '#' || /[\u200B-\u200D\u2060\uFEFF]/.test(prefix));
            const hasNonLetter = /[^a-zà-ÿœæ]/.test(token.toLowerCase());
            if (!forced && !hasNonLetter) return full;
            return `<#${id}>`;
          });
        }
        // Rendu des pings en puces cliquables (style Discord) dans l'aperçu.
        const chanNameById = new Map();
        (data.channels || []).forEach((ch) => { if (ch && ch.id && ch.name) chanNameById.set(ch.id, ch.name); });
        // v239 — 🚨 DOUBLE BUG de cet aperçu, corrigé :
        //  (1) Il lisait la clé `embed`, qui N'EXISTE PAS dans EVENT_DEFS.
        //      La vraie clé est `plain` (« 📝 Mode texte simple ») et sa logique
        //      est INVERSÉE. Donc `isEmbed` valait toujours false → l'aperçu
        //      retombait en permanence sur le rendu « texte simple », sans
        //      panneau ni séparateur, alors que Discord affiche bien le panneau.
        //      C'est ce que l'utilisateur voyait avec le modèle « ✨ bienvenue
        //      pro » : aucun trait à l'écran.
        //  (2) Même dans sa branche « embed », il dessinait un EMBED CLASSIQUE
        //      (barre de couleur à gauche, texte d'un bloc). Or depuis la v236
        //      le bot envoie du Components V2 : conteneur, en-tête en section +
        //      vignette, et un séparateur NATIF pleine largeur ENTRE chaque
        //      paragraphe. L'aperçu ne ressemblait donc à rien de réel.
        // → On dessine maintenant le V2 fidèlement, paragraphe par paragraphe.
        const E = App.escapeHtml;
        const inline = (raw) => E(raw)
          .replace(/&lt;#(\d{15,21})&gt;/g, (m, id) => `<span class="dc-mention">#${E(chanNameById.get(id) || id)}</span>`)
          .replace(new RegExp('@' + EXEMPLE_MEMBRE.replace(/ /g, '\\s'), 'g'), `<span class="dc-mention">@${EXEMPLE_MEMBRE}</span>`);

        const isJoin = key === 'member_join';
        const color = get('color') || (isJoin ? '#57F287' : '#ED4245');
        const safeColor = /^#[0-9a-fA-F]{6}$/.test(String(color).trim()) ? String(color).trim() : (isJoin ? '#57F287' : '#ED4245');
        const isPlain = !!get('plain');
        const hasCard = isJoin && !!get('card');
        const rawImgUrl = String(get('image') || '').trim();
        const safeImgUrl = /^(?:\/api\/uploads\/[a-zA-Z0-9._-]+\.(?:png|jpe?g|gif|webp)|https?:\/\/[^\s"'<>]+)$/i.test(rawImgUrl) ? rawImgUrl : '';

        const botLine = `<div style="font-size:13px"><b style="color:#f2f3f5">${E(Dashboard.state.bot.name)}</b> <span style="background:#5865F2;color:#fff;font-size:11px;padding:1px 5px;border-radius:4px;vertical-align:middle">✓ APP</span></div>`;
        // v377 — l'aperçu portait un rond dégradé sans rapport avec le bot.
        // Il affiche maintenant l'avatar réel du bot, servi par /api/public/bot-avatar.
        const avatarBox = '<img src="/api/public/bot-avatar" alt="" width="38" height="38" style="width:38px;height:38px;border-radius:50%;flex-shrink:0;object-fit:cover;background:#5865F2" />';
        const u = (typeof App !== 'undefined' && App.state && App.state.user) ? App.state.user : null;
        const memberAvatarUrl = (u && u.discord_id && u.discord_avatar)
          ? `/api/img?u=${encodeURIComponent(`https://cdn.discordapp.com/avatars/${u.discord_id}/${u.discord_avatar}.${String(u.discord_avatar).startsWith('a_') ? 'gif' : 'png'}?size=128`)}`
          : '';
        const memberAvatarEl = memberAvatarUrl
          ? `<img src="${E(memberAvatarUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block" />`
          : `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 20.2a7.2 7.2 0 0 1 14.4 0"/></svg>`;
        const cardBgLayer = safeImgUrl
          ? `<img src="${E(safeImgUrl)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" /><div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(12,14,22,.78) 0%,rgba(12,14,22,.56) 55%,rgba(12,14,22,.34) 100%)"></div>`
          : `<div style="position:absolute;inset:0;background:linear-gradient(135deg,#1b1e2e,#2b1e46)"></div>`;
        const cardBox = `<div class="dc-welcome-card-pv" role="img" aria-label="Carte de bienvenue (avatar + pseudo)" style="margin-top:8px;position:relative;height:112px;border-radius:8px;overflow:hidden;display:flex;align-items:center;gap:14px;padding:0 18px;border:1px solid rgba(255,255,255,.08)">
          ${cardBgLayer}
          <div style="position:relative;z-index:1;width:62px;height:62px;border-radius:50%;flex-shrink:0;overflow:hidden;border:3px solid ${E(safeColor)};background:rgba(15,17,26,.65);display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.4)">
            ${memberAvatarEl}
          </div>
          <div style="position:relative;z-index:1;min-width:0;flex:1">
            <div style="font-size:11.5px;color:#e2e5f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Bienvenue sur ${E(serverName)}</div>
            <div style="font-size:17px;font-weight:800;color:#ffffff;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${E(EXEMPLE_MEMBRE)}</div>
            <div style="font-size:11.5px;color:#cfd4e6;margin-top:2px">Vous êtes le membre n°${E(memberCount)} 🎉</div>
          </div>
          <div style="position:absolute;left:0;right:0;bottom:0;height:5px;background:${E(safeColor)};z-index:2"></div>
        </div>`;
        const shell = (inner) => `<div style="display:flex;gap:10px">${avatarBox}<div style="min-width:0;flex:1">${botLine}${inner}</div></div>`;

        // Mode texte simple : le bot n'envoie AUCUN panneau → aucun trait.
        if (isPlain) {
          const plainImg = !hasCard && safeImgUrl
            ? `<div style="margin-top:8px;border-radius:8px;overflow:hidden;border:1px solid #1e1f22;max-width:360px"><img src="${E(safeImgUrl)}" alt="" style="width:100%;max-height:150px;object-fit:cover;display:block" /></div>`
            : '';
          msgEl.innerHTML = shell(`<div style="font-size:14px;color:#dbdee1;margin-top:2px;white-space:pre-wrap">${inline(txt)}</div>${hasCard ? cardBox : plainImg}`);
          return;
        }

        // Séparateur NATIF pleine largeur : il déborde le padding du conteneur,
        // exactement comme sur Discord (c'est ce que le trait texte ━ ne savait
        // pas faire).
        const sep = '<hr style="border:0;border-top:1px solid #3f4147;margin:9px -12px;width:calc(100% + 24px)">';
        const thumb = (rawImgUrl || hasCard) ? '' : '<div style="width:40px;height:40px;border-radius:6px;flex-shrink:0;background:linear-gradient(135deg,#5865F2,#8B5CF6);display:flex;align-items:center;justify-content:center;color:#fff;font-size:18px"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 20.2a7.2 7.2 0 0 1 14.4 0"/></svg></div>';

        // Le bot découpe les paragraphes sur les LIGNES VIDES et pose un
        // séparateur ENTRE chaque bloc — jamais juste après l'en-tête (le
        // « ## titre » est déjà visuellement détaché). ui.v2container fait
        // exactement ça : `if (index > 0) v2separator(...)`. L'aperçu doit
        // avoir le même compte de traits que le vrai panneau, au séparateur
        // près, sinon il ment.
        const paras = String(txt).split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
        const body = paras.map((x) => `<div style="font-size:13px;color:#dbdee1;line-height:1.45;white-space:pre-wrap">${inline(x)}</div>`).join(sep);

        // v367 — l'aperçu n'est pas de la deco : il doit montrer ce que le bot
        // ecrit VRAIMENT (server/discord/events.js:182 poste « 👋 Bienvenue sur
        // … »). Le 👋 reste donc dans la chaine d'aperçu, comme le 6 px de la
        // vignette et le 11,5 px du pied, qui sont les mesures Discord. Les
        // scripts de passe design (retire-les-empreintes, harmonise-le-decor,
        // hausse-le-plancher) laissent ces trois valeurs tranquilles.
        const head = `<div style="display:flex;gap:10px;align-items:flex-start">
            <div style="flex:1;min-width:0">
              <div style="font-size:13px;font-weight:600;color:#f2f3f5">${E(isJoin ? `${EXEMPLE_MEMBRE} vient d\u2019arriver !` : `${EXEMPLE_MEMBRE} s\u2019en va\u2026`)}</div>
              ${isJoin ? `<div style="font-size:16px;font-weight:800;color:#f2f3f5;line-height:1.3;margin-top:3px">👋 Bienvenue sur ${E(serverName)} !</div>` : ''}
            </div>${thumb}</div>`;

        const fields = isJoin
          ? `<b style="color:#f2f3f5">👥 Membre n°</b> <b style="color:#f2f3f5">${E(memberCount)}</b> · <b style="color:#f2f3f5">📅 Compte créé</b> à la date de son inscription`
          : `<b style="color:#f2f3f5">👥 Membres restants</b> <b style="color:#f2f3f5">${E(memberCount)}</b> · <b style="color:#f2f3f5">📅 Membre depuis</b> sa date d'arrivée`;

        const img = hasCard
          ? sep + cardBox
          : (safeImgUrl
            ? `${sep}<div style="border-radius:6px;overflow:hidden;background:#1e1f22;border:1px solid #1e1f22"><img src="${E(safeImgUrl)}" alt="" style="width:100%;max-height:150px;object-fit:cover;display:block" /></div>`
            : (rawImgUrl ? `${sep}<div style="height:76px;border-radius:4px;background:#1e1f22;border:1px dashed #3f4147;display:flex;align-items:center;justify-content:center;color:#949ba4;font-size:12px">${E(rawImgUrl.length > 34 ? rawImgUrl.slice(0, 34) + '…' : rawImgUrl)}</div>` : ''));

        msgEl.innerHTML = shell(`
          <div style="background:#2b2d31;border:1px solid #1e1f22;border-left:4px solid ${E(safeColor)};border-radius:8px;padding:10px 12px;margin-top:4px">
            ${head}${body}${sep}
            <div style="font-size:13px;color:#dbdee1">${fields}</div>${img}${sep}
            <div style="font-size:11.5px;color:#949ba4">${E(serverName)} · ${new Date().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div>
          </div>`);
      };
      cfgZone.addEventListener('input', renderPv);
      cfgZone.addEventListener('change', renderPv);
      cfgZone.appendChild(pv);
      setTimeout(renderPv, 0);
    }
    c.appendChild(cfgZone);
    const actionsRow = App.el(`<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center"></div>`);
    const save = App.el(`<button class="dash-save-action dash-btn dash-btn-primary">Enregistrer</button>`);
    actionsRow.appendChild(save);
    // Bouton de test réel (arrivée / départ) : le bot envoie le vrai
    // message dans le vrai salon, avec TOI comme membre — vérification
    // instantanée sans quitter le serveur.
    if (key === 'member_join' || key === 'member_leave') {
      const testBtn = App.el(`<button class="dash-btn">Tester ${key === 'member_join' ? 'l\'arrivée' : 'le départ'}</button>`);
      testBtn.onclick = async () => {
        testBtn.disabled = true; testBtn.textContent = 'Envoi…';
        try {
          await App.api(`/bots/${bot.id}/guilds/${guildId}/events/${key}/test`, { method: 'POST' });
          App.toast('Message de test envoyé · allez voir le salon ! (Pensez à 💾 Enregistrer d\'abord si vous venez de modifier.)');
        } catch (e) { App.toast(e.message, 'error'); }
        testBtn.disabled = false; testBtn.textContent = `Tester ${key === 'member_join' ? 'l’arrivée' : 'le départ'}`;
      };
      actionsRow.appendChild(testBtn);
    }
    c.appendChild(actionsRow);

    // Synchronise le champ hex avec le sélecteur de couleur
    const colorPicker = cfgZone.querySelector('input[type=color]');
    if (colorPicker) {
      const hexInput = cfgZone.querySelector('[data-k-hex]');
      colorPicker.addEventListener('input', () => { if (hexInput) hexInput.value = colorPicker.value; });
      if (hexInput) hexInput.addEventListener('input', () => { if (/^#[0-9a-fA-F]{6}$/.test(hexInput.value)) colorPicker.value = hexInput.value; });
    }

    toggle.onchange = () => {
      cfgZone.style.opacity = toggle.checked ? '' : '.62';
    };

    save.onclick = async () => {
      const config = {};
      cfgZone.querySelectorAll('[data-k]').forEach((inp) => {
        if (inp.classList && inp.classList.contains('dash-roles-multi')) {
          // multi-rôles : valeurs du sélecteur, séparées par des virgules
          config[inp.dataset.k] = [...(inp.__discordSelected || [])].join(', ');
          return;
        }
        if (inp.dataset.channelsmulti) {
          // salons à détailler : JSON [{channel, label}] (compatible v200/v201)
          const rows = [];
          inp.querySelectorAll('.cm-row [data-cm-label]').forEach((lbl) => {
            const ref = lbl.dataset.cmLabel;
            if (!ref) return;
            rows.push({ channel: ref, label: lbl.value.trim() });
          });
          config[inp.dataset.k] = JSON.stringify(rows);
          return;
        }
        config[inp.dataset.k] = inp.type === 'checkbox' ? inp.checked : inp.value;
      });
      try {
        await App.api(`/bots/${bot.id}/guilds/${guildId}/events/${key}`, { method: 'PUT', body: { enabled: toggle.checked, config } });
        App.retourEnregistrement(save);
        App.toast('Événement enregistré.');
      } catch (e) { App.toast(e.message, 'error'); }
    };
  });
};

// ---------- Niveaux ----------
Dashboard.renderers.levels = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const s = data.settings;
  const textChannels = (data.channels || []).filter((channel) => !channel.category && !channel.voice);
  const rolesData = (data.xp_roles || []).map((r) => ({ level: r.level, role: r.role }));
  const root = Dashboard.header(content, '', 'Niveaux (XP)', 'Les membres gagnent de l\'XP en discutant, montent en niveau, et reçoivent des rôles en récompense.');

  const c = Dashboard.card(root, 'Gain d\'XP', '');
  const toggleRow = App.el(`<div style="display:flex;align-items:center;justify-content:space-between;margin:8px 0 4px"><label class="dash-label" style="margin:0">Activer les niveaux</label><label class="switch"><input type="checkbox" id="xp-enabled" ${s.xp_enabled ? 'checked' : ''} /><span class="slider"></span></label></div>`);
  const cardRow = App.el(`<div style="display:flex;align-items:center;justify-content:space-between;margin:2px 0 4px"><label class="dash-label" style="margin:0">Carte de montée de niveau (avatar du membre, nom et progression)</label><label class="switch"><input type="checkbox" id="xp-card" ${s.xp_card === 0 || s.xp_card === false ? '' : 'checked'} /><span class="slider"></span></label></div>`);
  c.appendChild(toggleRow);
  c.appendChild(cardRow);
  c.innerHTML += `
    <div class="dash-fields-grid" style="margin-top:10px">
      <div><label class="dash-label">XP min / message</label><input class="dash-input" id="xp-min" type="number" value="${s.xp_min ?? 10}" /></div>
      <div><label class="dash-label">XP max / message</label><input class="dash-input" id="xp-max" type="number" value="${s.xp_max ?? 25}" /></div>
      <div><label class="dash-label">Pause (secondes)</label><input class="dash-input" id="xp-cd" type="number" value="${s.xp_cooldown ?? 60}" /></div>
    </div>
    <label class="dash-label">Message de niveau (variables {user}, {level})</label>
    <input class="dash-input" id="xp-msg" value="${App.escapeHtml(s.xp_message || '')}" placeholder="{user} vient d\'atteindre le niveau {level} !" />
    <label class="dash-label">Salon d\'annonce (vide = salon du message)</label>
    <select class="dash-select" id="xp-channel">
      <option value="">— Salon du message —</option>
      ${textChannels.map((ch) => `<option value="#${App.escapeHtml(ch.name)}" ${Dashboard.discordRefMatches(s.xp_channel, ch) ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`).join('')}
      ${Dashboard.currentDiscordOption(s.xp_channel, textChannels, '', 'configuration actuelle · salon introuvable')}
    </select>
    <button class="dash-save-action dash-btn dash-btn-primary" style="margin-top:14px" id="xp-save">Enregistrer les gains d’XP</button>`;

  // ------------------------------------------------------------
  // v249 — XP vocale. Mêmes réglages que l'XP texte, même niveau, même
  // classement : seule la source change. Les libellés annoncent le résultat
  // concret (« 30 XP toutes les 3 minutes ») plutôt que deux nombres séparés,
  // parce que c'est ce que l'administrateur veut savoir.
  // ------------------------------------------------------------
  const vRate = Number(s.voice_xp_rate ?? 10);
  const vIntervalle = Number(s.voice_xp_interval ?? 3);
  const cVoix = Dashboard.card(root, 'XP vocale',
    'Les membres gagnent aussi de l\'XP en restant dans un salon vocal. Elle alimente le même niveau et le même classement que les messages.');
  const voixActive = App.el(`<div style="display:flex;align-items:center;justify-content:space-between;margin:8px 0 4px"><label class="dash-label" style="margin:0">Activer l'XP vocale</label><label class="switch"><input type="checkbox" id="vxp-enabled" ${s.voice_xp_enabled ? 'checked' : ''}><span class="slider"></span></label></div>`);
  cVoix.appendChild(voixActive);
  cVoix.innerHTML += `
    <!-- Une ligne pleine largeur par réglage, pas une grille trois colonnes :
         le pipeline layoutSettingRows transforme chaque paire « étiquette +
         sélecteur » en ligne « libellé → contrôle », et dans une colonne de
         378 px le libellé se cassait sur quatre lignes pendant que le texte de
         l'option choisie était rogné. Sur toute la largeur, tout tient. -->
    <div style="margin-top:10px"><label class="dash-label">Gain</label><select class="dash-select" id="vxp-rate">${Dashboard.presetOptions(Dashboard.PRESETS_XP_MIN, vRate, Dashboard.labelXpParMinute)}</select></div>
    <div><label class="dash-label">Versement</label><select class="dash-select" id="vxp-interval">${Dashboard.presetOptions(Dashboard.PRESETS_VERSEMENT, vIntervalle, Dashboard.labelVersement)}</select></div>
    <div><label class="dash-label">Membres minimum dans le salon</label><select class="dash-select" id="vxp-min">${Dashboard.presetOptions(Dashboard.PRESETS_MEMBRES, Number(s.voice_xp_min_members ?? 2), Dashboard.labelMembres)}</select></div>
    <div class="desc" data-vxp-apercu style="margin:10px 0 4px"></div>
    <div class="dash-label" style="margin-top:6px">Anti-triche</div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0"><label class="dash-label" style="margin:0">Ignorer les membres muets ou sourds</label><label class="switch"><input type="checkbox" id="vxp-muted" ${s.voice_xp_ignore_muted === 0 ? '' : 'checked'}><span class="slider"></span></label></div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0"><label class="dash-label" style="margin:0">Ignorer le salon AFK du serveur</label><label class="switch"><input type="checkbox" id="vxp-afk" ${s.voice_xp_ignore_afk === 0 ? '' : 'checked'}><span class="slider"></span></label></div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0"><label class="dash-label" style="margin:0">Réduire après 4 h d'affilée</label><label class="switch"><input type="checkbox" id="vxp-taper" ${s.voice_xp_taper === 0 ? '' : 'checked'}><span class="slider"></span></label></div>
    <div class="desc">Le bot n'entre jamais dans le salon vocal : il lit l'état de présence fourni par Discord. Réduire après 4 h empêche de laisser un salon ouvert toute la nuit pour farmer · moitié jusqu'à 8 h, plus rien au-delà.</div>
    <button class="dash-save-action dash-btn dash-btn-primary" style="margin-top:14px" id="vxp-save">Enregistrer les rôles de niveau</button>`;

  // Aperçu vivant : « 30 XP toutes les 3 minutes ». Recalculé à la frappe pour
  // que l'administrateur voie l'effet de ses deux nombres avant d'enregistrer.
  const apercuVoix = () => {
    const zone = cVoix.querySelector('[data-vxp-apercu]');
    if (!zone) return;
    const rate = Math.max(0, Math.min(100, parseInt(cVoix.querySelector('#vxp-rate').value, 10) || 0));
    const inter = Math.max(1, Math.min(60, parseInt(cVoix.querySelector('#vxp-interval').value, 10) || 1));
    const gain = Math.floor(rate * inter);
    zone.textContent = gain > 0
      ? `${gain} XP toutes les ${inter} minute${inter > 1 ? 's' : ''} de présence active.`
      : 'Aucun gain : le taux est à 0.';
  };
  ['#vxp-rate', '#vxp-interval'].forEach((sel) => {
    const champ = cVoix.querySelector(sel);
    // Un <select> déclenche « change » ; « input » est aussi écouté pour rester
    // compatible si le champ redevient une saisie libre un jour.
    if (champ) { champ.addEventListener('change', apercuVoix); champ.addEventListener('input', apercuVoix); }
  });
  apercuVoix();

  // v214 — Rôles par niveau « en échelle » : un rôle par palier, le rôle du
  // palier atteint REMPLACE ceux des paliers inférieurs. Automatique à la
  // montée, et synchronisable pour les membres déjà avancés.
  const c2 = Dashboard.card(root, 'Rôles par niveau', 'Chaque niveau peut avoir son rôle : quand le membre atteint le palier, il reçoit ce rôle et le bot lui RETIRE le rôle du palier précédent · il ne porte que son rang actuel. Rien de configuré pour un niveau = il garde le rôle de son dernier palier atteint.');
  c2.appendChild(App.el(`<div data-xp-ladder class="dash-empty" style="text-align:left;margin-bottom:12px"></div>`));
  c2.appendChild(App.el(`<div id="xp-roles"></div>`));
  c2.appendChild(App.el(`<button class="dash-btn dash-btn-sm" id="xp-add" style="margin-top:8px">＋ Ajouter un niveau</button>`));
  const xpRoleChoices = (data.roles || []).filter((role) => role.name !== '@everyone');

  const sortRoles = () => { rolesData.sort((a, b) => (parseInt(a.level, 10) || 1) - (parseInt(b.level, 10) || 1)); };
  const renderLadder = () => {
    const box = c2.querySelector('[data-xp-ladder]');
    if (!box) return;
    sortRoles();
    if (!rolesData.length) { box.innerHTML = 'Aucun palier configuré · ajoutez des niveaux avec leur rôle.'; return; }
    box.innerHTML = '<b style="color:var(--d-text)">Échelle actuelle</b><div style="opacity:.75;margin-top:2px">Le chiffre = le niveau · chaque rôle remplace celui du palier précédent.</div><div style="margin-top:6px">'
      + rolesData.map((r) => `<div style="margin:2px 0"><b>${r.level}</b> → ${App.escapeHtml(String(r.role || '—'))}</div>`).join('')
      + '</div>';
  };
  const renderRoles = () => {
    sortRoles();
    const el = c2.querySelector('#xp-roles');
    el.innerHTML = '';
    if (!rolesData.length) el.appendChild(App.el(`<div class="dash-empty">Aucun palier · ajoutez un niveau et choisissez son rôle.</div>`));
    rolesData.forEach((r, i) => {
      const options = [xpRoleChoices.length ? '<option value="">— Choisir un rôle —</option>' : Dashboard.noDiscordChoice('Aucun rôle reçu de Discord')]
        .concat(xpRoleChoices.map((role) => `<option value="${App.escapeHtml(role.name)}" ${Dashboard.discordRefMatches(r.role, role) ? 'selected' : ''}>${App.escapeHtml(role.name)}</option>`));
      if (r.role && !xpRoleChoices.some((role) => Dashboard.discordRefMatches(r.role, role))) options.push(`<option value="${App.escapeHtml(r.role)}" selected>${App.escapeHtml(r.role)} (configuration actuelle · rôle introuvable)</option>`);
      const roleControl = `<select class="dash-select" data-k="role">${options.join('')}</select>`;
      const row = App.el(`
        <div style="display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap;align-items:center">
          <span style="font-size:12px;color:var(--d-dim)">Niveau</span>
          <input class="dash-input" data-k="level" type="number" min="1" value="${r.level}" style="max-width:86px" />
          ${roleControl}
          ${i > 0 ? `<span style="font-size:11px;color:var(--d-dim)">remplace le rôle du niveau ${rolesData[i - 1].level}</span>` : ''}
          <button class="dash-btn dash-btn-danger dash-btn-sm" data-del>Supprimer</button>
        </div>`);
      row.querySelectorAll('[data-k]').forEach((inp) => {
        const event = inp.tagName === 'SELECT' ? 'change' : 'input';
        inp.addEventListener(event, () => { r[inp.dataset.k] = inp.dataset.k === 'level' ? (parseInt(inp.value, 10) || 1) : inp.value; });
      });
      row.querySelector('[data-del]').onclick = () => { rolesData.splice(i, 1); renderRoles(); renderLadder(); };
      el.appendChild(row);
    });
    renderLadder();
  };
  renderRoles();
  c2.querySelector('#xp-add').onclick = () => {
    sortRoles();
    const nextLevel = rolesData.length ? (parseInt(rolesData[rolesData.length - 1].level, 10) || 0) + 1 : 1;
    rolesData.push({ level: nextLevel, role: '' });
    renderRoles();
  };

  // v214 — Synchronisation des membres déjà avancés (rôles mérités donnés
  // immédiatement, anciens paliers retirés).
  const syncRow = App.el(`<div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap;align-items:center">
      <button class="dash-btn" id="xp-sync">Synchroniser les membres</button>
      <span id="xp-sync-status" style="font-size:12px;color:var(--d-dim)">Donnez leur rôle aux membres déjà au niveau, sans attendre la prochaine montée.</span>
    </div>`);
  c2.appendChild(syncRow);
  c2.querySelector('#xp-sync').onclick = async () => {
    const btn = c2.querySelector('#xp-sync');
    const status = c2.querySelector('#xp-sync-status');
    btn.disabled = true;
    status.textContent = '⏳ Synchronisation en cours…';
    try {
      const out = await App.api(`/bots/${bot.id}/guilds/${guildId}/xp/sync`, { method: 'POST', body: { limit: 250 } });
      status.textContent = out.message
        || `Terminé : ${App.pluriel(out.present, 'membre à jour', 'membres à jour')} · ${App.pluriel(out.added, 'rôle ajouté', 'rôles ajoutés')} · ${App.pluriel(out.removed, 'ancien retiré', 'anciens retirés')}${out.remaining ? ` — ${out.remaining} restant(s), relancez pour finir.` : ''}`;
    } catch (e) {
      status.textContent = '' + (e.message || 'Synchronisation impossible.');
    }
    btn.disabled = false;
  };

  c.querySelector('#xp-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/xp`, { method: 'PUT', body: {
        enabled: c.querySelector('#xp-enabled').checked,
        card: c.querySelector('#xp-card').checked,
        min: parseInt(c.querySelector('#xp-min').value, 10) || 10,
        max: parseInt(c.querySelector('#xp-max').value, 10) || 25,
        cooldown: parseInt(c.querySelector('#xp-cd').value, 10) || 60,
        message: c.querySelector('#xp-msg').value,
        channel: c.querySelector('#xp-channel').value.trim(),
        roles: rolesData
          .filter((r) => String(r.role || '').trim())
          .map((r) => ({ level: parseInt(r.level, 10) || 1, role: String(r.role).trim() }))
          .sort((a, b) => a.level - b.level),
      }});
      App.retourEnregistrement(bouton);
      App.toast('Niveaux enregistrés.');
      renderLadder();
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // v249 — Enregistrement séparé de l'XP vocale : les deux cartes ont
  // chacune leur bouton, comme le reste du tableau de bord. La route est la
  // même (PUT /xp) ; les champs vocaux sont ignorés s'ils sont absents.
  const btnVoix = cVoix.querySelector('#vxp-save');
  if (btnVoix) btnVoix.onclick = async () => {
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/xp`, { method: 'PUT', body: {
        voice_enabled: cVoix.querySelector('#vxp-enabled').checked,
        voice_rate: Math.max(0, Math.min(100, parseInt(cVoix.querySelector('#vxp-rate').value, 10) || 10)),
        voice_interval: Math.max(1, Math.min(60, parseInt(cVoix.querySelector('#vxp-interval').value, 10) || 3)),
        voice_min_members: Math.max(1, Math.min(50, parseInt(cVoix.querySelector('#vxp-min').value, 10) || 2)),
        voice_ignore_muted: cVoix.querySelector('#vxp-muted').checked,
        voice_ignore_afk: cVoix.querySelector('#vxp-afk').checked,
        voice_taper: cVoix.querySelector('#vxp-taper').checked,
      }});
      App.toast('XP vocale enregistrée.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
};

// ---------- Économie ----------
Dashboard.renderers.economy = async (content, data) => {
  const root = Dashboard.header(content, '', 'Économie', 'Coins, transferts et classement du serveur. Les membres utilisent /daily, /balance, /pay et /leaderboard.');
  const lb = await App.api(`/bots/${Dashboard.state.bot.id}/economy/leaderboard?guild_id=${Dashboard.state.guildId}`);
  const lbTop = Array.isArray(lb && lb.top) ? lb.top : [];
  const c = Dashboard.card(root, 'Classement', 'Les 25 membres les plus riches de ce serveur.');
  if (!lbTop.length) c.appendChild(App.el(`<div class="dash-empty"><div class="big">${App.glyphe('piece', { taille: 26 })}</div>Aucune transaction pour l\'instant · les membres gagnent des coins avec /daily !</div>`));
  else {
    const table = App.el(`<table class="dash-table"><thead><tr><th>#</th><th>Membre</th><th>Coins</th><th>Série 🔥</tr></thead><tbody></tbody></table>`);
    const tb = table.querySelector('tbody');
    // v400 — Un identifiant ne dit rien à personne. On affiche un pseudo
    // quand on l'a, sinon la mention Discord sera rendue par le client ;
    // le texte brut « <@123…> » n'apparaissait que parce que le tableau
    // n'est pas du HTML Discord.
    lbTop.forEach((r, i) => tb.appendChild(App.el(`<tr><td>${['','',''][i] || i + 1}</td><td>${Dashboard.nomMembreTable(r)}</td><td class="num">${Dashboard.nombre(r.coins)}</td><td class="num">${Number(r.daily_streak) > 1 ? `${Number(r.daily_streak)} j` : '—'}</td></tr>`)));
    c.appendChild(table);
    // Export CSV (v190)
    const exp = App.el(`<div style="margin-top:12px"><button class="btn btn-sm" id="exp-csv">Exporter en CSV</button></div>`);
    c.appendChild(exp);
    exp.querySelector('#exp-csv').onclick = () => {
      const rows = lbTop.map((r, i) => ({ rang: i + 1, user_id: r.user_id, coins: r.coins, serie_jours: Number(r.daily_streak) || 0 }));
      App.downloadCSV(`economie_${Dashboard.state.guildId}.csv`, rows);
    };
  }
};

// ---------- Boutique ----------
Dashboard.renderers.shop = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Boutique', 'Les membres achètent des rôles avec leurs coins (/shop, /buy). Vous gérez les articles ici.');
  // Une réponse partielle affiche une liste vide, jamais une carte d'erreur.
  const items = ((await App.api(`/bots/${bot.id}/guilds/${guildId}/shop`)) || {}).items || [];
  const itemsData = items.map((i) => ({ id: i.id, name: i.name, description: i.description, price: i.price, role: i.role, emoji: i.emoji }));
  const roleChoices = (data && data.roles || []).filter((role) => role.name !== '@everyone');
  const c = Dashboard.card(root, 'Articles', 'Prix en coins. Le rôle est donné automatiquement à l\'achat.');
  c.appendChild(App.el(`<div id="shop-items"></div>`));
  c.appendChild(App.el(`<button class="dash-btn dash-btn-sm" id="shop-add" style="margin-top:8px">＋ Ajouter un article</button>`));
  const render = () => {
    const el = c.querySelector('#shop-items');
    el.innerHTML = '';
    if (!itemsData.length) el.appendChild(App.el(`<div class="dash-empty">Boutique vide.</div>`));
    itemsData.forEach((it, i) => {
      const roleOptions = [roleChoices.length ? '<option value="">— Choisir un rôle —</option>' : Dashboard.noDiscordChoice('Aucun rôle reçu de Discord')]
        .concat(roleChoices.map((role) => `<option value="${App.escapeHtml(role.name)}" ${Dashboard.discordRefMatches(it.role, role) ? 'selected' : ''}>${App.escapeHtml(role.name)}</option>`));
      if (it.role && !roleChoices.some((role) => Dashboard.discordRefMatches(it.role, role))) roleOptions.push(`<option value="${App.escapeHtml(it.role)}" selected>${App.escapeHtml(it.role)} (configuration actuelle · rôle introuvable)</option>`);
      const roleControl = `<select class="dash-select" data-k="role">${roleOptions.join('')}</select>`;
      // Un article = une fiche : en-tête (émoji, nom, retrait) puis champs
      // étiquetés. Les data-k sont inchangés : la sauvegarde reste la même.
      const row = App.el(`
        <div class="shop-item">
          <div class="shop-item-head">
            <input class="dash-input shop-item-emoji" data-k="emoji" value="${App.escapeHtml(it.emoji)}" aria-label="Émoji de l'article" />
            <input class="dash-input" data-k="name" value="${App.escapeHtml(it.name)}" placeholder="Nom de l'article" aria-label="Nom de l'article" />
            <button class="dash-btn dash-btn-sm shop-item-del" data-del aria-label="Supprimer cet article">Supprimer</button>
          </div>
          <div class="shop-item-grid">
            <label class="shop-item-field"><span class="dash-label">Rôle donné à l'achat</span>${roleControl}</label>
            <label class="shop-item-field shop-item-price"><span class="dash-label">Prix en coins</span><input class="dash-input" data-k="price" type="number" value="${it.price}" /></label>
            <label class="shop-item-field shop-item-desc"><span class="dash-label">Description</span><input class="dash-input" data-k="description" value="${App.escapeHtml(it.description)}" placeholder="Ce que le membre reçoit" /></label>
          </div>
        </div>`);
      row.querySelectorAll('[data-k]').forEach((inp) => {
        const event = inp.tagName === 'SELECT' ? 'change' : 'input';
        inp.addEventListener(event, () => { it[inp.dataset.k] = inp.dataset.k === 'price' ? (parseInt(inp.value, 10) || 1) : inp.value; });
      });
      row.querySelector('[data-del]').onclick = () => { itemsData.splice(i, 1); render(); };
      el.appendChild(row);
    });
  };
  render();
  c.querySelector('#shop-add').onclick = () => { itemsData.push({ name: '', description: '', price: 100, role: '', emoji: '🛒' }); render(); };
  const save = App.el(`<button class="dash-save-action dash-btn dash-btn-primary" style="margin-top:12px">Enregistrer la boutique</button>`);
  c.appendChild(save);
  save.onclick = async () => {
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/shop`, { method: 'PUT', body: { items: itemsData.filter((i) => i.name && i.role) } });
      App.toast('Boutique enregistrée.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  const c2 = Dashboard.card(root, 'Historique des achats', 'Les 15 derniers achats des membres.');
  try {
    const purchases = ((await App.api(`/bots/${bot.id}/guilds/${guildId}/shop/purchases`)) || {}).purchases || [];
    if (!purchases.length) c2.appendChild(App.el(`<div class="dash-empty">Aucun achat pour l\'instant.</div>`));
    else {
      const table = App.el(`<table class="dash-table"><thead><tr><th>Membre</th><th>Article</th><th>Prix</th><th>Quand</th></tr></thead><tbody></tbody></table>`);
      const tb = table.querySelector('tbody');
      purchases.forEach((p) => {
        tb.appendChild(App.el(`<tr><td><@${p.user_id}></td><td>${App.escapeHtml(p.item)}</td><td>${p.price}</td><td style="color:var(--d-dim);font-size:12px">${App.escapeHtml(p.ts)}</td></tr>`));
      });
      c2.appendChild(table);
    }
  } catch {}
};

// ---------- Modération ----------
Dashboard.renderers.moderation = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const serverSettings = data.settings || {};
  const draftKey = `hx-am-draft:${bot.id}:${guildId}`;
  let automodDraft = null;
  try {
    const storedDraft = localStorage.getItem(draftKey);
    if (storedDraft) automodDraft = JSON.parse(storedDraft);
  } catch {}
  const s = { ...serverSettings, ...(automodDraft && typeof automodDraft === 'object' ? automodDraft : {}) };
  // v314 — les mots viennent TOUJOURS du serveur. Un brouillon local
  // ne doit plus ressusciter un mot déjà supprimé.
  const blacklist = data.blacklist || [];
  const [sanctionsRes, memberResult] = await Promise.all([
    App.api(`/bots/${bot.id}/guilds/${guildId}/sanctions`),
    App.api(`/bots/${bot.id}/guilds/${guildId}/members`).catch(() => ({ members: [] })),
  ]);
  const sanctions = Array.isArray(sanctionsRes && sanctionsRes.sanctions) ? sanctionsRes.sanctions : [];
  const automodMembers = (memberResult.members || []).map((member) => ({
    id: String(member.id),
    name: String(member.username || member.tag || member.id),
  }));
  const root = Dashboard.header(content, '', 'Modération', 'Filtres, exceptions, sanctions. Tout se choisit dans un menu.');

  const parseAMList = (value) => {
    if (Array.isArray(value)) return value.map(String).filter(Boolean);
    if (typeof value !== 'string') return [];
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {}
    return value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  };
  const parseAMObject = (value) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    try { const parsed = JSON.parse(value || '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; }
  };
  const ruleActions = parseAMObject(s.am_rule_actions);
  const blacklistRuleActions = parseAMObject(s.am_blacklist_rules);
  const blacklistThresholds = parseAMObject(s.am_blacklist_thresholds);
  const blacklistAfter = (rule) => !!(blacklistRuleActions[rule] === true || blacklistRuleActions[rule] === 1 || blacklistRuleActions[rule] === '1' || blacklistRuleActions[rule] === 'true');
  const blacklistThresholdFor = (rule) => Math.min(Math.max(parseInt(blacklistThresholds[rule], 10) || 0, 0), 50);
  const actionLabels = {
    inherit: 'Comportement actuel',
    log: 'Journal seulement',
    delete: 'Supprimer uniquement',
    warn: 'Supprimer + avertir',
    timeout: '⏱️ Supprimer + timeout',
    kick: 'Supprimer + expulser',
    ban: 'Supprimer + bannir',
  };
  const actionOptions = (rule) => Object.entries(actionLabels).map(([value, label]) => `<option value="${value}" ${String(ruleActions[rule] || 'inherit') === value ? 'selected' : ''}>${label}</option>`).join('');
  const selectedExemptRoles = new Set(parseAMList(s.am_exempt_roles));
  const selectedExemptChannels = new Set(parseAMList(s.am_exempt_channels));
  const selectedExemptUsers = new Set(parseAMList(s.am_exempt_users));
  const rolesList = (data.roles || []).filter((role) => role.name !== '@everyone');
  const channelList = (data.channels || []).filter((channel) => !channel.category && !channel.voice);
  const currentBlacklistChannel = String(s.am_blacklist_channel || '').trim();
  const blacklistChannelOptions = [
    channelList.length ? '<option value="">— Aucun salon dédié —</option>' : Dashboard.noDiscordChoice('Aucun salon texte reçu de Discord'),
    ...channelList.map((channel) => `<option value="${App.escapeHtml(channel.id)}" ${Dashboard.discordRefMatches(currentBlacklistChannel, channel) ? 'selected' : ''}>#${App.escapeHtml(channel.name)}</option>`),
  ];
  if (currentBlacklistChannel && !channelList.some((channel) => Dashboard.discordRefMatches(currentBlacklistChannel, channel))) {
    blacklistChannelOptions.push(Dashboard.currentDiscordOption(currentBlacklistChannel, channelList, '', 'configuration actuelle · salon blacklist introuvable'));
  }
  const blacklistDuration = Math.min(Math.max(parseInt(s.am_blacklist_duration_min, 10) || 0, 0), 525600);
  const blacklistDurations = [[0, 'Permanente'], [60, '1 heure'], [360, '6 heures'], [1440, '24 heures'], [4320, '3 jours'], [10080, '7 jours'], [43200, '30 jours'], [525600, '365 jours']];
  const blacklistDurationOptions = blacklistDurations.map(([value, label]) => `<option value="${value}" ${blacklistDuration === value ? 'selected' : ''}>${label}</option>`);
  const nativeAlertChannel = String(s.am_native_alert_channel || '').trim();
  const nativeChannelOptions = [
    '<option value="">— Utiliser le salon de logs ou blacklist —</option>',
    ...channelList.map((channel) => `<option value="${App.escapeHtml(channel.id)}" ${Dashboard.discordRefMatches(nativeAlertChannel, channel) ? 'selected' : ''}>#${App.escapeHtml(channel.name)}</option>`),
  ];
  if (nativeAlertChannel && !channelList.some((channel) => Dashboard.discordRefMatches(nativeAlertChannel, channel))) {
    nativeChannelOptions.push(Dashboard.currentDiscordOption(nativeAlertChannel, channelList, '', 'configuration actuelle · salon introuvable'));
  }
  // v400 — store.blacklist.all() renvoie des CHAÎNES (db.js : .map(r => r.word)).
  // Le code faisait String(word) sur chaque entrée : chaque mot devenait
  // « [object Object] » et la liste noire était inutilisable côté dashboard.
  // On accepte les deux formes, chaîne ou { word }, pour être tolérant.
  const blacklistData = blacklist.map((entree) => ({
    word: String(entree && typeof entree === 'object' ? (entree.word || '') : (entree || '')),
  }));
  const memberBlacklistData = Array.isArray(data.automod_blacklist) ? data.automod_blacklist : [];

  const c = Dashboard.card(root, 'Auto-modération', 'Chaque filtre a son action. Options avancées repliées.');
  c.classList.add('am-control-card');
  c.innerHTML += `
    <div class="am-control-hero">
      <div class="am-hero-copy"><span class="am-shield-icon"><svg class="ico-svg" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2l7 2.8v5.6c0 4.2-2.9 7.3-7 8.6-4.1-1.3-7-4.4-7-8.6V6l7-2.8Z"/><path d="M9 12.1l2 2 4-4"/></g></svg></span><div><b>Auto-mod</b><small id="am-status-line">${automodDraft ? 'Brouillon local, pas encore publié.' : (s.am_enabled ? 'Protection active.' : 'Protection désactivée.')}</small></div></div>
      <label class="am-main-toggle"><span>Activer</span><input type="checkbox" id="am-on" ${s.am_enabled ? 'checked' : ''} /><i></i></label>
    </div>
    <div class="am-mode-row">
      <div><label class="dash-label">Mode</label><select class="dash-select" id="am-mode" style="max-width:260px">
        <option value="enforce" ${s.am_mode !== 'observe' ? 'selected' : ''}>Protection active</option>
        <option value="observe" ${s.am_mode === 'observe' ? 'selected' : ''}>Observer sans sanction</option>
      </select></div>
      <div class="am-mode-note" id="am-mode-note">${s.am_mode === 'observe' ? 'Rien n’est supprimé ni sanctionné.' : 'Les actions des filtres s’appliquent.'}</div>
    </div>
    <div class="am-rule-heading"><div><b>Filtres</b><small>Cochez, choisissez l’action. Options dans le menu.</small></div></div>
    <div class="am-rule-grid">
      <div class="am-rule-card" data-am-rule-card="phishing">
        <div class="am-rule-head"><div class="am-rule-name"><span class="am-rule-icon"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M13.6 3.4v8.4a4.6 4.6 0 0 1-9.2 0"/><path d="M4.2 10 6.8 12.6"/><circle cx="13.6" cy="4.6" r="1.4"/></svg></span><div><b>Phishing / faux Nitro</b><small>Liens d’arnaque.</small></div></div><label class="am-rule-toggle" for="am-phishing" title="Activer ou désactiver cette règle"><input type="checkbox" id="am-phishing" aria-label="Activer la règle Phishing / faux Nitro" ${s.am_phishing === 0 ? '' : 'checked'} /></label></div>
        <label class="am-rule-action">Action<select class="dash-select" id="am-action-phishing" data-am-action="phishing">${actionOptions('phishing')}</select></label>
        <details class="am-rule-more"><summary>Options</summary>
        <label class="am-blacklist-toggle"><input type="checkbox" id="am-blacklist-phishing" data-am-blacklist-rule="phishing" ${blacklistAfter('phishing') ? 'checked' : ''} /><span>Blacklist après sanction</span></label>
        <div class="am-threshold-box"><label>Blacklist après</label><select class="dash-select" data-am-threshold="phishing">${Dashboard.presetOptions(Dashboard.PRESETS_PALIER, blacklistThresholdFor('phishing'))}</select></div>
        <div class="am-threshold-box"><label>Domaines autorisés en plus</label><input class="dash-input" id="am-phishing-allow" type="text" value="${App.escapeHtml(s.am_phishing_allow || '')}" placeholder="partenaire.com, monsite.fr" /><small>Virgules. discord.com, discord.gg, discord.gift et steamcommunity.com sont déjà autorisés d'office.</small></div>
        <div class="am-threshold-box"><label>Deux niveaux de certitude</label><small><b>Certitude haute</b> — domaine d'arnaque connu, imitation de discord.com (dlscord, disc0rd), ou même lien posté dans 3 salons en 15 s : l'action choisie s'applique.<br /><b>Certitude moyenne</b> — domaine mêlant marque et mot-appât, ou expression d'arnaque à côté d'un lien inconnu : le message est supprimé et un avertissement envoyé, <b>mais jamais de ban, kick ou muet</b>. Ce ne sont pas des preuves.</small></div>
        </details>
      </div>
      <div class="am-rule-card" data-am-rule-card="links">
        <div class="am-rule-head"><div class="am-rule-name"><span class="am-rule-icon"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M10.2 13.8a3.6 3.6 0 0 0 5.2.2l2.6-2.6a3.7 3.7 0 0 0-5.2-5.2l-1.4 1.4"/><path d="M13.8 10.2a3.6 3.6 0 0 0-5.2-.2L6 12.6a3.7 3.7 0 0 0 5.2 5.2l1.4-1.4"/></svg></span><div><b>Liens et invitations</b><small>URL et invitations Discord.</small></div></div><label class="am-rule-toggle" for="am-links" title="Activer ou désactiver cette règle"><input type="checkbox" id="am-links" aria-label="Activer la règle Liens et invitations" ${s.am_links ? 'checked' : ''} /></label></div>
        <label class="am-rule-action">Action<select class="dash-select" id="am-action-links" data-am-action="links">${actionOptions('links')}</select></label>
        <details class="am-rule-more"><summary>Options</summary>
        <label class="am-blacklist-toggle"><input type="checkbox" id="am-blacklist-links" data-am-blacklist-rule="links" ${blacklistAfter('links') ? 'checked' : ''} /><span>Blacklist après sanction</span></label>
        <div class="am-threshold-box"><label>Blacklist après</label><select class="dash-select" data-am-threshold="links">${Dashboard.presetOptions(Dashboard.PRESETS_PALIER, blacklistThresholdFor('links'))}</select></div>
        </details>
      </div>
      <div class="am-rule-card" data-am-rule-card="caps">
        <div class="am-rule-head"><div class="am-rule-name"><span class="am-rule-icon"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M3.6 18.4 8 6.6l4.4 11.8M5.2 14.6h5.6"/><path d="M20.4 12.4v5.6M17 15.4a3 3 0 0 1 6 0"/></svg></span><div><b>Majuscules</b><small>Messages presque tout en majuscules.</small></div></div><label class="am-rule-toggle" for="am-caps" title="Activer ou désactiver cette règle"><input type="checkbox" id="am-caps" aria-label="Activer la règle Majuscules abusives" ${s.am_caps ? 'checked' : ''} /></label></div>
        <label class="am-rule-action">Action<select class="dash-select" id="am-action-caps" data-am-action="caps">${actionOptions('caps')}</select></label>
        <details class="am-rule-more"><summary>Options</summary>
        <label class="am-blacklist-toggle"><input type="checkbox" id="am-blacklist-caps" data-am-blacklist-rule="caps" ${blacklistAfter('caps') ? 'checked' : ''} /><span>Blacklist après sanction</span></label>
        <div class="am-threshold-box"><label>Blacklist après</label><select class="dash-select" data-am-threshold="caps">${Dashboard.presetOptions(Dashboard.PRESETS_PALIER, blacklistThresholdFor('caps'))}</select></div>
        </details>
      </div>
      <div class="am-rule-card" data-am-rule-card="mentions">
        <div class="am-rule-head"><div class="am-rule-name"><div><b>Mentions excessives</b><small>Trop de @ dans un message.</small></div></div></div>
        <label class="am-rule-setting">Mentions maximum <select class="dash-select" id="am-men">${Dashboard.presetOptions([[0, 'Illimité'], [3, '3'], [5, '5'], [8, '8'], [10, '10'], [15, '15'], [20, '20'], [25, '25'], [50, '50']], s.am_mentions ?? 5)}</select></label>
        <label class="am-rule-action">Action<select class="dash-select" id="am-action-mentions" data-am-action="mentions">${actionOptions('mentions')}</select></label>
        <details class="am-rule-more"><summary>Options</summary>
        <label class="am-blacklist-toggle"><input type="checkbox" id="am-blacklist-mentions" data-am-blacklist-rule="mentions" ${blacklistAfter('mentions') ? 'checked' : ''} /><span>Blacklist après sanction</span></label>
        <div class="am-threshold-box"><label>Blacklist après</label><select class="dash-select" data-am-threshold="mentions">${Dashboard.presetOptions(Dashboard.PRESETS_PALIER, blacklistThresholdFor('mentions'))}</select></div>
        </details>
      </div>
      <div class="am-rule-card" data-am-rule-card="words">
        <div class="am-rule-head"><div class="am-rule-name"><span class="am-rule-icon"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M6.2 17.8 17.8 6.2"/></svg></span><div><b>Mots interdits</b><small>Liste noire du serveur.</small></div></div><span class="am-rule-state">${blacklist.length ? 'Actif' : 'En attente'}</span></div>
        <label class="am-rule-action">Action<select class="dash-select" id="am-action-words" data-am-action="words">${actionOptions('words')}</select></label>
        <details class="am-rule-more"><summary>Options</summary>
        <label class="am-blacklist-toggle"><input type="checkbox" id="am-blacklist-words" data-am-blacklist-rule="words" ${blacklistAfter('words') ? 'checked' : ''} /><span>Blacklist après sanction</span></label>
        <div class="am-threshold-box"><label>Blacklist après</label><select class="dash-select" data-am-threshold="words">${Dashboard.presetOptions(Dashboard.PRESETS_PALIER, blacklistThresholdFor('words'))}</select></div>
        </details>
      </div>
      <div class="am-rule-card" data-am-rule-card="spam">
        <div class="am-rule-head"><div class="am-rule-name"><div><b>Anti-spam</b><small>Trop de messages d’affilée.</small></div></div></div>
        <label class="am-rule-setting">Messages en 5 secondes <select class="dash-select" id="am-spam">${Dashboard.presetOptions([[0, 'Désactivé'], [3, '3 messages'], [4, '4 messages'], [5, '5 messages'], [6, '6 messages'], [8, '8 messages'], [10, '10 messages']], s.am_spam ?? 5)}</select></label>
        <label class="am-rule-action">Action<select class="dash-select" id="am-action-spam" data-am-action="spam">${actionOptions('spam')}</select></label>
        <details class="am-rule-more"><summary>Options</summary>
        <label class="am-blacklist-toggle"><input type="checkbox" id="am-blacklist-spam" data-am-blacklist-rule="spam" ${blacklistAfter('spam') ? 'checked' : ''} /><span>Blacklist après sanction</span></label>
        <div class="am-threshold-box"><label>Blacklist après</label><select class="dash-select" data-am-threshold="spam">${Dashboard.presetOptions(Dashboard.PRESETS_PALIER, blacklistThresholdFor('spam'))}</select></div>
        </details>
      </div>
    </div>
    <div class="am-policy-row">
      <label class="am-inline-toggle"><input type="checkbox" id="am-staff" ${s.am_ignore_staff !== 0 ? 'checked' : ''} /><span><b>Ignorer le staff</b></span></label>
      <div class="am-policy-time"><label class="dash-label">Durée du timeout</label><select class="dash-select" id="am-timeout">${Dashboard.presetOptions(Dashboard.PRESETS_MIN, s.am_timeout_min ?? 5, Dashboard.labelMinutes)}</select></div>
    </div>
    <label class="dash-label">Message privé d'avertissement (vide = standard)</label>
    <input class="dash-input" id="am-warn" value="${App.escapeHtml(s.am_warn_text || '')}" placeholder="{reason} · {server}" />
    <details class="am-fold">
      <summary>Avertissements progressifs</summary>
      <div class="am-warning-panel">
      <div class="am-panel-title"><div><b>Avertissements progressifs</b></div><span>1 → 2 → action</span></div>
      <div class="am-warning-grid">
        <div><label class="dash-label">Après combien</label><select class="dash-select" id="am-warn-limit">${Dashboard.presetOptions(Dashboard.PRESETS_PALIER, s.am_warn_limit ?? 2)}</select></div>
        <div><label class="dash-label">Puis</label><select class="dash-select" id="am-warn-action">
          <option value="none" ${s.am_warn_action === 'none' ? 'selected' : ''}>Journal seulement</option>
          <option value="timeout" ${(s.am_warn_action || 'timeout') === 'timeout' ? 'selected' : ''}>⏱️ Timeout</option>
          <option value="kick" ${s.am_warn_action === 'kick' ? 'selected' : ''}>Expulser</option>
          <option value="ban" ${s.am_warn_action === 'ban' ? 'selected' : ''}>Bannir</option>
        </select></div>
        <div><label class="dash-label">Durée du timeout</label><select class="dash-select" id="am-warn-timeout">${Dashboard.presetOptions(Dashboard.PRESETS_MIN, s.am_warn_timeout_min ?? 10, Dashboard.labelMinutes)}</select></div>
      </div>
      </div>
    </details>
    <details class="am-fold">
      <summary>Panneau blacklist</summary>
      <div class="am-blacklist-config">
      <div class="am-panel-title"><div><b>Blacklist des membres</b></div></div>
      <div class="am-blacklist-duration"><div><label class="dash-label">Durée</label><select class="dash-select" id="am-blacklist-duration">${blacklistDurationOptions.join('')}</select></div></div>
      <div class="am-blacklist-grid">
        <div><label class="dash-label">Salon du panneau</label><select class="dash-select" id="am-blacklist-channel">${blacklistChannelOptions.join('')}</select></div>
        <div><label class="dash-label">Titre</label><input class="dash-input" id="am-blacklist-title" maxlength="120" value="${App.escapeHtml(s.am_blacklist_title || '🚫 Membre ajouté à la blacklist')}" placeholder="🚫 Membre ajouté à la blacklist" /><label class="dash-label">Couleur</label><div class="am-blacklist-color"><input type="color" id="am-blacklist-color" value="${/^#[0-9a-fA-F]{6}$/.test(String(s.am_blacklist_color || '')) ? String(s.am_blacklist_color) : '#ED4245'}" /><input class="dash-input" id="am-blacklist-color-text" maxlength="7" value="${App.escapeHtml(/^#[0-9a-fA-F]{6}$/.test(String(s.am_blacklist_color || '')) ? String(s.am_blacklist_color) : '#ED4245')}" aria-label="Code couleur du panneau" /></div></div>
      </div>
      <label class="dash-label">Pied</label><input class="dash-input" id="am-blacklist-footer" maxlength="200" value="${App.escapeHtml(s.am_blacklist_footer || 'Blacklist du serveur · Hoxera')}" placeholder="Blacklist du serveur · Hoxera" />
      </div>
    </details>
    <div class="am-save-row"><span class="am-save-hint">Brouillon sur cet appareil. Publier pour l’appliquer.</span><div class="am-save-actions">${automodDraft ? '<button class="dash-btn dash-btn-danger dash-btn-sm" id="am-clear-draft">Revenir à la version publiée</button>' : ''}<button class="dash-btn dash-btn-sm" id="am-draft">Enregistrer le brouillon</button><button class="dash-save-action dash-btn dash-btn-primary" id="am-save">Publier</button></div></div>`;

  const syncAMStatus = () => {
    const on = c.querySelector('#am-on').checked;
    const mode = c.querySelector('#am-mode').value;
    const status = c.querySelector('#am-status-line');
    const note = c.querySelector('#am-mode-note');
    if (status) status.textContent = !on ? 'Protection désactivée.' : (mode === 'observe' ? 'Observation sans sanction.' : 'Protection active.');
    if (note) note.textContent = mode === 'observe'
      ? 'Rien n’est supprimé ni sanctionné.'
      : 'Les actions des filtres s’appliquent.';
  };
  c.querySelector('#am-on').onchange = syncAMStatus;
  c.querySelector('#am-mode').onchange = syncAMStatus;
  const blacklistColor = c.querySelector('#am-blacklist-color');
  const blacklistColorText = c.querySelector('#am-blacklist-color-text');
  if (blacklistColor && blacklistColorText) {
    blacklistColor.oninput = () => { blacklistColorText.value = blacklistColor.value.toUpperCase(); };
    blacklistColorText.oninput = () => {
      const value = blacklistColorText.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(value)) blacklistColor.value = value;
    };
  }
  const collectAutomodForm = () => {
    const rule_actions = {};
    c.querySelectorAll('[data-am-action]').forEach((select) => { if (select.value !== 'inherit') rule_actions[select.dataset.amAction] = select.value; });
    const blacklist_rules = {};
    c.querySelectorAll('[data-am-blacklist-rule]').forEach((input) => { if (input.checked) blacklist_rules[input.dataset.amBlacklistRule] = true; });
    const blacklist_thresholds = {};
    c.querySelectorAll('[data-am-threshold]').forEach((input) => {
      const count = Math.min(Math.max(parseInt(input.value, 10) || 0, 0), 50);
      if (count > 0) blacklist_thresholds[input.dataset.amThreshold] = count;
    });
    return {      enabled: c.querySelector('#am-on').checked,
      mode: c.querySelector('#am-mode').value,
      links: c.querySelector('#am-links').checked,
      phishing: c.querySelector('#am-phishing').checked,
      phishing_allow: c.querySelector('#am-phishing-allow').value,
      caps: c.querySelector('#am-caps').checked,
      mentions: parseInt(c.querySelector('#am-men').value, 10) || 0,
      spam: parseInt(c.querySelector('#am-spam').value, 10) || 0,
      ignore_staff: c.querySelector('#am-staff').checked,
      warn_text: c.querySelector('#am-warn').value,
      timeout_min: parseInt(c.querySelector('#am-timeout').value, 10) || 5,
      warn_limit: parseInt(c.querySelector('#am-warn-limit').value, 10) || 0,
      warn_action: c.querySelector('#am-warn-action').value,
      warn_timeout_min: parseInt(c.querySelector('#am-warn-timeout').value, 10) || 10,
      rule_actions,
      blacklist_rules,
      blacklist_thresholds,
      blacklist_duration_min: parseInt(c.querySelector('#am-blacklist-duration').value, 10) || 0,
      blacklist_channel: c.querySelector('#am-blacklist-channel').value,
      blacklist_title: c.querySelector('#am-blacklist-title').value,
      blacklist_color: /^#[0-9a-fA-F]{6}$/.test(c.querySelector('#am-blacklist-color-text').value.trim()) ? c.querySelector('#am-blacklist-color-text').value.trim() : '#ED4245',
      blacklist_footer: c.querySelector('#am-blacklist-footer').value,
      native_enabled: document.querySelector('#am-native-on') ? document.querySelector('#am-native-on').checked : (s.am_native_enabled !== 0),
      native_alert_channel: document.querySelector('#am-native-channel') ? document.querySelector('#am-native-channel').value : nativeAlertChannel,
      exempt_roles: [...selectedExemptRoles],
      exempt_channels: [...selectedExemptChannels],
      exempt_users: [...selectedExemptUsers],
      blacklist: blacklistData.map((word) => word.word),
      escalation: collectEscalationForm(),
    };
  };
  const saveAutomodDraft = () => {
    try {
      localStorage.setItem(draftKey, JSON.stringify(collectAutomodForm()));
      App.toast('Brouillon Auto-Mod enregistré sur cet appareil.');
      const status = c.querySelector('#am-status-line');
      if (status) status.textContent = 'Brouillon local enregistré · pas encore publié.';
    } catch { App.toast('Impossible d’enregistrer le brouillon.', 'error'); }
  };
  c.querySelector('#am-draft').onclick = saveAutomodDraft;
  c.querySelector('#am-save').onclick = async () => {
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/automod`, { method: 'PUT', body: collectAutomodForm() });
      try { localStorage.removeItem(draftKey); } catch {}
      App.toast('Auto-modération publiée.');
      syncAMStatus();
      const status = c.querySelector('#am-status-line');
      if (status) status.textContent = 'Configuration publiée et active.';
    } catch (e) { App.toast(e.message, 'error'); }
  };
  const clearDraft = c.querySelector('#am-clear-draft');
  if (clearDraft) clearDraft.onclick = () => {
    try { localStorage.removeItem(draftKey); } catch {}
    App.toast('Configuration publiée restaurée.');
    (Dashboard.renderers[Dashboard.state.module] || Dashboard.renderers.moderation)(content, data);
  };

  // v213 — Barème progressif des sanctions (échelle par règle).
  // Chaque règle peut monter seule : avertir → muet → ban temporaire →
  // ban définitif + blacklist (avec durée). Fenêtre glissante par règle.
  const escRules = [
    { key: 'links', emoji: '', label: 'Liens et invitations' },
    { key: 'caps', emoji: '', label: 'Majuscules' },
    { key: 'mentions', emoji: '', label: 'Mentions excessives' },
    { key: 'words', emoji: '', label: 'Mots interdits' },
    { key: 'spam', emoji: '', label: 'Anti-spam' },
  ];
  const escActionMeta = { delete: 'Supprimer', warn: 'Avertir', timeout: '⏱️ Muet', kick: 'Expulser', ban: 'Bannir' };
  const escDurNames = { 10: '10 min', 30: '30 min', 60: '1 h', 360: '6 h', 1440: '1 jour', 4320: '3 jours', 10080: '7 jours', 43200: '30 jours', 525600: '1 an' };
  const MUTE_MIN = [10, 30, 60, 360, 1440, 4320, 10080, 43200];
  const BAN_MIN = [0, 60, 360, 1440, 4320, 10080, 43200, 525600];
  const BL_MIN = [0, 60, 360, 1440, 4320, 10080, 43200, 525600];
  const durOpts = (selected, zeroLabel, list) => {
    const val = Number(selected) || 0;
    const has = list.some((v) => v === val);
    const opts = list.map((v) => `<option value="${v}" ${val === v ? 'selected' : ''}>${v === 0 ? App.escapeHtml(zeroLabel) : (escDurNames[v] || v + ' min')}</option>`).join('');
    return (has ? '' : `<option value="${val}" selected>Personnalisée : ${val === 0 ? App.escapeHtml(zeroLabel) : ((escDurNames[val] || val) + ' min')}</option>`) + opts;
  };
  const escWindows = [[60, '1 h'], [360, '6 h'], [1440, '24 h'], [4320, '3 jours'], [10080, '7 jours']];
  const defaultEscSteps = () => [
    { after: 1, action: 'warn', minutes: 0, blacklist: false, blacklistMin: 0 },
    { after: 2, action: 'timeout', minutes: 60, blacklist: false, blacklistMin: 0 },
    { after: 3, action: 'ban', minutes: 10080, blacklist: false, blacklistMin: 0 },
    { after: 4, action: 'ban', minutes: 0, blacklist: true, blacklistMin: 0 },
  ];
  const escStored = (() => {
    try {
      const src = automodDraft && automodDraft.escalation
        ? automodDraft.escalation
        : (typeof serverSettings.am_escalation === 'string' ? JSON.parse(serverSettings.am_escalation || '{}') : (serverSettings.am_escalation || {}));
      return (src && src.rules) ? src : { rules: {} };
    } catch { return { rules: {} }; }
  })();
  const escModel = {};
  escRules.forEach((r) => {
    const ent = (escStored.rules || {})[r.key] || {};
    escModel[r.key] = {
      enabled: !!ent.enabled,
      windowMin: Math.min(Math.max(parseInt(ent.windowMin, 10) || 1440, 1), 525600),
      steps: (Array.isArray(ent.steps) && ent.steps.length)
        ? ent.steps.map((st) => ({ after: Math.min(Math.max(parseInt(st.after, 10) || 1, 1), 200), action: escActionMeta[st.action] ? st.action : 'warn', minutes: Math.min(Math.max(parseInt(st.minutes, 10) || 0, 0), 525600), blacklist: !!st.blacklist, blacklistMin: Math.min(Math.max(parseInt(st.blacklistMin, 10) || 0, 0), 525600) }))
        : defaultEscSteps(),
    };
  });

  const escWindowOptions = (selected) => escWindows
    .map(([v, label]) => `<option value="${v}" ${Number(selected) === v ? 'selected' : ''}>${label}</option>`).join('');
  const ce = Dashboard.card(root, 'Barème progressif des sanctions', 'À chaque récidive, le bot monte d’un cran. Désactivé = action simple du filtre.');
  ce.appendChild(App.el(`<div data-esc-box></div>`));
  const escBox = ce.querySelector('[data-esc-box]');
  const renderEsc = () => {
    escBox.innerHTML = escRules.map((r) => {
      const m = escModel[r.key];
      const on = m.enabled;
      const last = m.steps.length ? m.steps[m.steps.length - 1].after : 1;
      return `
      <div style="border:1px solid var(--d-border);border-radius:12px;padding:12px 14px;margin-bottom:10px;background:var(--d-card2)">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
          <span style="font-size:16px">${r.emoji}</span><b style="flex:1;min-width:150px">${r.label}</b>
          <span class="esc-on-row">
            <span style="font-size:13px;color:var(--d-dim)">Barème actif</span>
            <label class="switch"><input type="checkbox" data-esc-on="${App.texte(r.key)}" ${on ? 'checked' : ''} aria-label="Activer le barème ${App.escapeHtml(r.label)}" /><span class="slider"></span></label>
          </span>
        </div>
        ${on ? `
        <div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <label class="dash-label" style="margin:0">Récidives comptées sur</label>
          <select class="dash-select" data-esc-win="${App.texte(r.key)}" style="max-width:220px">${(escWindows.some(([v]) => v === m.windowMin) ? '' : `<option value="${m.windowMin}" selected>Personnalisée (${m.windowMin} min)</option>`) + escWindowOptions(m.windowMin)}</select>
        </div>
        <div data-esc-steps="${App.texte(r.key)}" style="margin-top:8px;display:flex;flex-direction:column;gap:6px"></div>
        <button class="dash-btn dash-btn-sm" data-esc-add="${App.texte(r.key)}" style="margin-top:6px">＋ Ajouter un palier</button>
        <div style="font-size:11px;color:var(--d-dim);margin-top:6px">Enchaînement actuel : ${m.steps.map((st, i) => (i ? ' → ' : '') + st.after + (i === 0 ? 're' : 'e') + ' fois : ' + (escActionMeta[st.action] || st.action) + (st.minutes > 0 ? ' ' + (escDurNames[st.minutes] || st.minutes + ' min') : (st.action === 'ban' ? ' définitif' : '')) + (st.blacklist ? ' + 🚫' : '')).join('')}</div>
        ` : ''}
      </div>`;
    }).join('');
    // Étape par palier
    escRules.forEach((r) => {
      const m = escModel[r.key];
      if (!m.enabled) return;
      const stepsEl = escBox.querySelector(`[data-esc-steps="${App.texte(r.key)}"]`);
      stepsEl.innerHTML = m.steps.map((st, i) => `
        <div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;border:1px dashed var(--d-border);border-radius:8px;padding:8px 10px">
          <span style="color:var(--d-dim);font-size:12px">après</span>
          <select class="dash-select" data-esc-after="${App.texte(r.key)}" data-i="${App.texte(i)}" style="max-width:90px">${Dashboard.presetOptions([[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [8, '8'], [10, '10'], [15, '15'], [20, '20']], st.after)}</select>
          <span style="color:var(--d-dim);font-size:12px">fois →</span>
          <select class="dash-select" data-esc-action="${App.texte(r.key)}" data-i="${App.texte(i)}" style="max-width:170px">${Object.entries(escActionMeta).map(([v, label]) => `<option value="${v}" ${st.action === v ? 'selected' : ''}>${label}</option>`).join('')}</select>
          <span data-esc-dur-wrap="${App.texte(r.key)}" data-i="${App.texte(i)}" ${['timeout', 'ban'].includes(st.action) ? '' : 'style="display:none"'}>
            <select class="dash-select" data-esc-minutes="${App.texte(r.key)}" data-i="${App.texte(i)}" style="max-width:150px">${durOpts(st.minutes, 'Définitif', st.action === 'ban' ? BAN_MIN : MUTE_MIN)}</select>
          </span>
          <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;color:var(--d-dim)"><input type="checkbox" data-esc-bl="${App.texte(r.key)}" data-i="${App.texte(i)}" ${st.blacklist ? 'checked' : ''} />Blacklist</label>
          <span data-esc-blmin-wrap="${App.texte(r.key)}" data-i="${App.texte(i)}" ${st.blacklist ? '' : 'style="display:none"'}>
            <select class="dash-select" data-esc-blmin="${App.texte(r.key)}" data-i="${App.texte(i)}" style="max-width:160px">${durOpts(st.blacklistMin, 'Permanente', BL_MIN)}</select>
          </span>
          <button class="dash-btn dash-btn-danger dash-btn-sm" data-esc-del="${App.texte(r.key)}" data-i="${App.texte(i)}" title="Retirer ce palier">Supprimer</button>
        </div>`).join('');
    });
    // Listeners
    escBox.querySelectorAll('[data-esc-on]').forEach((input) => {
      input.onchange = () => {
        const key = input.dataset.escOn;
        escModel[key].enabled = input.checked;
        if (input.checked && (!escModel[key].steps.length || escModel[key].steps.length === 0)) escModel[key].steps = defaultEscSteps();
        renderEsc();
      };
    });
    escBox.querySelectorAll('[data-esc-win]').forEach((sel) => {
      sel.onchange = () => { escModel[sel.dataset.escWin].windowMin = parseInt(sel.value, 10) || 1440; };
    });
    escBox.querySelectorAll('[data-esc-add]').forEach((btn) => {
      btn.onclick = () => {
        const m = escModel[btn.dataset.escAdd];
        const maxA = m.steps.length ? Math.max(...m.steps.map((x) => x.after)) : 0;
        m.steps.push({ after: maxA + 1, action: 'warn', minutes: 0, blacklist: false, blacklistMin: 0 });
        m.steps.sort((a, b) => a.after - b.after);
        renderEsc();
      };
    });
    escBox.querySelectorAll('[data-esc-after]').forEach((input) => {
      const maj = () => {
        const m = escModel[input.dataset.escAfter];
        if (m.steps[Number(input.dataset.i)]) m.steps[Number(input.dataset.i)].after = Math.min(Math.max(parseInt(input.value, 10) || 1, 1), 200);
      };
      input.oninput = maj;
      input.onchange = maj;
    });
    escBox.querySelectorAll('[data-esc-action]').forEach((sel) => {
      sel.onchange = () => {
        const key = sel.dataset.escAction;
        const i = Number(sel.dataset.i);
        escModel[key].steps[i].action = sel.value;
        if (!['timeout', 'ban'].includes(sel.value)) escModel[key].steps[i].minutes = 0;
        if (sel.value === 'timeout' && escModel[key].steps[i].minutes <= 0) escModel[key].steps[i].minutes = 60;
        renderEsc();
      };
    });
    escBox.querySelectorAll('[data-esc-minutes]').forEach((sel) => {
      sel.onchange = () => {
        const key = sel.dataset.escMinutes;
        escModel[key].steps[Number(sel.dataset.i)].minutes = parseInt(sel.value, 10) || 0;
      };
    });
    escBox.querySelectorAll('[data-esc-bl]').forEach((input) => {
      input.onchange = () => {
        const key = input.dataset.escBl;
        const i = Number(input.dataset.i);
        escModel[key].steps[i].blacklist = input.checked;
        if (!escModel[key].steps[i].blacklistMin) escModel[key].steps[i].blacklistMin = 0;
        renderEsc();
      };
    });
    escBox.querySelectorAll('[data-esc-blmin]').forEach((sel) => {
      sel.onchange = () => {
        const key = sel.dataset.escBlmin;
        escModel[key].steps[Number(sel.dataset.i)].blacklistMin = parseInt(sel.value, 10) || 0;
      };
    });
    escBox.querySelectorAll('[data-esc-del]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.escDel;
        escModel[key].steps.splice(Number(btn.dataset.i), 1);
        if (!escModel[key].steps.length) escModel[key].steps = defaultEscSteps();
        renderEsc();
      };
    });
  };
  renderEsc();
  const collectEscalationForm = () => {
    const rules = {};
    escRules.forEach((r) => {
      const m = escModel[r.key];
      if (!m.enabled) return;
      rules[r.key] = {
        enabled: true,
        windowMin: m.windowMin,
        steps: [...m.steps].sort((a, b) => a.after - b.after).map((st) => ({ after: st.after, action: st.action, minutes: st.minutes, blacklist: st.blacklist, blacklistMin: st.blacklistMin })),
      };
    });
    return { rules };
  };

  // Miroir officiel Discord : les règles natives restent en alerte
  // uniquement ; les sanctions avancées continuent d’être appliquées par Hoxera.
  const cNative = Dashboard.card(root, 'Auto-Mod officiel Discord', 'Badge Discord « Uses AutoMod ». Alertes seulement, pas de double sanction.');
  cNative.classList.add('am-native-card');
  cNative.innerHTML += `
    <div class="am-native-hero"><div class="am-native-copy"><span class="am-native-icon"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M7.2 18.4h9.4a3.8 3.8 0 0 0 .4-7.6 5.6 5.6 0 0 0-10.6-1.4 3.9 3.9 0 0 0 .4 9Z"/></svg></span><div><b>Miroir officiel actif</b><small>Règles natives en alerte, sans double sanction.</small></div></div><label class="am-native-toggle"><span>Activer</span><input type="checkbox" id="am-native-on" ${s.am_native_enabled !== 0 ? 'checked' : ''} /><i></i></label></div>
    <div class="am-native-grid"><div><label class="dash-label">Salon des alertes</label><select class="dash-select" id="am-native-channel">${nativeChannelOptions.join('')}</select></div><div class="am-native-status" id="am-native-status"><span class="am-native-status-dot"></span><div><b>Lecture des règles Discord…</b><small>Vérification en cours</small></div></div></div>
    <div class="am-native-actions"><button class="dash-btn dash-btn-primary" id="am-native-sync">Synchroniser avec Discord</button></div>`;
  const nativeStatusBox = cNative.querySelector('#am-native-status');
  const renderNativeStatus = async () => {
    try {
      const nativeStatus = await App.api(`/bots/${bot.id}/guilds/${guildId}/automod/native`);
      const count = Number(nativeStatus.nativeRules) || 0;
      nativeStatusBox.innerHTML = nativeStatus.badgeEligible
        ? `<span class="am-native-status-dot is-ok"></span><div><b>Seuil Auto-Mod atteint</b><small>${App.pluriel(count, 'règle native détectée', 'règles natives détectées')} par Discord.</small></div>`
        : `<span class="am-native-status-dot ${nativeStatus.ok ? '' : 'is-warn'}"></span><div><b>${nativeStatus.ok ? App.pluriel(count, 'règle native active', 'règles natives actives') : 'Synchronisation à vérifier'}</b><small>${nativeStatus.ok ? `${App.pluriel(Math.max(0, 100 - count), 'règle native manquante', 'règles natives manquantes')}(s) pour le seuil indicatif.` : App.escapeHtml(nativeStatus.error || 'Choisissez un salon d’alerte et synchronisez.')}</small></div>`;
    } catch (e) {
      nativeStatusBox.innerHTML = `<span class="am-native-status-dot is-warn"></span><div><b>API Discord indisponible</b><small>${App.escapeHtml(e.message)}</small></div>`;
    }
  };
  renderNativeStatus();
  cNative.querySelector('#am-native-sync').onclick = async () => {
    const syncButton = cNative.querySelector('#am-native-sync');
    syncButton.disabled = true; syncButton.textContent = 'Synchronisation…';
    try {
      const result = await App.api(`/bots/${bot.id}/guilds/${guildId}/automod/native/sync`, { method: 'POST', body: { enabled: cNative.querySelector('#am-native-on').checked, alert_channel: cNative.querySelector('#am-native-channel').value } });
      if (result.ok) App.toast(`Auto-Mod officiel synchronisé : ${App.pluriel(result.created || 0, 'règle créée', 'règles créées')}, ${App.pluriel(result.updated || 0, 'mise à jour', 'mises à jour')}.`);
      else App.toast(result.error || 'Synchronisation Auto-Mod officielle impossible.', 'error');
      renderNativeStatus();
    } catch (e) { App.toast(e.message, 'error'); }
    syncButton.disabled = false; syncButton.textContent = 'Synchroniser avec Discord';
  };

  // Membres actuellement blacklistés sur ce serveur.
  const cMemberBlacklist = Dashboard.card(root, `Membres blacklistés <span class="am-blacklist-count">${memberBlacklistData.length}</span>`, 'Membres bloqués sur ce serveur.');
  cMemberBlacklist.classList.add('am-member-blacklist-card');
  const memberBlacklistBox = App.el(`<div class="am-member-blacklist-list"></div>`);
  cMemberBlacklist.appendChild(memberBlacklistBox);
  const blacklistRuleLabels = { links: 'Liens', caps: 'Majuscules', mentions: 'Mentions', words: 'Mots interdits', spam: 'Spam' };
  const blacklistActionLabels = { legacy: 'Action historique', delete: 'Message supprimé', warn: 'Avertissement', timeout: 'Timeout', kick: 'Expulsion', ban: 'Bannissement' };
  const sourceChannelName = (id) => {
    const channel = channelList.find((item) => String(item.id) === String(id));
    return channel ? `#${channel.name}` : (id ? 'Salon introuvable' : 'Salon inconnu');
  };
  const blacklistTriggerText = (entry) => entry.trigger_type === 'threshold'
    ? `${entry.trigger_count || 0}/${entry.threshold || 0} sanctions identiques`
    : 'Blacklist immédiate';
  const blacklistExpiryText = (entry) => Number(entry.expires_at) > 0
    ? `expire le ${new Date(Number(entry.expires_at)).toLocaleString('fr-FR')}`
    : 'permanente';
  const renderMemberBlacklist = () => {
    memberBlacklistBox.innerHTML = '';
    const count = cMemberBlacklist.querySelector('.am-blacklist-count');
    if (count) count.textContent = String(memberBlacklistData.length);
    if (!memberBlacklistData.length) {
      memberBlacklistBox.appendChild(App.el(`<div class="am-blacklist-empty"><span>${App.glyphe('coche', { taille: 16 })}</span><div><b>Aucun membre blacklisté</b><small>Les membres ajoutés après une sanction apparaîtront ici.</small></div></div>`));
      return;
    }
    memberBlacklistData.forEach((entry) => {
      const row = App.el(`
        <div class="am-member-blacklist-row">
          <span class="am-member-blacklist-icon"><svg class="ico-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M6.2 17.8 17.8 6.2"/></svg></span>
          <div class="am-member-blacklist-copy"><b>${App.escapeHtml(entry.user_tag || entry.user_id || 'Membre inconnu')}</b><small>${App.escapeHtml(blacklistRuleLabels[entry.rule] || entry.rule || 'Auto-Mod')} · ${App.escapeHtml(blacklistActionLabels[entry.action] || entry.action || 'Action')} · ${App.escapeHtml(sourceChannelName(entry.source_channel_id))}</small><small>${App.escapeHtml(blacklistTriggerText(entry))} · ${App.escapeHtml(blacklistExpiryText(entry))}</small><small>${App.escapeHtml(entry.reason || 'Aucune raison')} · ${App.escapeHtml(entry.created_at || '')}</small></div>
          <button class="dash-btn dash-btn-danger dash-btn-sm" data-remove-blacklist="${App.escapeHtml(entry.user_id || '')}" title="Retirer de la blacklist">Retirer</button>
        </div>`);
      row.querySelector('[data-remove-blacklist]').onclick = async () => {
        if (!(await App.confirm(`Retirer ${entry.user_tag || entry.user_id || 'ce membre'} de la blacklist de ce serveur ?`))) return;
        try {
          await App.api(`/bots/${bot.id}/guilds/${guildId}/automod/blacklist/${encodeURIComponent(entry.user_id)}`, { method: 'DELETE' });
          const index = memberBlacklistData.indexOf(entry);
          if (index >= 0) memberBlacklistData.splice(index, 1);
          renderMemberBlacklist();
          App.toast('Membre retiré de la blacklist.');
        } catch (e) { App.toast(e.message, 'error'); }
      };
      memberBlacklistBox.appendChild(row);
    });
  };
  renderMemberBlacklist();

  // Exceptions configurables (rôles, salons et membres)
  const cExceptions = Dashboard.card(root, 'Exceptions et zones de confiance', 'Rôles, salons et membres ignorés par les filtres.');
  cExceptions.classList.add('am-exceptions-card');
  cExceptions.innerHTML += `
    <div class="am-exception-grid">
      <div><label class="dash-label">Rôles ignorés</label><div class="am-choice-list" id="am-exempt-roles"></div></div>
      <div><label class="dash-label">Salons ignorés</label><div class="am-choice-list" id="am-exempt-channels"></div></div>
    </div>
    <div style="margin-top:14px"><label class="dash-label">Membres ignorés</label><div class="am-choice-list" id="am-exempt-users"></div></div>
    <div class="am-help">Ajoutez-les avec le menu ; un filtre absent de Discord est signalé comme introuvable.</div>`;
  Dashboard.renderDiscordMultiSelect(cExceptions.querySelector('#am-exempt-roles'), {
    items: rolesList,
    selected: selectedExemptRoles,
    icon: '🛡️',
    placeholder: 'Ajouter un rôle à ignorer',
    emptyText: 'Aucun rôle reçu de Discord.',
    selectedEmptyText: 'Aucun rôle ignoré.',
    selectedClass: 'am-choice',
  });
  Dashboard.renderDiscordMultiSelect(cExceptions.querySelector('#am-exempt-channels'), {
    items: channelList,
    selected: selectedExemptChannels,
    icon: '💬',
    placeholder: 'Ajouter un salon à ignorer',
    emptyText: 'Aucun salon textuel reçu de Discord.',
    selectedEmptyText: 'Aucun salon ignoré.',
    selectedClass: 'am-choice',
  });
  Dashboard.renderDiscordMultiSelect(cExceptions.querySelector('#am-exempt-users'), {
    items: automodMembers,
    selected: selectedExemptUsers,
    icon: '👤',
    placeholder: 'Ajouter un membre à ignorer',
    emptyText: 'Aucun membre reçu de Discord.',
    selectedEmptyText: 'Aucun membre ignoré.',
    selectedClass: 'am-choice',
  });

  // Résumé des actions réelles et des observations
  const cSummary = Dashboard.card(root, 'Activité Auto-Mod', 'Actions et observations.');
  cSummary.classList.add('am-summary-card');
  const summaryBox = App.el(`<div class="am-summary-loading">Chargement des statistiques…</div>`);
  cSummary.appendChild(summaryBox);
  (async () => {
    try {
      const stats = await App.api(`/bots/${bot.id}/guilds/${guildId}/automod/summary`);
      const ruleLabels = { links: 'Liens', caps: 'Majuscules', mentions: 'Mentions', words: 'Mots', spam: 'Spam', unknown: 'Autre' };
      const topRules = (stats.byRule || []).slice(0, 5).map((entry) => `<span class="am-summary-tag">${ruleLabels[entry.rule] || App.escapeHtml(entry.rule)} <b>${entry.count}</b></span>`).join('') || '<span class="am-help">Aucune action enregistrée.</span>';
      summaryBox.innerHTML = `<div class="am-summary-stats"><div><b>${stats.today || 0}</b><small>Aujourd’hui</small></div><div><b>${stats.enforced || 0}</b><small>Actions appliquées</small></div><div><b>${stats.observed || 0}</b><small>Observations</small></div><div><b>${stats.total || 0}</b><small>Total</small></div></div><div class="am-summary-label">Règles les plus déclenchées</div><div class="am-summary-tags">${App.assainir(topRules)}</div>`;
    } catch { summaryBox.innerHTML = '<div class="am-help">Les statistiques apparaîtront dès la première action du bot.</div>'; }
  })();

  // Simulation sans risque : aucun message Discord n'est envoyé.
  const cSim = Dashboard.card(root, 'Simulateur sans risque', 'Testez une phrase. Rien n’est envoyé sur Discord.');
  cSim.classList.add('am-simulator-card');
  cSim.innerHTML += `
    <textarea class="dash-input am-sim-text" id="am-sim-content" rows="3" maxlength="2000" placeholder="Écrivez ici un message à analyser… Ex : https://exemple.com"></textarea>
    <div class="am-sim-controls"><select class="dash-select" id="am-sim-channel"><option value="">— Salon —</option>${channelList.map((channel) => `<option value="${App.escapeHtml(channel.id)}">#${App.escapeHtml(channel.name)}</option>`).join('')}</select><select class="dash-select" id="am-sim-spam" title="Rafale simulée">${Dashboard.presetOptions([[0, 'Pas de rafale'], [3, '3 messages'], [5, '5 messages'], [8, '8 messages'], [10, '10 messages']], 0)}</select><button class="dash-btn dash-btn-primary" id="am-sim-go">Analyser</button></div>
    <div id="am-sim-result" class="am-sim-result"></div>`;
  cSim.querySelector('#am-sim-go').onclick = async () => {
    const contentValue = cSim.querySelector('#am-sim-content').value.trim();
    const resultBox = cSim.querySelector('#am-sim-result');
    const button = cSim.querySelector('#am-sim-go');
    if (!contentValue) { resultBox.innerHTML = '<div class="am-result neutral">Écrivez un message avant de lancer l’analyse.</div>'; return; }
    button.disabled = true; button.textContent = '⏳ Analyse…';
    try {
      const channelId = cSim.querySelector('#am-sim-channel').value;
      const channel = channelList.find((item) => item.id === channelId);
      const result = await App.api(`/bots/${bot.id}/guilds/${guildId}/automod/simulate`, { method: 'POST', body: { content: contentValue, channel_id: channelId, channel_name: channel ? channel.name : '', spam_count: parseInt(cSim.querySelector('#am-sim-spam').value, 10) || 0 } });
      if (!result.enabled) resultBox.innerHTML = '<div class="am-result neutral">Auto-modération désactivée : aucune règle ne sera appliquée.</div>';
      else if (result.exempt) resultBox.innerHTML = '<div class="am-result neutral">Ce message serait ignoré car le salon, le rôle ou le membre est dans les exceptions.</div>';
      else if (!result.matched) resultBox.innerHTML = '<div class="am-result success">Aucun filtre ne détecte ce message.</div>';
      else if (result.mode === 'observe') resultBox.innerHTML = `<div class="am-result observe">Règle détectée : <b>${App.escapeHtml(result.rule)}</b><br/>Mode observation : le message serait conservé et aucune sanction ne serait appliquée.</div>`;
      else resultBox.innerHTML = `<div class="am-result ${result.action === 'ban' ? 'danger' : 'warning'}">${result.action === 'legacy' ? '' : ''} Règle détectée : <b>${App.escapeHtml(result.rule)}</b><br/>Action prévue : <b>${App.escapeHtml(actionLabels[result.action] || result.action)}</b><br/><small>${App.escapeHtml(result.reason || '')}</small></div>`;
    } catch (e) { resultBox.innerHTML = `<div class="am-result danger">${App.escapeHtml(e.message)}</div>`; }
    button.disabled = false; button.textContent = 'Analyser';
  };

  // Permissions réelles du bot sur ce serveur
  const cPerm = Dashboard.card(root, 'Permissions du bot sur ce serveur', 'Vérifié auprès de Discord.');
  const permBox = App.el(`<div class="desc">Vérification en cours…</div>`);
  cPerm.appendChild(permBox);
  (async () => {
    try {
      const p = await App.api(`/bots/${bot.id}/guilds/${guildId}/permissions`);
      if (!p.online) { permBox.innerHTML = `<div class="desc">Bot hors ligne · les permissions seront vérifiées à son retour.</div>`; return; }
      if (!p.perms) { permBox.innerHTML = `<div class="desc">Serveur introuvable pour le bot.</div>`; return; }
      const items = [
        ['manageMessages', 'Supprimer les messages', 'l\'auto-mod peut effacer les messages'],
        ['moderateMembers', '⏱ Mettre en timeout', 'l\'anti-spam peut punir'],
        ['manageChannels', 'Gérer les salons', 'tickets et salons vocaux temporaires'],
        ['kickMembers', 'Expulser des membres', 'sanctions'],
        ['banMembers', 'Bannir des membres', 'sanctions'],
        ['administrator', 'Administrateur', 'toutes les permissions'],
      ];
      permBox.innerHTML = items.map(([k, label, desc]) => `
        <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid #222434">
          <span style="font-size:16px">${p.perms[k] ? '' : ''}</span>
          <div style="flex:1;min-width:0"><b style="font-size:14px">${label}</b><div class="m-meta">${desc}</div></div>
          ${p.perms[k] ? '<span class="dash-badge ok">OK</span>' : '<span class="dash-badge bad">Manquante</span>'}
        </div>`).join('');
      if (!p.perms.manageMessages && !p.perms.administrator) {
        permBox.insertAdjacentHTML('beforeend', `<div class="desc" style="margin:10px 0 0;color:var(--d-yellow)">Sans « Supprimer les messages », l'auto-mod ne peut pas effacer les messages : réinvite le bot avec les permissions demandées.</div>`);
      }
    } catch (e) { permBox.innerHTML = `<div class="desc">Vérification impossible : ${App.escapeHtml(e.message)}</div>`; }
  })();

  // Test réel de l'auto-mod
  const textChannelsAm = (data.channels || []).filter((ch) => !ch.category && !ch.voice);
  const cTest = Dashboard.card(root, 'Tester l\'auto-mod', 'Message piégé réel. Le simulateur ci-dessus ne touche à rien.');
  cTest.innerHTML += `
    <label class="dash-label">Salon du test</label>
    <select class="dash-select" id="am-test-ch">${textChannelsAm.map((ch) => `<option value="${App.texte(ch.id)}">#${App.escapeHtml(ch.name)}</option>`).join('')}</select>
    <label class="dash-label">Type de piège</label>
    <select class="dash-select" id="am-test-type">
      <option value="link">Lien interdit</option>
      <option value="caps">MAJUSCULES</option>
      <option value="mentions">Mentions en trop</option>
      <option value="word">Mot interdit</option>
      <option value="spam">Rafale (spam)</option>
    </select>
    <div style="display:flex;gap:8px;margin-top:12px">
      <button class="dash-btn dash-btn-primary" id="am-test-go">Lancer le test</button>
    </div>
    <div id="am-test-result" style="margin-top:12px"></div>`;
  cTest.querySelector('#am-test-go').onclick = async () => {
    const resBox = cTest.querySelector('#am-test-result');
    const go = cTest.querySelector('#am-test-go');
    resBox.innerHTML = `<div class="desc">Test en cours… regardez le salon <#${App.texte(cTest.querySelector('#am-test-ch').value)}> !</div>`;
    go.disabled = true;
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/automod/test`, { method: 'POST', body: {
        channel_id: cTest.querySelector('#am-test-ch').value,
        type: cTest.querySelector('#am-test-type').value,
      }});
      if (r.hint === 'mentions_off') resBox.innerHTML = `<div class="desc">ℹ️ La limite de mentions est à 0 (illimité) — rien à tester pour ce filtre.</div>`;
      else if (r.hint === 'no_words') resBox.innerHTML = `<div class="desc">ℹ️ Ajoutez d'abord un mot dans la liste noire, puis relancez le test.</div>`;
      else if (r.observed) resBox.innerHTML = `<div style="padding:12px;border:1px solid rgba(254,231,92,.4);border-radius:8px;background:rgba(254,231,92,.08)"><b>Mode observation actif.</b> La règle a été détectée, mais aucun message n'a été supprimé et aucune sanction n'a été appliquée.</div>`;
      else if (r.acted && r.deleted) resBox.innerHTML = `<div style="padding:12px;border:1px solid rgba(59,165,93,.4);border-radius:8px;background:rgba(59,165,93,.08)"><b>L'auto-mod fonctionne !</b> Le message a été supprimé (raison : ${App.escapeHtml(r.reason || '—')}).</div>`;
      else if (r.acted) resBox.innerHTML = `<div style="padding:12px;border:1px solid rgba(254,231,92,.4);border-radius:8px;background:rgba(254,231,92,.08)"><b>Détecté mais pas supprimé.</b> Vérifie la carte « Permissions du bot » ci-dessus : il lui faut « Supprimer les messages ».</div>`;
      else resBox.innerHTML = `<div style="padding:12px;border:1px solid rgba(237,66,69,.4);border-radius:8px;background:rgba(237,66,69,.08)"><b>Le bot n'a pas réagi.</b> Vérifie que l'auto-mod est activé, que le filtre testé est coché, et que le salon du test n'est pas exclu.</div>`;
    } catch (e) { resBox.innerHTML = `<div style="padding:12px;border:1px solid rgba(237,66,69,.4);border-radius:8px;background:rgba(237,66,69,.08)">${App.escapeHtml(e.message)}</div>`; }
    go.disabled = false;
  };

  // Centre des avertissements : la progression reste visible même si le
  // message public est automatiquement retiré après 24 heures.
  const cWarnings = Dashboard.card(root, 'Centre des avertissements', 'Historique staff et Auto-Mod.');
  const warningFilters = App.el(`<div class="am-warning-filters"><button class="am-filter active" data-warning-filter="all">Tous</button><button class="am-filter" data-warning-filter="automod">Auto-Mod</button><button class="am-filter" data-warning-filter="staff">Staff</button><button class="am-filter" data-warning-filter="recent">24 h</button></div>`);
  const warningBox = App.el(`<div class="desc">Chargement des avertissements…</div>`);
  cWarnings.appendChild(warningFilters);
  cWarnings.appendChild(warningBox);
  let warningFilter = 'all';
  warningFilters.querySelectorAll('[data-warning-filter]').forEach((button) => {
    button.onclick = () => {
      warningFilter = button.dataset.warningFilter;
      warningFilters.querySelectorAll('[data-warning-filter]').forEach((item) => item.classList.toggle('active', item === button));
      renderWarnings();
    };
  });
  const renderWarnings = async () => {
    try {
      const payload = await App.api(`/bots/${bot.id}/guilds/${guildId}/warnings`);
      const warningRows = payload.warnings || [];
      const summary = payload.summary || [];
      const cfg = payload.config || {};
      if (!warningRows.length) {
        warningBox.innerHTML = `<div class="dash-empty" style="padding:16px 4px">Aucun avertissement enregistré pour le moment.</div>`;
        return;
      }
      const actionLabel = (action) => ({ timeout: '⏳ timeout', kick: 'expulsion', ban: 'bannissement', warn: 'avertissement' }[action] || 'avertissement');
      const summaryHtml = summary.length ? `
        <div style="font-size:12px;color:var(--d-dim);margin-bottom:8px">Membres concernés · palier configuré : <b>${cfg.limit || 'désactivé'}</b>${cfg.action && cfg.action !== 'none' ? ` → ${App.escapeHtml(actionLabel(cfg.action))}` : ''}</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin-bottom:14px">
          ${summary.slice(0, 8).map((s) => `<div style="display:flex;align-items:center;gap:8px;padding:10px 11px;border:1px solid var(--d-border);border-radius:12px;background:rgba(88,101,242,.06)">
            <span style="font-size:18px">${App.glyphe('alerte', { taille: 16 })}</span><div style="flex:1;min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${App.escapeHtml(s.user_tag)}</b><span style="font-size:12px;color:var(--d-dim)">${App.pluriel(s.count, 'actif', 'actifs')}${s.history_count ? ` · ${App.pluriel(s.history_count, 'historique', 'historiques')}` : ''}</span></div>
            <button class="dash-btn dash-btn-danger dash-btn-sm" data-clear-warnings="${App.escapeHtml(s.user_id)}" title="Réinitialiser">Réinitialiser</button>
          </div>`).join('')}
        </div>` : '';
      const visibleWarnings = warningRows.filter((warning) => {
        if (warningFilter === 'automod') return warning.source === 'automod';
        if (warningFilter === 'staff') return warning.source !== 'automod';
        if (warningFilter === 'recent') return Date.now() - new Date(warning.created_at || 0).getTime() <= 24 * 60 * 60 * 1000;
        return true;
      });
      const listHtml = visibleWarnings.slice(0, 30).map((w) => {
        const isAuto = w.source === 'automod';
        const level = isAuto && w.warning_no ? `${w.warning_no}${cfg.limit ? '/' + cfg.limit : ''}` : 'staff';
        const origin = isAuto ? 'Auto-mod' : 'Staff';
        const action = w.action && w.action !== 'warn' ? ` · ${actionLabel(w.action)}` : '';
        const channel = w.channel_name ? ` · #${w.channel_name}` : '';
        return `<div style="display:flex;align-items:flex-start;gap:10px;padding:10px 4px;border-bottom:1px solid var(--d-border)">
          <span style="min-width:38px;text-align:center;padding:5px 4px;border-radius:8px;background:${isAuto && Number(w.warning_no) >= Number(cfg.limit || 999999) ? 'rgba(237,66,69,.18)' : 'rgba(254,231,92,.14)'};font-size:11px;font-weight:800">${App.escapeHtml(String(level))}</span>
          <div style="flex:1;min-width:0"><b>${App.escapeHtml(w.user_tag || w.user_id)}</b><div class="m-meta">${origin}${action}${channel} · ${App.escapeHtml(w.reason || 'Aucune raison')} · ${App.escapeHtml(String(w.created_at || '').replace('T', ' '))}</div></div>
        </div>`;
      }).join('');
      warningBox.innerHTML = summaryHtml + `<div style="font-size:12px;color:var(--d-dim);margin:4px 0 6px">Dernières actions</div>${listHtml || '<div class="am-help">Aucun avertissement pour ce filtre.</div>'}`;
      warningBox.querySelectorAll('[data-clear-warnings]').forEach((btn) => {
        btn.onclick = async () => {
          if (!(await App.confirm('Réinitialiser tous les avertissements de ce membre ?'))) return;
          try {
            await App.api(`/bots/${bot.id}/guilds/${guildId}/warnings/${btn.dataset.clearWarnings}`, { method: 'DELETE' });
            App.toast('Avertissements réinitialisés.');
            renderWarnings();
          } catch (e) { App.toast(e.message, 'error'); }
        };
      });
    } catch (e) {
      warningBox.innerHTML = `<div class="desc">Historique des avertissements indisponible : ${App.escapeHtml(e.message)}</div>`;
    }
  };
  renderWarnings();

  // Bouclier anti-raid automatique
  const cRaid = Dashboard.card(root, 'Bouclier anti-raid', 'Trop d’arrivées d’un coup → verrouillage.');
  const raidBox = App.el(`<div class="desc">Chargement…</div>`);
  cRaid.appendChild(raidBox);
  (async () => {
    try {
      const st = await App.api(`/bots/${bot.id}/guilds/${guildId}/antiraid/state`);
      const cfg = st.config || {};
      raidBox.innerHTML = `
        <label class="dash-label">Armer le bouclier</label>
        <label class="switch"><input type="checkbox" id="raid-on" ${cfg.enabled ? 'checked' : ''} /><span class="slider"></span></label>
        <div class="dash-fields-grid" style="margin-top:10px">
          <div><label class="dash-label">Seuil (arrivées)</label><select class="dash-select" id="raid-th">${Dashboard.presetOptions([[5, '5'], [8, '8'], [10, '10'], [15, '15'], [20, '20'], [30, '30'], [50, '50']], cfg.threshold ?? 10)}</select></div>
          <div><label class="dash-label">Fenêtre</label><select class="dash-select" id="raid-win">${Dashboard.presetOptions(Dashboard.PRESETS_SEC, cfg.window ?? 30, Dashboard.labelSecondes)}</select></div>
          <div><label class="dash-label">Action</label><select class="dash-select" id="raid-act">
            <option value="lockdown" ${cfg.action === 'lockdown' ? 'selected' : ''}>Verrouiller les salons</option>
            <option value="alert" ${cfg.action === 'alert' ? 'selected' : ''}>Alerter seulement</option>
          </select></div>
          <div><label class="dash-label">Réouverture auto</label><select class="dash-select" id="raid-unlock">${Dashboard.presetOptions([[0, 'Manuelle'], ...Dashboard.PRESETS_MIN], cfg.unlockMin ?? 0, Dashboard.labelMinutes)}</select></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button class="dash-save-action dash-btn dash-btn-primary" id="raid-save" style="flex:1">Enregistrer les filtres</button>
          <button class="dash-btn" id="raid-test" style="flex:1">Tester (verrouille 1 min)</button>
        </div>
        <div id="raid-status" style="margin-top:10px"></div>`;
      const statusEl = cRaid.querySelector('#raid-status');
      if (st.raid) {
        const when = new Date(st.raid.triggeredAt).toLocaleString('fr-FR');
        statusEl.innerHTML = `<div style="padding:10px 12px;border:1px solid rgba(237,66,69,.4);border-radius:8px;background:rgba(237,66,69,.08);font-size:13px"><b>Raid détecté</b> le ${App.texte(when)} — ${Number(st.raid.count) || 0} arrivées en ${Number(st.raid.window) || 0}s (${st.raid.action === 'lockdown' ? st.raid.locked + ' salon(s) verrouillé(s)' : 'alerte'})${st.raid.unlockAt ? ' · réouverture auto programmée' : ''}<br/><button class="dash-btn dash-btn-sm" id="raid-unlock-now" style="margin-top:8px">Rouvrir maintenant</button></div>`;
        cRaid.querySelector('#raid-unlock-now').onclick = async () => {
          try { await App.api(`/bots/${bot.id}/guilds/${guildId}/antiraid/unlock`, { method: 'POST' }); App.toast('Serveur réouvert.'); (Dashboard.renderers[Dashboard.state.module] || Dashboard.renderers.moderation)(content, data); }
          catch (e) { App.toast(e.message, 'error'); }
        };
      } else if (st.lockdown && st.lockdown.locked) {
        statusEl.innerHTML = `<div style="padding:10px 12px;border:1px solid rgba(254,231,92,.4);border-radius:8px;background:rgba(254,231,92,.08);font-size:13px">Le serveur est verrouillé (${Number(st.lockdown.channels.length) || 0} salon(s)). <button class="dash-btn dash-btn-sm" id="raid-unlock-now" style="margin-top:8px">Rouvrir</button></div>`;
        cRaid.querySelector('#raid-unlock-now').onclick = async () => {
          try { await App.api(`/bots/${bot.id}/guilds/${guildId}/antiraid/unlock`, { method: 'POST' }); App.toast('Serveur réouvert.'); (Dashboard.renderers[Dashboard.state.module] || Dashboard.renderers.moderation)(content, data); }
          catch (e) { App.toast(e.message, 'error'); }
        };
      } else {
        statusEl.innerHTML = `<div class="desc" style="margin:0">${cfg.enabled ? 'Bouclier armé · le serveur est protégé.' : 'Bouclier désarmé.'}</div>`;
      }
      cRaid.querySelector('#raid-save').onclick = async (e) => {
        const bouton = e.currentTarget;
        try {
          await App.api(`/bots/${bot.id}/guilds/${guildId}/antiraid`, { method: 'PUT', body: {
            enabled: cRaid.querySelector('#raid-on').checked,
            threshold: parseInt(cRaid.querySelector('#raid-th').value, 10) || 10,
            window: parseInt(cRaid.querySelector('#raid-win').value, 10) || 30,
            action: cRaid.querySelector('#raid-act').value,
            unlock_min: parseInt(cRaid.querySelector('#raid-unlock').value, 10) || 0,
          }});
          App.retourEnregistrement(bouton);
          App.toast('Bouclier anti-raid enregistré.');
          (Dashboard.renderers[Dashboard.state.module] || Dashboard.renderers.moderation)(content, data);
        } catch (e) { App.toast(e.message, 'error'); }
      };
      cRaid.querySelector('#raid-test').onclick = async () => {
        try {
          App.toast('Raid simulé : le serveur se verrouille 1 minute…');
          const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/antiraid/test`, { method: 'POST' });
          App.toast(r.action === 'lockdown' ? `${r.locked} salon(s) verrouillé(s) — réouverture auto dans 1 min !` : 'Alerte de raid envoyée !');
          (Dashboard.renderers[Dashboard.state.module] || Dashboard.renderers.moderation)(content, data);
        } catch (e) { App.toast(e.message, 'error'); }
      };
    } catch (e) { raidBox.innerHTML = `<div class="desc">Bouclier indisponible : ${App.escapeHtml(e.message)}</div>`; }
  })();

  const c2 = Dashboard.card(root, 'Liste noire', 'Mots interdits. Un mot retiré ne sanctionne plus.');
  c2.appendChild(App.el(`<div id="bl-list"></div>`));
  c2.appendChild(App.el(`<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center"><button class="dash-btn dash-btn-sm" id="bl-add">＋ Ajouter un mot</button><button class="dash-save-action dash-btn dash-btn-primary dash-btn-sm" id="bl-save">Enregistrer la liste noire</button></div>`));
  const persistBlacklistWords = async () => {
    const words = blacklistData.map((row) => String(row.word || '').trim()).filter((w) => w.length >= 2);
    const result = await App.api(`/bots/${bot.id}/guilds/${guildId}/automod/words`, { method: 'PUT', body: { words } });
    const saved = Array.isArray(result && result.words) ? result.words : words.map((w) => w.toLowerCase());
    blacklistData.length = 0;
    saved.forEach((word) => blacklistData.push({ word }));
    data.blacklist = saved.slice();
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          parsed.blacklist = saved.slice();
          localStorage.setItem(draftKey, JSON.stringify(parsed));
        }
      }
    } catch {}
    return saved;
  };
  const renderBl = () => {
    const el = c2.querySelector('#bl-list');
    el.innerHTML = '';
    if (!blacklistData.length) el.appendChild(App.el(`<div class="dash-empty">Aucun mot interdit.</div>`));
    blacklistData.forEach((w, i) => {
      // v400 — l'input gardait sa largeur naturelle et écrasait le bouton
      // (61 px pour un libellé qui en demande 79) : « Supprimer » sortait
      // rogné. On donne au champ tout l'espace restant, jamais au bouton.
      const row = App.el(`<div style="display:flex;gap:8px;margin-bottom:8px;align-items:center">
        <input class="dash-input" style="flex:1 1 auto;min-width:0" value="${App.escapeHtml(w.word)}" placeholder="mot interdit" />
        <button class="dash-btn dash-btn-danger dash-btn-sm" style="flex:0 0 auto" type="button" aria-label="Retirer ce mot">Supprimer</button></div>`);
      row.querySelector('input').addEventListener('input', (e) => { w.word = e.target.value; });
      row.querySelector('button').onclick = async () => {
        const removed = blacklistData.splice(i, 1)[0];
        renderBl();
        try {
          await persistBlacklistWords();
          App.toast('Mot retiré. Il ne sera plus sanctionné.');
        } catch (e) {
          blacklistData.splice(i, 0, removed);
          renderBl();
          App.toast(e.message, 'error');
        }
      };
      el.appendChild(row);
    });
  };
  renderBl();
  c2.querySelector('#bl-add').onclick = () => { blacklistData.push({ word: '' }); renderBl(); };
  c2.querySelector('#bl-save').onclick = async () => {
    try {
      await persistBlacklistWords();
      renderBl();
      App.toast('Liste noire enregistrée.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  const sanctionsData = sanctions.map((x) => ({ name: x.name, action: x.action, duration: x.duration, message: x.message }));
  const c3 = Dashboard.card(root, 'Sanctions prédéfinies', 'Sur Discord : /sanction @membre nom.');
  c3.appendChild(App.el(`<div id="sanc-list"></div>`));
  c3.appendChild(App.el(`<button class="dash-btn dash-btn-sm" id="sanc-add" style="margin-top:8px">＋ Ajouter une sanction</button>`));
  const renderSanc = () => {
    const el = c3.querySelector('#sanc-list');
    el.innerHTML = '';
    if (!sanctionsData.length) el.appendChild(App.el(`<div class="dash-empty">Aucune sanction. Ex : « spam » → timeout 10 min.</div>`));
    sanctionsData.forEach((x, i) => {
      const row = App.el(`
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <input class="dash-input" data-k="name" value="${App.escapeHtml(x.name)}" placeholder="Nom" style="max-width:110px" />
          <select class="dash-select" data-k="action" style="max-width:130px">
            ${[['warn', 'Avertir'], ['timeout', '⏱️ Timeout'], ['kick', 'Expulser'], ['ban', 'Bannir']].map(([a, l]) => `<option value="${a}" ${x.action === a ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <select class="dash-select" data-k="duration" style="max-width:110px" aria-label="Durée du timeout">${Dashboard.presetOptions([[0, '—'], ...Dashboard.PRESETS_MIN], x.duration || 0, Dashboard.labelMinutes)}</select>
          <input class="dash-input" data-k="message" value="${App.escapeHtml(x.message)}" placeholder="Message (envoyé en MP)" style="flex:1;min-width:140px" />
          <button class="dash-btn dash-btn-danger dash-btn-sm" data-del>Supprimer</button>
        </div>`);
      // BUG PRÉEXISTANT CORRIGÉ (v244) : seul l'événement « input » était
      // écouté. Or Dashboard.enhanceSelect remplace le <select> natif par une
      // liste personnalisée qui ne déclenche QUE « change » (voir la fonction :
      // dispatchEvent(new Event('change'))). Résultat : choisir une autre
      // sanction dans le barème ne mettait pas à jour la donnée, et le réglage
      // partait à l'enregistrement suivant. On écoute donc les deux.
      row.querySelectorAll('[data-k]').forEach((inp) => {
        const maj = () => { x[inp.dataset.k] = inp.dataset.k === 'duration' ? (parseInt(inp.value, 10) || 0) : inp.value; };
        inp.addEventListener('input', maj);
        inp.addEventListener('change', maj);
      });
      row.querySelector('[data-del]').onclick = () => { sanctionsData.splice(i, 1); renderSanc(); };
      el.appendChild(row);
    });
  };
  renderSanc();
  c3.querySelector('#sanc-add').onclick = () => { sanctionsData.push({ name: '', action: 'warn', duration: 0, message: '' }); renderSanc(); };
  const saveSanc = App.el(`<button class="dash-save-action dash-btn dash-btn-primary" style="margin-top:12px">Enregistrer les sanctions</button>`);
  c3.appendChild(saveSanc);
  saveSanc.onclick = async () => {
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/sanctions`, { method: 'PUT', body: { sanctions: sanctionsData.filter((x) => x.name) } });
      App.toast('Sanctions enregistrées.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
};

// ---------- Rôles (menus) ----------
// v242 — Anti-nuke : onglet dédié.
// L'anti-raid (dans Modération) protège contre un afflux de membres venant de
// l'extérieur. L'anti-nuke protège contre les actions destructrices venant de
// l'intérieur : compte admin volé, staff malveillant, erreur de manipulation.
//
// Le principe de détection est le même que Wick, Security Bot, Firewall et
// VaultCord : des limites PAR TYPE d'action, chacune avec son propre seuil et
// sa propre fenêtre. Un nuke est rapide et répété sur un seul type ; la
// modération humaine est lente et variée. Un compteur global unique confondait
// les deux et bannissait des admins légitimes.
Dashboard.renderers.antinuke = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Anti-nuke',
    'Protège le serveur contre les actions destructrices venant de l’intérieur : suppressions en série, bans de masse, élévation de privilèges.');

  const textChannels = (data.channels || []).filter((ch) => !ch.category && !ch.voice);
  const chanOpts = (sel) => `<option value="">— Journal par défaut —</option>`
    + textChannels.map((ch) => `<option value="${App.escapeHtml(ch.id)}" ${String(sel || '') === String(ch.id) ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`).join('');

  // Les 11 types surveillés, groupés pour rester lisibles.
  const GROUPES = [
    ['Salons', [
      ['channel_delete', 'Suppression de salon', 'Un nuke vide le serveur en quelques secondes.'],
      ['channel_create', 'Création de salon', 'Les scripts recréent des salons pleins de liens d’arnaque.'],
      ['overwrite', 'Permissions de salon modifiées', 'Rendre les salons invisibles à tout le monde.'],
    ]],
    ['Rôles et permissions', [
      ['role_delete', 'Suppression de rôle', 'Purge de la hiérarchie des rôles.'],
      ['role_create', 'Création de rôle', 'Création de rôles Administrateur en série.'],
      ['role_update', 'Rôle qui reçoit « Administrateur »', 'Se déclenche sur UNE seule action : élever un rôle est rarement anodin.'],
    ]],
    ['Membres', [
      ['ban', 'Bannissement', 'Fenêtre longue : bannir plusieurs raiders à la suite est normal.'],
      ['kick', 'Expulsion', 'Fenêtre longue, même raison.'],
    ]],
    ['Autres', [
      ['webhook', 'Création de webhook', 'Contourner les salons verrouillés.'],
      ['emoji', 'Suppression d’emoji', 'Effacer l’identité du serveur.'],
      ['bot_add', 'Ajout d’un bot', 'Se déclenche sur UNE seule action : c’est le vecteur classique d’un nuke.'],
    ]],
  ];

  // ------------------------------------------------------------
  // 1. Comment Hoxera fait la différence
  // ------------------------------------------------------------
  const cHow = Dashboard.card(root, 'Comment Hoxera distingue un nuke d’une modération normale',
    'Deux signaux opposés, mesurés séparément pour chaque type d’action.');
  cHow.appendChild(App.el(`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;font-size:13px">
    <div style="padding:10px 12px;border:1px solid rgba(237,66,69,.4);border-radius:8px;background:rgba(237,66,69,.08)">
      <b>Un nuke</b><br />
      Rapide et <b>répété sur un seul type</b> : 10 à 20 salons supprimés en 2 secondes, par dizaines, à vitesse machine.
    </div>
    <div style="padding:10px 12px;border:1px solid rgba(87,186,120,.4);border-radius:8px;background:rgba(87,186,120,.08)">
      <b>Une modération normale</b><br />
      Lente et <b>variée</b> : un ban par-ci, un vieux salon supprimé par-là, un rôle ajusté, étalés sur plusieurs minutes.
    </div>
  </div>
  <div class="desc" style="margin-top:10px">Chaque type a donc son propre compteur. Deux bans de raiders <b>plus</b> un salon supprimé ne forment plus un tout suspect : ce sont deux compteurs distincts, et aucun n’atteint son seuil.</div>
  <div class="desc" style="margin-top:4px">Les suppressions ont une fenêtre courte (10 s) ; les bans et expulsions une fenêtre longue (60 s), parce que nettoyer un raid en bannissant plusieurs comptes d’affilée est un usage normal.</div>`));

  // ------------------------------------------------------------
  // 2. Protections permanentes
  // ------------------------------------------------------------
  const cRails = Dashboard.card(root, 'Protections permanentes',
    'Ces règles ne sont pas réglables : elles empêchent Hoxera de punir un innocent.');
  cRails.appendChild(App.el(`<div style="display:grid;gap:6px;font-size:13px">
    <div class="desc" style="margin:0">Le <b>propriétaire du serveur</b> n’est jamais sanctionné, quoi qu’il fasse.</div>
    <div class="desc" style="margin:0"><b>Hoxera lui-même</b> est exclu (suppressions de tickets et de vocaux temporaires ignorées).</div>
    <div class="desc" style="margin:0"><b>Les autres bots</b> ne sont pas sanctionnés par défaut · punir un bot de tickets casserait le serveur. Une alerte est envoyée à la place.</div>
    <div class="desc" style="margin:0">Les membres de la <b>liste blanche</b> ne sont jamais sanctionnés.</div>
    <div class="desc" style="margin:0">Sans <b>identification certaine</b> de l’auteur par le journal d’audit, Hoxera alerte mais ne punit pas.</div>
  </div>`));

  // ------------------------------------------------------------
  // 3. Configuration générale
  // ------------------------------------------------------------
  const cCfg = Dashboard.card(root, 'Réaction et portée', 'Désactivé par défaut. Activez-le seulement après avoir réglé la liste blanche.');
  const cfgBox = App.el(`<div class="desc">Chargement…</div>`);
  cCfg.appendChild(cfgBox);

  // ------------------------------------------------------------
  // 4. Limites par type
  // ------------------------------------------------------------
  const cLim = Dashboard.card(root, 'Limites par type d’action',
    'Le réglage qui compte vraiment : « au-delà de N actions de ce type en T secondes, Hoxera réagit ».');
  const limBox = App.el(`<div class="desc">Chargement…</div>`);
  cLim.appendChild(limBox);

  // ------------------------------------------------------------
  // 5. Historique
  // ------------------------------------------------------------
  const cHist = Dashboard.card(root, 'Historique des réactions', 'Chaque réaction est tracée, y compris celles refusées par une protection.');
  const histBox = App.el(`<div class="desc">Chargement…</div>`);
  cHist.appendChild(histBox);

  const load = async () => {
    let st;
    try {
      st = await App.api(`/bots/${bot.id}/guilds/${guildId}/antinuke/state`);
    } catch (e) {
      cfgBox.innerHTML = `<div class="desc">Anti-nuke indisponible : ${App.escapeHtml(e.message)}</div>`;
      limBox.innerHTML = '';
      histBox.innerHTML = '';
      return;
    }
    const cfg = st.config || {};
    const limits = cfg.limits || {};

    // --- Alerte sur la permission d'audit : sans elle, aucune sanction. ---
    const auditBanner = st.audit && st.audit.ok
      ? `<div class="desc nk-audit-ok">Journal d’audit lisible · Hoxera peut identifier les auteurs.</div>`
      : `<div class="nk-audit-banner">
          <b>Journal d’audit illisible</b> (${App.escapeHtml((st.audit && st.audit.reason) || 'bot hors ligne')}).<br />
          Donnez à Hoxera la permission <b>« Voir le journal d’audit »</b> dans Paramètres du serveur → Rôles.
          Sans elle, Hoxera <b>alerte mais ne sanctionne jamais</b> : il ne peut pas prouver qui a agi.
        </div>`;

    // --- Avertissement propre à chaque réaction choisie. ---
    const notes = {
      ban: `<b>Action la plus agressive, et elle ne s’annule pas facilement.</b> Security Bot le dit explicitement : le ban est le plus sûr mais difficile à révoquer. C’est pour ça que Hoxera est réglé sur la <b>quarantaine</b> par défaut. Ne passez au ban que si vous savez pourquoi.`,
      quarantine: `<b>Réglage par défaut, recommandé par Wick et Security Bot.</b> Tous les rôles sont retirés et remplacés par un rôle sans aucune permission. Le membre reste sur le serveur, vous pouvez enquêter puis restaurer ses rôles. Les rôles d’origine sont conservés dans l’historique ci-dessous.`,
      demote: `Seule la permission Administrateur est retirée. Hoxera doit être au-dessus du membre dans la hiérarchie des rôles.`,
      lockdown: `Les salons sont verrouillés pour stopper l’hémorragie. Réouverture depuis Modération → Bouclier anti-raid.`,
      alert: `Mode le plus sûr : Hoxera signale, vous décidez. Idéal pour les premiers jours, le temps de voir si vos seuils sont bons.`,
    };
    const dangerNote = `<div class="nk-danger-note${cfg.action === 'ban' ? ' is-ban' : ''}">${App.assainir(notes[cfg.action] || notes.alert)}</div>`;

    cfgBox.innerHTML = `
      <label class="dash-label">Activer l’anti-nuke</label>
      <label class="switch"><input type="checkbox" id="nk-on" ${cfg.enabled ? 'checked' : ''} /><span class="slider"></span></label>
      <div class="dash-fields-grid" style="margin-top:12px">
        <div>
          <label class="dash-label">Réaction</label>
          <select class="dash-select" id="nk-act">
            <option value="alert" ${cfg.action === 'alert' ? 'selected' : ''}>Alerter seulement (le plus sûr)</option>
            <option value="quarantine" ${cfg.action === 'quarantine' ? 'selected' : ''}>Quarantaine (réglage par défaut, réversible)</option>
            <option value="demote" ${cfg.action === 'demote' ? 'selected' : ''}>Retirer Administrateur</option>
            <option value="lockdown" ${cfg.action === 'lockdown' ? 'selected' : ''}>Verrouiller les salons</option>
            <option value="ban" ${cfg.action === 'ban' ? 'selected' : ''}>Bannir l’auteur (agressif, irréversible)</option>
          </select>
        </div>
        <div>
          <label class="dash-label">Salon d’alerte</label>
          <select class="dash-select" id="nk-chan">${App.assainir(chanOpts(cfg.alertChannel))}</select>
        </div>
      </div>
      <div style="margin-top:12px">
        <label class="dash-label">Liste blanche (identifiants Discord, séparés par des virgules)</label>
        <input class="dash-input" id="nk-wl" type="text" value="${App.escapeHtml((cfg.whitelist || []).join(', '))}" placeholder="123456789012345678, 234567890123456789" />
        <div class="desc" style="margin-top:4px">Ces membres ne seront jamais sanctionnés. <b>Mettez-y vos administrateurs de confiance</b> — c’est la première chose que recommandent Wick et Security Bot.</div>
      </div>
      <label style="display:flex;gap:8px;align-items:center;margin-top:12px;font-size:13px;cursor:pointer">
        <input type="checkbox" id="nk-bots" ${cfg.punishBots ? 'checked' : ''} />
        <span>Sanctionner aussi les <b>autres bots</b> du serveur (déconseillé : un bot de tickets se ferait punir en ouvrant trois tickets)</span>
      </label>
      ${App.assainir(dangerNote)}
      ${App.assainir(auditBanner)}
      <!-- v400 : flex:1 (base 0) dans une ligne qui passe à la ligne faisait
           prendre toute la place a « Appliquer les seuils recommandes », et
           « Enregistrer » tombait a 29 px, libelle rogne. Base auto :
           chacun garde au moins la largeur de son texte. -->
      <div class="nk-actions">
        <button class="dash-save-action dash-btn dash-btn-primary" id="nk-save">Enregistrer</button>
        <button class="dash-btn" id="nk-reset">Appliquer les seuils recommandés</button>
        <button class="dash-btn" id="nk-sim">Simuler une alerte</button>
      </div>
      <div class="desc" style="margin-top:8px">La simulation envoie une alerte de démonstration. Elle ne sanctionne <b>jamais</b> personne.</div>
      <div class="desc" style="margin-top:4px">Réactions déjà déclenchées sur ce serveur : <b>${Number(st.totalActions) || 0}</b></div>`;

    // --- Tableau des limites par type ---
    //
    // v244 : trois SÉLECTEURS par type (seuil, fenêtre, sanction) au lieu de
    // deux cases numériques libres. Un seuil ou une fenêtre tapée à la main
    // n'a aucun repère — « 600 secondes » ne parle à personne — et la sanction
    // était globale, donc impossible de bannir pour un bot ajouté et seulement
    // alerter pour un emoji supprimé. C'est ce que fait Security Bot.
    //
    // La mise en page passe par une CLASSE (.nk-limit) et non plus par un style
    // inline : un style inline ne peut pas être surchargé par une media query,
    // ce qui rendait cette ligne inutilisable sur mobile.
    const SEUILS = [[1, '1 action'], [2, '2 actions'], [3, '3 actions'], [4, '4 actions'], [5, '5 actions'],
      [6, '6 actions'], [8, '8 actions'], [10, '10 actions'], [15, '15 actions'], [20, '20 actions']];
    const FENETRES = [[5, '5 s'], [10, '10 s'], [15, '15 s'], [30, '30 s'], [60, '1 min'],
      [120, '2 min'], [300, '5 min'], [600, '10 min']];
    const SANCTIONS = [['alert', 'Alerter'], ['quarantine', 'Quarantaine'], ['demote', 'Retirer Admin'],
      ['lockdown', 'Verrouiller'], ['ban', 'Bannir']];

    // Une valeur déjà enregistrée qui ne figure pas dans les préréglages est
    // ajoutée comme option supplémentaire : aucun réglage existant n'est
    // modifié à l'insu de l'utilisateur.
    const optionsPour = (liste, courant, etiqueter) => {
      const paires = liste.slice();
      if (!paires.some(([v]) => String(v) === String(courant))) {
        paires.push([courant, etiqueter ? etiqueter(courant) : String(courant)]);
      }
      return paires.map(([v, l]) => `<option value="${App.texte(v)}" ${String(v) === String(courant) ? 'selected' : ''}>${App.escapeHtml(l)}</option>`).join('');
    };
    const labelSanction = (a) => (SANCTIONS.find(([v]) => v === a) || [, a])[1];
    const optionsSanction = (courant) => {
      const globale = `<option value="" ${!courant ? 'selected' : ''}>Global — ${labelSanction(cfg.action)}</option>`;
      return globale + SANCTIONS.map(([v, l]) => `<option value="${v}" ${courant === v ? 'selected' : ''}>${l}</option>`).join('');
    };

    limBox.innerHTML = GROUPES.map(([titre, lignes]) => `
      <div class="dash-label nk-group-title">${titre}</div>
      <div class="nk-limit-list">
        ${lignes.map(([kind, libelle, aide]) => {
          const l = limits[kind] || { count: 3, window: 60 };
          const a = (cfg.actions || {})[kind] || '';
          return `<div class="nk-limit" data-kind="${kind}">
            <div class="nk-limit-label">
              <span class="nk-limit-name">${libelle}</span>
              <span class="desc nk-limit-help">${aide}</span>
            </div>
            <label class="nk-limit-field">
              <span class="desc">Seuil</span>
              <select class="dash-select nk-count" aria-label="Seuil pour ${libelle}">${optionsPour(SEUILS, l.count)}</select>
            </label>
            <label class="nk-limit-field">
              <span class="desc">Fenêtre</span>
              <select class="dash-select nk-window" aria-label="Fenêtre pour ${libelle}">${optionsPour(FENETRES, l.window, (v) => `${v} s`)}</select>
            </label>
            <label class="nk-limit-field">
              <span class="desc">Sanction</span>
              <select class="dash-select nk-action" aria-label="Sanction pour ${libelle}">${optionsSanction(a)}</select>
            </label>
          </div>`;
        }).join('')}
      </div>`).join('');

    const collect = () => {
      const out = {};
      limBox.querySelectorAll('[data-kind]').forEach((row) => {
        out[row.dataset.kind] = {
          count: parseInt(row.querySelector('.nk-count').value, 10) || 1,
          window: parseInt(row.querySelector('.nk-window').value, 10) || 10,
        };
      });
      return out;
    };
    // v244 — Sanction par type. Une valeur vide signifie « suivre le réglage
    // global » : on ne l'envoie pas, pour que le global reste la seule source
    // de vérité tant que l'administrateur n'a pas choisi autre chose.
    const collectActions = () => {
      const out = {};
      limBox.querySelectorAll('[data-kind]').forEach((row) => {
        const v = row.querySelector('.nk-action').value;
        if (v) out[row.dataset.kind] = v;
      });
      return out;
    };

    const save = async () => {
      try {
        await App.api(`/bots/${bot.id}/guilds/${guildId}/antinuke`, {
          method: 'PUT',
          body: {
            enabled: cCfg.querySelector('#nk-on').checked,
            action: cCfg.querySelector('#nk-act').value,
            whitelist: cCfg.querySelector('#nk-wl').value,
            alert_channel: cCfg.querySelector('#nk-chan').value,
            punish_bots: cCfg.querySelector('#nk-bots').checked,
            limits: collect(),
            actions: collectActions(),
          },
        });
        App.toast('Anti-nuke enregistré.');
        load();
      } catch (e) { App.toast(e.message, 'error'); }
    };

    cCfg.querySelector('#nk-save').onclick = save;
    cCfg.querySelector('#nk-sim').onclick = async () => {
      try {
        App.toast('Simulation : aucune sanction ne sera appliquée…');
        const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/antinuke/simulate`, { method: 'POST' });
        App.toast(r.sent ? `Alerte de test envoyée (${r.channel}) !` : 'Simulation terminée (salon d’alerte introuvable).');
        load();
      } catch (e) { App.toast(e.message, 'error'); }
    };
    cCfg.querySelector('#nk-reset').onclick = () => {
      // Seuils recommandés, identiques à LIMITS_DEFAULT côté serveur.
      const RECO = {
        channel_delete: [2, 10], channel_create: [3, 10], role_delete: [2, 10], role_create: [3, 10],
        role_update: [1, 10], overwrite: [4, 10], ban: [3, 60], kick: [3, 60],
        webhook: [2, 10], emoji: [2, 10], bot_add: [1, 10],
      };
      limBox.querySelectorAll('[data-kind]').forEach((row) => {
        const r = RECO[row.dataset.kind];
        if (!r) return;
        row.querySelector('.nk-count').value = r[0];
        row.querySelector('.nk-window').value = r[1];
        // Les sanctions par type reviennent sur le réglage global : c'était le
        // comportement avant la v244, et le bouton doit rester prévisible.
        row.querySelector('.nk-action').value = '';
      });
      App.toast('Seuils recommandés rétablis · pensez à enregistrer.');
    };

    // --- Historique ---
    const rows = st.recent || [];
    if (!rows.length) {
      histBox.innerHTML = `<div class="dash-empty">Aucune réaction pour l’instant.</div>`;
      return;
    }
    const label = {
      ban: 'banni', quarantine: 'quarantaine', demote: 'rétrogradé',
      lockdown: 'confinement', alert: 'alerte', simulation: 'simulation', 'échec': 'échec',
    };
    histBox.innerHTML = `<div style="overflow-x:auto"><table class="dash-table" style="width:100%;font-size:13px">
      <thead><tr><th>Date</th><th>Auteur</th><th>Déclencheur</th><th>Réaction</th><th>Détail</th></tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td>${App.escapeHtml(new Date(Number(r.created_at)).toLocaleString('fr-FR'))}</td>
        <td>${App.escapeHtml(r.actor_tag || r.actor_id || '—')}</td>
        <td>${App.escapeHtml(r.kind || '—')}</td>
        <td>${App.escapeHtml(label[r.action_taken] || r.action_taken || '—')}</td>
        <td>${App.escapeHtml(r.detail || r.reason || '—')}</td>
      </tr>`).join('')}</tbody></table></div>
      <div class="desc" style="margin-top:8px">La colonne Détail conserve les rôles qu’un membre avait avant une quarantaine ou une rétrogradation : ils peuvent être rendus à la main.</div>`;
  };

  await load();
};

Dashboard.renderers.roles = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Menus & boutons de rôles', 'Deux styles au choix : menu déroulant (plusieurs rôles d\'un coup) ou boutons (un clic = un rôle, re-clic = retiré).');
    // v277 — rôles par réaction emoji (comme les grands bots)
  const rrList = (data.reaction_roles || []).map((x) => ({ ...x }));
  const cRR = Dashboard.card(root, 'Rôles par réaction emoji', 'Réagir au message donne le rôle, retirer la réaction le retire (mode toggle) — modifiable à volonté, comme chez les autres bots.');
  const chanName = (id) => { const ch = (data.channels || []).find((c) => c.id === id); return ch ? ch.name : id; };
  const paintRR = () => {
    const host = cRR.querySelector('#rr-list');
    if (!rrList.length) { host.innerHTML = '<div style="font-size:13px;color:var(--d-dim)">Aucun message de rôles pour l\'instant : créez-le ci-dessous.</div>'; return; }
    host.innerHTML = rrList.map((st) => `<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;padding:9px 10px;border:1px solid var(--d-line);border-radius:8px;margin-bottom:6px;background:var(--d-card2,#ffffff08)">
      <div style="font-size:13px"># ${App.escapeHtml(chanName(st.channel))} · ${App.pluriel(st.mappings.length, 'réaction', 'réactions')} · mode ${st.mode === 'add-only' ? 'don seulement' : 'toggle'}${st.message_id ? ` · <a href="https://discord.com/channels/${App.texte(guildId)}/${App.texte(st.channel)}/${App.texte(st.message_id)}" target="_blank" rel="noopener" style="color:var(--d-accent,#e07a5f)">voir le message</a>` : ' · 📤 pas encore envoyé'}</div>
      <button class="dash-btn" data-rr-del="${App.texte(st.id)}" style="padding:4px 9px">Supprimer</button></div>`).join('');
    host.querySelectorAll('[data-rr-del]').forEach((b) => { b.onclick = async () => {
      // v377 — suppression immédiate côté Discord : on demande confirmation.
      if (!(await App.confirm('Supprimer ce message de rôles ? Les réactions déjà posées ne donneront plus de rôle.'))) return;
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/reaction_roles/${b.dataset.rrDel}`, { method: 'DELETE' });
      if (r.ok) { App.toast('Message de rôles supprimé.'); Dashboard.loadGuild().then((d) => Dashboard.renderers.roles(content, d)); }
    }; });
  };
  cRR.innerHTML += `<div id="rr-list" style="margin-bottom:12px"></div>
    <label class="dash-label">Salon du message de rôles</label>
    <select class="dash-select" id="rr-channel">${(data.channels || []).filter((ch) => !ch.voice && !ch.category).map((ch) => `<option value="${App.texte(ch.id)}"># ${App.escapeHtml(ch.name)}</option>`).join('')}</select>
    <label class="dash-label">Emoji du titre</label>
    <input class="dash-input" id="rr-title-emoji" maxlength="32" value="🎭" placeholder="🎭" style="width:70px;text-align:center" />
    <label class="dash-label">Titre du message</label>
    <input class="dash-input" id="rr-title" maxlength="200" value="Rôles par réaction emoji" placeholder="Rôles par réaction emoji" style="max-width:420px" />
    <div class="desc" style="margin:-4px 0 8px">C’est le titre affiché en haut du message Discord. Vide = texte par défaut.</div>
    <label class="dash-label">Texte d'introduction (optionnel)</label>
    <input class="dash-input" id="rr-content" placeholder="Choisissez vos rôles ci-dessous !" style="max-width:420px" />
    <label class="dash-label">Comportement</label>
    <select class="dash-select" id="rr-mode" style="max-width:300px"><option value="toggle">Toggle : réagir = recevoir, retirer = perdre</option><option value="add-only">Don seulement (jamais retiré)</option></select>
    <label class="dash-label">Réactions → rôles <span id="rr-map-count" style="font-weight:400;color:var(--d-dim)"></span></label>
    <div class="desc" style="margin:-4px 0 8px">Discord accepte 20 réactions maximum par message. Au-delà, créez un second message.</div>
    <div id="rr-maps" class="rr-maps"></div>
    <div style="margin-top:8px;display:flex;gap:9px;flex-wrap:wrap"><button class="dash-btn" id="rr-addmap">Ajouter une réaction</button></div>
    <div style="margin-top:12px;display:flex;gap:9px;flex-wrap:wrap"><button class="dash-btn dash-btn-primary" id="rr-send">Enregistrer et envoyer sur Discord</button></div>`;
  const mapsHost = cRR.querySelector('#rr-maps');
  const RR_MAX = 20;
  const syncRrCount = () => {
    const n = mapsHost.children.length;
    const el = cRR.querySelector('#rr-map-count');
    if (el) el.textContent = `(${n}/${RR_MAX})`;
    const add = cRR.querySelector('#rr-addmap');
    if (add) {
      add.disabled = n >= RR_MAX;
      add.textContent = n >= RR_MAX ? 'Limite Discord atteinte (20 réactions)' : 'Ajouter une réaction';
    }
  };
  const addMapRow = () => {
    if (mapsHost.children.length >= RR_MAX) {
      return App.toast('Discord n’accepte que 20 réactions par message. Créez un second message pour les autres rôles.', 'error');
    }
    const row = App.el('<div class="rr-map-row"></div>');
    row.innerHTML = `<input class="dash-input rr-emoji" placeholder="🎮" style="width:70px" /><select class="dash-select rr-role" style="max-width:220px">${(data.roles || []).filter((r) => r.name !== '@everyone').map((r) => `<option value="${App.texte(r.id)}">@ ${App.escapeHtml(r.name)}</option>`).join('')}</select><input class="dash-input rr-label" placeholder="description (optionnel)" style="max-width:200px" /><button class="dash-btn rr-rm" style="padding:4px 9px">Retirer</button>`;
    row.querySelector('.rr-rm').onclick = () => { row.remove(); syncRrCount(); };
    mapsHost.appendChild(row);
    syncRrCount();
  };
  addMapRow();
  cRR.querySelector('#rr-addmap').onclick = addMapRow;
  paintRR();
  cRR.querySelector('#rr-send').onclick = async () => {
    const maps = Array.from(mapsHost.children).map((row) => ({
      emoji: row.querySelector('.rr-emoji').value.trim(),
      role: row.querySelector('.rr-role').value,
      label: row.querySelector('.rr-label').value.trim(),
    })).filter((m) => m.emoji && m.role);
    if (!maps.length) return App.toast('Ajoutez au moins une réaction avec un rôle.', 'error');
    if (maps.length > RR_MAX) return App.toast('Discord n’accepte que 20 réactions par message. Créez un second message pour les autres rôles.', 'error');
    const emojis = maps.map((m) => m.emoji);
    if (new Set(emojis).size !== emojis.length) return App.toast('Chaque emoji ne peut être utilisé qu’une fois.', 'error');
    const setup = { id: 'rr' + Date.now(), channel: cRR.querySelector('#rr-channel').value, content: cRR.querySelector('#rr-content').value, title: cRR.querySelector('#rr-title').value.trim(), title_emoji: cRR.querySelector('#rr-title-emoji').value.trim(), mode: cRR.querySelector('#rr-mode').value, mappings: maps };
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/reaction_roles/send`, { method: 'POST', body: { setup } });
      App.toast(r && r.ok === false ? `${r.error || 'Envoi impossible.'}` : 'Message de rôles envoyé : les réactions sont posées.');
      if (r && r.ok !== false) Dashboard.loadGuild().then((d) => Dashboard.renderers.roles(content, d));
    } catch (e) {
      App.toast((e && e.message) || 'Envoi impossible.', 'error');
    }
  };
const c = Dashboard.card(root, 'Panneaux', 'Envoyez-les sur Discord avec /roles send, ou modifiez-les ici · si le panneau est déjà posté, le message Discord se met à jour en place (aucun doublon).');
  const menus = data.role_menus || [];
  if (!menus.length) c.appendChild(App.el(`<div class="dash-empty"><div class="big">${App.glyphe('presse', { taille: 26 })}</div>Aucun panneau pour l\'instant.</div>`));
  const list = App.el(`<div></div>`);
  menus.forEach((m) => {
    const modeLabel = m.mode === 'buttons' ? 'Boutons' : 'Menu déroulant';
    const sent = !!m.message_id;
    const status = sent
      ? '<span style="color:var(--d-success,#57F287)">déjà envoyé · se met à jour sur place</span>'
      : '<span style="color:var(--d-dim)">pas encore envoyé</span>';
    const row = App.el(`
      <div style="display:flex;align-items:center;gap:10px;border:1px solid var(--d-border);border-radius:8px;padding:10px 14px;margin-bottom:8px">
        <div style="flex:1"><b>${App.escapeHtml(m.name)}</b><div style="color:var(--d-dim);font-size:12px">${App.pluriel(m.options.length, 'rôle', 'rôles')} · ${modeLabel} · ${status}</div></div>
        <button class="dash-btn dash-btn-sm" data-edit="${m.id}">Modifier</button>
        <button class="dash-btn dash-btn-sm" data-send="${m.id}">${sent ? 'Mettre à jour' : 'Envoyer'}</button>
        <button class="dash-btn dash-btn-danger dash-btn-sm" data-del="${m.id}">Supprimer</button>
      </div>`);
    row.querySelector('[data-edit]').onclick = () => BotViews.openRoleMenuModal(bot, guildId, m);
    row.querySelector('[data-send]').onclick = async () => {
      try {
        const r = await App.api(`/role-menus/${m.id}/send`, { method: 'POST' });
        App.toast(r && r.updated ? 'Panneau mis à jour sur Discord ✓' : 'Panneau envoyé !');
        Dashboard.refresh();
      } catch (e) { App.toast(e.message, 'error'); }
    };
    row.querySelector('[data-del]').onclick = async () => {
      if (!(await App.confirm(`Supprimer le panneau « ${m.name} » ?`))) return;
      try { await App.api(`/role-menus/${m.id}`, { method: 'DELETE' }); App.toast('Panneau supprimé.'); Dashboard.refresh(); }
      catch (e) { App.toast(e.message, 'error'); }
    };
    list.appendChild(row);
  });
  c.appendChild(list);
  const newBtn = App.el(`<button class="dash-btn dash-btn-primary" style="margin-top:8px">＋ Nouveau panneau de rôles</button>`);
  newBtn.onclick = () => BotViews.openRoleMenuModal(bot, guildId, null);
  c.appendChild(newBtn);
};

// ---------- Suggestions ----------
Dashboard.renderers.suggestions = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Suggestions', 'Les membres proposent (/suggest), tout le monde vote, le staff tranche.');
  const s = data.settings;
  const textChannels = (data.channels || []).filter((channel) => !channel.category && !channel.voice);
  const rolesList = (data.roles || []).filter((role) => role.name !== '@everyone');
  const c = Dashboard.card(root, 'Configuration', '');
  const pingOpts = ['<option value="">— Aucun (ne pas mentionner) —</option>', `<option value="@everyone" ${s.suggestion_ping_role === '@everyone' ? 'selected' : ''}>@everyone (tout le monde)</option>`]
    .concat(rolesList.map((r) => `<option value="${App.escapeHtml(r.name)}" ${s.suggestion_ping_role === r.name || s.suggestion_ping_role === r.id ? 'selected' : ''}>@${App.escapeHtml(r.name)}</option>`));
  c.innerHTML += `
    <div class="setting-row">
      <label class="dash-label">Salon des suggestions</label>
      <select class="dash-select" id="s-channel">
        <option value="">— Désactivé —</option>
        ${textChannels.map((channel) => `<option value="#${App.escapeHtml(channel.name)}" ${Dashboard.discordRefMatches(s.suggestion_channel, channel) ? 'selected' : ''}>#${App.escapeHtml(channel.name)}</option>`).join('')}
        ${Dashboard.currentDiscordOption(s.suggestion_channel, textChannels, '', 'configuration actuelle · salon introuvable')}
      </select>
    </div>
    <div class="setting-row">
      <label class="dash-label">Couleur de l\'annonce</label>
      <input class="dash-input" id="s-color" type="color" value="${/^#[0-9a-fA-F]{6}$/.test(String(s.suggestion_color)) ? s.suggestion_color : '#5865F2'}" style="width:64px;height:38px;padding:2px" />
    </div>
    <div class="setting-row">
      <label class="dash-label">Rôle à mentionner à chaque suggestion</label>
      <select class="dash-select" id="s-ping">${pingOpts.join('')}</select>
    </div>
    <div class="setting-row" style="flex-wrap:wrap">
      <label class="dash-label">Autoriser les votes négatifs</label>
      <label class="switch"><input type="checkbox" id="s-downvotes" ${s.suggestion_downvotes !== 0 && s.suggestion_downvotes !== false ? 'checked' : ''} /><span class="slider"></span></label>
    </div>
    <div class="setting-row" style="flex-wrap:wrap">
      <label class="dash-label">Autoriser les suggestions anonymes (option « anonyme » de /suggest)</label>
      <label class="switch"><input type="checkbox" id="s-anon" ${s.suggestion_anon === 1 || s.suggestion_anon === true ? 'checked' : ''} /><span class="slider"></span></label>
    </div>
    <div class="setting-row">
      <label class="dash-label">Salon des approuvées (annonce publique quand une suggestion est validée)</label>
      <select class="dash-select" id="s-approve">
        <option value="">— Désactivé —</option>
        ${textChannels.map((channel) => `<option value="#${App.escapeHtml(channel.name)}" ${Dashboard.discordRefMatches(s.suggestion_approve_channel, channel) ? 'selected' : ''}>#${App.escapeHtml(channel.name)}</option>`).join('')}
        ${Dashboard.currentDiscordOption(s.suggestion_approve_channel, textChannels, '', 'configuration actuelle · salon introuvable')}
      </select>
    </div>
    <div style="font-size:12px;color:var(--d-dim);margin-top:6px">Vide = système par défaut. Les suggestions sont postées dans le salon choisi avec les boutons 👍/👎. Le staff tranche avec ✅ Approuver, ❌ Refuser (une fenêtre demande le motif, affiché sous la suggestion) et 💬 En discussion.</div>
    <button class="dash-save-action dash-btn dash-btn-primary" style="margin-top:12px" id="s-save">Enregistrer</button>`;
  c.querySelector('#s-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/suggestions/config`, { method: 'PUT', body: {
        channel: c.querySelector('#s-channel').value.trim(),
        color: c.querySelector('#s-color').value,
        ping_role: c.querySelector('#s-ping').value.trim(),
        downvotes: c.querySelector('#s-downvotes').checked ? 1 : 0,
        anon: c.querySelector('#s-anon').checked ? 1 : 0,
        approve_channel: c.querySelector('#s-approve').value.trim(),
      }});
      App.retourEnregistrement(bouton);
      App.toast('Configuration des suggestions enregistrée.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  const { suggestions } = await App.api(`/bots/${bot.id}/guilds/${guildId}/suggestions`);
  const c2 = Dashboard.card(root, 'Liste', 'Changez le statut (synchronisé avec Discord) ou supprimez une suggestion.');
  // v400 — Le tableau était ajouté dans TOUS les cas, même sans aucune
  // suggestion : on voyait un en-tête « # TEXTE VOTES STATUT » orphelin se
  // superposer au message « Aucune suggestion. ». Pas de ligne, pas de
  // tableau : le message vide suffit.
  if (!suggestions.length) c2.appendChild(App.el(`<div class="dash-empty">Aucune suggestion.</div>`));
  const table = suggestions.length
    ? App.el(`<table class="dash-table"><thead><tr><th>#</th><th>Texte</th><th>Votes</th><th>Statut</th><th></th></tr></thead><tbody></tbody></table>`)
    : null;
  const tb = table && table.querySelector('tbody');
  suggestions.forEach((sg) => {
    const tr = App.el(`<tr>
      <td>#${sg.id}</td>
      <td style="max-width:340px">${App.escapeHtml(sg.text.slice(0, 120))}${sg.text.length > 120 ? '…' : ''}</td>
      <td>${sg.upvotes} / 👎 ${sg.downvotes}</td>
      <td>
        <select class="dash-select" style="max-width:150px">
          <option value="pending" ${sg.status === 'pending' ? 'selected' : ''}>⏳ En attente</option>
          <option value="approved" ${sg.status === 'approved' ? 'selected' : ''}>Approuvée</option>
          <option value="denied" ${sg.status === 'denied' ? 'selected' : ''}>Refusée</option>
        </select>
      </td>
      <td><button class="dash-btn dash-btn-danger dash-btn-sm" data-del>Supprimer</button></td>
    </tr>`);
    tr.querySelector('select').onchange = async (e) => {
      try { await App.api(`/bots/${bot.id}/guilds/${guildId}/suggestions/${sg.id}`, { method: 'PUT', body: { status: e.target.value } }); App.toast('Statut mis à jour.'); }
      catch (err) { App.toast(err.message, 'error'); }
    };
    tr.querySelector('[data-del]').onclick = async () => {
      if (!(await App.confirm('Supprimer cette suggestion ?'))) return;
      try { await App.api(`/bots/${bot.id}/guilds/${guildId}/suggestions/${sg.id}`, { method: 'DELETE' }); App.toast('Suggestion supprimée.'); Dashboard.renderers.suggestions(content, data); }
      catch (err) { App.toast(err.message, 'error'); }
    };
    tb.appendChild(tr);
  });
  if (table) c2.appendChild(table);
};

// ---------- Giveaways ----------
// Import d'image (v198) : le fichier choisi est envoyé au serveur qui
// renvoie une URL publique (utilisée dans les panneaux / MP de fermeture).
Dashboard.uploadImage = async (file) => {
  if (!file) return '';
  const dataUrl = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
  const { bot, guildId } = Dashboard.state;
  const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/uploads`, { method: 'POST', body: { data: dataUrl } });
  return (r && r.url) || '';
};

// Champ image : import + aperçu + « Retirer » (vide = par défaut automatique)
Dashboard.imageField = (label, value, onChange, hint = '') => {
  const wrap = App.el(`<div class="dash-image-field">
    <label class="dash-label">${label}</label>
    <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
      <div data-preview style="width:132px;height:74px;border-radius:8px;border:1px dashed var(--d-border);background:rgba(255,255,255,.04);display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:11px;color:var(--d-dim);text-align:center;padding:4px;line-height:1.3">${value ? '' : 'Aucune image<br/>⚠️ par défaut'}</div>
      <div style="display:flex;flex-direction:column;gap:6px;min-width:180px">
        <!-- v400 : Le champ fichier natif (220×20 px, texte gris illisible)
             faisait doublon avec le bouton « Importer ». On garde un seul
             bouton, et le champ réel est caché derrière lui. -->
        <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" data-file hidden />
        <button class="dash-btn dash-btn-sm" type="button" data-upload>Importer une image…</button>
        <button class="dash-btn dash-btn-sm dash-btn-ghost" type="button" data-remove ${value ? '' : 'disabled'}>Retirer (par défaut)</button>
        <small class="dash-image-name" data-filename aria-live="polite"></small>
      </div>
    </div>
    <div style="font-size:12px;color:var(--d-dim);margin-top:6px">${hint || (value ? 'Image personnalisée enregistrée' : 'Laisser vide = image générée automatiquement (par défaut)')}</div>
  </div>`);
  const preview = wrap.querySelector('[data-preview]');
  const fileInput = wrap.querySelector('[data-file]');
  if (value) {
    const img = new Image();
    img.onload = () => { preview.innerHTML = ''; img.style.cssText = 'width:100%;height:100%;object-fit:cover'; preview.appendChild(img); };
    img.src = value;
  }
  // v400 — le bouton Importer ouvre le sélecteur de fichier, et le nom du
  // fichier choisi s'affiche (avant, le champ natif montrait un texte tronqué).
  wrap.querySelector('[data-upload]').onclick = () => fileInput.click();
  fileInput.onchange = () => {
    const nom = wrap.querySelector('[data-filename]');
    if (nom) nom.textContent = fileInput.files[0] ? fileInput.files[0].name : '';
  };
  wrap.querySelector('[data-upload]').addEventListener('click', async () => {
    const f = fileInput.files[0];
    // Pas encore de fichier : le premier clic a seulement ouvert le
    // sélecteur système, on ne signale rien (sinon c'est un faux avertissement).
    if (!f) return;
    const btn = wrap.querySelector('[data-upload]');
    btn.disabled = true; btn.textContent = '⏳ Import…';
    try {
      const url = await Dashboard.uploadImage(f);
      if (!url) throw new Error('image refusée par le serveur');
      const img = new Image();
      img.onload = () => { preview.innerHTML = ''; img.style.cssText = 'width:100%;height:100%;object-fit:cover'; preview.appendChild(img); };
      img.src = url;
      wrap.querySelector('[data-remove]').disabled = false;
      App.toast('Image importée ! Cliquez sur 💾 Enregistrer pour l\'appliquer.');
      onChange(url);
    } catch (e) {
      App.toast('Erreur : ' + (e.message || 'image refusée'), 'error');
    } finally {
      btn.disabled = false; btn.textContent = 'Importer une image…';
    }
  });
  wrap.querySelector('[data-remove]').onclick = () => {
    preview.innerHTML = 'Aucune image<br/>⚠️ par défaut';
    fileInput.value = '';
    wrap.querySelector('[data-remove]').disabled = true;
    onChange('');
    App.toast('Image retirée · le système utilisera son image par défaut.');
  };
  return wrap;
};

Dashboard.renderers.giveaways = async (content) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Giveaways', 'Tirages automatiques par réaction 🎉 — tout se configure ici.');
  const data = Dashboard.state.guildData || {};
  const s = data.settings || {};
  const textChannels = (data.channels || []).filter((channel) => !channel.category && !channel.voice);
  const rolesList = (data.roles || []).filter((role) => role.name !== '@everyone');
  const gwSettings = await App.api(`/bots/${bot.id}/guilds/${guildId}/giveaways`);

  // Configuration par défaut
  const c = Dashboard.card(root, 'Configuration', 'Valeurs par défaut utilisées partout : les giveaways lancés sur Discord (/giveaway) et ceux créés ici.');

  const chanOpts = ['<option value="">— Choisir un salon (aucun par défaut) —</option>']
    .concat(textChannels.map((channel) => `<option value="#${App.escapeHtml(channel.name)}" ${Dashboard.discordRefMatches(s.giveaway_channel, channel) ? 'selected' : ''}>#${App.escapeHtml(channel.name)}</option>`));
  if (s.giveaway_channel && !textChannels.some((ch) => Dashboard.discordRefMatches(s.giveaway_channel, ch))) {
    chanOpts.push(Dashboard.currentDiscordOption(s.giveaway_channel, textChannels, '', 'configuration actuelle · salon introuvable'));
  }
  const pingOpts = ['<option value="">— Aucun (ne pas mentionner) —</option>', `<option value="@everyone" ${s.giveaway_ping_role === '@everyone' ? 'selected' : ''}>@everyone (tout le monde)</option>`]
    .concat(rolesList.map((r) => `<option value="${App.escapeHtml(r.name)}" ${s.giveaway_ping_role === r.name || s.giveaway_ping_role === r.id ? 'selected' : ''}>@${App.escapeHtml(r.name)}</option>`));
  // v292 — conditions de participation : rôle requis (par identifiant) + niveau minimum + rappel
  const reqRoleOpts = ['<option value="">— Aucun rôle requis —</option>']
    .concat(rolesList.map((r) => `<option value="${App.texte(r.id)}" ${String(s.giveaway_req_role || '') === String(r.id) ? 'selected' : ''}>@${App.escapeHtml(r.name)}</option>`));
  if (s.giveaway_req_role && !rolesList.some((r) => String(r.id) === String(s.giveaway_req_role))) {
    reqRoleOpts.push(`<option value="${App.escapeHtml(String(s.giveaway_req_role))}" selected>configuration actuelle · rôle introuvable</option>`);
  }
  const reqLevelOpts = Dashboard.presetOptions([[0, 'Désactivé'], [2, 'Niveau 2+'], [3, 'Niveau 3+'], [5, 'Niveau 5+'], [10, 'Niveau 10+'], [15, 'Niveau 15+'], [20, 'Niveau 20+'], [25, 'Niveau 25+'], [30, 'Niveau 30+'], [40, 'Niveau 40+'], [50, 'Niveau 50+']], parseInt(s.giveaway_req_level, 10) || 0);

  c.innerHTML += `
    <div class="setting-row">
      <label class="dash-label">Salon par défaut</label>
      <select class="dash-select" id="gw-channel">${chanOpts.join('')}</select>
    </div>
    <div class="setting-row" style="flex-wrap:wrap">
      <label class="dash-label">Durée par défaut (heures)</label>
      <select class="dash-select" id="gw-duration">${Dashboard.presetOptions(Dashboard.PRESETS_HEURES, parseInt(s.giveaway_default_duration, 10) || 0, (v) => `${v} h`)}</select>
      <label class="dash-label" style="margin-top:10px">Gagnants par défaut</label>
      <input class="dash-input" id="gw-winners" type="number" min="1" max="50" value="${parseInt(s.giveaway_default_winners, 10) || 1}" style="max-width:140px" />
    </div>
    <div class="setting-row">
      <label class="dash-label">Rôle à mentionner au lancement</label>
      <select class="dash-select" id="gw-ping">${pingOpts.join('')}</select>
    </div>
    <div class="setting-row" style="flex-wrap:wrap">
      <label class="dash-label">Rôle requis pour participer</label>
      <select class="dash-select" id="gw-req-role">${reqRoleOpts.join('')}</select>
      <label class="dash-label" style="margin-top:10px">Niveau minimum requis</label>
      <select class="dash-select" id="gw-req-level">${reqLevelOpts}</select>
    </div>
    <div style="font-size:12px;color:var(--d-dim);margin:4px 0 0">Les membres qui ne remplissent pas les conditions voient leur réaction 🎉 retirée (explication envoyée en MP) et ne peuvent pas gagner au tirage.</div>
    <label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="gw-reminder" ${parseInt(s.giveaway_reminder, 10) ? 'checked' : ''} /> ⏰ Rappel automatique dans le salon 5 minutes avant la fin</label>
    <div class="setting-row">
      <label class="dash-label">Couleur de l\'annonce</label>
      <input class="dash-input" id="gw-color" type="color" value="${/^#[0-9a-fA-F]{6}$/.test(String(s.giveaway_color)) ? s.giveaway_color : '#FEE75C'}" style="width:64px;height:38px;padding:2px" />
    </div>
    <label class="dash-label">Message personnalisé (par défaut : « Réagissez avec une réaction pour participer ! »)</label>
    <textarea class="dash-input" id="gw-msg" rows="2">${App.escapeHtml(s.giveaway_message || '')}</textarea>
    <div style="margin-top:12px"><button class="dash-save-action dash-btn dash-btn-primary" id="gw-save">Enregistrer la configuration</button></div>`;
  c.querySelector('#gw-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/giveaways/config`, { method: 'PUT', body: {
        channel: c.querySelector('#gw-channel').value.trim(),
        default_duration: parseInt(c.querySelector('#gw-duration').value, 10) || 0,
        default_winners: parseInt(c.querySelector('#gw-winners').value, 10) || 1,
        ping_role: c.querySelector('#gw-ping').value.trim(),
        color: c.querySelector('#gw-color').value,
        message: c.querySelector('#gw-msg').value,
        req_role: c.querySelector('#gw-req-role').value,
        req_level: parseInt(c.querySelector('#gw-req-level').value, 10) || 0,
        reminder: c.querySelector('#gw-reminder').checked,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Configuration des giveaways enregistrée.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // Créer un giveaway
  const c3 = Dashboard.card(root, 'Lancer un giveaway', 'Le bot envoie l\'annonce dans le salon choisi avec le bouton 🎉 pour participer.');
  const createChanOpts = ['<option value="">— Salon par défaut —</option>']
    .concat(textChannels.map((channel) => `<option value="#${App.escapeHtml(channel.name)}" ${Dashboard.discordRefMatches(s.giveaway_channel, channel) ? 'selected' : ''}>#${App.escapeHtml(channel.name)}</option>`));
  c3.innerHTML += `
    <div class="setting-row" style="flex-wrap:wrap">
      <label class="dash-label">Prix à gagner *</label>
      <input class="dash-input" id="gw-new-prize" placeholder="Ex : 50€ Nitro, une clé de jeu…" style="flex:1 1 auto;min-width:0" />
    </div>
    <div class="setting-row" style="flex-wrap:wrap">
      <label class="dash-label">Salon</label>
      <select class="dash-select" id="gw-new-channel">${createChanOpts.join('')}</select>
    </div>
    <div class="setting-row" style="flex-wrap:wrap">
      <label class="dash-label">Durée (minutes)</label>
      <select class="dash-select" id="gw-new-duration">${Dashboard.presetOptions(Dashboard.PRESETS_MIN, (parseInt(s.giveaway_default_duration, 10) || 0) * 60 || 60, Dashboard.labelMinutes)}</select>
      <label class="dash-label" style="margin-top:10px">Gagnants</label>
      <input class="dash-input" id="gw-new-winners" type="number" min="1" max="50" value="${parseInt(s.giveaway_default_winners, 10) || 1}" style="max-width:140px" />
    </div>
    <div class="setting-row">
      <label class="dash-label">Rôle à mentionner</label>
      <select class="dash-select" id="gw-new-ping">${pingOpts.join('')}</select>
    </div>
    <div class="setting-row" style="flex-wrap:wrap">
      <label class="dash-label">Message personnalisé</label>
      <textarea class="dash-input" id="gw-new-msg" rows="2" placeholder="${App.escapeHtml('Ex : Gros giveaway de rentrée ! 🎉')}">${App.escapeHtml(s.giveaway_message || '')}</textarea>
    </div>
    <div style="margin-top:12px"><button class="dash-btn dash-btn-primary" id="gw-create">Lancer le giveaway</button></div>`;
  c3.querySelector('#gw-create').onclick = async () => {
    const prize = c3.querySelector('#gw-new-prize').value.trim();
    if (!prize) return App.toast('Indiquez le prix à gagner !', 'error');
    const btn = c3.querySelector('#gw-create');
    btn.disabled = true; btn.textContent = '⏳ Envoi…';
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/giveaways`, { method: 'POST', body: {
        prize,
        channel: c3.querySelector('#gw-new-channel').value.trim(),
        duration_min: parseInt(c3.querySelector('#gw-new-duration').value, 10) || 60,
        winners: parseInt(c3.querySelector('#gw-new-winners').value, 10) || 1,
        ping_role: c3.querySelector('#gw-new-ping').value.trim(),
        message: c3.querySelector('#gw-new-msg').value,
      }});
      App.toast('Giveaway lancé.');
      setTimeout(() => Dashboard.renderContent(document.querySelector('#dash-content')), 900);
    } catch (e) { App.toast(e.message, 'error'); }
    finally { btn.disabled = false; btn.textContent = 'Lancer le giveaway'; }
  };

  // En cours
  const active = gwSettings.giveaways.filter((g) => !g.drawn);
  const c2 = Dashboard.card(root, 'En cours', '');
  if (!active.length) c2.appendChild(App.el(`<div class="dash-empty">Aucun giveaway en cours.</div>`));
  active.forEach((g) => {
    const row = App.el(`
      <div style="display:flex;align-items:center;gap:10px;border:1px solid var(--d-border);border-radius:8px;padding:10px 14px;margin-bottom:8px">
        <div style="flex:1;min-width:0"><b>${App.escapeHtml(g.prize)}</b><div style="color:var(--d-dim);font-size:12px">${App.pluriel(g.winners, 'gagnant', 'gagnants')} · fin <t:${Math.floor(g.ends_at / 1000)}:R></div></div>
        <button class="dash-btn dash-btn-danger dash-btn-sm" data-end="${g.id}">Terminer maintenant</button>
      </div>`);
    row.querySelector('[data-end]').onclick = async () => {
      if (!(await App.confirm('Terminer ce giveaway et tirer les gagnants maintenant ?'))) return;
      try {
        const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/giveaways/${g.id}/end`, { method: 'POST' });
        App.toast(r.ok ? `Tirage terminé ! Gagnants : ${(r.winners || []).join(', ') || 'aucun participant'}` : (r.reason || 'Erreur'));
        Dashboard.renderers.giveaways(content);
      } catch (e) { App.toast(e.message, 'error'); }
    };
    c2.appendChild(row);
  });
  const c4 = Dashboard.card(root, 'Historique', 'Les 30 derniers giveaways.');
  if (!gwSettings.giveaways.length) c4.appendChild(App.el(`<div class="dash-empty">Aucun historique.</div>`));
  else {
    const table = App.el(`<table class="dash-table"><thead><tr><th>Prix</th><th>Gagnants</th><th>Statut</th></tr></thead><tbody></tbody></table>`);
    const tb = table.querySelector('tbody');
    gwSettings.giveaways.slice(0, 15).forEach((g) => tb.appendChild(App.el(`<tr><td>${App.escapeHtml(g.prize)}</td><td>${g.winners}</td><td>${g.drawn ? 'Terminé' : '⏳ En cours'}</td></tr>`)));
    c4.appendChild(table);
  }
};

// ---------- Membres (liste + actions) ----------
// ============================================================
// Embed Builder (v168) — constructeur visuel de messages du bot
// ============================================================
Dashboard.embedDraft = Dashboard.embedDraft || null;

Dashboard.renderers.embeds = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Embed Builder', 'Construisez visuellement les messages de votre bot : aperçu Discord en direct, envoi immédiat dans un salon et modèles réutilisables.');
  const textChannels = (data.channels || []).filter((ch) => !ch.category && !ch.voice);
  const g = data.guild || {};
  const serverName = g.name || 'votre serveur';
  const memberCount = g.members || '?';
  const botName = (bot && bot.name) || 'Hoxera';

  // Brouillon persistant (conservé quand on change de module)
  if (!Dashboard.embedDraft) {
    Dashboard.embedDraft = {
      content: '', author: '', title: '', description: '', color: '#e07a5f',
      image: '', thumbnail: '', footer: '', buttons: [],
    };
  }
  const d = Dashboard.embedDraft;

  const wrap = App.el('<div class="eb-wrap"></div>');
  root.appendChild(wrap);
  const leftCol = App.el('<div class="eb-col eb-editor-col"></div>');
  const rightCol = App.el('<div class="eb-col eb-preview-col"></div>');
  wrap.append(leftCol, rightCol);

  // ---------- Carte 1 : le message ----------
  const cMsg = Dashboard.card(leftCol, 'Votre message', 'Le texte au-dessus de l\'embed (optionnel) et l\'embed lui-même.');
  cMsg.innerHTML += `
    <div class="eb-vars">
      <span class="eb-vars-lbl">Variables :</span>
      <code class="eb-var" title="Mention du membre">{user}</code>
      <code class="eb-var" title="Pseudo sans mention">{username}</code>
      <code class="eb-var" title="Nom du serveur">{server}</code>
      <code class="eb-var" title="Nombre de membres">{memberCount}</code>
    </div>
    <label class="dash-label">Message (au-dessus de l'embed)</label>
    <textarea class="dash-input" id="eb-content" rows="2" maxlength="2000" placeholder="Bonjour {user} ! 👋"></textarea>
    <div class="eb-grid2">
      <div><label class="dash-label">Auteur (petite ligne au-dessus du titre)</label>
        <input class="dash-input" id="eb-author" maxlength="256" placeholder="📢 Annonces" /></div>
      <div><label class="dash-label">Titre</label>
        <input class="dash-input" id="eb-title" maxlength="256" placeholder="📣 Grande nouvelle" /></div>
    </div>
    <label class="dash-label">Description</label>
    <textarea class="dash-input" id="eb-description" rows="5" maxlength="4096" placeholder="Écrivez votre texte ici… **gras**, *italique*, \`code\`"></textarea>
    <div class="eb-grid2">
      <div>
        <label class="dash-label">Couleur de la barre</label>
        <div class="eb-color-row">
          <input type="color" id="eb-color" value="${App.escapeHtml(d.color)}" />
          ${['#e07a5f', '#57F287', '#5865F2', '#FEE75C', '#ED4245', '#EB459E'].map((c) => `<button type="button" class="eb-preset" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}
        </div>
      </div>
      <div><label class="dash-label">Pied de page</label>
        <input class="dash-input" id="eb-footer" maxlength="2048" placeholder="Hoxera · ${App.escapeHtml(serverName)}" /></div>
    </div>
    <div class="eb-grid2">
      <div><label class="dash-label">Grande image (URL)</label>
        <input class="dash-input" id="eb-image" maxlength="500" placeholder="https://…/image.png" /></div>
      <div><label class="dash-label">Miniature en haut à droite (URL)</label>
        <input class="dash-input" id="eb-thumbnail" maxlength="500" placeholder="https://…/mini.png" /></div>
    </div>
  `;

  // ---------- Carte 2 : les boutons ----------
  const cBtns = Dashboard.card(leftCol, 'Boutons', "Jusqu'à 5 boutons sous le message. « Lien » ouvre une page web, les autres sont décoratifs.");
  cBtns.innerHTML += `<div id="eb-btn-list"></div><button type="button" class="btn btn-sm eb-btn-add" id="eb-btn-add">Ajouter un bouton</button>`;

  // ---------- Carte 3 : les modèles ----------
  const cTpl = Dashboard.card(leftCol, 'Modèles', 'Sauvegardez vos constructions pour les réutiliser plus tard.');
  cTpl.innerHTML += `
    <div class="eb-tpl-save">
      <input class="dash-input" id="eb-tpl-name" maxlength="80" placeholder="Nom du modèle (ex : Règlement)" />
      <button type="button" class="dash-save-action btn btn-primary btn-sm" id="eb-tpl-save">Enregistrer</button>
    </div>
    <div id="eb-tpl-list"><div class="eb-tpl-empty">Aucun modèle pour l'instant.</div></div>
  `;

  // ---------- Colonne droite : envoi + aperçu ----------
  rightCol.innerHTML += `
    <div class="dash-card eb-send-card">
      <div class="card-head"><div class="card-heading"><h3>Envoyer</h3><div class="desc">Le message part immédiatement dans le salon choisi.</div></div></div>
      <label class="dash-label">Salon de destination</label>
      <select class="dash-input" id="eb-channel">
        <option value="">— Choisir un salon —</option>
        ${textChannels.map((ch) => `<option value="${App.escapeHtml(String(ch.id))}">#${App.escapeHtml(ch.name)}</option>`).join('')}
      </select>
      <div class="eb-actions">
        <button type="button" class="btn btn-primary" id="eb-send">Envoyer le message</button>
        <button type="button" class="btn" id="eb-copy">Copier le JSON</button>
      </div>
    </div>
    <div class="dash-card eb-preview-card">
      <div class="card-head"><div class="card-heading"><h3>Aperçu en direct</h3><div class="desc">Exactement comme vos membres le verront sur Discord.</div></div></div>
      <div id="eb-preview"></div>
    </div>
  `;

  // ---------- Lecture de l'état ----------
  const field = (id) => cMsg.querySelector('#' + id);
  const readDraft = () => {
    ['content', 'author', 'title', 'description', 'color', 'image', 'thumbnail', 'footer'].forEach((k) => {
      const el = field('eb-' + k);
      if (el) d[k] = el.value;
    });
    d.buttons = (d.buttons || []).filter((b) => b && b.label !== '__deleted__');
  };

  const mdLite = (s) => App.escapeHtml(String(s || ''))
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/__([^_]+)__/g, '<u>$1</u>')
    .replace(/\*([^*]+)\*/g, '<i>$1</i>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br>');
  const vars = (s) => String(s || '')
    .replace(/\{user\}/g, '<span class="eb-mention">@membre</span>')
    .replace(/\{username\}/g, 'membre')
    .replace(/\{server\}/g, App.escapeHtml(serverName))
    .replace(/\{memberCount\}/g, String(memberCount));

  // ---------- Aperçu ----------
  const updatePreview = () => {
    readDraft();
    const host = rightCol.querySelector('#eb-preview');
    if (!host) return;
    const hasEmbed = d.author || d.title || d.description || d.image || d.thumbnail || d.footer;
    const initials = (botName.trim()[0] || 'N').toUpperCase();
    host.innerHTML = `
      <div class="eb-discord">
        <div class="eb-dmsg">
          <span class="eb-dava">${App.texte(initials)}</span>
          <div class="eb-dbody">
            <div class="eb-dhead"><b>${App.escapeHtml(botName)}</b><span class="eb-dtag">BOT</span><span class="eb-dtime">aujourd'hui à ${new Date().getHours().toString().padStart(2, '0')}:${new Date().getMinutes().toString().padStart(2, '0')}</span></div>
            ${d.content ? `<div class="eb-dcontent">${App.assainir(vars(mdLite(d.content)))}</div>` : ''}
            ${hasEmbed ? `
            <div class="eb-embed" style="border-left-color:${App.escapeHtml(d.color || '#e07a5f')}">
              <div class="eb-e-main">
                ${d.author ? `<div class="eb-e-author">${App.assainir(vars(mdLite(d.author)))}</div>` : ''}
                ${d.title ? `<div class="eb-e-title">${App.assainir(vars(mdLite(d.title)))}</div>` : ''}
                ${d.description ? `<div class="eb-e-desc">${App.assainir(vars(mdLite(d.description)))}</div>` : ''}
                ${d.image && /^https?:\/\//.test(d.image) ? `<img class="eb-e-img" src="${App.escapeHtml(d.image)}" alt="" data-img-hide="1" />` : ''}
                ${d.footer ? `<div class="eb-e-footer">${App.assainir(vars(mdLite(d.footer)))}</div>` : ''}
              </div>
              ${d.thumbnail && /^https?:\/\//.test(d.thumbnail) ? `<img class="eb-e-thumb" src="${App.escapeHtml(d.thumbnail)}" alt="" data-img-hide="1" />` : ''}
            </div>` : ''}
            ${(d.buttons || []).length ? `<div class="eb-btns">${d.buttons.map((b) => `
              <span class="eb-btn s${Number(b.style) || 1}">${b.emoji ? App.escapeHtml(b.emoji) + ' ' : ''}${App.escapeHtml(b.label || 'Bouton')}${Number(b.style) === 5 ? '' : ''}</span>`).join('')}</div>` : ''}
          </div>
        </div>
      </div>
    `;
  };

  // ---------- Éditeur de boutons ----------
  const renderButtons = () => {
    const host = cBtns.querySelector('#eb-btn-list');
    if (!host) return;
    d.buttons = d.buttons || [];
    if (!d.buttons.length) {
      host.innerHTML = '<div class="eb-tpl-empty">Aucun bouton · le message sera sans boutons.</div>';
      return;
    }
    host.innerHTML = d.buttons.map((b, i) => `
      <div class="eb-btnrow" data-i="${App.texte(i)}">
        <input class="dash-input eb-b-emoji" maxlength="16" placeholder="😀" value="${App.escapeHtml(b.emoji || '')}" title="Émoji du bouton" />
        <input class="dash-input eb-b-label" maxlength="80" placeholder="Texte du bouton" value="${App.escapeHtml(b.label || '')}" />
        <select class="dash-input eb-b-style" title="Couleur du bouton">
          <option value="1"${Number(b.style) === 1 ? ' selected' : ''}>Bleu</option>
          <option value="2"${Number(b.style) === 2 ? ' selected' : ''}>Gris</option>
          <option value="3"${Number(b.style) === 3 ? ' selected' : ''}>Vert</option>
          <option value="4"${Number(b.style) === 4 ? ' selected' : ''}>Rouge</option>
          <option value="5"${Number(b.style) === 5 ? ' selected' : ''}>Lien</option>
        </select>
        <button type="button" class="btn btn-sm eb-b-del" title="Retirer ce bouton">Supprimer</button>
        ${Number(b.style) === 5 ? `<input class="dash-input eb-b-url" maxlength="500" placeholder="https://… (page à ouvrir)" value="${App.escapeHtml(b.url || '')}" />` : ''}
      </div>
    `).join('');
    host.querySelectorAll('.eb-btnrow').forEach((row) => {
      const i = Number(row.dataset.i);
      const sync = () => {
        d.buttons[i] = {
          emoji: row.querySelector('.eb-b-emoji').value,
          label: row.querySelector('.eb-b-label').value,
          style: Number(row.querySelector('.eb-b-style').value) || 1,
          url: (row.querySelector('.eb-b-url') || {}).value || '',
        };
      };
      row.querySelectorAll('input, select').forEach((el) => {
        el.addEventListener('input', () => { sync(); updatePreview(); });
        el.addEventListener('change', () => { sync(); renderButtons(); updatePreview(); });
      });
      row.querySelector('.eb-b-del').onclick = () => { d.buttons.splice(i, 1); renderButtons(); updatePreview(); };
    });
  };
  cBtns.querySelector('#eb-btn-add').onclick = () => {
    if ((d.buttons || []).length >= 5) return App.toast('Maximum 5 boutons.', 'error');
    d.buttons = d.buttons || [];
    d.buttons.push({ emoji: '', label: '', style: 1, url: '' });
    renderButtons(); updatePreview();
  };

  // ---------- Champs → brouillon + aperçu ----------
  cMsg.querySelectorAll('input, textarea').forEach((el) => el.addEventListener('input', updatePreview));
  cMsg.querySelectorAll('.eb-preset').forEach((p) => p.onclick = () => {
    field('eb-color').value = p.dataset.c; updatePreview();
  });

  // ---------- Envoi ----------
  const getPayload = () => {
    readDraft();
    return {
      content: d.content, author: d.author, title: d.title, description: d.description,
      color: d.color, image: d.image, thumbnail: d.thumbnail, footer: d.footer,
      buttons: (d.buttons || []).map((b) => ({ emoji: b.emoji || '', label: b.label || 'Bouton', style: Number(b.style) || 1, url: b.url || '' })),
    };
  };
  rightCol.querySelector('#eb-send').onclick = async () => {
    const channel = rightCol.querySelector('#eb-channel').value;
    if (!channel) return App.toast('Choisissez d\'abord un salon.', 'error');
    const btn = rightCol.querySelector('#eb-send');
    btn.disabled = true; btn.textContent = '⏳ Envoi…';
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/embed/send`, { method: 'POST', body: { channel, ...getPayload() } });
      App.toast(`Message envoyé dans #${r.channel || channel}.`);
    } catch (e) { App.toast(e.message, 'error'); }
    btn.disabled = false; btn.textContent = 'Envoyer le message';
  };
  rightCol.querySelector('#eb-copy').onclick = async () => {
    const json = JSON.stringify(getPayload(), null, 2);
    try {
      await navigator.clipboard.writeText(json);
      App.toast('JSON copié dans le presse-papiers.');
    } catch {
      App.modal(`<div class="eb-json"><h3>JSON du message</h3><pre>${App.escapeHtml(json)}</pre></div>`, true);
    }
  };

  // ---------- Modèles ----------
  const renderTemplates = (list) => {
    const host = cTpl.querySelector('#eb-tpl-list');
    if (!host) return;
    if (!list.length) { host.innerHTML = '<div class="eb-tpl-empty">Aucun modèle pour l\'instant.</div>'; return; }
    host.innerHTML = list.map((t) => `
      <div class="eb-tpl-item">
        <div class="eb-tpl-copy"><b>${App.escapeHtml(t.name)}</b><small>${App.escapeHtml(String(t.createdAt || '').slice(0, 10))}</small></div>
        <div class="eb-tpl-actions">
          <button type="button" class="btn btn-sm" data-load="${App.texte(t.id)}">Charger</button>
          <button type="button" class="btn btn-sm" data-del="${App.texte(t.id)}">Supprimer</button>
        </div>
      </div>
    `).join('');
    host.querySelectorAll('[data-load]').forEach((b) => b.onclick = () => {
      const t = list.find((x) => String(x.id) === b.dataset.load);
      if (!t) return;
      const p = t.payload || {};
      Object.assign(d, {
        content: p.content || '', author: p.author || '', title: p.title || '', description: p.description || '',
        color: p.color || '#e07a5f', image: p.image || '', thumbnail: p.thumbnail || '', footer: p.footer || '',
        buttons: Array.isArray(p.buttons) ? p.buttons.map((x) => ({ ...x })) : [],
      });
      ['content', 'author', 'title', 'description', 'color', 'image', 'thumbnail', 'footer'].forEach((k) => {
        const el = field('eb-' + k);
        if (el) el.value = d[k] || (k === 'color' ? '#e07a5f' : '');
      });
      renderButtons();
      updatePreview();
      App.toast(`Modèle « ${t.name} » chargé.`);
    });
    host.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      try {
        if (!(await App.confirm('Supprimer ce modèle d’embed ? Il ne pourra pas être récupéré.'))) return;
        await App.api(`/bots/${bot.id}/guilds/${guildId}/embed-templates/${b.dataset.del}`, { method: 'DELETE' });
        App.toast('Modèle supprimé.');
        loadTemplates();
      } catch (e) { App.toast(e.message, 'error'); }
    });
  };
  const loadTemplates = async () => {
    try { const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/embed-templates`); renderTemplates(r.templates || []); }
    catch { renderTemplates([]); }
  };
  cTpl.querySelector('#eb-tpl-save').onclick = async () => {
    const name = cTpl.querySelector('#eb-tpl-name').value.trim();
    if (!name) return App.toast('Donnez un nom à votre modèle.', 'error');
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/embed-templates`, { method: 'POST', body: { name, ...getPayload() } });
      App.toast(`Modèle « ${name} » sauvegardé.`);
      cTpl.querySelector('#eb-tpl-name').value = '';
      loadTemplates();
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // Restauration du brouillon dans les champs
  ['content', 'author', 'title', 'description', 'color', 'image', 'thumbnail', 'footer'].forEach((k) => {
    const el = field('eb-' + k);
    if (el && d[k]) el.value = d[k];
  });

  renderButtons();
  updatePreview();
  loadTemplates();
};

Dashboard.renderers.members = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Membres du serveur', 'La liste des membres avec leurs rôles, niveaux et coins · et des actions directes.');
  const rolesList = data.roles || [];
  const c = Dashboard.card(root, 'Recherche', '');
  c.innerHTML += `<input class="dash-input" id="m-search" placeholder="🔍 Rechercher un membre…" style="max-width:320px" />`;
  const listEl = App.el(`<div id="m-list" style="margin-top:12px"></div>`);
  root.appendChild(listEl);

  let members = [];
  try {
    const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/members`);
    members = r.members || [];
  } catch (e) { listEl.appendChild(App.el(`<div class="dash-empty">${App.escapeHtml(e.message)}</div>`)); return; }

  const render = (q = '') => {
    listEl.innerHTML = '';
    const filtered = members.filter((m) => !q || m.tag.toLowerCase().includes(q.toLowerCase()));
    if (!filtered.length) { listEl.appendChild(App.el(`<div class="dash-empty">Aucun membre trouvé.</div>`)); return; }
    filtered.forEach((m) => {
      const rolesHtml = m.roles.length
        ? m.roles.map((r) => `<span class="m-role" style="background:${r.color === '#000000' ? '#2f3136' : r.color}33;color:${r.color === '#000000' ? '#b9bbbe' : r.color};border:1px solid ${r.color === '#000000' ? '#2f3136' : r.color}55">${App.escapeHtml(r.name)}</span>`).join('')
        : '<span style="color:var(--d-dim);font-size:11px">aucun rôle</span>';
      const row = App.el(`
        <div class="dash-member">
          ${Dashboard.decoWrap(`<img class="m-avatar" src="${App.escapeHtml(m.avatar)}" alt="" loading="lazy" />`, m.deco)}
          <div class="m-info">
            <b>${App.escapeHtml(m.username)}</b>${m.is_owner ? '' : ''}
            <div class="m-roles">${rolesHtml}</div>
            <div class="m-meta">${Number(m.coins) || 0} coins · niveau ${Number(m.level) || 0} (${Number(m.xp) || 0} XP)</div>
          </div>
          <div class="m-actions">
            <button class="dash-btn dash-btn-sm" data-coins>Coins</button>
            <button class="dash-btn dash-btn-sm" data-role>Rôle</button>
            <button class="dash-btn dash-btn-danger dash-btn-sm" data-kick>Expulser</button>
          </div>
        </div>`);
      row.querySelector('[data-coins]').onclick = () => App.prompt('Coins à donner (ex : 500, ou -100 pour retirer) :', '500').then(async (val) => {
        if (!val) return;
        const amt = parseInt(val, 10);
        if (!amt) return App.toast('Montant invalide.', 'error');
        try {
          const r2 = await App.api(`/bots/${bot.id}/guilds/${guildId}/members/coins`, { method: 'POST', body: { user_id: m.id, amount: amt } });
          m.coins = r2.coins;
          App.toast(`${amt > 0 ? '+' : ''}${amt} coins pour ${m.username} !`);
          render(c.querySelector('#m-search').value);
        } catch (e) { App.toast(e.message, 'error'); }
      });
      row.querySelector('[data-role]').onclick = () => {
        App.modal(`
          <div class="modal-header"><h3>Rôle · ${App.escapeHtml(m.username)}</h3><button class="x-btn" data-close aria-label="Fermer" type="button">×</button></div>
          <div class="modal-body">
            <label class="field-label">Rôle</label>
            <select class="input" id="mr-role">${rolesList.map((r) => `<option value="${App.escapeHtml(r.id)}">${App.escapeHtml(r.name)}</option>`).join('')}</select>
            <div style="display:flex;gap:10px;margin-top:16px">
              <button class="btn btn-primary" id="mr-add" style="flex:1">Ajouter</button>
              <button class="btn btn-danger" id="mr-remove" style="flex:1">Retirer</button>
            </div>
          </div>`);
        document.querySelector('[data-close]').onclick = App.closeModal;
        document.querySelector('#mr-add').onclick = async () => {
          try { await App.api(`/bots/${bot.id}/guilds/${guildId}/members/role`, { method: 'POST', body: { user_id: m.id, role_id: document.querySelector('#mr-role').value, action: 'add' } }); App.closeModal(); App.toast('Rôle ajouté.'); }
          catch (e) { App.toast(e.message, 'error'); }
        };
        document.querySelector('#mr-remove').onclick = async () => {
          try { await App.api(`/bots/${bot.id}/guilds/${guildId}/members/role`, { method: 'POST', body: { user_id: m.id, role_id: document.querySelector('#mr-role').value, action: 'remove' } }); App.closeModal(); App.toast('Rôle retiré.'); }
          catch (e) { App.toast(e.message, 'error'); }
        };
      };
      row.querySelector('[data-kick]').onclick = async () => {
        if (!(await App.confirm(`Expulser ${m.username} du serveur ?`))) return;
        try { await App.api(`/bots/${bot.id}/guilds/${guildId}/members/kick`, { method: 'POST', body: { user_id: m.id, reason: 'Expulsé depuis le dashboard Hoxera' } }); App.toast(`${m.username} a été expulsé.`); members = members.filter((x) => x.id !== m.id); render(c.querySelector('#m-search').value); }
        catch (e) { App.toast(e.message, 'error'); }
      };
      listEl.appendChild(row);
    });
  };
  c.querySelector('#m-search').addEventListener('input', (e) => render(e.target.value));
  render();

  // Historique des sanctions (v188) : les avertissements récents du serveur
  const warnCard = Dashboard.card(root, 'Avertissements récents', 'Les dernières sanctions infligées sur le serveur (warn, timeout, kick, ban) — issues de la modération et de l\'auto-modération.');
  const warnList = App.el('<div id="m-warnings" style="display:flex;flex-direction:column;gap:6px;margin-top:10px"></div>');
  warnCard.appendChild(warnList);
  try {
    const wr = await App.api(`/bots/${bot.id}/guilds/${guildId}/warnings`);
    const warns = wr.warnings || [];
    if (!warns.length) {
      warnList.appendChild(App.el('<div class="dash-empty">Aucun avertissement pour le moment.'));
    } else {
      const actionLabel = { warn: 'warn', timeout: '⏱️ timeout', kick: 'kick', ban: 'ban' };
      warns.slice(0, 20).forEach((w) => {
        const tag = w.user_tag || w.user_id;
        warnList.appendChild(App.el(`
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;background:var(--d-surface-2,#23262e);font-size:13px">
            <b style="min-width:140px;overflow:hidden;text-overflow:ellipsis">${App.escapeHtml(tag)}</b>
            <span style="font-size:11px;padding:1px 8px;border-radius:99px;background:rgba(237,66,69,.15);color:#ed4245;white-space:nowrap">${App.escapeHtml(actionLabel[w.action] || w.action || 'warn')}</span>
            <span style="flex:1;min-width:120px;color:var(--d-dim,#a0a5b3);overflow-wrap:anywhere">${App.escapeHtml(w.reason || '—')}</span>
            <span style="font-size:11px;color:var(--d-dim,#a0a5b3);white-space:nowrap">${App.escapeHtml(String(w.created_at || '').replace('T', ' ').slice(0, 16))}${w.channel_name ? ' · #' + App.escapeHtml(w.channel_name) : ''}</span>
          </div>`));
      });
    }
  } catch (e) { warnList.appendChild(App.el(`<div class="dash-empty">${App.escapeHtml(e.message)}</div>`)); }
};

// ---------- Statistiques ----------
Dashboard.renderers.stats = async (content) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Statistiques du serveur', 'Activité des 7 derniers jours · mesurée automatiquement par le bot.');
  let s;
  try { s = await App.api(`/bots/${bot.id}/guilds/${guildId}/stats`); }
  catch (e) { root.appendChild(App.el(`<div class="dash-empty">${App.escapeHtml(e.message)}</div>`)); return; }
  const activity = Array.isArray(s && s.activity) ? s.activity : [];
  const joins = Array.isArray(s && s.joins) ? s.joins : [];
  const topActive = Array.isArray(s && s.top_active) ? s.top_active : [];

  const maxMsgs = Math.max(...activity.map((d) => d.messages), 1);
  const maxJoins = Math.max(...joins.map((d) => d.members), 1);
  const dayLabels = activity.map((d) => new Date(d.day + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }));

  const bars = (values, max, color, unit, labels) => values.map((v, i) => `
    <div class="bar-col">
      <div class="bar-val">${v}</div>
      <div class="bar" style="height:${Math.max(4, Math.round((v / max) * 90))}px;background:${color}"></div>
      <div class="bar-lbl">${App.escapeHtml(labels[i])}</div>
    </div>`).join('');

  const c1 = Dashboard.card(root, 'Messages par jour', '');
  c1.appendChild(App.el(`<div class="chart">${bars(activity.map((d) => d.messages), maxMsgs, 'linear-gradient(180deg,#5865F2,#4752c4)', 'msg', dayLabels)}</div>`));
  if (!activity.some((d) => d.messages)) c1.appendChild(App.el(`<div class="desc" style="margin-top:8px">Les statistiques commencent à se remplir dès que les membres discutent !</div>`));

  const c2 = Dashboard.card(root, 'Nouveaux membres par jour', '');
  c2.appendChild(App.el(`<div class="chart">${bars(joins.map((d) => d.members), maxJoins, 'linear-gradient(180deg,#57F287,#3ba55d)', 'mbr', dayLabels)}</div>`));

  const c3 = Dashboard.card(root, 'Top actifs (7 jours)', 'Les membres qui discutent le plus.');
  if (!topActive.length) c3.appendChild(App.el(`<div class="dash-empty">Pas encore assez de messages.</div>`));
  else {
    topActive.forEach((t, i) => {
      c3.appendChild(App.el(`
        <div class="dash-member" style="border:none;padding:7px 2px">
          ${Dashboard.decoWrap(`<img class="m-avatar" src="${App.escapeHtml(t.avatar)}" alt="" loading="lazy" />`, t.deco)}
          <div class="m-info"><b>${App.escapeHtml(t.tag)}</b><div class="m-meta">${t.messages} messages</div></div>
          <div class="m-actions"><span class="dash-badge ${i === 0 ? 'ok' : ''}">${['','',''][i] || `#${i + 1}`}</span></div>
        </div>`));
    });
  }

  // Commandes utilisées (stats d'utilisation v88)
  try {
    const cs = await App.api(`/bots/${bot.id}/guilds/${guildId}/stats/commands`);
    const csByDay = Array.isArray(cs && cs.byDay) ? cs.byDay : [];
    const csTop = Array.isArray(cs && cs.top) ? cs.top : [];
    const c4 = Dashboard.card(root, 'Commandes utilisées', `${App.pluriel((cs && cs.total) || 0, 'commande utilisée', 'commandes utilisées')} sur 30 jours.`);
    if (!(cs && cs.total) || !csByDay.length) {
      c4.appendChild(App.el(`<div class="desc" style="margin:0">Les compteurs se remplissent dès que les membres utilisent les commandes.</div>`));
    } else {
      const maxCmd = Math.max(...csByDay.map((d) => d.commands), 1);
      c4.appendChild(App.el(`<div class="chart">${bars(csByDay.map((d) => d.commands), maxCmd, 'linear-gradient(180deg,#8B5CF6,#6d28d9)', 'cmd', csByDay.map((d) => new Date(d.day + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })))}</div>`));
      c4.appendChild(App.el(`<div class="dash-label" style="margin-top:12px">Top commandes (30 j)</div>`));
      csTop.slice(0, 8).forEach((c5, i) => {
        c4.appendChild(App.el(`
          <div style="display:flex;align-items:center;gap:10px;padding:6px 2px;border-bottom:1px solid #222434">
            <span style="font-size:16px">${['','',''][i] || `#${i + 1}`}</span>
            <span style="flex:1;font-size:14px">/${App.escapeHtml(c5.command)}</span>
            <span class="dash-badge">${c5.n} fois</span>
          </div>`));
      });
    }
  } catch { /* les stats de commandes s'affichent dès qu'elles existent */ }
};

// ---------- Annonces programmées ----------
const ANNOUNCEMENT_TZ_OPTIONS = [
  ['Europe/Paris', 'Paris (Europe/Paris)'],
  ['Europe/Brussels', 'Bruxelles (Europe/Brussels)'],
  ['Europe/London', 'Londres (Europe/London)'],
  ['Europe/Madrid', 'Madrid (Europe/Madrid)'],
  ['Europe/Zurich', 'Genève (Europe/Zurich)'],
  ['America/Toronto', 'Montréal (America/Toronto)'],
  ['America/New_York', 'New York (America/New_York)'],
  ['America/Los_Angeles', 'Los Angeles (America/Los_Angeles)'],
  ['America/Sao_Paulo', 'São Paulo (America/Sao_Paulo)'],
  ['America/Mexico_City', 'Mexico (America/Mexico_City)'],
  ['Africa/Casablanca', 'Casablanca (Africa/Casablanca)'],
  ['Africa/Dakar', 'Dakar (Africa/Dakar)'],
  ['Indian/Reunion', 'La Réunion (Indian/Reunion)'],
  ['Indian/Antananarivo', 'Antananarivo (Indian/Antananarivo)'],
  ['Asia/Tokyo', 'Tokyo (Asia/Tokyo)'],
  ['Australia/Sydney', 'Sydney (Australia/Sydney)'],
];
const ANNOUNCEMENT_TZ_LABEL = Object.fromEntries(ANNOUNCEMENT_TZ_OPTIONS.map(([tz, label]) => [tz, label.split(' (')[0]]));

Dashboard.renderers.announcements = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Annonces programmées', 'Messages envoyés tout seuls aux jours et heures choisis (ex. : lundi 18 h).');
  const textChannels = (data.channels || []).filter((ch) => !ch.category && !ch.voice);
  const rolesList = (data.roles || []).filter((role) => role.name !== '@everyone');
  // v276 — message épinglé en bas de salon (sticky)
  const stk = data.sticky || { enabled: false, channel: '', every: 10, content: '', embed: true };
  const cStk = Dashboard.card(root, 'Message épinglé en bas (sticky)', 'Un message important qui remonte toujours tout en bas du salon : règlement, événement, lien utile…');
  cStk.innerHTML += `
    <label style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="stk-enabled" ${stk.enabled ? 'checked' : ''} /> Activer le sticky sur ce serveur</label>
    <label class="dash-label">Salon concerné</label>
    <select class="dash-select" id="stk-channel">
      <option value="">— Aucun salon —</option>
      ${textChannels.map((ch) => `<option value="${App.texte(ch.id)}" ${stk.channel === ch.id ? 'selected' : ''}># ${App.escapeHtml(ch.name)}</option>`).join('')}
    </select>
    <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:10px">
      <div><label class="dash-label">Republication</label><select class="dash-select" id="stk-every" style="max-width:190px">${[5, 10, 20, 50].map((n) => `<option value="${n}" ${Number(stk.every) === n ? 'selected' : ''}>tous les ${n} messages</option>`).join('')}</select></div>
      <div><label class="dash-label">Présentation</label><select class="dash-select" id="stk-embed" style="max-width:190px"><option value="1" ${stk.embed ? 'selected' : ''}>Joli encadré (embed)</option><option value="0" ${stk.embed ? '' : 'selected'}>Texte simple</option></select></div>
    </div>
    <label class="dash-label">Contenu du message</label>
    <textarea class="dash-input" id="stk-content" rows="4" style="width:100%;font-size:13px" placeholder="Règlement : merci de rester respectueux…&#10;Événement vendredi 20 h !">${App.escapeHtml(stk.content || '')}</textarea>
    <div style="font-size:12px;color:var(--d-dim);margin-top:8px">Le bot supprime uniquement SON ancien message épinglé puis le republie tout en bas : les messages des membres ne sont jamais touchés.</div>
    <div style="margin-top:12px"><button class="dash-save-action dash-btn dash-btn-primary" id="stk-save">Enregistrer le sticky</button></div>`;
  cStk.querySelector('#stk-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/sticky`, { method: 'PUT', body: {
      enabled: cStk.querySelector('#stk-enabled').checked,
      channel: cStk.querySelector('#stk-channel').value,
      every: Number(cStk.querySelector('#stk-every').value),
      embed: cStk.querySelector('#stk-embed').value === '1',
      content: cStk.querySelector('#stk-content').value,
    } });
    App.retourEnregistrement(bouton);
    App.toast(r.ok ? 'Sticky enregistré.' : 'Enregistrement impossible.');
    Dashboard.loadGuild().then((d) => (Dashboard.renderers[Dashboard.state.module] || Dashboard.renderers.announcements)(content, d));
  };
  const [scheduledResult, customResult] = await Promise.all([
    App.api(`/bots/${bot.id}/guilds/${guildId}/scheduled`),
    App.api(`/bots/${bot.id}/guilds/${guildId}/announcements/custom`).catch(() => ({ config: null })),
  ]);
  const scheduled = scheduledResult.scheduled || [];
  const customAnnouncement = customResult.config || { id: null, name: 'Annonce personnalisée', title: '', message: '', color: '#5865F2', image_url: '', footer: '', channels: [], ping_roles: [] };
  const currentTz = ((data.settings || {}).timezone) || 'Europe/Paris';

  // Le nouveau composeur est indépendant des annonces programmées.
  const cCustom = Dashboard.card(root, 'Annonce personnalisée', 'Composez un panneau complet, choisissez plusieurs salons et les rôles à mentionner, puis publie-le immédiatement. Les annonces programmées historiques restent conservées en dessous.');
  cCustom.classList.add('custom-announcement-card');
  const customData = {
    ...customAnnouncement,
    name: String(customAnnouncement.name || 'Annonce personnalisée'),
    title: String(customAnnouncement.title || ''),
    message: String(customAnnouncement.message || ''),
    color: /^#[0-9a-fA-F]{6}$/.test(String(customAnnouncement.color || '')) ? String(customAnnouncement.color) : '#5865F2',
    image_url: String(customAnnouncement.image_url || ''),
    footer: String(customAnnouncement.footer || ''),
  };
  const selectedAnnChannels = new Set(Array.isArray(customAnnouncement.channels) ? customAnnouncement.channels.map(String) : []);
  const selectedAnnRoles = new Set(Array.isArray(customAnnouncement.ping_roles) ? customAnnouncement.ping_roles.map(String) : []);
  const announcementMarks = [
    ['B', '**', '**', 'Gras'],
    ['I', '*', '*', 'Italique'],
    ['U', '__', '__', 'Souligné'],
    ['S', '~~', '~~', 'Barré'],
    ['<>', '`', '`', 'Code court'],
    ['{}', '```\n', '\n```', 'Bloc de code'],
    [App.glyphe('bulle', { taille: 14 }), '> ', '', 'Citation'],
    ['•', '- ', '', 'Liste'],
    [App.glyphe('lien', { taille: 14 }), '[', '](https://...)', 'Lien Markdown'],
  ];
  cCustom.innerHTML += `
    <div class="ca-status-row"><span class="dash-badge ok">Éditeur visuel</span><span class="ca-status-copy">Formatage Discord pris en charge : gras, italique, souligné, code et citations.</span></div>
    <div class="ca-top-grid">
      <div>
        <label class="dash-label">Nom de cette annonce</label>
        <input class="dash-input" id="ca-name" value="${App.escapeHtml(customData.name)}" maxlength="80" placeholder="Annonce de la communauté" />
        <label class="dash-label">Titre affiché sur Discord</label>
        <input class="dash-input" id="ca-title" value="${App.escapeHtml(customData.title)}" maxlength="256" placeholder="📣 Grande annonce" />
      </div>
      <div>
        <label class="dash-label">Couleur du panneau</label>
        <div class="ca-color-row"><input type="color" id="ca-color" value="${customData.color}" /><input class="dash-input" id="ca-color-hex" value="${customData.color}" maxlength="7" placeholder="#5865F2" /></div>
        <label class="dash-label">Image en bas du panneau (optionnelle)</label>
        <input class="dash-input" id="ca-image" value="${App.escapeHtml(customData.image_url)}" maxlength="500" placeholder="https://.../image.png" />
      </div>
    </div>
    <div class="ca-destination-grid">
      <div><label class="dash-label">Salons de publication (plusieurs possibles)</label><div class="ca-choice-list" id="ca-channels"></div></div>
      <div><label class="dash-label">Rôles à mentionner</label><div class="ca-choice-list" id="ca-roles"></div></div>
    </div>
    <label class="dash-label">Message complet</label>
    <div class="ca-toolbar" role="toolbar" aria-label="Formatage du message">${announcementMarks.map(([label,,, title], index) => `<button type="button" class="ca-mark" data-mark="${index}" title="${title}">${label}</button>`).join('')}</div>
    <textarea class="dash-input ca-message" id="ca-message" rows="9" maxlength="4000" placeholder="Écrivez votre annonce ici…">${App.escapeHtml(customData.message)}</textarea>
    <div class="ca-editor-help">Sélectionnez un texte puis cliquez sur un bouton, ou cliquez sans sélectionner pour insérer un modèle. Les mentions de rôles seront ajoutées automatiquement en haut du panneau.</div>
    <label class="dash-label">Footer de l'annonce (optionnel)</label>
    <input class="dash-input" id="ca-footer" value="${App.escapeHtml(customData.footer)}" maxlength="200" placeholder="Hoxera · Informations du serveur" />
    <div class="ca-preview-wrap" id="ca-preview"></div>
    <div class="ca-actions"><button class="dash-btn dash-btn-sm" id="ca-save">Enregistrer le brouillon</button><button class="dash-btn dash-btn-primary" id="ca-send">Publier maintenant</button></div>
    <div class="ca-status-line" id="ca-status"></div>`;

  const caMessage = cCustom.querySelector('#ca-message');
  const caPreview = cCustom.querySelector('#ca-preview');
  const caStatus = cCustom.querySelector('#ca-status');
  const markdownPreview = (value) => {
    let html = App.escapeHtml(String(value || ''));
    html = html.replace(/```([\s\S]*?)```/g, '<pre>$1</pre>');
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.replace(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g, '<a href="$2">$1</a>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/__([^_]+)__/g, '<u>$1</u>');
    html = html.replace(/~~([^~]+)~~/g, '<s>$1</s>');
    html = html.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
    html = html.replace(/^&gt; (.*)$/gm, '<blockquote>$1</blockquote>');
    html = html.replace(/^- (.*)$/gm, '<div class="ca-bullet">• $1</div>');
    return html.replace(/\n/g, '<br/>');
  };
  const renderAnnouncementPreview = () => {
    const color = /^#[0-9a-fA-F]{6}$/.test(cCustom.querySelector('#ca-color').value) ? cCustom.querySelector('#ca-color').value : '#5865F2';
    const roleNames = [...selectedAnnRoles].map((ref) => rolesList.find((role) => String(role.id) === ref || String(role.name) === ref)).filter(Boolean).map((role) => `<span class="ca-role-mention">@${App.escapeHtml(role.name)}</span>`).join(' ');
    const image = cCustom.querySelector('#ca-image').value.trim();
    caPreview.innerHTML = `<div class="ca-preview-label">👀 Aperçu Discord <span>Actualisé en direct</span></div><div class="ca-discord-preview"><div class="ca-discord-author"><span class="ca-bot-avatar">⚡</span><b>Hoxera</b><span>APP</span></div>${roleNames ? `<div class="ca-preview-pings">${App.assainir(roleNames)}</div>` : ''}<div class="ca-embed-preview" style="border-left-color:${App.texte(color)}">${cCustom.querySelector('#ca-title').value.trim() ? `<div class="ca-embed-title">${App.escapeHtml(cCustom.querySelector('#ca-title').value.trim())}</div>` : ''}<div class="ca-embed-body">${markdownPreview(caMessage.value) || '<span class="ca-placeholder">Votre message apparaîtra ici…</span>'}</div>${image && /^https:\/\//i.test(image) ? `<img src="${App.escapeHtml(image)}" alt="" />` : ''}<div class="ca-embed-footer">${App.escapeHtml(cCustom.querySelector('#ca-footer').value.trim() || '')}</div></div></div>`;
  };
  Dashboard.renderDiscordMultiSelect(cCustom.querySelector('#ca-channels'), {
    items: textChannels,
    selected: selectedAnnChannels,
    icon: '💬',
    placeholder: 'Ajouter un salon de publication',
    emptyText: 'Aucun salon textuel reçu de Discord.',
    selectedEmptyText: 'Aucun salon de publication sélectionné.',
    selectedClass: 'ca-choice',
  });
  Dashboard.renderDiscordMultiSelect(cCustom.querySelector('#ca-roles'), {
    items: rolesList,
    selected: selectedAnnRoles,
    icon: '🛡️',
    placeholder: 'Ajouter un rôle à mentionner',
    emptyText: 'Aucun rôle reçu de Discord.',
    selectedEmptyText: 'Aucun rôle à mentionner.',
    selectedClass: 'ca-choice',
    onChange: renderAnnouncementPreview,
  });
  const insertAnnouncementMark = (before, after) => {
    const start = caMessage.selectionStart;
    const end = caMessage.selectionEnd;
    const selected = caMessage.value.slice(start, end);
    const value = selected || (before === '> ' || before === '- ' ? 'votre texte' : before === '[' ? 'texte' : 'texte');
    caMessage.value = `${caMessage.value.slice(0, start)}${before}${value}${after}${caMessage.value.slice(end)}`;
    const cursor = start + before.length + value.length + after.length;
    caMessage.focus();
    caMessage.setSelectionRange(cursor, cursor);
    renderAnnouncementPreview();
  };
  cCustom.querySelectorAll('[data-mark]').forEach((button) => {
    button.onclick = () => { const mark = announcementMarks[Number(button.dataset.mark)]; insertAnnouncementMark(mark[1], mark[2]); };
  });
  cCustom.querySelector('#ca-color').oninput = (event) => { cCustom.querySelector('#ca-color-hex').value = event.target.value.toUpperCase(); renderAnnouncementPreview(); };
  cCustom.querySelector('#ca-color-hex').oninput = (event) => { const value = event.target.value.trim(); if (/^#[0-9a-fA-F]{6}$/.test(value)) { cCustom.querySelector('#ca-color').value = value; renderAnnouncementPreview(); } };
  ['#ca-title', '#ca-image', '#ca-footer'].forEach((selector) => cCustom.querySelector(selector).addEventListener('input', renderAnnouncementPreview));
  caMessage.addEventListener('input', renderAnnouncementPreview);
  renderAnnouncementPreview();
  const collectCustomAnnouncement = () => ({
    name: cCustom.querySelector('#ca-name').value.trim(),
    title: cCustom.querySelector('#ca-title').value.trim(),
    message: caMessage.value,
    color: cCustom.querySelector('#ca-color').value,
    image_url: cCustom.querySelector('#ca-image').value.trim(),
    footer: cCustom.querySelector('#ca-footer').value.trim(),
    channels: [...selectedAnnChannels],
    ping_roles: [...selectedAnnRoles],
  });
  const saveCustomAnnouncement = async (silent = false) => {
    const payload = collectCustomAnnouncement();
    if (!payload.message.trim()) throw new Error('Écrivez le contenu de votre annonce.');
    if (!payload.channels.length) throw new Error('Choisissez au moins un salon de publication.');
    const result = await App.api(`/bots/${bot.id}/guilds/${guildId}/announcements/custom`, { method: 'PUT', body: payload });
    if (caStatus) caStatus.textContent = silent ? 'Brouillon enregistré, publication en cours…' : 'Brouillon enregistré. Il sera publié uniquement après le bouton « Publier maintenant ».'.replace('uniquement', silent ? 'ensuite' : 'uniquement');
    if (!silent) App.toast('Brouillon d’annonce enregistré.');
    return result;
  };
  cCustom.querySelector('#ca-save').onclick = async () => { try { await saveCustomAnnouncement(false); } catch (e) { App.toast(e.message, 'error'); } };
  cCustom.querySelector('#ca-send').onclick = async () => {
    const button = cCustom.querySelector('#ca-send');
    button.disabled = true; button.textContent = '⏳ Publication…';
    try {
      await saveCustomAnnouncement(true);
      const result = await App.api(`/bots/${bot.id}/guilds/${guildId}/announcements/custom/send`, { method: 'POST' });
      caStatus.textContent = `Annonce publiée dans ${App.pluriel(result.sent || 0, 'salon', 'salons')}.` + (result.missingChannels && result.missingChannels.length ? ' Certains salons sont introuvables.' : '');
      App.toast('Annonce publiée sur Discord.');
    } catch (e) { App.toast(e.message, 'error'); }
    button.disabled = false; button.textContent = 'Publier maintenant';
  };

  const c = Dashboard.card(root, 'Mes annonces programmées', `Jusqu'à 20 annonces. Envoi à l'heure de : ${ANNOUNCEMENT_TZ_LABEL[currentTz] || currentTz}.`);
  const list = App.el(`<div id="ann-list"></div>`);
  c.appendChild(list);
  const render = () => {
    list.innerHTML = '';
    if (!scheduled.length) list.appendChild(App.el(`<div class="dash-empty">Aucune annonce programmée.</div>`));
    scheduled.forEach((a) => {
      const days = String(a.days || '').split(',').map((x) => parseInt(x, 10)).filter(Boolean);
      const dayNames = ['', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
      const row = App.el(`
        <div class="dash-member" style="border:1px solid var(--d-border);border-radius:12px;margin-bottom:9px">
          <div class="m-info" style="flex:1">
            <b>${String(a.hour).padStart(2, '0')}h${String(a.minute).padStart(2, '0')}</b>
            <div class="m-meta">${days.length === 7 ? 'Tous les jours' : days.map((d) => dayNames[d]).join(' · ')} · <#${App.escapeHtml(a.channel_id)}></div>
            <div style="color:var(--d-dim);font-size:13px;margin-top:4px;max-width:520px">${App.escapeHtml(a.text.slice(0, 160))}${a.text.length > 160 ? '…' : ''}</div>
          </div>
          <div class="m-actions">
            <button class="dash-btn dash-btn-sm" data-toggle>${a.enabled ? '⏸ Désactiver' : '▶️ Activer'}</button>
            <button class="dash-btn dash-btn-danger dash-btn-sm" data-del>Supprimer</button>
          </div>
        </div>`);
      row.querySelector('[data-toggle]').onclick = async () => {
        try {
          await App.api(`/bots/${bot.id}/guilds/${guildId}/scheduled/${a.id}`, { method: 'PUT', body: { enabled: a.enabled ? 0 : 1 } });
          App.toast(a.enabled ? 'Annonce désactivée.' : 'Annonce activée !');
          Dashboard.renderers.announcements(content, data);
        } catch (e) { App.toast(e.message, 'error'); }
      };
      row.querySelector('[data-del]').onclick = async () => {
        if (!(await App.confirm('Supprimer cette annonce ?'))) return;
        try { await App.api(`/bots/${bot.id}/guilds/${guildId}/scheduled/${a.id}`, { method: 'DELETE' }); App.toast('Annonce supprimée.'); Dashboard.renderers.announcements(content, data); }
        catch (e) { App.toast(e.message, 'error'); }
      };
      list.appendChild(row);
    });
  };
  render();

  const c2 = Dashboard.card(root, '＋ Nouvelle annonce', '');
  c2.innerHTML += `
    <label class="dash-label">Fuseau horaire (heure d'envoi)</label>
    <select class="dash-select" id="a-tz">${ANNOUNCEMENT_TZ_OPTIONS.map(([tz, label]) => `<option value="${tz}" ${tz === currentTz ? 'selected' : ''}>${label}</option>`).join('')}</select>
    <label class="dash-label" style="margin-top:10px">Salon</label>
    <select class="dash-select" id="a-channel">${textChannels.map((ch) => `<option value="${App.texte(ch.id)}">#${App.escapeHtml(ch.name)}</option>`).join('')}</select>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">
      <div style="flex:1;min-width:96px"><label class="dash-label">Heure</label><select class="dash-select" id="a-hour">${Dashboard.presetOptions(Array.from({ length: 24 }, (_, h) => [h, String(h).padStart(2, '0') + ' h']), 18)}</select></div>
      <div style="flex:1;min-width:96px"><label class="dash-label">Minute</label><select class="dash-select" id="a-minute">${Dashboard.presetOptions(Array.from({ length: 12 }, (_, m) => [m * 5, String(m * 5).padStart(2, '0')]), 0)}</select></div>
    </div>
    <label class="dash-label" style="margin-top:10px">Jours</label>
    <div class="dash-filter-grid" style="grid-template-columns:repeat(auto-fit,minmax(125px,1fr))">
      ${['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'].map((d, i) => `
        <label class="dash-filter"><input type="checkbox" data-day="${i + 1}" checked /><span><b>${d}</b></span></label>`).join('')}
    </div>
    <label class="dash-label" style="margin-top:10px">Message</label>
    <textarea class="dash-input" id="a-text" rows="3" placeholder="Ex : 📣 Rappel : réunion du staff ce soir à 20 h !"></textarea>
    <button class="dash-btn dash-btn-primary" style="margin-top:12px" id="a-add">Programmer</button>`;
  c2.querySelector('#a-add').onclick = async (e) => {
    const bouton = e.currentTarget;
    const days = [...c2.querySelectorAll('[data-day]')].filter((x) => x.checked).map((x) => Number(x.dataset.day));
    const text = c2.querySelector('#a-text').value.trim();
    if (!days.length || !text) return App.toast('Choisissez au moins un jour et écrivez le message.', 'error');
    try {
      const chosenTz = c2.querySelector('#a-tz').value;
      if (chosenTz !== currentTz) {
        await App.api(`/bots/${bot.id}/guilds/${guildId}/settings`, { method: 'PUT', body: { timezone: chosenTz } });
      }
      await App.api(`/bots/${bot.id}/guilds/${guildId}/scheduled`, { method: 'POST', body: {
        channel_id: c2.querySelector('#a-channel').value,
        hour: parseInt(c2.querySelector('#a-hour').value, 10) || 0,
        minute: parseInt(c2.querySelector('#a-minute').value, 10) || 0,
        days,
        text,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Annonce programmée ! 🎉');
      Dashboard.renderers.announcements(content, data);
    } catch (e) { App.toast(e.message, 'error'); }
  };
};

// ---------- Journaux ----------
Dashboard.renderers.logs = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const s = data.settings;
  const ev = data.log_events || {};
  const textChannels = (data.channels || []).filter((channel) => !channel.category && !channel.voice);
  const root = Dashboard.header(content, '', 'Journaux de modération', 'Un salon où le bot note ce que vous choisissez de suivre.');
  const c = Dashboard.card(root, 'Configuration', 'Activez avec /modlogs set #salon ou ici.');
  c.innerHTML += `
    <label class="dash-label">Salon des journaux</label>
    <select class="dash-select" id="l-channel">
      <option value="">— Journaux désactivés —</option>
      ${textChannels.map((channel) => `<option value="#${App.escapeHtml(channel.name)}" ${Dashboard.discordRefMatches(s.log_channel, channel) ? 'selected' : ''}>#${App.escapeHtml(channel.name)}</option>`).join('')}
      ${Dashboard.currentDiscordOption(s.log_channel, textChannels, '', 'configuration actuelle · salon introuvable')}
    </select>
    <label class="dash-label" style="margin-top:12px">Que devez-je tracer ?</label>
    <div class="dash-filter-grid">
      ${[
        ['tickets', 'Tickets', 'ouverture, fermeture, suppression'],
        ['mod', 'Modération', 'kick, ban, warn, timeout, purge…'],
        ['automod', 'Auto-mod', 'liens, spam, mots interdits…'],
        ['messages', 'Messages', 'supprimés, modifiés, purge massive'],
        ['roles', 'Rôles', 'créés, supprimés, modifiés, rôles des membres'],
        ['channels', 'Salons', 'créés, supprimés, modifiés, fils'],
        ['server', 'Serveur', 'réglages modifiés, webhooks'],
        ['voice', 'Vocal', 'connexions, déconnexions, déplacements'],
        ['security', 'Sécurité', 'raids, verrouillages, bouclier'],
        ['joinleave', 'Arrivées / départs', 'nouveaux membres'],
        ['other', 'Boutique & divers', 'achats…'],
      ].map(([key, label, desc]) => `
        <label class="dash-filter">
          <input type="checkbox" data-ev="${key}" ${ev[key] === 1 || ev[key] === true || !Object.keys(ev).length ? 'checked' : ''} />
          <span><b>${label}</b><small>${desc}</small></span>
        </label>`).join('')}
    </div>
    <button class="dash-save-action dash-btn dash-btn-primary" style="margin-top:14px" id="l-save">Enregistrer</button>`;
  c.querySelector('#l-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      const map = {};
      c.querySelectorAll('[data-ev]').forEach((inp) => { map[inp.dataset.ev] = inp.checked ? 1 : 0; });
      await App.api(`/bots/${bot.id}/guilds/${guildId}/settings`, { method: 'PUT', body: { log_channel: c.querySelector('#l-channel').value.trim(), log_events: map } });
      App.retourEnregistrement(bouton);
      App.toast('Journaux enregistrés.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // Historique des actions d'auto-mod (visible même sans salon #logs)
  const hc = Dashboard.card(root, 'Auto-modération · dernières actions', 'Les 20 dernières suppressions automatiques sur ce serveur.');
  const hList = App.el(`<div class="desc">Chargement…</div>`);
  hc.appendChild(hList);
  (async () => {
    try {
      const { logs } = await App.api(`/bots/${bot.id}/guilds/${guildId}/automod/logs`);
      if (!logs.length) { hList.innerHTML = `<div class="desc">Aucune action pour l'instant. Les suppressions de l'auto-mod apparaîtront ici.</div>`; return; }
      hList.innerHTML = logs.slice(0, 20).map((l) => `
        <div style="display:flex;align-items:center;gap:10px;padding:7px 2px;border-bottom:1px solid #222434">
          <span style="font-size:16px"></span>
          <div style="flex:1;min-width:0">
            <b style="font-size:13px">${App.escapeHtml(l.user_tag || 'membre inconnu')}</b>
            <div class="m-meta">${App.escapeHtml(l.reason)} · ${App.escapeHtml(String(l.created_at || '').replace('T', ' '))}</div>
          </div>
        </div>`).join('');
    } catch { hList.innerHTML = `<div class="desc">Historique indisponible pour le moment.</div>`; }
  })();
};


// ---------- 🧹 Nettoyage auto (v318) ----------
Dashboard.renderers.autoclean = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const s = data.settings || {};
  const textChannels = (data.channels || []).filter((channel) => !channel.category && !channel.voice);
  const enabled = !!(s.autoclean_enabled);
  let selected = [];
  try { selected = JSON.parse(s.autoclean_channels || '[]'); } catch { selected = []; }
  if (!Array.isArray(selected)) selected = [];
  const interval = s.autoclean_interval || 10;
  const root = Dashboard.header(content, '', 'Nettoyage auto', 'Dès que c’est activé, le bot commence tout de suite : d’abord les plus anciens messages, puis vers les plus récents. Pas besoin d’attendre un nouveau message. Un message toutes les X secondes. Les épinglés restent.');
  const c = Dashboard.card(root, 'Configuration', 'Choisissez les salons et le rythme, puis enregistrez. Le bot a besoin de la permission « Gérer les messages ».');
  const presets = [[2, '2 s'], [5, '5 s'], [10, '10 s · conseillé'], [15, '15 s'], [30, '30 s'], [60, '1 min'], [120, '2 min'], [300, '5 min'], [600, '10 min'], [1800, '30 min'], [3600, '1 h']];
  c.innerHTML += `
    <label class="dash-label">Activer le nettoyage</label>
    <label class="switch"><input type="checkbox" id="ac-on" ${enabled ? 'checked' : ''} /><span class="slider"></span></label>
    <label class="dash-label">Salons à nettoyer</label>
    <div id="ac-channels" class="discord-multi-host"></div>
    <label class="dash-label">Rythme</label>
    <select class="dash-select" id="ac-interval">
      ${Dashboard.presetOptions(presets, interval, Dashboard.labelSecondes)}
    </select>
    <p class="desc">Rien à envoyer pour lancer le nettoyage : s’il est activé, ça part tout de suite. Ordre : <b>du plus ancien au plus récent</b>, <b>un seul</b> message à chaque rythme choisi. Les épinglés restent.</p>
    <button class="dash-save-action dash-btn dash-btn-primary" style="margin-top:14px" id="ac-save">Enregistrer</button>`;
  const chosen = new Set(selected.map(String).filter(Boolean));
  Dashboard.renderDiscordMultiSelect(c.querySelector('#ac-channels'), {
    items: textChannels,
    selected: chosen,
    icon: '💬',
    placeholder: 'Ajouter un salon',
    emptyText: 'Aucun salon texte reçu de Discord.',
    selectedEmptyText: 'Aucun salon sélectionné.',
    getValue: (ch) => ch.id,
    getLabel: (ch) => `#${ch.name}`,
  });
  c.querySelector('#ac-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/autoclean`, {
        method: 'PUT',
        body: {
          enabled: c.querySelector('#ac-on').checked,
          channels: [...chosen],
          interval: parseInt(c.querySelector('#ac-interval').value, 10),
        },
      });
      App.retourEnregistrement(bouton);
      App.toast('Nettoyage auto enregistré.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
};

// ---------- 🎮 Événements & tournois (v189) ----------
Dashboard.renderers.quiz = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Quiz', 'Créez vos propres quiz, sélectionnez le salon, réglez les points. Les membres répondent avec /quiz.');
  const s = data.settings || {};
  const textChannels = (data.channels || []).filter((channel) => !channel.category && !channel.voice);
  const setsData = await App.api(`/bots/${bot.id}/guilds/${guildId}/quiz/sets`);

  // Configuration générale
  const c = Dashboard.card(root, 'Configuration du quiz', 'Le salon choisi reçoit les questions de /quiz. Vide = le salon où la commande est lancée.');
  const chanOpts = ['<option value="">— Salon où la commande est lancée —</option>']
    .concat(textChannels.map((channel) => `<option value="#${App.escapeHtml(channel.name)}" ${Dashboard.discordRefMatches(s.quiz_channel, channel) ? 'selected' : ''}>#${App.escapeHtml(channel.name)}</option>`));
  if (s.quiz_channel && !textChannels.some((ch) => Dashboard.discordRefMatches(s.quiz_channel, ch))) {
    chanOpts.push(Dashboard.currentDiscordOption(s.quiz_channel, textChannels, '', 'configuration actuelle · salon introuvable'));
  }
  c.innerHTML += `
    <div class="setting-row">
      <label class="dash-label">Salon des questions</label>
      <select class="dash-select" id="qz-channel">${chanOpts.join('')}</select>
    </div>
    <div class="setting-row" style="flex-wrap:wrap">
      <label class="dash-label">Points par bonne réponse</label>
      <input class="dash-input" id="qz-points" type="number" min="1" max="1000" value="${parseInt(s.quiz_points, 10) || 10}" style="max-width:130px" />
      <label class="dash-label" style="margin-top:10px">Points bonus (réponse rapide)</label>
      <input class="dash-input" id="qz-bonus" type="number" min="0" max="500" value="${parseInt(s.quiz_bonus, 10) || 5}" style="max-width:130px" />
      <label class="dash-label" style="margin-top:10px">Fenêtre bonus (secondes)</label>
      <select class="dash-select" id="qz-window" style="max-width:130px">${Dashboard.presetOptions(Dashboard.PRESETS_SEC_COURTES, parseInt(s.quiz_bonus_window, 10) || 8, Dashboard.labelSecondes)}</select>
    </div>
    <div style="margin-top:12px"><button class="dash-save-action dash-btn dash-btn-primary" id="qz-save">Enregistrer les réglages du quiz</button></div>`;
  c.querySelector('#qz-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/quiz/config`, { method: 'PUT', body: {
        channel: c.querySelector('#qz-channel').value.trim(),
        points: parseInt(c.querySelector('#qz-points').value, 10) || 10,
        bonus: parseInt(c.querySelector('#qz-bonus').value, 10) || 5,
        bonus_window: parseInt(c.querySelector('#qz-window').value, 10) || 8,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Configuration du quiz enregistrée.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // Mes quiz
  const list = Dashboard.card(root, 'Mes quiz', 'Vos banques de questions. Désactivez un quiz pour qu\'il ne sorte plus dans /quiz (les questions restent).');
  const sets = setsData.sets || [];
  if (!sets.length) list.appendChild(App.el(`<div class="dash-empty"><div class="big">${App.glyphe('cerveau', { taille: 26 })}</div>Vous n\'avez pas encore créé de quiz · utilisez le formulaire « ➕ Créer un quiz » ci-dessous.<br/><span style="font-size:12px;color:var(--d-dim)">Sans quiz personnalisé, /quiz utilise la banque de questions par défaut.</span></div>`));
  sets.forEach((set) => {
    const qCount = (set.questions || []).length;
    const row = App.el(`
      <div style="display:flex;align-items:center;gap:10px;border:1px solid var(--d-border);border-radius:8px;padding:10px 14px;margin-bottom:8px;flex-wrap:wrap">
        <div style="flex:1;min-width:0">
          <b>${App.escapeHtml(set.name || 'Mon quiz')}</b>
          <div style="color:var(--d-dim);font-size:12px">${App.pluriel(qCount, 'question', 'questions')}${set.channel ? ' · salon #' + App.escapeHtml(set.channel.replace(/^#/, '')) : ''} ${set.enabled ? '' : ' · <span style="color:#ED4245">désactivé</span>'}</div>
        </div>
        <label class="switch" title="Activer / désactiver"><input type="checkbox" data-toggle="${set.id}" ${set.enabled ? 'checked' : ''} /><span class="slider"></span></label>
        <button class="dash-btn dash-btn-sm" data-edit="${set.id}">Modifier</button>
        <button class="dash-btn dash-btn-danger dash-btn-sm" data-del="${set.id}">Supprimer</button>
      </div>`);
    row.querySelector('[data-toggle]').onchange = async (e) => {
      try {
        await App.api(`/bots/${bot.id}/guilds/${guildId}/quiz/sets/${set.id}`, { method: 'PUT', body: { enabled: e.target.checked ? 1 : 0 } });
        App.toast(e.target.checked ? 'Quiz activé !' : 'Quiz désactivé.');
      } catch (err) { App.toast(err.message, 'error'); e.target.checked = !e.target.checked; }
    };
    row.querySelector('[data-edit]').onclick = () => renderEditor(set);
    row.querySelector('[data-del]').onclick = async () => {
      if (!(await App.confirm('Supprimer ce quiz et toutes ses questions ?'))) return;
      try { await App.api(`/bots/${bot.id}/guilds/${guildId}/quiz/sets/${set.id}`, { method: 'DELETE' }); App.toast('Quiz supprimé.'); Dashboard.renderers.quiz(content, data); }
      catch (err) { App.toast(err.message, 'error'); }
    };
    list.appendChild(row);
  });

  // Créer / ✏️ Modifier un quiz
  const editor = Dashboard.card(root, 'Créer un quiz', 'Ajoutez autant de questions que vous voulez : une question + la bonne réponse + deux mauvaises réponses.');
  let editingId = null;
  const editorName = App.el(`<input class="dash-input" id="qze-name" placeholder="Nom du quiz (ex : Culture générale, Jeux vidéo…)" style="max-width:420px" />`);
  const editorChan = App.el(`<select class="dash-select" id="qze-channel">${chanOpts.join('')}</select>`);
  const qWrap = App.el(`<div data-qwrap style="margin-top:14px"></div>`);
  const addQBtn = App.el(`<button class="dash-btn dash-btn-sm" id="qze-add">Ajouter une question</button>`);
  const saveRow = App.el(`<div style="margin-top:8px;display:flex;gap:9px;align-items:center;flex-wrap:wrap"><button class="dash-save-action dash-btn dash-btn-primary" id="qze-save" style="margin-top:14px">Enregistrer le quiz</button></div>`);
  const saveB = saveRow.querySelector('#qze-save');
  editor.appendChild(App.el(`<div>
    <label class="dash-label" style="margin-top:0">Nom du quiz</label></div>`));
  editor.appendChild(editorName);
  editor.appendChild(App.el(`<label class="dash-label" style="margin-top:12px">Salon (vide = salon par défaut)</label>`));
  editor.appendChild(editorChan);
  editor.appendChild(qWrap);
  editor.appendChild(addQBtn);
  editor.appendChild(saveRow);

  const qRow = (q = {}) => {
    const row = App.el(`
      <div data-qrow style="border:1px solid var(--d-border);border-radius:8px;padding:10px;margin-bottom:8px;display:flex;flex-direction:column;gap:6px">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input class="dash-input" data-f-q placeholder="❓ Question (ex : Quelle est la capitale du Japon ?)" value="${App.escapeHtml(q.q || '')}" style="flex:1 1 260px;min-width:0" />
          <button class="dash-btn dash-btn-danger dash-btn-sm" data-q-del>Supprimer</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input class="dash-input" data-f-ok placeholder="✅ Bonne réponse" value="${App.escapeHtml(q.correct || '')}" style="flex:1 1 150px;min-width:0" />
          <input class="dash-input" data-f-w1 placeholder="❌ Mauvaise réponse 1" value="${App.escapeHtml((q.wrong && q.wrong[0]) || '')}" style="flex:1 1 150px;min-width:0" />
          <input class="dash-input" data-f-w2 placeholder="❌ Mauvaise réponse 2" value="${App.escapeHtml((q.wrong && q.wrong[1]) || '')}" style="flex:1 1 150px;min-width:0" />
        </div>
      </div>`);
    row.querySelector('[data-q-del]').onclick = () => { row.remove(); };
    return row;
  };
  const addRow = (q) => qWrap.appendChild(qRow(q));
  addQBtn.onclick = () => addRow({});
  const collect = () => {
    const out = [];
    qWrap.querySelectorAll('[data-f-q]').forEach((inp, i) => {
      const container = inp.closest('[data-qrow]');
      const q = inp.value.trim();
      const ok = container.querySelector('[data-f-ok]').value.trim();
      const w1 = container.querySelector('[data-f-w1]').value.trim();
      const w2 = container.querySelector('[data-f-w2]').value.trim();
      if (!q || !ok) return;
      const wrong = [w1, w2].filter(Boolean);
      if (wrong.length < 2) wrong.push('…');
      out.push({ q: q.slice(0, 300), correct: ok.slice(0, 120), wrong: wrong.map((w) => String(w).slice(0, 120)) });
    });
    return out;
  };

  const renderEditor = (set) => {
    editingId = set.id;
    const headTitle = editor.querySelector('.card-head h3');
    if (headTitle) headTitle.textContent = 'Modifier le quiz';
    editorName.value = set.name || '';
    if (set.channel) {
      const opt = editorChan.querySelector(`option[value="${CSS.escape(set.channel)}"]`);
      if (opt) opt.selected = true; else editorChan.value = '';
    } else editorChan.value = '';
    qWrap.innerHTML = '';
    (set.questions || []).forEach((q) => addRow(q));
    if (!(set.questions || []).length) addRow({});
    saveB.textContent = 'Enregistrer les modifications';
    editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  saveB.onclick = async () => {
    const name = editorName.value.trim();
    const questions = collect();
    if (!name) return App.toast('Donnez un nom à votre quiz !', 'error');
    if (!questions.length) return App.toast('Ajoutez au moins une question complète (question + bonne réponse).', 'error');
    const body = { name: name.slice(0, 80), channel: editorChan.value.trim(), questions };
    try {
      if (editingId) {
        await App.api(`/bots/${bot.id}/guilds/${guildId}/quiz/sets/${editingId}`, { method: 'PUT', body });
        App.toast('Quiz mis à jour.');
      } else {
        await App.api(`/bots/${bot.id}/guilds/${guildId}/quiz/sets`, { method: 'POST', body });
        App.toast('Quiz créé.');
      }
      Dashboard.renderers.quiz(content, data);
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // Classement
  const quizTopRes = await App.api(`/bots/${bot.id}/guilds/${guildId}/quiz/top`);
  const top = Array.isArray(quizTopRes && quizTopRes.top) ? quizTopRes.top : [];
  const c2 = Dashboard.card(root, 'Classement Quiz', 'Les 25 meilleurs joueurs de ce serveur.');
  if (!top.length) c2.appendChild(App.el(`<div class="dash-empty"><div class="big">${App.glyphe('cerveau', { taille: 26 })}</div>Personne n\'a encore joué au quiz · lancez <b>/quiz</b> sur le serveur !</div>`));
  else {
    const table = App.el(`<table class="dash-table"><thead><tr><th>#</th><th>Membre</th><th>Points</th><th>Réponses</th></tr></thead><tbody></tbody></table>`);
    const tb = table.querySelector('tbody');
    // v400 — même correctif que le classement économique : pseudo si connu.
    top.forEach((r, i) => tb.appendChild(App.el(`<tr><td>${['','',''][i] || i + 1}</td><td>${Dashboard.nomMembreTable(r)}</td><td class="num">${Dashboard.nombre(r.score)} pts</td><td class="num">${Dashboard.nombre(r.answers)}</td></tr>`)));
    c2.appendChild(table);
    const exp = App.el(`<div style="margin-top:12px"><button class="btn btn-sm" id="quiz-exp-csv">Exporter en CSV</button></div>`);
    c2.appendChild(exp);
    exp.querySelector('#quiz-exp-csv').onclick = () => {
      const rows = top.map((r, i) => ({ rang: i + 1, user_id: r.user_id, points: r.score, reponses: r.answers }));
      App.downloadCSV(`quiz_${guildId}.csv`, rows);
    };
  }
};

Dashboard.renderers.events = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Événements & tournois', 'Créez des événements datés : les membres s\'inscrivent avec un bouton, le bot rappelle 24 h et 1 h avant.');
  const textChannels = (data.channels || []).filter((ch) => !ch.category && !ch.voice);

  // ---- 📋 Liste des événements ----
  const listCard = Dashboard.card(root, 'Événements du serveur', '');
  const listEl = App.el('<div id="ev-list" style="display:flex;flex-direction:column;gap:8px;margin-top:10px"></div>');
  listCard.appendChild(listEl);

  const fmtDate = (ts) => {
    try {
      return new Date(ts).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch { return String(ts); }
  };

  const renderList = async () => {
    listEl.innerHTML = '';
    let events = [];
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/events`);
      events = r.events || [];
    } catch (e) { listEl.appendChild(App.el(`<div class="dash-empty">${App.escapeHtml(e.message)}</div>`)); return; }
    const upcoming = events.filter((e) => e.starts_at > Date.now()).sort((a, b) => a.starts_at - b.starts_at);
    if (!upcoming.length) {
      listEl.appendChild(App.el('<div class="dash-empty">Aucun événement à venir. Créez votre premier tournoi ci-dessous ! 🎮'));
      return;
    }
    upcoming.forEach((ev) => {
      let participants = [];
      try { participants = JSON.parse(ev.participants || '[]'); } catch {}
      const item = App.el(`
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 12px;border-radius:8px;background:var(--d-surface-2,#23262e);border:1px solid var(--d-border,#2f323b)">
          <div style="flex:1;min-width:180px">
            <b>${App.escapeHtml(ev.title)}</b>
            <div style="font-size:12px;color:var(--d-dim,#a0a5b3)">${App.escapeHtml(fmtDate(ev.starts_at))}${ev.ping_role && ev.ping_role !== 'none' ? ' · 📣 ' + App.escapeHtml(ev.ping_role) : ''}</div>
            ${ev.description ? `<div style="font-size:12px;color:var(--d-dim,#a0a5b3);overflow-wrap:anywhere">${App.escapeHtml(ev.description).slice(0, 160)}</div>` : ''}
          </div>
          <div style="text-align:center;min-width:70px">
            <b style="font-size:18px">${participants.length}</b>
            <div style="font-size:11px;color:var(--d-dim,#a0a5b3)">inscrits</div>
          </div>
          <div style="display:flex;gap:6px">
            <button class="dash-btn dash-btn-sm" data-ev-copy>Copier le lien</button>
            <button class="dash-btn dash-btn-danger dash-btn-sm" data-ev-del>Supprimer</button>
          </div>
        </div>`);
      item.querySelector('[data-ev-copy]').onclick = () => {
        const tz = 'Europe/Paris';
        const p = new Date(ev.starts_at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
        App.toast('Commande copiée : /event create ' + ev.title);
        const cmd = `/event create titre:${ev.title} quand:${p}${ev.ping_role && ev.ping_role !== 'none' ? ' role:' + ev.ping_role : ''}`;
        try { navigator.clipboard.writeText(cmd); } catch {}
        App.modal(`<div class="modal-header"><h3>Commande de recréation</h3><button class="x-btn" data-close aria-label="Fermer" type="button">×</button></div><div class="modal-body"><p style="font-size:13px;overflow-wrap:anywhere">${App.escapeHtml(cmd)}</p><div style="display:flex;gap:10px;margin-top:14px"><button class="btn btn-primary" data-close style="flex:1">OK</button></div></div>`);
        document.querySelectorAll('[data-close]').forEach((b) => b.onclick = App.closeModal);
      };
      item.querySelector('[data-ev-del]').onclick = async () => {
        if (!(await App.confirm(`Supprimer l'événement « ${ev.title} » ?`))) return;
        try { await App.api(`/bots/${bot.id}/guilds/${guildId}/events/${ev.id}`, { method: 'DELETE' }); App.toast('Événement supprimé.'); renderList(); }
        catch (e) { App.toast(e.message, 'error'); }
      };
      listEl.appendChild(item);
    });
  };
  await renderList();

  // ---- ➕ Créer un événement ----
  const createCard = Dashboard.card(root, 'Créer un événement', 'Titre, date (JJ/MM HH:MM · heure du serveur), description, salon d\'annonce et rôle à mentionner en option.');
  const chOpts = ['<option value="">— Salon actuel / premier salon texte —</option>']
    .concat(textChannels.map((ch) => `<option value="${App.texte(ch.id)}">#${App.escapeHtml(ch.name)}</option>`));
  createCard.innerHTML += `
    <label class="dash-label">Titre *</label>
    <input class="dash-input" id="ev-title" placeholder="Tournoi CODM · 1v1" style="max-width:420px" />
    <label class="dash-label">Date & heure (JJ/MM HH:MM) *</label>
    <input class="dash-input" id="ev-when" placeholder="25/08 20:00" style="max-width:180px" />
    <label class="dash-label">Description</label>
    <input class="dash-input" id="ev-desc" placeholder="Règles, prix, lien…" style="max-width:420px" />
    <label class="dash-label">Salon d'annonce</label>
    <select class="dash-select" id="ev-chan" style="max-width:320px">${chOpts.join('')}</select>
    <label class="dash-label">Rôle à mentionner (nom du rôle, laisser vide = aucune mention)</label>
    <input class="dash-input" id="ev-role" placeholder="Ex : Joueur CODM" style="max-width:320px" />
    <div style="margin-top:14px"><button class="dash-btn dash-btn-primary" id="ev-create">Créer l’événement</button></div>`;
  createCard.querySelector('#ev-create').onclick = async () => {
    const title = createCard.querySelector('#ev-title').value.trim();
    const when = createCard.querySelector('#ev-when').value.trim();
    if (!title || !when) return App.toast('Titre et date sont obligatoires.', 'error');
    const channelId = createCard.querySelector('#ev-chan').value;
    const role = createCard.querySelector('#ev-role').value.trim();
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/events`, {
        method: 'POST',
        body: {
          title,
          starts_at: when,
          description: createCard.querySelector('#ev-desc').value.trim(),
          channel_id: channelId,
          ping_role: role || 'none',
        },
      });
      App.toast('Événement créé ! 🎉');
      createCard.querySelector('#ev-title').value = '';
      createCard.querySelector('#ev-when').value = '';
      createCard.querySelector('#ev-desc').value = '';
      createCard.querySelector('#ev-role').value = '';
      renderList();
    } catch (e) { App.toast(e.message, 'error'); }
  };
};

// ---------- ⭐ Starboard & 📨 Invitations ----------
Dashboard.renderers.community = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const s = data.settings || {};
  const root = Dashboard.header(content, '⭐', 'Communauté & Lives', 'Starboard, classement des recruteurs et annonces automatiques de live.');
  const textChannels = (data.channels || []).filter((ch) => !ch.category && !ch.voice);

  // ---- 📨 v291 : Récompenses d'invitations ----
  const irc = Object.assign({ enabled: false, min_hours: 24, channel: '', rewards: [] }, data.invite_rewards || {});
  const ci = Dashboard.card(root, 'Récompenses d\'invitations', 'Récompensez les membres qui font grandir le serveur : un rôle automatique à chaque palier d\'invitations VALIDES. Un invité qui repart avant le délai choisi ne compte pas (anti fausses invitations).');
  let ircRows = (irc.rewards || []).map((rw) => ({ invites: Number(rw.invites) || 5, role: String(rw.role || '') }));
  const ircRoleOpts = (sel) => ['<option value="">— Choisir un rôle —</option>']
    .concat((data.roles || []).map((r) => `<option value="${App.texte(r.id)}" ${String(sel) === String(r.id) ? 'selected' : ''}>@ ${App.escapeHtml(r.name)}</option>`)).join('');
  const ircDraw = () => {
    const box = ci.querySelector('#irc-rows');
    if (!ircRows.length) { box.innerHTML = '<div style="font-size:13px;color:var(--d-dim)">Aucun palier · ajoutez-en un (ex. 5 invitations → rôle Fan, 25 → rôle Ambassadeur).</div>'; return; }
    box.innerHTML = ircRows.map((rw, i) => `
      <div class="irc-row" data-i="${App.texte(i)}" style="display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap">
        <input type="number" class="dash-input irc-inv" min="1" max="100000" value="${Number(rw.invites) || 0}" style="width:110px" title="Nombre d'invitations valides" />
        <span style="color:var(--d-dim);font-size:13px">invitations →</span>
        <select class="dash-select irc-role" style="max-width:240px">${ircRoleOpts(rw.role)}</select>
        <button class="dash-btn irc-del" title="Supprimer ce palier">Supprimer</button>
      </div>`).join('');
    box.querySelectorAll('.irc-row').forEach((row) => {
      const i = Number(row.dataset.i);
      row.querySelector('.irc-inv').oninput = (e) => { ircRows[i].invites = Math.max(1, Number(e.target.value) || 1); };
      row.querySelector('.irc-role').onchange = (e) => { ircRows[i].role = e.target.value; };
      row.querySelector('.irc-del').onclick = () => { ircRows.splice(i, 1); ircDraw(); };
    });
  };
  ci.innerHTML += `
    <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="irc-enabled" ${irc.enabled ? 'checked' : ''} /> Activer les récompenses d'invitations</label>
    <label class="dash-label">Anti fausses invitations · un invité qui part avant ce délai ne compte pas</label>
    <select class="dash-select" id="irc-minh" style="max-width:320px">${[[0, 'Désactivé · tous les invités comptent'], [6, '6 heures'], [24, '24 heures (recommandé)'], [72, '3 jours'], [168, '7 jours']].map(([v, l]) => `<option value="${v}" ${Number(irc.min_hours) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label class="dash-label">Salon d'annonce des paliers atteints</label>
    <select class="dash-select" id="irc-chan" style="max-width:320px">${['<option value="">— Aucune annonce —</option>'].concat(textChannels.map((ch) => `<option value="${App.texte(ch.id)}" ${irc.channel === ch.id ? 'selected' : ''}># ${App.escapeHtml(ch.name)}</option>`)).join('')}</select>
    <label class="dash-label">Paliers (invitations valides → rôle donné à l'inviteur)</label>
    <div id="irc-rows"></div>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
      <button class="dash-btn" id="irc-add">Ajouter un palier</button>
      <button class="dash-save-action dash-btn dash-btn-primary" id="irc-save">Enregistrer les invitations</button>
    </div>`;
  ircDraw();
  ci.querySelector('#irc-add').onclick = () => {
    if (ircRows.length >= 10) { App.toast('10 paliers maximum.'); return; }
    ircRows.push({ invites: 5, role: '' });
    ircDraw();
  };
  ci.querySelector('#irc-save').onclick = async () => {
    const body = {
      enabled: ci.querySelector('#irc-enabled').checked,
      min_hours: Number(ci.querySelector('#irc-minh').value) || 0,
      channel: ci.querySelector('#irc-chan').value,
      rewards: ircRows,
    };
    const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/invite-rewards`, { method: 'PUT', body });
    App.toast(r.ok ? 'Récompenses d\'invitations enregistrées.' : `${r.error || 'Enregistrement impossible.'}`);
  };

  // ---- 🔴 Carte Annonces de live ----
  const cl = Dashboard.card(root, 'Annonces de live', 'Enregistrez le lien TikTok / Twitch / YouTube / Kick d\'un membre : dès qu\'il lance un live, le bot l\'annonce automatiquement (pseudo + photo de profil + bouton Regarder) dans le salon choisi · et annonce aussi la fin du live (avec sa durée).');
  const liveRoles = (data.roles || []).filter((role) => role.name !== '@everyone');
  const livePing = String(s.live_ping || 'everyone');
  const livePingOpts = [
    `<option value="everyone" ${livePing === 'everyone' ? 'selected' : ''}>@everyone (tout le monde)</option>`,
    `<option value="here" ${livePing === 'here' ? 'selected' : ''}>@here (membres connectés)</option>`,
    `<option value="none" ${livePing === 'none' ? 'selected' : ''}>Aucune mention</option>`,
  ].concat(liveRoles.map((r) => `<option value="${App.escapeHtml(r.id)}" ${livePing === String(r.id) || Dashboard.discordRefMatches(livePing, r) ? 'selected' : ''}>${App.escapeHtml(r.name)}</option>`));
  if (livePing && !['everyone', 'here', 'none'].includes(livePing) && !liveRoles.some((r) => String(r.id) === livePing || Dashboard.discordRefMatches(livePing, r))) {
    livePingOpts.push(Dashboard.currentDiscordOption(livePing, liveRoles, '', 'configuration actuelle · rôle introuvable'));
  }
  const liveChanOpts = ['<option value="">— Désactivé (choisir un salon pour activer) —</option>']
    .concat(textChannels.map((ch) => `<option value="#${App.escapeHtml(ch.name)}" ${Dashboard.discordRefMatches(s.live_channel, ch) ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`));
  if (s.live_channel && !textChannels.some((ch) => Dashboard.discordRefMatches(s.live_channel, ch))) {
    liveChanOpts.push(Dashboard.currentDiscordOption(s.live_channel, textChannels, '', 'configuration actuelle · salon introuvable'));
  }
  cl.innerHTML += `
    <div id="lv-status" style="margin-bottom:10px">${s.live_channel
      ? `<span class="dash-badge ok">Annonces ACTIVES dans ${App.escapeHtml(s.live_channel)}</span>`
      : `<span class="dash-badge warn">AUCUN salon choisi · les annonces sont DÉSACTIVÉES ! Choisissez un salon ci-dessous.</span>`}</div>
    <label class="dash-label">Salon des annonces de live</label>
    <select class="dash-select" id="lv-chan" style="max-width:320px">${liveChanOpts.join('')}</select>
    <label class="dash-label">Rôle mentionné avec l'annonce</label>
    <select class="dash-select" id="lv-ping">${livePingOpts.join('')}</select>
    <div style="margin-top:12px"><button class="dash-save-action dash-btn dash-btn-primary" id="lv-save">Enregistrer les alertes de live</button></div>
    <div style="height:1px;background:var(--d-border);margin:16px 0"></div>
    <label class="dash-label">Ajouter un compte à suivre</label>
    <div class="lv-add-row">
      <input class="dash-input" id="lv-link" placeholder="tiktok.com/@pseudo ou @pseudo" />
      <select class="dash-select" id="lv-platform">
        <option value="tiktok">TikTok</option>
        <option value="twitch">Twitch</option>
        <option value="youtube">▶️ YouTube</option>
        <option value="kick">Kick</option>
      </select>
      <select class="dash-select" id="lv-member"><option value="">Membre lié (optionnel)</option></select>
      <button class="dash-btn dash-btn-primary" id="lv-add">Suivre</button>
    </div>
    <div class="dc-preview" style="margin-top:14px"><div class="dash-label" style="margin:0 0 8px">Aperçu de l'annonce</div>
      <div id="lv-preview">…</div>
    </div>
    <div id="lv-list" style="margin-top:14px"></div>
    <div style="font-size:12px;color:var(--d-dim);margin-top:8px">Vérification automatique toutes les 60 secondes · 20 comptes max · une annonce par session live (les faux hors-ligne sont confirmés) · annonce de fin automatique.</div>`;

  // Enregistrement des réglages live (partagé : bouton 💾 ET ajout de compte)
  const saveLiveSettings = async () => {
    // v406e — Même règle que la carte Starboard : on n'envoie que les champs
    // de cette carte, jamais le préfixe relu au chargement.
    await App.api(`/bots/${bot.id}/guilds/${guildId}/settings`, { method: 'PUT', body: {
      live_channel: cl.querySelector('#lv-chan').value,
      live_ping: cl.querySelector('#lv-ping').value,
    }});
    const chosen = cl.querySelector('#lv-chan').value;
    cl.querySelector('#lv-status').innerHTML = chosen
      ? `<span class="dash-badge ok">Annonces ACTIVES dans ${App.escapeHtml(chosen)}</span>`
      : `<span class="dash-badge warn">AUCUN salon choisi · les annonces sont DÉSACTIVÉES !</span>`;
  };
  cl.querySelector('#lv-save').onclick = async () => {
    try { await saveLiveSettings(); App.toast('Annonces de live enregistrées.'); }
    catch (e) { App.toast(e.message, 'error'); }
  };

  const PLAT = { tiktok: ['', 'TikTok'], twitch: ['', 'Twitch'], youtube: ['▶️', 'YouTube'], kick: ['', 'Kick'] };
  // Aperçu DYNAMIQUE de l'annonce : le premier compte suivi du serveur,
  // ou un exemple neutre (« votre_streamer ») s'il n'y en a aucun. Plus jamais
  // de pseudo réel affiché par erreur sur un autre serveur (v192).
  let lastLiveSocials = [];
  const renderPreview = (socials) => {
    const pv = cl.querySelector('#lv-preview');
    if (!pv) return;
    if (socials) lastLiveSocials = socials;
    const s = (lastLiveSocials || [])[0];
    const handle = s ? `@${s.handle}` : '@votre_streamer';
    const [emo, lab] = s ? (PLAT[s.platform] || ['', s.platform]) : ['', 'TikTok'];
    const pingSel = cl.querySelector('#lv-ping');
    const pingV = pingSel ? pingSel.value : 'everyone';
    const pingLabel = pingV === 'none' || !pingV ? ''
      : pingV === 'here' ? '@here'
      : pingV === 'everyone' ? '@everyone'
      : (pingSel.selectedOptions[0] ? pingSel.selectedOptions[0].textContent.replace(/^🛡️\s*/, '@') : `<@&${pingV}>`);
    pv.innerHTML = `
      ${pingLabel ? `<div style="font-size:13px;color:#dbdee1;margin-bottom:6px">${App.escapeHtml(pingLabel)}</div>` : ''}
      <div style="border-left:4px solid #FE2C55;background:#2B2D31;border-radius:4px;padding:12px 14px;max-width:430px">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><span style="width:22px;height:22px;border-radius:50%;background:linear-gradient(135deg,#FE2C55,#8B5CF6);display:inline-block"></span><b style="font-size:13px;color:#f2f3f5">${App.escapeHtml(handle)} est en live !</b></div>
        <div style="font-weight:700;font-size:14px;color:#fff">${emo} 🔴 LIVE sur ${lab}</div>
        <div style="font-size:13px;color:#b5bac1;margin:6px 0">Rejoignez-le maintenant, il vous attend…</div>
        <div style="display:inline-block;background:#4E5058;color:#fff;font-size:12px;font-weight:600;padding:7px 14px;border-radius:4px">▶️ Regarder le live ${lab}</div>
      </div>`;
  };
  const renderSocials = async () => {
    const list = cl.querySelector('#lv-list');
    list.innerHTML = '';
    try {
      const socials = ((await App.api(`/bots/${bot.id}/guilds/${guildId}/livesocials`)) || {}).socials || [];
      renderPreview(socials);
      if (!socials.length) { list.appendChild(App.el(`<div class="dash-empty" style="padding:14px">Aucun compte suivi pour l'instant.</div>`)); return; }
      socials.forEach((so) => {
        const [emo, lab] = PLAT[so.platform] || ['', so.platform];
        const checkedLabel = so.last_checked_at
          ? ` · contrôle ${new Date(Number(so.last_checked_at)).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
          : '';
        const errorLine = so.last_error
          ? `<div style="font-size:12px;color:#faa61a;margin-top:5px">${App.escapeHtml(so.last_error)}</div>`
          : '';
        const row = App.el(`
          <div style="padding:9px 4px;border-bottom:1px solid var(--d-border)">
            <div style="display:flex;align-items:center;gap:10px">
              <span style="font-size:18px">${emo}</span>
              <div style="flex:1;min-width:0">
                <b>@${App.escapeHtml(so.handle)}</b> <span style="color:var(--d-dim);font-size:12px">· ${lab}${so.user_id ? ` · lié à un membre` : ''}${checkedLabel}</span>
              </div>
              <span class="dash-badge ${so.last_status === 'live' ? 'ok' : ''}">${so.last_status === 'live' ? 'EN LIVE' : 'hors ligne'}</span>
              <button class="dash-btn dash-btn-sm" data-test>Tester</button>
              <button class="dash-btn dash-btn-danger dash-btn-sm" data-del>Supprimer</button>
            </div>
            ${errorLine}
          </div>`);
        row.querySelector('[data-test]').onclick = async () => {
          const btn = row.querySelector('[data-test]');
          btn.disabled = true; btn.textContent = '⏳…';
          try {
            const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/livesocials/${so.id}/test`, { method: 'POST' });
            if (!r.ok) App.toast(`${r.error}`, 'error');
            else {
              const channelHint = r.channelSet ? ` · salon #${r.channelName || 'configuré'} prêt` : ` — ⚠️ ${r.channelIssue || 'salon d\'annonces introuvable'}`;
              App.toast(`${r.name} : ${r.live ? 'EN LIVE en ce moment' : 'pas en live actuellement'}${channelHint}`, r.channelSet && !r.channelIssue ? undefined : 'error');
            }
          } catch (e) { App.toast(e.message, 'error'); }
          btn.disabled = false; btn.textContent = 'Tester';
        };
        row.querySelector('[data-del]').onclick = async () => {
          try {
            if (!(await App.confirm(`Retirer le compte ${so.platform || ''} de la surveillance ?`))) return;
            await App.api(`/bots/${bot.id}/guilds/${guildId}/livesocials/${so.id}`, { method: 'DELETE' }); App.toast('Compte retiré.'); renderSocials();
          }
          catch (e) { App.toast(e.message, 'error'); }
        };
        list.appendChild(row);
      });
    } catch (e) { list.appendChild(App.el(`<div class="dash-empty">${App.escapeHtml(e.message)}</div>`)); }
  };
  cl.querySelector('#lv-add').onclick = async () => {
    try {
      // L'ajout enregistre AUSSI le salon/mention sélectionnés : une seule
      // action suffit, plus jamais d'annonces silencieusement désactivées.
      await saveLiveSettings();
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/livesocials`, { method: 'POST', body: {
        link: cl.querySelector('#lv-link').value,
        platform: cl.querySelector('#lv-platform').value,
        user_id: cl.querySelector('#lv-member').value,
      }});
      const chanOk = !!cl.querySelector('#lv-chan').value;
      App.toast(`Compte @${r.handle} (${r.platform}) suivi !${chanOk ? '' : 'Choisissez aussi un salon d\'annonces !'}`, chanOk ? undefined : 'error');
      cl.querySelector('#lv-link').value = '';
      renderSocials();
    } catch (e) { App.toast(e.message, 'error'); }
  };
  renderPreview([]);
  renderSocials();
  cl.querySelector('#lv-ping').addEventListener('change', () => renderPreview(lastLiveSocials));
  // Liste des membres pour lier un compte (asynchrone, non bloquant)
  App.api(`/bots/${bot.id}/guilds/${guildId}/members`).then(({ members }) => {
    const sel = cl.querySelector('#lv-member');
    (members || []).slice(0, 100).forEach((m) => sel.appendChild(App.el(`<option value="${m.id}">${App.escapeHtml(m.username || m.tag)}</option>`)));
  }).catch(() => {});

  // ---- Carte Starboard ----
  const c1 = Dashboard.card(root, 'Starboard', 'Quand un message reçoit assez d\'étoiles (réaction ⭐), il est épinglé dans le salon choisi · le mur de la gloire de votre serveur.');
  const chanOpts = ['<option value="">— Désactivé (choisir un salon pour activer) —</option>']
    .concat(textChannels.map((ch) => `<option value="#${App.escapeHtml(ch.name)}" ${Dashboard.discordRefMatches(s.starboard_channel, ch) ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`));
  if (s.starboard_channel && !textChannels.some((ch) => Dashboard.discordRefMatches(s.starboard_channel, ch))) {
    chanOpts.push(Dashboard.currentDiscordOption(s.starboard_channel, textChannels, '', 'configuration actuelle · salon introuvable'));
  }
  c1.innerHTML += `
    <label class="dash-label">Salon du starboard</label>
    <select class="dash-select" id="sb-chan" style="max-width:320px">${chanOpts.join('')}</select>
    <label class="dash-label">Nombre d'étoiles minimum</label>
    <input class="dash-input" id="sb-min" type="number" min="1" max="50" value="${s.starboard_min || 3}" style="max-width:140px" />
    <div style="font-size:13px;color:var(--d-dim);margin-top:8px">Astuce : 3 étoiles est un bon réglage pour un serveur de moins de 500 membres.</div>
    <div style="margin-top:14px"><button class="dash-save-action dash-btn dash-btn-primary" id="sb-save">Enregistrer le starboard</button></div>`;
  c1.querySelector('#sb-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      // v406e — Cette carte renvoyait aussi le préfixe et le seuil lus au
      // chargement de la page : deux onglets ouverts, et le dernier écrasait
      // la modification de l'autre. Elle n'envoie plus que ce qu'elle affiche.
      await App.api(`/bots/${bot.id}/guilds/${guildId}/settings`, { method: 'PUT', body: {
        starboard_channel: c1.querySelector('#sb-chan').value,
        starboard_min: parseInt(c1.querySelector('#sb-min').value, 10) || 3,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Starboard enregistré.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // ---- Carte Invitations ----
  const c2 = Dashboard.card(root, 'Traqueur d\'invitations', 'Qui recrute le plus ? Le bot détecte automatiquement quelle invitation chaque nouveau membre a utilisée. Commande : /invites');
  try {
    const [{ invitesTop, starboardCount }, membersRes] = await Promise.all([
      App.api(`/bots/${bot.id}/guilds/${guildId}/community`),
      App.api(`/bots/${bot.id}/guilds/${guildId}/members`).catch(() => ({ members: [] })),
    ]);
    const byId = new Map((membersRes.members || []).map((m) => [String(m.id), m]));
    // v400 — Cette ligne affichait « 0 message au starboard » dans la carte
    // des INVITATIONS : le compteur du starboard n'a rien à faire ici (le
    // module Starboard le montre déjà). On ne garde que l'avertissement
    // de permission, utile pour comprendre un classement vide.
    c2.appendChild(App.el(`<div style="font-size:13px;color:var(--d-dim);margin-bottom:10px">⚠️ Le bot doit avoir la permission « Gérer le serveur » pour lire les invitations.</div>`));
    const classement = invitesTop || [];
    if (!classement.length) {
      c2.appendChild(App.el(`<div class="dash-empty">Aucune invitation traquée pour l'instant · le classement se remplit à chaque nouvelle arrivée.</div>`));
    } else {
      const medals = ['', '', ''];
      classement.forEach((r, idx) => {
        const m = byId.get(String(r.inviter_id));
        const name = m ? (m.displayName || m.username || m.tag || r.inviter_id) : r.inviter_id;
        const avatar = m && m.avatar ? Dashboard.decoWrap(`<img src="${App.escapeHtml(m.avatar)}" style="width:28px;height:28px;border-radius:50%" alt=""/>`, m.deco) : '<span style="width:28px;height:28px;border-radius:50%;background:var(--d-border);display:inline-block"></span>';
        c2.appendChild(App.el(`
          <div style="display:flex;align-items:center;gap:12px;padding:9px 4px;border-bottom:1px solid var(--d-border)">
            <span style="width:34px;text-align:center;font-size:${idx < 3 ? '20px' : '14px'}">${medals[idx] || (idx + 1) + '.'}</span>
            ${avatar}
            <span style="flex:1;font-weight:600">${App.escapeHtml(String(name))}</span>
            <span class="dash-badge">${App.pluriel(r.n, 'invitation', 'invitations')}</span>
          </div>`));
      });
    }
  } catch (e) {
    c2.appendChild(App.el(`<div class="dash-empty">${App.escapeHtml(e.message)}</div>`));
  }
};

// ---------- Réglages serveur ----------
// v269 — module Vocal dédié : la carte des vocaux temporaires a son propre
// onglet dans la liste des modules (elle était cachée dans Réglages serveur).
Dashboard.renderers.voicetemp = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Vocal', 'Salons vocaux temporaires, panneau de contrôle et émojis Hoxera.');
  const categories = (data.channels || []).filter((ch) => ch.category);
  // Salons vocaux temporaires
  const vt = data.voicetemp || { creator_channel: '', category: '', name_template: '', panel_channel: '' };
  const voiceChannels = (data.channels || []).filter((ch) => ch.voice);
  const vtTextChannels = (data.channels || []).filter((ch) => !ch.voice && !ch.category);
  const c4 = Dashboard.card(root, 'Salons vocaux temporaires', 'Un salon « ' + App.glyphe('plus', { taille: 12 }) + ' Créer un vocal » : le bot crée un vocal au nom du membre et le supprime quand il est vide.');
  c4.innerHTML += `
    <label class="dash-label">Salon de création (vocal)</label>
    <select class="dash-select" id="vt-channel">
      <option value="">— Désactivé —</option>
      ${voiceChannels.map((ch) => `<option value="${App.texte(ch.id)}" ${String(vt.creator_channel || '') === ch.id ? 'selected' : ''}>${App.escapeHtml(ch.name)}</option>`).join('')}
    </select>
    <label class="dash-label">Catégorie des vocaux créés</label>
    <select class="dash-select" id="vt-cat">
      <option value="">— Catégorie du salon de création —</option>
      ${categories.map((ch) => `<option value="${App.texte(ch.id)}" ${String(vt.category || '') === ch.id ? 'selected' : ''}>${App.escapeHtml(ch.name)}</option>`).join('')}
    </select>
    <label class="dash-label">Nom des salons (optionnel)</label>
    <input class="dash-input" id="vt-name" value="${App.escapeHtml(vt.name_template || '')}" placeholder="{name}" style="max-width:300px" />
    <label class="dash-label">Salon textuel du panneau de contrôle</label>
    <select class="dash-select" id="vt-panel">
      <option value="">— Aucun panneau —</option>
      ${vtTextChannels.map((ch) => `<option value="${App.texte(ch.id)}" ${String(vt.panel_channel || '') === ch.id ? 'selected' : ''}># ${App.escapeHtml(ch.name)}</option>`).join('')}
    </select>
    <div style="font-size:12px;color:var(--d-dim);margin-top:8px">Dans ce salon, un panneau permet à chaque propriétaire d'un vocal temporaire de gérer SON salon : ${App.glyphe('cadenas', { taille: 13 })} privé / ${App.glyphe('cadenasOuvert', { taille: 13 })} public, ${App.glyphe('plus', { taille: 13 })}${App.glyphe('moins', { taille: 13 })} invités, ${App.glyphe('crayon', { taille: 13 })} renommer, ${App.glyphe('corbeille', { taille: 13 })} supprimer. Chaque réponse ne se voit que chez lui. Les émojis du panneau arrivent automatiquement : rien à installer.</div>
    <div style="margin-top:12px;display:flex;gap:9px;flex-wrap:wrap"><button class="dash-save-action dash-btn dash-btn-primary" id="vt-save">Enregistrer</button><button class="dash-btn" id="vt-panel-send">Envoyer / mettre à jour le panneau</button><button class="dash-btn" id="vt-emotes" title="Les émojis du panneau appartiennent à l'application Hoxera : ce bouton les réinstalle côté application, jamais dans votre serveur.">Émojis du panneau</button></div>`;
  c4.querySelector('#vt-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/voicetemp`, { method: 'PUT', body: {
        creator_channel: c4.querySelector('#vt-channel').value,
        category: c4.querySelector('#vt-cat').value,
        name_template: c4.querySelector('#vt-name').value.trim() || '{name}',
        panel_channel: c4.querySelector('#vt-panel').value,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Salons vocaux enregistrés.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
  c4.querySelector('#vt-emotes').onclick = async () => {
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/voicetemp/emotes`, { method: 'POST', body: {} });
      App.toast(r.created && r.created.length ? `${r.created.length} émojis installés sur l'application (aucun ajout dans votre serveur).` : 'Émojis déjà installés.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
  c4.querySelector('#vt-panel-send').onclick = async (e) => {
    const bouton = e.currentTarget;
    const channelId = c4.querySelector('#vt-panel').value;
    if (!channelId) { App.toast("Choisissez d'abord un salon textuel pour le panneau.", 'error'); return; }
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/voicetemp`, { method: 'PUT', body: {
        creator_channel: c4.querySelector('#vt-channel').value,
        category: c4.querySelector('#vt-cat').value,
        name_template: c4.querySelector('#vt-name').value.trim() || '{name}',
        panel_channel: channelId,
      }});
      await App.api(`/bots/${bot.id}/guilds/${guildId}/voicetemp/panel`, { method: 'POST', body: { channel: channelId } });
      App.retourEnregistrement(bouton);
      App.toast('Panneau de contrôle envoyé.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

};

Dashboard.renderers.server = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const s = data.settings;
  const currentLanguage = ['fr', 'en'].includes(String(s.lang || 'fr')) ? String(s.lang || 'fr') : 'fr';
  const root = Dashboard.header(content, '', 'Réglages du serveur', 'Préfixe, langue, anniversaires, anti-raid et plus.');
  const textChannels = (data.channels || []).filter((ch) => !ch.category && !ch.voice);
  const categories = (data.channels || []).filter((ch) => ch.category);
  // v280 — sauvegarde de la structure du serveur
  const cBk = Dashboard.card(root, 'Sauvegarde de la structure', 'Photographie rôles + catégories + salons. La restauration ne recrée QUE ce qui manque : rien n est jamais supprimé.');
  cBk.innerHTML += `<div id="bk-list" style="margin-bottom:12px"><div style="font-size:13px;color:var(--d-dim)">⏳ Chargement…</div></div>
    <div style="display:flex;gap:9px;flex-wrap:wrap"><button class="dash-btn dash-btn-primary" id="bk-create">Créer une sauvegarde maintenant</button></div>
    <div style="font-size:12px;color:var(--d-dim);margin-top:8px">5 sauvegardes maximum par serveur (les plus récentes d'abord). Export JSON téléchargeable pour vos archives.</div>`;
  const loadBk = async () => {
    const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/backups`);
    const host = cBk.querySelector('#bk-list');
    const items = r.backups || [];
    if (!items.length) { host.innerHTML = '<div style="font-size:13px;color:var(--d-dim)">Aucune sauvegarde pour l instant : créez la première, c est votre filet de sécurité.</div>'; return; }
    host.innerHTML = items.map((b) => `<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;padding:9px 10px;border:1px solid var(--d-line);border-radius:8px;margin-bottom:6px;background:var(--d-card2,#ffffff08)">
      <div style="font-size:13px">${new Date(b.t).toLocaleString('fr-FR')} · <b>${Number(b.counts.roles) || 0}</b> rôles · <b>${Number(b.counts.channels) || 0}</b> salons/catégories</div>
      <div style="display:flex;gap:6px">
        <button class="dash-btn" data-bk-restore="${App.texte(b.id)}" style="padding:4px 9px" title="Recrée uniquement ce qui manque">Restaurer</button>
        <button class="dash-btn" data-bk-export="${App.texte(b.id)}" style="padding:4px 9px" title="Télécharger le JSON">Télécharger</button>
        <button class="dash-btn" data-bk-del="${App.texte(b.id)}" style="padding:4px 9px" title="Supprimer cette sauvegarde">Supprimer</button>
      </div></div>`).join('');
    host.querySelectorAll('[data-bk-restore]').forEach((btn) => { btn.onclick = async () => {
      if (!confirm('Restaurer cette sauvegarde ? Seuls les rôles et salons MANQUANTS seront recréés ; rien ne sera supprimé.')) return;
      const rr2 = await App.api(`/bots/${bot.id}/guilds/${guildId}/backups/${btn.dataset.bkRestore}/restore`, { method: 'POST', body: {} });
      App.toast(rr2.ok ? `Restauration terminée : ${App.pluriel(rr2.made.roles, 'rôle', 'rôles')} et ${App.pluriel(rr2.made.channels, 'salon recréé', 'salons recréés')}.` : `${rr2.error || 'Restauration impossible.'}`);
    }; });
    host.querySelectorAll('[data-bk-export]').forEach((btn) => { btn.onclick = async () => {
      const token = App.state && App.state.token ? App.state.token : (localStorage.getItem('hx-token') || '');
      const url = `/api/bots/${bot.id}/guilds/${guildId}/backups/${btn.dataset.bkExport}/export`;
      const resp = await fetch(url, { headers: token ? { authorization: 'Bearer ' + token } : {} });
      const blob = await resp.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'hoxera-backup.json';
      a.click();
    }; });
    host.querySelectorAll('[data-bk-del]').forEach((btn) => { btn.onclick = async () => {
      // v377 — une sauvegarde de structure supprimée ne se recrée pas à l'identique.
      if (!(await App.confirm('Supprimer cette sauvegarde de la structure du serveur ?'))) return;
      await App.api(`/bots/${bot.id}/guilds/${guildId}/backups/${btn.dataset.bkDel}`, { method: 'DELETE' });
      App.toast('Sauvegarde supprimée.');
      loadBk();
    }; });
  };
  cBk.querySelector('#bk-create').onclick = async () => {
    const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/backups`, { method: 'POST', body: {} });
    App.toast(r.ok ? `Sauvegarde créée : ${r.counts.roles} rôles, ${r.counts.channels} salons/catégories.` : `${r.error || 'Création impossible.'}`);
    loadBk();
  };
  loadBk();
  const rolesList = data.roles || [];
  const c = Dashboard.card(root, 'Général', '');
  c.innerHTML += `
    <label class="dash-label">Préfixe (vide = « ${App.escapeHtml(bot.prefix)} »)</label>
    <input class="dash-input" id="g-prefix" maxlength="5" value="${App.escapeHtml(s.prefix || '')}" placeholder="${App.escapeHtml(bot.prefix)}" style="max-width:200px" />
    <label class="dash-label" style="margin-top:12px">Langue d’Hoxera sur ce serveur</label>
    <select class="dash-select" id="g-lang" style="max-width:280px">
      <option value="fr" ${currentLanguage === 'fr' ? 'selected' : ''}>Français</option>
      <option value="en" ${currentLanguage === 'en' ? 'selected' : ''}>English</option>
    </select>
    <div class="desc" style="margin-top:6px">Les panneaux de tickets, messages publics, arrivées et transcriptions suivront cette langue. Le réglage est propre à ce serveur.</div>
    <div class="dash-tier-box" style="margin-top:14px;padding:14px;border:1px solid var(--d-border);border-radius:12px">
      <div style="font-weight:700;margin-bottom:2px">Sanctions automatiques progressives</div>
      <div style="font-size:13px;color:var(--d-dim);margin-bottom:6px">Exemple pro : 3 avertissements → timeout, 5 → expulsion. La sanction la plus sévère atteinte s'applique.</div>
      <label class="dash-label">Palier 1 · timeout après X avertissements (0 = désactivé)</label>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <select class="dash-select" id="g-warn-t1" style="max-width:140px">${Dashboard.presetOptions(Dashboard.PRESETS_PALIER, s.warn_timeout_limit || 0)}</select>
        <div style="display:flex;align-items:center;gap:8px"><select class="dash-select" id="g-warn-t1min" style="max-width:120px">${Dashboard.presetOptions(Dashboard.PRESETS_MIN, s.warn_timeout_min || 60, Dashboard.labelMinutes)}</select><span style="font-size:13px;color:var(--d-dim)">minutes de timeout</span></div>
      </div>
      <label class="dash-label">Palier 2 · sanction finale après X avertissements (0 = désactivé)</label>
      <select class="dash-select" id="g-warn" style="max-width:140px">${Dashboard.presetOptions(Dashboard.PRESETS_PALIER, s.warn_limit || 0)}</select>
      <label class="dash-label">Action du palier 2</label>
      <select class="dash-select" id="g-action" style="max-width:220px">
        <option value="none" ${s.warn_action === 'none' ? 'selected' : ''}>Aucune</option>
        <option value="timeout" ${s.warn_action === 'timeout' ? 'selected' : ''}>⏳ Timeout</option>
        <option value="kick" ${s.warn_action === 'kick' ? 'selected' : ''}>Expulser</option>
        <option value="ban" ${s.warn_action === 'ban' ? 'selected' : ''}>Bannir</option>
      </select>
    </div>
    <div style="margin-top:14px"><button class="dash-save-action dash-btn dash-btn-primary" id="g-save">Enregistrer les réglages du serveur</button></div>`;
  c.querySelector('#g-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/settings`, { method: 'PUT', body: {
        prefix: c.querySelector('#g-prefix').value.trim(),
        lang: c.querySelector('#g-lang').value,
        warn_limit: parseInt(c.querySelector('#g-warn').value, 10) || 0,
        warn_action: c.querySelector('#g-action').value,
        warn_timeout_limit: parseInt(c.querySelector('#g-warn-t1').value, 10) || 0,
        warn_timeout_min: parseInt(c.querySelector('#g-warn-t1min').value, 10) || 60,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Réglages enregistrés.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // Rôles temporaires actifs
  const tempRes = await App.api(`/bots/${bot.id}/guilds/${guildId}/temproles`);
  const roles = Array.isArray(tempRes && tempRes.roles) ? tempRes.roles : [];
  const c2 = Dashboard.card(root, '⏳ Rôles temporaires', 'Donnés avec /temprole · retirés automatiquement à l\'expiration.');
  if (!roles.length) c2.appendChild(App.el(`<div class="dash-empty">Aucun rôle temporaire actif.</div>`));
  roles.forEach((r) => {
    const row = App.el(`
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
        <div style="flex:1"><b>${App.escapeHtml(r.role)}</b> → <@${r.user_id}> <span style="color:var(--d-dim);font-size:12px">· expire <t:${Math.floor(r.expires_at / 1000)}:R></span></div>
        <button class="dash-btn dash-btn-danger dash-btn-sm" data-rev="${r.id}">Retirer</button>
      </div>`);
    row.querySelector('[data-rev]').onclick = async () => {
      try { await App.api(`/bots/${bot.id}/guilds/${guildId}/temproles/${r.id}`, { method: 'DELETE' }); App.toast('Rôle retiré de la liste (retiré du membre à l\'expiration).'); Dashboard.renderers.server(content, data); }
      catch (e) { App.toast(e.message, 'error'); }
    };
    c2.appendChild(row);
  });

  // Anniversaires
  const c3 = Dashboard.card(root, 'Anniversaires', 'Les membres enregistrent leur date avec /birthday set jour mois. Le jour J, le bot les souhaite (et peut donner un rôle).');
  c3.innerHTML += `
    <label class="dash-label">Salon des anniversaires</label>
    <select class="dash-select" id="bd-channel">
      <option value="">— Aucun (annonces désactivées) —</option>
      ${textChannels.map((ch) => `<option value="${App.texte(ch.id)}" ${String(s.birthday_channel || '') === ch.id ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`).join('')}
    </select>
    <label class="dash-label">Rôle anniversaire (optionnel · donné 24 h)</label>
    <select class="dash-select" id="bd-role">
      <option value="">— Aucun —</option>
      ${rolesList.map((r) => `<option value="${App.texte(r.id)}" ${String(s.birthday_role || '') === r.id ? 'selected' : ''}>${App.escapeHtml(r.name)}</option>`).join('')}
    </select>
    <div style="margin-top:12px"><button class="dash-save-action dash-btn dash-btn-primary" id="bd-save">Enregistrer les anniversaires</button></div>`;
  c3.querySelector('#bd-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/settings`, { method: 'PUT', body: {
        birthday_channel: c3.querySelector('#bd-channel').value,
        birthday_role: c3.querySelector('#bd-role').value,
      }});
      App.retourEnregistrement(bouton);
      App.toast('Anniversaires enregistrés.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  // Anti-raid depuis le dashboard (verrouillage du serveur en 1 clic)
  const ld = data.lockdown || { locked: false, channels: [] };
  const c5 = Dashboard.card(root, 'Anti-raid (verrouillage)', 'En cas d\'attaque : verrouille tous les salons en 1 clic, puis rouvre-les. Même chose sur Discord avec /lockdown.');
  c5.innerHTML += `<div id="ld-zone"></div>
    <div style="display:flex;gap:9px;flex-wrap:wrap">
      <button class="dash-btn dash-btn-danger" id="ld-on">Verrouiller le serveur</button>
      <button class="dash-btn" id="ld-off">Rouvrir le serveur</button>
    </div>`;
  const renderLock = () => {
    const zone = c5.querySelector('#ld-zone');
    if (ld.locked) {
      const names = (ld.channels || []).slice(0, 12).map((ch) => '#' + App.escapeHtml(ch.name)).join(', ');
      zone.innerHTML = `<div class="dash-badge bad" style="margin-bottom:8px">Serveur verrouillé — ${App.pluriel(ld.channels.length, 'salon en lecture seule', 'salons en lecture seule')}</div>
        <div style="font-size:12px;color:var(--d-dim);margin-bottom:12px">${names}${ld.channels.length > 12 ? '…' : ''}</div>`;
    } else {
      zone.innerHTML = `<div class="dash-badge ok" style="margin-bottom:12px">Serveur ouvert · tout le monde peut écrire normalement</div>`;
    }
  };
  renderLock();
  c5.querySelector('#ld-on').onclick = async () => {
    if (!(await App.confirm('Verrouiller TOUS les salons du serveur ? Les membres ne pourront plus écrire (seuls les admins le pourront).'))) return;
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/lockdown`, { method: 'POST', body: { action: 'on' } });
      ld.locked = r.state.locked; ld.channels = r.state.channels;
      App.toast(r.already ? 'Le serveur était déjà verrouillé.' : `${App.pluriel(r.channels, 'salon verrouillé', 'salons verrouillés')} !`);
      renderLock();
    } catch (e) { App.toast(e.message, 'error'); }
  };
  c5.querySelector('#ld-off').onclick = async () => {
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/lockdown`, { method: 'POST', body: { action: 'off' } });
      ld.locked = r.state.locked; ld.channels = r.state.channels;
      App.toast(`${App.pluriel(r.reopened, 'salon rouvert', 'salons rouverts')}.`);
      renderLock();
    } catch (e) { App.toast(e.message, 'error'); }
  };
};


Dashboard.renderers.commands = async (content) => {
  const bot = Dashboard.state.bot;
  const root = Dashboard.header(content, '', 'Commandes personnalisées', 'Construisez vos propres commandes avec l\'éditeur de blocs (glisser-déposer).');

  // ---------- v374 : ce que Discord connaît vraiment ----------
  // Une commande peut exister dans le bot et manquer chez Discord : module
  // coupé, synchronisation refusée, ou décalage de propagation. Ce bloc lit
  // l'état réel et signale les commandes absentes, au lieu de le supposer.
  const etat = Dashboard.card(root, 'Commandes dans Discord', 'Ce que Discord affiche vraiment dans le sélecteur /');
  const zoneEtat = App.el('<div class="dash-empty">Lecture en cours…</div>');
  etat.appendChild(zoneEtat);
  const lireEtat = async () => {
    zoneEtat.innerHTML = '<div class="dash-empty">Lecture en cours…</div>';
    let s;
    try { s = await App.api(`/bots/${bot.id}/commands/status`); }
    catch (e) { zoneEtat.innerHTML = `<div class="dash-empty">${App.escapeHtml(e.message)}</div>`; return; }
    const lignes = [];
    // v378 — si la réponse ne porte pas la liste attendue (bot hors ligne,
    // route partielle), le module entier tombait sur « undefined.length ».
    const attendues = Array.isArray(s.wanted) ? s.wanted : [];
    lignes.push(`<div style="font-size:13px;margin-bottom:8px">Discord connaît <b>${App.pluriel(s.registered ? s.registered.length : 0, 'commande', 'commandes')}</b> sur <b>${attendues.length}</b> attendues.</div>`);
    if (s.error) lignes.push(`<div class="dash-empty">${App.escapeHtml(s.error)}</div>`);
    if (s.off && s.off.length) {
      const retenues = (s.totalIfAllOn || attendues.length) - attendues.length;
      lignes.push(`<div style="font-size:13px;margin:6px 0;color:#f0b849"><b>${retenues > 1 ? `${retenues} commandes ne sont même pas demandées` : `${retenues} commande n’est même pas demandée`}</b> à Discord : les modules concernés sont coupés.</div>`);
      lignes.push(`<div style="font-size:13px;margin:6px 0">Modules coupés : ${s.off.map((m) => `<b>${App.escapeHtml(m.label)}</b> (${App.escapeHtml(m.commands.join(', '))})`).join(' · ')}</div>`);
    }
    if (s.missing && s.missing.length) {
      // v400 — Les accents graves sont du balisage DISCORD : dans le
      // dashboard ils s'affichaient tels quels, accents graves compris.
      // les commandes dans la pastille de code maison, comme ailleurs.
      lignes.push(`<div style="font-size:13px;margin:6px 0;color:#f0b849">Absentes chez Discord : ${s.missing.map((n) => '<code class="dash-id">/' + App.escapeHtml(n) + '</code>').join(', ')}</div>`);
    } else if (s.registered) {
      lignes.push('<div style="font-size:13px;margin:6px 0;color:#57F287">Toutes les commandes attendues sont enregistrées.</div>');
    }
    if (s.schemaDrift && s.schemaDrift.length) {
      lignes.push(`<div style="font-size:13px;margin:6px 0;color:#f0b849"><b>Options périmées chez Discord</b> : ${s.schemaDrift.map((d) => `<b>/${App.escapeHtml(d.name)}</b> (Discord a « ${App.escapeHtml(d.trouve)} », il faudrait « ${App.escapeHtml(d.attendu)} »)`).join(' · ')}</div>`);
      lignes.push('<div style="font-size:12px;margin:6px 0;color:var(--muted)">Une option peut porter le bon nom sans proposer les bons choix : un champ texte à la place du sélecteur de membre, par exemple. Une resynchronisation corrige la fiche.</div>');
    }
    if (s.extra && s.extra.length) {
      lignes.push(`<div style="font-size:13px;margin:6px 0">En trop chez Discord (anciennes) : ${s.extra.map((n) => '`/' + App.escapeHtml(n) + '`').join(', ')}</div>`);
    }
    zoneEtat.innerHTML = lignes.join('');
    if (s.off && s.off.length) {
      const allerModules = App.el('<button class="dash-btn" style="margin-top:8px;margin-right:8px">Ouvrir les modules</button>');
      allerModules.onclick = () => Dashboard.setModule('modules');
      zoneEtat.appendChild(allerModules);
    }
    const verif = App.el('<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><input class="dash-input" placeholder="Vérifier une commande (ex : warn)" style="max-width:260px"><button class="dash-btn">Vérifier</button></div>');
    const champ = verif.querySelector('input');
    const bouton = verif.querySelector('button');
    const sortie = App.el('<div style="font-size:13px;margin-top:8px"></div>');
    const verifier = async () => {
      const nom = String(champ.value || '').trim().replace(/^\//, '').toLowerCase();
      if (!nom) return;
      sortie.textContent = 'Lecture en cours…';
      try {
        const r = await App.api(`/bots/${bot.id}/commands/status?commande=${encodeURIComponent(nom)}`);
        const c = r.optionCheck;
        if (!c) { sortie.textContent = 'Réponse illisible.'; return; }
        if (c.attendu == null) { sortie.textContent = `/${nom} ne fait pas partie des commandes du bot.`; return; }
        if (c.trouve == null) { sortie.textContent = `/${nom} n'existe pas chez Discord : une resynchronisation va l'envoyer.`; return; }
        sortie.innerHTML = c.identique
          ? `<span style="color:#57F287">/${App.escapeHtml(nom)} est conforme : ${App.escapeHtml(c.trouve)}.</span>`
          : `<span style="color:#f0b849">/${App.escapeHtml(nom)} : Discord a « ${App.escapeHtml(c.trouve)} », il faudrait « ${App.escapeHtml(c.attendu)} ».</span>`;
        if (!c.identique) sortie.innerHTML += ' <span style="color:var(--muted)">Resynchroniser maintenant.</span>';
      } catch (e) { sortie.textContent = e.message; }
    };
    bouton.onclick = verifier;
    champ.addEventListener('keydown', (e) => { if (e.key === 'Enter') verifier(); });
    zoneEtat.appendChild(verif);
    zoneEtat.appendChild(sortie);
    const btn = App.el(`<button class="dash-btn" style="margin-top:8px">Resynchroniser maintenant</button>`);
    btn.onclick = async () => {
      btn.disabled = true;
      try { const r = await App.api(`/bots/${bot.id}/commands/resync`, { method: 'POST' }); App.toast(`${App.pluriel(r.count, 'commande renvoyée', 'commandes renvoyées')} à Discord. Patiente jusqu'à une heure : Discord met du temps à les propager.`); }
      catch (e) { App.toast(e.message, 'error'); }
      btn.disabled = false;
      lireEtat();
    };
    zoneEtat.appendChild(btn);
  };
  lireEtat();

  const { commands } = await App.api(`/bots/${bot.id}/commands`);
  const c = Dashboard.card(root, 'Mes commandes', '');
  if (!commands.length) c.appendChild(App.el(`<div class="dash-empty"><div class="big">${App.glyphe('morceau', { taille: 26 })}</div>Aucune commande personnalisée.</div>`));
  const list = App.el(`<div></div>`);
  commands.forEach((cmd) => {
    const trigger = { prefix: `${bot.prefix}${cmd.trigger_value || cmd.name}`, slash: `/${cmd.name}`, keyword: `mot-clé « ${cmd.trigger_value} »` }[cmd.trigger_type] || cmd.trigger_type;
    const blocks = JSON.parse(cmd.blocks || '[]');
    const row = App.el(`
      <div class="cmd-row">
        <div class="cmd-row-txt"><b>${App.escapeHtml(cmd.name)}</b><div style="color:var(--d-dim);font-size:12px">${cmd.description ? App.escapeHtml(cmd.description) + ' · ' : ''}${App.pluriel(blocks.length, 'bloc', 'blocs')}</div></div>
        <span class="dash-badge">${App.escapeHtml(trigger)}</span>
        <div class="cmd-row-actions">
          <button class="dash-btn dash-btn-sm" data-edit="${cmd.id}">Modifier</button>
          <button class="dash-btn dash-btn-danger dash-btn-sm" data-del="${cmd.id}">Supprimer</button>
        </div>
      </div>`);
    row.onclick = (e) => { if (e.target.closest('button')) return; Editor.open(bot, cmd, commands); };
    row.querySelector('[data-edit]').onclick = () => Editor.open(bot, cmd, commands);
    row.querySelector('[data-del]').onclick = async () => {
      if (!(await App.confirm(`Supprimer « ${cmd.name} » ?`))) return;
      try { await App.api(`/commands/${cmd.id}`, { method: 'DELETE' }); App.toast('Supprimée.'); Dashboard.renderers.commands(content); }
      catch (e) { App.toast(e.message, 'error'); }
    };
    list.appendChild(row);
  });
  c.appendChild(list);
  const newBtn = App.el(`<button class="dash-btn dash-btn-primary">＋ Nouvelle commande</button>`);
  newBtn.onclick = () => Editor.open(bot, null, commands);
  c.appendChild(newBtn);
};

// ---------- Modules (niveau bot) ----------
Dashboard.renderers.modules = async (content) => {
  const bot = Dashboard.state.bot;
  const root = Dashboard.header(content, '', 'Modules pré-faits', 'Activez des commandes en un clic · elles s\'enregistrent automatiquement sur tous les serveurs du bot.');
  const modulesRes = await App.api(`/bots/${bot.id}/modules`);
  const modules = Array.isArray(modulesRes && modulesRes.modules) ? modulesRes.modules : [];
  const grid = App.el(`<div class="dash-grid"></div>`);
  modules.forEach((m) => {
    const cmds = m.commands || [];
    const count = cmds.length;
    const on = !!m.enabled;
    const card = App.el(`
      <div class="dash-card" data-module-card="${App.escapeHtml(m.key)}">
        <div class="card-head">
          <div><h3>${App.escapeHtml(m.label)}</h3><div class="desc">${App.escapeHtml(m.description)}</div></div>
          <label class="switch" aria-label="Module ${App.escapeHtml(m.label)}"><input type="checkbox" ${on ? 'checked' : ''} /><span class="slider"></span></label>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;flex-wrap:wrap">
          <span class="dash-badge ${on ? 'ok' : 'bad'}">${on ? 'Activé' : 'Désactivé'}</span>
          <span style="color:var(--d-dim);font-size:12px;font-weight:650">${count} commande${count > 1 ? 's' : ''}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px">${cmds.map((c) => `<span class="dash-badge">${App.escapeHtml(bot.prefix)}${App.escapeHtml(c.name)}</span>`).join('')}</div>
      </div>`);
    card.querySelector('input').onchange = async (e) => {
      try {
        await App.api(`/bots/${bot.id}/modules/${m.key}`, { method: 'PUT', body: { enabled: e.target.checked } });
        App.toast(`Module ${m.label} ${e.target.checked ? 'activé' : 'désactivé'} !`);
        // Met à jour le badge d'état sans recharger toute la page
        const badge = card.querySelector('.dash-badge.ok, .dash-badge.bad');
        if (badge) {
          badge.className = 'dash-badge ' + (e.target.checked ? 'ok' : 'bad');
          badge.textContent = e.target.checked ? 'Activé' : 'Désactivé';
        }
      } catch (err) { App.toast(err.message, 'error'); e.target.checked = !e.target.checked; }
    };
    grid.appendChild(card);
  });
  root.appendChild(grid);
};

// ---------- Santé du bot (centre de santé, fondateur) ----------
Dashboard.renderers.health = async (content) => {
  const bot = Dashboard.state.bot;
  const root = Dashboard.header(content, '', 'Santé du bot', 'État en direct du processus : mémoire, base, sauvegarde, garde-fous et erreurs des 24 h.');

  const render = async () => {
    let h = {};
    try { h = await App.api('/admin/system'); } catch (e) { root.innerHTML = `<div class="dash-empty">${App.escapeHtml(e.message)}</div>`; return; }
    const mem = h.memory || {};
    const resource = h.resources || {};
    const cache = h.cache || {};
    const heapPct = mem.heapTotalMb ? Math.min(100, Math.round((mem.heapUsedMb / mem.heapTotalMb) * 100)) : 0;
    const heapGlobalPct = Math.min(100, Math.round((mem.heapUsedMb || 0) / 512 * 100)); // instance 512 Mo
    const lastB = h.lastBackup ? new Date(h.lastBackup) : null;
    const lastBStr = lastB && !isNaN(lastB) ? lastB.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'jamais';
    const errs = h.errors24h || { count: 0, last: [] };
    const uptime = Math.round((h.processUptimeMs || 0) / 1000);

    Dashboard.header(content, '', 'Santé du bot', 'État en direct · actualisation automatique toutes les 30 secondes.');

    // Statut global
    const statsEl = App.el(`
      <div class="dash-stats">
        <div class="dash-stat"><div class="val">${bot.online ? 'En ligne' : 'Hors ligne'}</div><div class="lbl">Bot</div></div>
        <div class="dash-stat"><div class="val">${(h.platform && h.platform.servers) ?? '-'}</div><div class="lbl">Serveurs</div></div>
        <div class="dash-stat"><div class="val">${(h.platform && h.platform.members) ?? '-'}</div><div class="lbl">Membres</div></div>
        <div class="dash-stat"><div class="val">${Math.floor(uptime / 3600)}h ${Math.floor((uptime % 3600) / 60)}m</div><div class="lbl">Processus en vie</div></div>
      </div>`);
    root.appendChild(statsEl);

    const grid = App.el(`<div class="dash-grid"></div>`);
    root.appendChild(grid);

    // Mémoire
    const cMem = App.el(`<div class="dash-card"><h3>Mémoire</h3>
      <div class="desc">Sur l'instance (512 Mo) — alertes automatiques au-delà de 400 Mo.</div>
      <div class="dash-label">Utilisée : ${mem.heapUsedMb ?? '-'} Mo / ${mem.heapTotalMb ?? '-'} Mo</div>
      <div style="height:12px;background:var(--d-card2);border-radius:12px;overflow:hidden;margin:8px 0 4px">
        <div style="height:100%;width:${heapPct}%;background:linear-gradient(90deg,#5865F2,#8B5CF6);border-radius:12px"></div>
      </div>
      <div style="color:var(--d-dim);font-size:12px">${heapGlobalPct}% de l'instance · RSS ${mem.rssMb ?? '-'} Mo</div>
      <div style="color:var(--d-dim);font-size:12px;margin-top:6px">${resource.state === 'critical' ? 'Pression critique' : resource.state === 'high' ? 'Pression élevée' : resource.state === 'watch' ? 'À surveiller' : 'Niveau normal'} · cache ${App.pluriel(cache.entries ?? 0, 'entrée', 'entrées')} en mémoire</div>
    </div>`);
    grid.appendChild(cMem);

    // Base + sauvegarde
    // v404 — Le panneau annonçait « Limite de sécurité : 900 Ko » et laissait
    // croire qu'au-delà la sauvegarde s'arrêtait. C'est faux depuis la v379 :
    // le format 2 compresse (×6 environ) puis découpe en morceaux de 700 Ko,
    // jusqu'à 64 morceaux. La vraie limite est donc ~43,75 Mo compressés, soit
    // plusieurs centaines de Mo de base. On affiche cette capacité réelle.
    const cap = h.backupCapacite || null;
    const dbKo = Number((h.db && h.db.fileSizeKo) || 0);
    const dbMo = dbKo / 1024;
    // Sans données de capacité (vieille instance), on retombe sur un affichage
    // honnête : la taille seule, sans inventer de plafond.
    const plafondMo = cap ? Number(cap.baseMo || 0) : 0;
    const pctCap = plafondMo > 0 ? Math.min(100, (dbMo / plafondMo) * 100) : 0;
    const niveau = cap ? (cap.niveau || 'ok') : 'ok';
    const couleurBarre = niveau === 'critique' ? '#ED4245'
      : niveau === 'warn' ? '#FAA61A'
      : 'linear-gradient(90deg,#3BA55D,#57F287)';
    // La phrase décrit ce qui se passe VRAIMENT, sans promettre de purge par
    // taille : le serveur ne purge pas au-delà d'un seuil de taille, il purge
    // par ancienneté (conservation.js) et compacte au-delà de 700 Ko.
    const dbDesc = !cap
      ? 'Capacité de sauvegarde indisponible : la taille est affichée, pas le plafond.'
      : niveau === 'critique'
        ? `Capacité atteinte (${cap.morceaux}/${cap.maxMorceaux} morceaux) : la prochaine sauvegarde peut échouer.`
        : `Sauvegarde compressée : jusqu'à ${cap.plafondMo} Mo pour ~${cap.baseMo} Mo de base (${cap.maxMorceaux} morceaux).`;
    const morceauxTxt = cap && cap.maxMorceaux
      ? `${cap.morceaux || 0} / ${cap.maxMorceaux} morceaux utilisés`
      : '';
    const envoiTxt = cap && cap.dernierEnvoi
      ? `Dernier envoi : ${(cap.dernierEnvoi.compressedBytes / 1024).toFixed(0)} Ko compressés (base ${(cap.dernierEnvoi.baseBytes / 1024).toFixed(0)} Ko)`
      : '';
    const cDb = App.el(`<div class="dash-card"><h3>Base & sauvegarde</h3>
      <div class="desc">${dbDesc}</div>
      <div class="dash-badge ${niveau === 'ok' ? 'ok' : 'warn'}">Base : ${(h.db && h.db.fileSizeKo) ?? '-'} Ko</div>
      <div style="height:10px;background:var(--d-card2);border-radius:12px;overflow:hidden;margin:10px 0 4px">
        <div style="height:100%;width:${pctCap}%;background:${couleurBarre};border-radius:12px"></div>
      </div>
      <div style="color:var(--d-dim);font-size:12px">${morceauxTxt}${plafondMo ? ` · ${Math.round(pctCap)} % de la capacité` : ''}</div>
      <div style="color:var(--d-dim);font-size:12px;margin-bottom:10px">${h.db && h.db.tables ? Object.keys(h.db.tables).length + ' tables avec des données' : ''}${envoiTxt ? ' · ' + envoiTxt : ''}</div>
      <div class="dash-badge ${h.backupEnabled ? 'ok' : 'warn'}">Sauvegarde ${h.backupEnabled ? 'active' : 'désactivée'}</div>
      <div style="color:var(--d-dim);font-size:12px;margin-top:6px">Dernière : ${lastBStr} · démarrage : ${App.escapeHtml(h.bootRestore || '?')}</div>
    </div>`);
    grid.appendChild(cDb);

    // Garde-fous
    const guards = [
      ['Anti-base-vide (restauration + sauvegarde)', true],
      [`Sauvegarde compressée (${cap ? cap.maxMorceaux + ' morceaux × 700 Ko' : 'format 2'})`, true],
      ['Reconnexion forcée (60 s)', true],
      ['⏱️ Anti-blocage des interactions (15 s)', true],
      ['Anti-crash (réponses polies)', true],
      ['Nettoyage auto (24 h)', true],
    ];
    const cGuards = App.el(`<div class="dash-card"><h3>Garde-fous actifs</h3>
      <div class="desc">Les protections installées · toutes actives en permanence.</div>
      ${guards.map(([label]) => `<div style="display:flex;align-items:center;gap:9px;padding:7px 0;border-bottom:1px solid #222434;font-size:13px"><span>${App.glyphe('coche', { taille: 16 })}</span>${label}</div>`).join('')}
    </div>`);
    grid.appendChild(cGuards);

    // Alerte de résilience (si le mode dégradé est actif)
    const res = h.resilience || { state: 'ok', failuresInWindow: 0 };
    if (res.state !== 'ok') {
      root.appendChild(App.el(`
        <div class="dash-card" style="border-color:rgba(254,231,92,.5);background:rgba(254,231,92,.06);margin-bottom:14px">
          <h3>Mode ${res.state === 'critique' ? 'critique' : 'dégradé'} — Discord ralentit</h3>
          <div class="desc" style="margin:0">${App.pluriel(res.failuresInWindow, 'échec', 'échecs')} en 1 minute. Le bot ralentit et retente automatiquement${res.state === 'critique' ? ' — certaines commandes répondent « très sollicité »' : ''}. Retour à la normale automatique dès que Discord récupère.</div>
        </div>`));
    }

    // File d'attente (anti-limites Discord)
    const q = h.queue || { waiting: 0, active: 0, processed: 0, failed: 0, refused: 0 };
    const cQueue = App.el(`<div class="dash-card"><h3>File d'attente</h3>
      <div class="desc">Tous les envois vers Discord passent par ici : les rafales sont lissées pour ne jamais dépasser les limites.</div>
      <div class="dash-stats dash-stats-dense">
        <div class="dash-stat" style="padding:10px"><div class="val">${q.waiting}</div><div class="lbl">En attente</div></div>
        <div class="dash-stat" style="padding:10px"><div class="val">${q.active}</div><div class="lbl">En cours</div></div>
        <div class="dash-stat" style="padding:10px"><div class="val">${q.processed}</div><div class="lbl">Traitées</div></div>
        <div class="dash-stat" style="padding:10px"><div class="val">${q.failed}</div><div class="lbl">Échecs</div></div>
        <div class="dash-stat" style="padding:10px"><div class="val">${q.refused}</div><div class="lbl">Refusées (file pleine)</div></div>
      </div>
    </div>`);
    grid.appendChild(cQueue);

    // Erreurs 24h
    const cErr = App.el(`<div class="dash-card"><h3>Erreurs (24 h)</h3>
      <div class="desc">Les incidents récupérés automatiquement · le bot continue de tourner.</div>
      <div class="dash-badge ${errs.count === 0 ? 'ok' : 'bad'}">${App.pluriel(errs.count, 'erreur', 'erreurs')}</div>
      ${errs.count === 0
        ? `<div class="dash-empty" style="padding:18px">Tout est calme 🎉`
        : `<div style="margin-top:10px">${errs.last.map((e) => `
          <div style="background:var(--d-card2);border-radius:8px;padding:8px 10px;margin-bottom:6px;font-size:12px">
            <b>${App.escapeHtml(e.source)}</b> <span style="color:var(--d-dim)">· ${new Date(e.at).toLocaleTimeString('fr-FR')}</span>
            <div style="color:var(--d-dim);word-break:break-word">${App.escapeHtml(e.message)}</div>
          </div>`).join('')}</div>`}
    </div>`);
    grid.appendChild(cErr);
  };

  await render();
  // Actualisation automatique tant que la page Santé est ouverte
  if (Dashboard.state.healthTimer) clearInterval(Dashboard.state.healthTimer);
  Dashboard.state.healthTimer = setInterval(() => render().catch(() => {}), 30000);
};

// ---------- Réglages du bot ----------
Dashboard.renderers.botsettings = async (content) => {
  const bot = Dashboard.state.bot;
  const root = Dashboard.header(content, '', 'Réglages du bot', 'Préfixe global, statut, identité et sauvegarde.');
  const c = Dashboard.card(root, 'Général', '');
  c.innerHTML += `
    <label class="dash-label">Préfixe global</label>
    <input class="dash-input" id="b-prefix" maxlength="5" value="${App.escapeHtml(bot.prefix)}" style="max-width:200px" />
    <label class="dash-label">Statut affiché</label>
    <input class="dash-input" id="b-status" value="${App.escapeHtml(bot.status_text)}" style="max-width:300px" />
    <div style="font-size:12px;color:var(--d-dim);margin-top:6px">Par défaut (HOXERA ou vide) : rotation automatique hoxera.is-a.dev → X serveurs protégés → X personnes protégées.</div>
    <div style="margin-top:14px"><button class="dash-save-action dash-btn dash-btn-primary" id="b-save">Enregistrer</button></div>`;
  c.querySelector('#b-save').onclick = async () => {
    try {
      await App.api(`/bots/${bot.id}`, { method: 'PATCH', body: { prefix: c.querySelector('#b-prefix').value.trim() || '!', status_text: c.querySelector('#b-status').value } });
      App.toast('Enregistré.');
    } catch (e) { App.toast(e.message, 'error'); }
  };

  const c2 = Dashboard.card(root, 'Sauvegarde automatique', 'Toutes les données (comptes, bots, configs) sont sauvegardées et restaurées à chaque mise à jour.');
  try {
    const s = await App.api('/backup/status');
    const last = s.last_backup ? new Date(s.last_backup) : null;
    const lastStr = last && !isNaN(last) ? last.toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'jamais';
    c2.appendChild(App.el(`<div class="desc" style="margin:0 0 10px">${s.enabled
      ? `<b>Active</b> — dépôt <code>${App.escapeHtml(s.repo)}</code> · sauvegarde toutes les 10 minutes + restauration au démarrage.`
      : 'Désactivée · configurez BOTDEV_GH_TOKEN et BOTDEV_DATA_REPO sur Render.'}</div>`));
    c2.appendChild(App.el(`<div class="dash-badge ${s.enabled ? 'ok' : 'warn'}" style="margin-bottom:10px">Dernière sauvegarde : ${lastStr}</div>`));
    // v400 — Le bouton était affiché même quand la sauvegarde est
    // DÉSACTIVÉE (aucun jeton configuré) : il ne pouvait qu'échouer, avec
    // « Dernière sauvegarde : jamais » juste au-dessus. On ne le propose
    // que si le dépôt est réellement branché.
    if (s.enabled) {
      const nowBtn = App.el(`<button class="dash-save-action dash-btn dash-btn-primary">Sauvegarder maintenant</button>`);
      nowBtn.onclick = async () => {
        try { await App.api('/backup/now', { method: 'POST' }); App.toast('Sauvegarde faite ! 🎉'); Dashboard.renderers.botsettings(content); }
        catch (e) { App.toast(e.message, 'error'); }
      };
      c2.appendChild(nowBtn);
    } else {
      c2.appendChild(App.el(`<div style="font-size:13px;color:var(--d-dim)">Aucune sauvegarde ne peut être lancée tant que le dépôt n'est pas configuré.</div>`));
    }
  } catch {}
};

// ============================================================
// Phase 3 (v196) — Fonctionnalités avancées
// ============================================================

// Recherche de transcriptions
// ============================================================
// v290 — Vérification humaine + Join Gate
// ============================================================
Dashboard.renderers.verification = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Vérification', 'Captcha à l’arrivée, bouton « Je suis humain », isolation. Discord ne dit pas aux bots si un compte est volé.');
  const cfg = Object.assign({ enabled: false, channel: '', role: '', gate_days: 0, bot_filter: false, approved_bots: [], isolate: false, isolated_channels: [], panel_title: '', panel_desc: '', button_label: '', panel_color: '#57F287', require_avatar: false, block_spammer: false, captcha: false, captcha_channel: '', captcha_role: '', captcha_title: '', captcha_desc: '', captcha_color: '#e07a5f' }, data.verification || {});
  const textCh = (data.channels || []).filter((ch) => !ch.voice && !ch.category);
  const capSel = textCh.map((ch) => `<option value="${App.texte(ch.id)}" ${String(cfg.captcha_channel || '') === ch.id ? 'selected' : ''}># ${App.escapeHtml(ch.name)}</option>`).join('');
  const capRoleSel = (data.roles || []).map((r) => `<option value="${App.texte(r.id)}" ${String(cfg.captcha_role || '') === r.id ? 'selected' : ''}>@ ${App.escapeHtml(r.name)}</option>`).join('');
  const capColor = /^#[0-9a-fA-F]{6}$/.test(String(cfg.captcha_color || '')) ? cfg.captcha_color : '#e07a5f';
  const cCap = Dashboard.card(root, 'Captcha à l’arrivée', 'Quand quelqu’un rejoint, le bot lui envoie un panneau + une image de lettres. Chaque arrivée a un code différent. 2 essais, 2 minutes. Le bouton « Je suis humain » reste plus bas.');
  cCap.innerHTML += `
    <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="ver-captcha" ${cfg.captcha ? 'checked' : ''} /> Activer le captcha à l’arrivée</label>
    <label class="dash-label">Salon du captcha</label>
    <select class="dash-select" id="ver-captcha-channel">
      <option value="">— Même salon que le panneau bouton —</option>
      ${capSel}
    </select>
    <label class="dash-label">Rôle accordé après le captcha</label>
    <select class="dash-select" id="ver-captcha-role">
      <option value="">— Choisir un rôle —</option>
      ${capRoleSel}
    </select>
    <label class="dash-label">Titre du panneau</label>
    <input class="dash-input" id="ver-captcha-title" maxlength="120" value="${App.escapeHtml(cfg.captcha_title || '')}" placeholder="Bienvenue sur {server} !" />
    <label class="dash-label">Texte du panneau</label>
    <textarea class="dash-input" id="ver-captcha-desc" rows="4" maxlength="1500" placeholder="Pour accéder à tout le serveur, recopiez les caractères que vous voyez sur l’image.">${App.escapeHtml(cfg.captcha_desc || '')}</textarea>
    <div style="font-size:12px;color:var(--d-dim);margin:4px 0 8px">{server} = nom du serveur · {user} = mention du membre · {role} = rôle accordé. L’image de lettres, elle, change à chaque personne · on ne la rédige pas.</div>
    <label class="dash-label">Couleur de la barre</label>
    <input type="color" id="ver-captcha-color" value="${App.escapeHtml(capColor)}" />
    <label class="dash-label">Aperçu du panneau</label>
    <div id="ver-captcha-preview" style="border-radius:8px;overflow:hidden;background:#2b2d31;border:1px solid rgba(255,255,255,.08);text-align:left"></div>
    <div style="font-size:12px;color:var(--d-dim);margin-top:10px;line-height:1.45">
      Le salon est <b>invisible</b> aux autres membres. Le captcha part dans un <b>fil privé</b> : personne ne voit l’image ni ce qu’il tape. Le reste du serveur (tickets compris) est masqué jusqu’à succès. L’isolation s’active toute seule.
    </div>
    <div style="margin-top:12px"><button class="dash-save-action dash-btn dash-btn-primary" id="ver-cap-save">Enregistrer le captcha</button></div>`;
  const c1 = Dashboard.card(root, 'Réglages de la vérification', 'Le nouveau membre clique sur « Je suis humain » dans le salon de vérification, puis reçoit le rôle vérifié. Astuce pro : dans vos salons, n\'autorisez la vue qu\'au rôle vérifié · les non-vérifiés ne verront que le salon de vérification.');
  c1.innerHTML += `
    <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="ver-enabled" ${cfg.enabled ? 'checked' : ''} /> Activer la vérification sur ce serveur</label>
    <label class="dash-label">Salon du panneau de vérification</label>
    <select class="dash-select" id="ver-channel">${textCh.map((ch) => `<option value="${App.texte(ch.id)}" ${cfg.channel === ch.id ? 'selected' : ''}># ${App.escapeHtml(ch.name)}</option>`).join('')}</select>
    <label class="dash-label">Rôle « vérifié » donné après le clic</label>
    <select class="dash-select" id="ver-role">${(data.roles || []).map((r) => `<option value="${App.texte(r.id)}" ${cfg.role === r.id ? 'selected' : ''}>@ ${App.escapeHtml(r.name)}</option>`).join('')}</select>
    <label class="dash-label">Join Gate · âge minimum du compte Discord</label>
    <select class="dash-select" id="ver-gate" style="max-width:220px">${[[0, 'Désactivé'], [1, '1 jour minimum'], [3, '3 jours minimum'], [7, '7 jours minimum'], [14, '14 jours minimum'], [30, '30 jours minimum'], [60, '60 jours minimum']].map(([v, l]) => `<option value="${v}" ${Number(cfg.gate_days) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <div style="font-size:12px;color:var(--d-dim);margin-top:4px">Les comptes plus récents sont refusés à l\'arrivée : explication envoyée en MP, puis expulsion (protection anti-raid, comme Wick).</div>
    <label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="ver-botfilter" ${cfg.bot_filter ? 'checked' : ''} />Expulser les bots non approuvés qui rejoignent le serveur</label>
    <label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="ver-avatar" ${cfg.require_avatar ? 'checked' : ''} />Exiger une photo de profil Discord (pas l’avatar par défaut)</label>
    <label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="ver-spammer" ${cfg.block_spammer ? 'checked' : ''} />Refuser les comptes signalés « spammeur » par Discord</label>
    <label class="dash-label">Identifiants des bots approuvés (un par ligne)</label>
    <textarea class="dash-input" id="ver-approved" rows="3" style="width:100%;font-size:13px" placeholder="123456789012345678">${App.escapeHtml((cfg.approved_bots || []).join('\n'))}</textarea>
    <div style="height:1px;background:var(--d-border);margin:16px 0"></div>
    <label class="dash-label">Isolation des salons pour les membres non vérifiés</label>
    <select class="dash-select" id="ver-isolate-sel" style="max-width:460px">
      <option value="off" ${cfg.isolate ? '' : 'selected'}>Désactivée : tous les salons restent visibles</option>
      <option value="on" ${cfg.isolate ? 'selected' : ''}>Activée : les non-vérifiés ne voient que le salon de vérification</option>
    </select>
    <div style="font-size:12px;color:var(--d-dim);margin:4px 0 8px">Le changement s'applique tout de suite : Hoxera masque (ou rouvre) les salons lui-même. Les nouveaux arrivants ne voient QUE le salon de vérification ; dès leur clic sur « Je suis humain », ils voient tout le serveur. Les salons créés pendant l'isolation sont masqués automatiquement.</div>
    ${cfg.isolate ? `<div style="margin-bottom:8px"><span class="dash-badge ok">Isolation ACTIVE — ${App.pluriel((cfg.isolated_channels || []).length, 'salon masqué', 'salons masqués')}</span></div>` : ''}
    <div style="background:rgba(237,66,69,0.08);border:1px solid rgba(237,66,69,0.35);border-radius:8px;padding:8px 10px;font-size:12px;color:var(--d-dim);margin-bottom:10px">Sur un serveur existant, les membres actuels sans le rôle vérifié ne verront plus que le salon de vérification. Juste après l'activation, cochez la case ci-dessous pour ne bloquer personne.</div>
    <!-- v400 : C'était une case à cocher qui se décochait toute seule après
         l'appel : visuellement une case « inerte ». C'est une ACTION, elle
         devient un bouton, avec un libellé de bouton. -->
    <button class="dash-btn dash-btn-sm" type="button" id="ver-grant-case" style="margin:10px 0">Donner le rôle vérifié aux membres actuels</button>
    <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
      <button class="dash-save-action dash-btn dash-btn-primary" id="ver-save">Enregistrer les réglages de vérification</button>
      <button class="dash-btn" id="ver-send">Envoyer le panneau dans le salon</button>
    </div>`;
  // v294 — les 3 boutons deviennent un sélecteur + une case : le changement de
  // sélecteur applique/annule l'isolation, la case lance la distribution du rôle
  // puis se décoche toute seule. En cas d'erreur, le sélecteur revient en arrière.
  c1.querySelector('#ver-isolate-sel').onchange = async (e) => {
    const sel = e.target;
    const on = sel.value === 'on';
    sel.disabled = true;
    // v377 — Activer l'isolation cache tous les salons aux membres qui n'ont
    // pas le rôle vérifié. On annonce exactement ce qui va se passer, et on
    // n'applique rien tant que l'utilisateur n'a pas confirmé.
    if (on) {
      const ok = await App.confirm(
        'Isolation : tous les salons deviennent invisibles aux membres qui n’ont pas le rôle vérifié.\n\n'
        + 'Les membres déjà présents vont d’abord recevoir ce rôle, puis les salons seront masqués. '
        + 'Cela peut prendre plusieurs minutes sur un gros serveur.\n\nActiver l’isolation ?'
      );
      if (!ok) { sel.value = 'off'; sel.disabled = false; return; }
    }
    const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/verification/isolate`, { method: 'POST', body: { on } });
    sel.disabled = false;
    if (!r.ok) {
      sel.value = on ? 'off' : 'on';
      App.toast(`${r.error || 'Changement impossible.'}${r.untouched ? ' Aucun salon n’a été modifié.' : ''}`, 'error');
      return;
    }
    if (on) {
      App.toast(`Isolation appliquée · le rôle « ${r.role || 'vérifié'} » a été donné à ${App.pluriel(r.granted || 0, 'membre', 'membres')}${r.failed ? ` (${r.failed} échec(s))` : ''}. Rechargez la page.`);
    } else {
      App.toast('Salons rouverts · rechargez la page dans un instant.');
    }
  };
  c1.querySelector('#ver-grant-case').onclick = async (e) => {
    const bouton = e.currentTarget;
    if (bouton.disabled) return;
    bouton.disabled = true;
    const avant = bouton.textContent;
    bouton.textContent = '⏳ Distribution en cours…';
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/verification/grant-role`, { method: 'POST', body: {} });
      App.toast(r.ok ? 'Distribution du rôle en cours · cela peut prendre quelques minutes sur un gros serveur.' : (r.error || 'Distribution impossible.'), r.ok ? 'success' : 'error');
    } catch (err) {
      App.toast(err.message || 'Distribution impossible.', 'error');
    } finally {
      bouton.disabled = false;
      bouton.textContent = avant;
    }
  };
  const capBox = root.querySelector('#ver-captcha');
  if (capBox) capBox.onchange = () => {
    if (capBox.checked) c1.querySelector('#ver-enabled').checked = true;
  };
  c1.querySelector('#ver-save').onclick = async () => {
    const captchaOn = !!(root.querySelector('#ver-captcha') && root.querySelector('#ver-captcha').checked);
    const body = {
      enabled: c1.querySelector('#ver-enabled').checked || captchaOn,
      channel: c1.querySelector('#ver-channel').value,
      role: c1.querySelector('#ver-role').value,
      gate_days: Number(c1.querySelector('#ver-gate').value) || 0,
      bot_filter: c1.querySelector('#ver-botfilter').checked,
      isolate: c1.querySelector('#ver-isolate-sel').value === 'on',
      approved_bots: c1.querySelector('#ver-approved').value.split('\n').map((x) => x.trim()).filter(Boolean),
      require_avatar: !!(c1.querySelector('#ver-avatar') && c1.querySelector('#ver-avatar').checked),
      block_spammer: !!(c1.querySelector('#ver-spammer') && c1.querySelector('#ver-spammer').checked),
      panel_title: (root.querySelector('#ver-title') || {}).value || '',
      panel_desc: (root.querySelector('#ver-desc') || {}).value || '',
      button_label: (root.querySelector('#ver-btn') || {}).value || '',
      panel_color: (root.querySelector('#ver-color') || {}).value || '#57F287',
      captcha: captchaOn,
      captcha_channel: (root.querySelector('#ver-captcha-channel') || {}).value || '',
      captcha_role: (root.querySelector('#ver-captcha-role') || {}).value || '',
      captcha_title: (root.querySelector('#ver-captcha-title') || {}).value || '',
      captcha_desc: (root.querySelector('#ver-captcha-desc') || {}).value || '',
      captcha_color: (root.querySelector('#ver-captcha-color') || {}).value || '#e07a5f',
    };
    if (body.captcha_role && !body.role) body.role = body.captcha_role;
    const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/verification`, { method: 'PUT', body });
    App.toast(r.ok ? 'Vérification enregistrée.' : 'Enregistrement impossible.');
  };
  const capSave = root.querySelector('#ver-cap-save');
  if (capSave) capSave.onclick = () => c1.querySelector('#ver-save').click();
  c1.querySelector('#ver-send').onclick = async () => {
    const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/verification/panel`, { method: 'POST', body: { channel: c1.querySelector('#ver-channel').value } });
    App.toast(r.ok ? 'Panneau de vérification envoyé !' : `${r.error || 'Envoi impossible (bot hors ligne ?).'}`);
  };

  const c2 = Dashboard.card(root, 'Texte du panneau Discord', 'Ce que les nouveaux membres voient. Laissez vide pour le texte par défaut. Astuce : {role} affiche le rôle vérifié. Pensez à renvoyer le panneau après un changement.');
  c2.innerHTML += `
    <label class="dash-label">Titre</label>
    <input class="dash-input" id="ver-title" maxlength="120" value="${App.escapeHtml(cfg.panel_title || '')}" placeholder="✅ Vérification" />
    <label class="dash-label">Message</label>
    <textarea class="dash-input" id="ver-desc" rows="5" maxlength="1500" placeholder="Bienvenue ! Cliquez sur le bouton pour accéder au serveur.">${App.escapeHtml(cfg.panel_desc || '')}</textarea>
    <label class="dash-label">Texte du bouton</label>
    <input class="dash-input" id="ver-btn" maxlength="80" value="${App.escapeHtml(cfg.button_label || '')}" placeholder="Je suis humain" />
    <label class="dash-label">Couleur de la barre</label>
    <input type="color" id="ver-color" value="${App.escapeHtml(/^#[0-9a-fA-F]{6}$/.test(String(cfg.panel_color || '')) ? cfg.panel_color : '#57F287')}" />
    <label class="dash-label">Aperçu</label>
    <div id="ver-preview" style="border-radius:8px;overflow:hidden;background:#2b2d31;border:1px solid rgba(255,255,255,.08);text-align:left"></div>
    <div class="desc" style="margin-top:10px">Ce que ça contrôle vraiment : clic humain, âge du compte, bots, isolation, photo de profil, signalement spammeur Discord. <b>Pas</b> les comptes volés, les arnaques ou un « profil complet » — Discord ne le dit pas aux bots.</div>`;
  const paintPreview = () => {
    const box = c2.querySelector('#ver-preview');
    if (!box) return;
    const color = c2.querySelector('#ver-color').value || '#57F287';
    const title = (c2.querySelector('#ver-title').value.trim() || 'Vérification');
    const roleSel = c1.querySelector('#ver-role');
    const roleName = (roleSel && roleSel.selectedOptions && roleSel.selectedOptions[0]) ? roleSel.selectedOptions[0].textContent.replace(/^@\s*/, '') : 'Vérifié';
    const desc = (c2.querySelector('#ver-desc').value.trim() || 'Bienvenue ! Cliquez sur le bouton ci-dessous pour prouver que vous êtes humain et accéder au serveur.\nRôle accordé : {role}').split('{role}').join('@' + roleName);
    const btn = (c2.querySelector('#ver-btn').value.trim() || 'Je suis humain');
    box.innerHTML = `<div style="display:flex;min-height:90px"><div style="width:4px;background:${App.escapeHtml(color)};flex:0 0 4px"></div><div style="padding:12px 14px;flex:1;min-width:0"><b style="color:#f2f3f5;font-size:16px">${App.escapeHtml(title)}</b><p style="margin:8px 0 12px;color:#dbdee1;font-size:14px;white-space:pre-wrap;line-height:1.45">${App.escapeHtml(desc)}</p><span style="display:inline-block;background:#248046;color:#fff;border-radius:4px;padding:6px 12px;font-size:13px">${App.escapeHtml(btn)}</span></div></div>`;
  };
  ['#ver-title', '#ver-desc', '#ver-btn', '#ver-color'].forEach((sel) => {
    const el = c2.querySelector(sel);
    if (el) el.addEventListener('input', paintPreview);
  });
  c1.querySelector('#ver-role')?.addEventListener('change', paintPreview);
  paintPreview();
  const paintCapPreview = () => {
    const box = root.querySelector('#ver-captcha-preview');
    if (!box) return;
    const color = (root.querySelector('#ver-captcha-color') || {}).value || '#e07a5f';
    const roleSel = root.querySelector('#ver-captcha-role');
    const roleName = (roleSel && roleSel.selectedOptions && roleSel.selectedOptions[0] && roleSel.value) ? roleSel.selectedOptions[0].textContent.replace(/^@\s*/, '') : 'Vérifié';
    const title = ((root.querySelector('#ver-captcha-title') || {}).value || '').trim() || 'Bienvenue sur {server} !';
    const desc = ((root.querySelector('#ver-captcha-desc') || {}).value || '').trim() || 'Pour accéder à tout le serveur, recopiez les caractères que vous voyez sur l’image.\nVous avez 2 minutes et 2 essais.';
    const filled = (s) => s.split('{server}').join('AyAyTR').split('{user}').join('@Alex').split('{role}').join('@' + roleName);
    const sample = ['Q','T','7','K','2','H'];
    const letters = sample.map((ch, i) => `<text x="${36+i*62}" y="${80+(i%2)*8}" font-family="Times New Roman, Georgia, serif" font-size="52" font-style="italic" font-weight="700" fill="${['#c45c3e','#d4764e','#b85a3a','#e07a5f'][i%4]}" transform="rotate(${(i%2?1:-1)*(8+i)} ${36+i*62} ${80+(i%2)*8})">${ch}</text>`).join('');
    box.innerHTML = `<div style="display:flex;min-height:90px"><div style="width:4px;background:${App.escapeHtml(color)};flex:0 0 4px"></div><div style="padding:12px 14px;flex:1;min-width:0"><b style="color:#f2f3f5;font-size:16px">${App.escapeHtml(filled(title))}</b><p style="margin:8px 0 12px;color:#dbdee1;font-size:14px;white-space:pre-wrap;line-height:1.45">${App.escapeHtml(filled(desc))}</p><div style="background:#1e1f22;border-radius:4px;padding:6px 4px"><svg width="100%" height="70" viewBox="0 0 420 130" xmlns="http://www.w3.org/2000/svg"><rect width="420" height="130" rx="8" fill="#1e1f22"/>${letters}</svg></div><div style="margin-top:8px;font-size:11px;color:#949ba4">Aperçu : l’image réelle est différente à chaque arrivée.</div></div></div>`;
  };
  ['#ver-captcha-title', '#ver-captcha-desc', '#ver-captcha-color', '#ver-captcha-role'].forEach((sel) => {
    const el = root.querySelector(sel);
    if (el) el.addEventListener('input', paintCapPreview);
    if (el) el.addEventListener('change', paintCapPreview);
  });
  paintCapPreview();
};

Dashboard.renderers.transcripts = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Recherche de transcriptions', 'Retrouve un ticket fermé par salon, serveur, ouvreur, type ou contenu.');
  const searchCard = App.el(`
    <div class="dash-card">
      <div class="card-head">
        <div><h3>Rechercher</h3><div class="desc">Tapez un mot-clé (salon, membre, contenu…) puis appuyez sur Entrée · sans mot-clé, les 100 dernières transcriptions.</div></div>
      </div>
      <div style="display:flex;gap:10px;margin-top:10px;flex-wrap:wrap">
        <input class="dash-input" id="tr-search" placeholder="Ex : support, Bob, remboursement…" style="flex:1 1 160px;min-width:0" />
        <button class="dash-btn dash-btn-primary" id="tr-go">Rechercher</button>
      </div>
    </div>`);
  root.appendChild(searchCard);
  const listEl = App.el(`<div id="tr-list" style="margin-top:16px"><div class="dash-empty"><div class="big">${App.glyphe('recherche', { taille: 26 })}</div><p>Lancez une recherche pour voir les transcriptions du serveur.</p></div></div>`);
  root.appendChild(listEl);
  const run = async (q) => {
    listEl.innerHTML = '<div class="spinner"></div>';
    try {
      const { items } = await App.api(`/bots/${bot.id}/guilds/${guildId}/transcripts${q ? '?q=' + encodeURIComponent(q) : ''}`);
      if (!items || !items.length) {
        listEl.innerHTML = '<div class="dash-empty"><div class="big"><svg class="ico-svg" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M3.4 13.6h4.4l1.4 2.6h5.6l1.4-2.6h4.4M4.8 4.4h14.4l1.4 9.2v6H3.4v-6L4.8 4.4Z"/></svg></div><p>Aucune transcription trouvée pour cette recherche.</p></div>';
        return;
      }
      listEl.innerHTML = `<div style="overflow-x:auto"><table class="dash-table"><thead><tr><th>Salon</th><th>Type</th><th>Serveur</th><th>Ouvreur</th><th>Date</th><th></th></tr></thead><tbody></tbody></table></div>`;
      const tb = listEl.querySelector('tbody');
      items.forEach((t) => {
        const tr = App.el(`<tr>
          <td><b>#${App.escapeHtml(t.channel_name || '—')}</b></td>
          <td>${App.escapeHtml(t.type_label || '—')}</td>
          <td>${App.escapeHtml(t.server_name || '—')}</td>
          <td>${App.escapeHtml(t.opener_id || '—')}</td>
          <td style="white-space:nowrap">${App.escapeHtml(String(t.created_at || '').slice(0, 16))}</td>
          <td><a class="dash-btn dash-btn-sm" target="_blank" rel="noopener" href="/transcript/${App.escapeHtml(t.token)}">Voir</a></td>
        </tr>`);
        tb.appendChild(tr);
      });
    } catch (e) {
      listEl.innerHTML = `<div class="dash-empty"><div class="big">${App.glyphe('alerte', { taille: 26 })}</div><p>${App.escapeHtml(e.message)}</p></div>`;
    }
  };
  const go = () => run(searchCard.querySelector('#tr-search').value.trim());
  searchCard.querySelector('#tr-go').onclick = go;
  searchCard.querySelector('#tr-search').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  run('');
};

// Modmail : configuration + conversations
Dashboard.renderers.modmail = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Modmail', 'Vos membres vous écrivent en message privé : chaque conversation arrive dans un fil du salon choisi. Le staff répond dans le fil, le membre reçoit en MP.');
  const textChannels = (data.channels || []).filter((c) => !c.category && !c.voice);

  const load = async () => {
    root.querySelectorAll('.dash-card[data-mm]').forEach((c) => c.remove());
    let m;
    try { m = await App.api(`/bots/${bot.id}/guilds/${guildId}/modmail`); }
    catch (e) { root.appendChild(App.el(`<div class="dash-empty"><div class="big">${App.glyphe('alerte', { taille: 26 })}</div><p>${App.escapeHtml(e.message)}</p></div>`)); return; }

    // ——— Configuration ———
    const cfgCard = App.el(`
      <div class="dash-card" data-mm>
        <div class="card-head">
          <div><h3>Configuration</h3><div class="desc">Activez le modmail et choisissez le salon où les conversations apparaîtront.</div></div>
          <label class="switch" aria-label="Activer le modmail"><input type="checkbox" id="mm-enabled" ${m.enabled ? 'checked' : ''} /><span class="slider"></span></label>
        </div>
        <div style="margin-top:12px">
          <label class="dash-label">Salon des conversations</label>
          <select class="dash-select" id="mm-channel" ${m.enabled ? '' : 'disabled'}>
            <option value="">— Choisir un salon —</option>
            ${textChannels.map((c) => {
              const val = '#' + c.name;
              const sel = typeof Dashboard.discordRefMatches === 'function' && Dashboard.discordRefMatches(m.channel, c) ? 'selected' : '';
              return `<option value="${App.escapeHtml(val)}" ${sel}>#${App.escapeHtml(c.name)}</option>`;
            }).join('')}
          </select>
        </div>
        <div style="margin-top:14px"><button class="dash-save-action dash-btn dash-btn-primary" id="mm-save">Enregistrer</button></div>
      </div>`);
    root.appendChild(cfgCard);
    const en = cfgCard.querySelector('#mm-enabled');
    const chan = cfgCard.querySelector('#mm-channel');
    en.onchange = () => { chan.disabled = !en.checked; };
    cfgCard.querySelector('#mm-save').onclick = async (e) => {
      const bouton = e.currentTarget;
      try {
        await App.api(`/bots/${bot.id}/guilds/${guildId}/modmail`, { method: 'PUT', body: { enabled: en.checked, channel: chan.value } });
        App.retourEnregistrement(bouton);
        App.toast('Modmail enregistré.');
        await load();
      } catch (e) { App.toast(e.message, 'error'); }
    };

    // ——— Conversations ouvertes ———
    const open = m.open || [];
    const openCard = App.el(`
      <div class="dash-card" data-mm style="margin-top:16px">
        <h3>Conversations ouvertes (${open.length})</h3>
        <div class="desc">Répondez directement dans le fil Discord du salon modmail · le membre recevra votre réponse en MP.</div>
        ${open.length ? `<div style="overflow-x:auto;margin-top:8px"><table class="dash-table"><thead><tr><th>Membre</th><th>Ouverte le</th><th></th></tr></thead><tbody></tbody></table></div>` : `<div class="dash-empty" style="margin-top:10px"><div class="big">${App.glyphe('boite', { taille: 26 })}</div><p>Aucune conversation ouverte.</p></div>`}
      </div>`);
    root.appendChild(openCard);
    const tb = openCard.querySelector('tbody');
    if (tb) {
      open.forEach((t) => {
        const tr = App.el(`<tr>
          <td><b>${App.escapeHtml(t.user_tag || t.user_id)}</b><small style="display:block;color:var(--d-dim)">ID ${App.escapeHtml(t.user_id)}</small></td>
          <td style="white-space:nowrap">${App.escapeHtml(String(t.created_at || '').slice(0, 16))}</td>
          <td><button class="dash-btn dash-btn-sm dash-btn-danger" data-close>Fermer la conversation</button></td>
        </tr>`);
        tr.querySelector('[data-close]').onclick = async () => {
          try {
            await App.api(`/bots/${bot.id}/guilds/${guildId}/modmail/close`, { method: 'POST', body: { threadId: t.thread_id } });
            App.toast('Conversation fermée.');
            await load();
          } catch (e) { App.toast(e.message, 'error'); }
        };
        tb.appendChild(tr);
      });
    }
  };
  await load();
};

// Aide intégrée (module global du bot)
Dashboard.renderers.help = async (content) => {
  const root = Dashboard.header(content, '', 'Aide & Guide', 'Bien démarrer, configurer, se faire aider · tout est ici.');
  const bot = Dashboard.state.bot || {};
  const serverName = (Dashboard.state.guildData && Dashboard.state.guildData.name) || 'votre serveur';

  // v367 — l'argument `icon` n'est plus affiche : la page d'aide alignait un
  // pictogramme devant chaque titre, ce que plus aucun tableau de bord ne fait.
  const block = (icon, title, desc) => `<div class="dash-card" style="margin-bottom:16px"><h3>${App.sansPicto(title)}</h3><div class="desc">${desc}</div></div>`;

  root.appendChild(App.el(block('', 'Bien démarrer en 3 étapes', `
    <ol style="margin:0;padding-left:20px;line-height:1.9">
      <li><b>Ajoutez ${App.escapeHtml(bot.name || 'Hoxera')}</b> à ${App.escapeHtml(serverName)} (bouton « Ajouter le bot » en haut à droite).</li>
      <li><b>Choisissez votre serveur</b> dans le sélecteur en haut, puis ouvrez un module depuis le menu de gauche.</li>
      <li><b>Enregistrez vos réglages</b> : chaque module a son bouton « Enregistrer » — une barre de sauvegarde apparaît en bas dès qu'un réglage change.</li>
    </ol>`)));

  root.appendChild(App.el(block('', 'Les modules en un coup d\'œil', `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px">
      <div class="dash-badge" style="display:flex;gap:8px;padding:10px">Tickets : boutons, types, transcriptions automatiques en MP</div>
      <div class="dash-badge" style="display:flex;gap:8px;padding:10px">Bienvenue : message d'accueil + rôles automatiques</div>
      <div class="dash-badge" style="display:flex;gap:8px;padding:10px">Niveaux : XP, rangs, récompenses de rôles, /profile</div>
      <div class="dash-badge" style="display:flex;gap:8px;padding:10px">Économie : coins, boutique, giveaways, classement</div>
      <div class="dash-badge" style="display:flex;gap:8px;padding:10px">Modération : Auto-Mod et sanctions</div>
      <div class="dash-badge" style="display:flex;gap:8px;padding:10px">Nettoyage auto : vider des salons, un message toutes les X secondes</div>
      <div class="dash-badge" style="display:flex;gap:8px;padding:10px">Modmail : vos membres vous écrivent en MP, vous répondez ici</div>
    </div>`)));

  root.appendChild(App.el(block('', 'Astuces', `
    <ul style="margin:0;padding-left:20px;line-height:1.9">
      <li><b>Recherche rapide</b> : touchez <kbd>Ctrl</kbd>+<kbd>K</kbd> (ou l'icône 🔍) pour sauter d'un module à l'autre.</li>
      <li><b>Mode clair / sombre</b> : bouton 🌓 en haut à droite, mémorisé sur votre appareil.</li>
      <li><b>Couleur du tableau de bord</b> : bouton 🎨 pour choisir votre teinte préférée.</li>
      <li><b>Chaque serveur a ses réglages</b> : change de serveur dans le sélecteur en haut.</li>
      <li><b>Mobile</b> : navigation en bas d'écran (Accueil, Tickets, Membres, Stats + « Plus »).</li>
    </ul>`)));

  root.appendChild(App.el(block('', 'Besoin d\'aide ?', `
    <p style="margin:0 0 12px;color:var(--d-dim);line-height:1.6">Rejoignez le serveur support officiel : l'équipe et la communauté répondent en français.</p>
    <div class="card-actions"><a class="dash-btn" target="_blank" rel="noopener" href="https://discord.gg/BNCAVsyAvq" style="text-decoration:none;justify-content:center">Rejoindre le support</a></div>`)));
};

// ============================================================
// v321 — Découpe des gros modules en pages dédiées.
// On réutilise les cartes déjà codées (sauvegardes inchangées) :
// le module plein s’affiche, puis on garde / cache les cartes.
// ============================================================
Dashboard.cardTitle = (card) => {
  const h = card && card.querySelector && card.querySelector('h3');
  return h ? String(h.textContent || '') : '';
};
Dashboard.topCards = (root) => [...(root && root.children ? root.children : [])]
  .filter((el) => el.classList && el.classList.contains('dash-card'));
Dashboard.keepCards = (root, needles) => {
  const list = Array.isArray(needles) ? needles : [needles];
  Dashboard.topCards(root).forEach((card) => {
    const title = Dashboard.cardTitle(card);
    if (!list.some((n) => title.includes(n))) card.remove();
  });
};
Dashboard.hideCards = (root, needles) => {
  const list = Array.isArray(needles) ? needles : [needles];
  Dashboard.topCards(root).forEach((card) => {
    const title = Dashboard.cardTitle(card);
    if (list.some((n) => title.includes(n))) card.remove();
  });
};
Dashboard.retitle = (content, icon, title, sub) => {
  const iconEl = content.querySelector('.m-icon');
  const h1 = content.querySelector('.module-header-copy h1');
  const subEl = content.querySelector('.module-header-copy .sub');
  if (iconEl) {
    // L'émoticône dédiée vient du catalogue (l'alias de sous-page est résolu) ;
    // l'émoji reçu en service n'est gardé que comme repli.
    const emote = Dashboard.emoteFor(Dashboard.state.module);
    iconEl.className = 'm-icon';
    iconEl.innerHTML = App.assainir(emote || icon);
  }
  if (h1) h1.textContent = title;
  if (subEl) subEl.textContent = sub;
};
Dashboard.appendCardsFrom = async (fullFn, content, data, needles) => {
  const tmp = document.createElement('div');
  await fullFn(tmp, data);
  const list = Array.isArray(needles) ? needles : [needles];
  Dashboard.topCards(tmp).forEach((card) => {
    const title = Dashboard.cardTitle(card);
    if (list.some((n) => title.includes(n))) content.appendChild(card);
  });
};

// Capturer les renderers complets AVANT de les recouvrir (sinon récursion).
Dashboard._full = {
  moderation: Dashboard.renderers.moderation,
  community: Dashboard.renderers.community,
  announcements: Dashboard.renderers.announcements,
  server: Dashboard.renderers.server,
  welcome: Dashboard.renderers.welcome,
};

Dashboard.renderers.moderation = async (content, data) => {
  await Dashboard._full.moderation(content, data);
  Dashboard.hideCards(content, ['Liste noire', 'Bouclier anti-raid']);
};

Dashboard.renderers.blacklist = async (content, data) => {
  await Dashboard._full.moderation(content, data);
  Dashboard.keepCards(content, ['Liste noire']);
  Dashboard.retitle(content, '', 'Liste noire', 'Mots interdits : les messages qui les contiennent sont supprimés.');
};

Dashboard.renderers.antiraid = async (content, data) => {
  await Dashboard._full.moderation(content, data);
  Dashboard.keepCards(content, ['Bouclier anti-raid']);
  Dashboard.retitle(content, '', 'Anti-raid', 'Arrivées trop rapides, puis verrouillage d’urgence des salons.');
  await Dashboard.appendCardsFrom(Dashboard._full.server, content, data, ['Anti-raid']);
};

Dashboard.renderers.welcome = async (content, data) => {
  await Dashboard._full.welcome(content, data);
  Dashboard.hideCards(content, ['Auto-rôle']);
  Dashboard.retitle(content, '', 'Bienvenue', 'Accueillez les nouveaux membres.');
};

Dashboard.renderers.autoroles = async (content, data) => {
  await Dashboard._full.welcome(content, data);
  Dashboard.keepCards(content, ['Auto-rôle']);
  Dashboard.retitle(content, '', 'Auto-rôles', 'Rôle automatique dès l’arrivée d’un membre.');
};

Dashboard.renderers.announcements = async (content, data) => {
  await Dashboard._full.announcements(content, data);
  Dashboard.hideCards(content, ['Message épinglé']);
};

Dashboard.renderers.sticky = async (content, data) => {
  await Dashboard._full.announcements(content, data);
  Dashboard.keepCards(content, ['Message épinglé']);
  Dashboard.retitle(content, '', 'Message épinglé', 'Un message qui reste toujours en bas du salon.');
};

Dashboard.renderers.server = async (content, data) => {
  await Dashboard._full.server(content, data);
  Dashboard.hideCards(content, ['Anniversaires', 'Anti-raid']);
};

Dashboard.renderers.birthdays = async (content, data) => {
  await Dashboard._full.server(content, data);
  Dashboard.keepCards(content, ['Anniversaires']);
  Dashboard.retitle(content, '', 'Anniversaires', 'Vœux le jour J, et un rôle optionnel.');
};

Dashboard.renderers.starboard = async (content, data) => {
  await Dashboard._full.community(content, data);
  Dashboard.keepCards(content, ['Starboard']);
  Dashboard.retitle(content, '⭐', 'Starboard', 'Les messages avec assez d’étoiles rejoignent le mur de la gloire.');
};

Dashboard.renderers.invites = async (content, data) => {
  await Dashboard._full.community(content, data);
  Dashboard.keepCards(content, ['Récompenses d', 'Traqueur d']);
  Dashboard.retitle(content, '', 'Invitations', 'Récompenses et classement des recruteurs.');
};

Dashboard.renderers.lives = async (content, data) => {
  await Dashboard._full.community(content, data);
  Dashboard.keepCards(content, ['Annonces de live']);
  Dashboard.retitle(content, '', 'Lives', 'Annonces TikTok, Twitch, YouTube et Kick.');
};

// ============================================================

// ============================================================
// v324 — Module Liens façon DraftBot : 1 embed + boutons 2 par ligne.
// ============================================================
Dashboard.renderers.links = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const root = Dashboard.header(content, '', 'Liens', 'Comme sur Discord : un texte, un encadré, puis vos boutons (TikTok, YouTube…) deux par ligne.');
  const cfg = data.linkpanel || {};
  const textChannels = (data.channels || []).filter((ch) => !ch.category && !ch.voice);
  const serverName = (data.guild && data.guild.name) || 'votre serveur';
  const linksData = Array.isArray(cfg.links) && cfg.links.length
    ? cfg.links.map((x, i) => ({
      id: String(x.id || `l${i + 1}`),
      label: String(x.label || ''),
      emoji: String(x.emoji || ''),
      url: String(x.url || ''),
    }))
    : [];

  Dashboard.card(root, 'Comment ça marche', '')
    .insertAdjacentHTML('beforeend', `
      <div class="tg-sys" style="margin-top:0">
        <div class="tg-box">
          <b>1. Le panneau (unique)</b>
          <p>Le texte au-dessus, le titre, le message et l’image : tout ça s’affiche <b>une seule fois</b>.</p>
        </div>
        <div class="tg-box tg-box-alt">
          <b>2. Les boutons (vos liens)</b>
          <p>TikTok, YouTube, Instagram… <b>deux boutons par ligne</b>, avec la petite flèche pour ouvrir le site.</p>
        </div>
      </div>`);

  const c = Dashboard.card(root, 'Textes du panneau (uniques)', 'Comme le panneau des tickets : ces textes s’affichent UNE fois. Champ vide = texte par défaut. {server} = nom du serveur.');
  const chanOpts = ['<option value="">— Choisir un salon —</option>']
    .concat(textChannels.map((ch) => `<option value="${App.escapeHtml(ch.id)}" ${String(cfg.channel) === String(ch.id) ? 'selected' : ''}>#${App.escapeHtml(ch.name)}</option>`));
  if (cfg.channel && !textChannels.some((ch) => String(ch.id) === String(cfg.channel))) {
    chanOpts.push(`<option value="${App.escapeHtml(cfg.channel)}" selected>salon actuel introuvable</option>`);
  }
  c.innerHTML += `
    <label class="dash-label">Salon où envoyer le panneau</label>
    <select class="dash-select" id="lp-channel">${chanOpts.join('')}</select>
    <label class="dash-label">Texte au-dessus de l’encadré (vous pouvez y coller un lien)</label>
    <textarea class="dash-input" id="lp-content" rows="4" maxlength="1900" placeholder="Les différents réseaux de {server}&#10;&#10;Voici le Linktree :&#10;https://">${App.escapeHtml(cfg.content || '')}</textarea>
    <label class="dash-label">Titre de l’encadré</label>
    <input class="dash-input" id="lp-title" maxlength="256" placeholder="🔗 Liens utiles" value="${App.escapeHtml(cfg.title || '')}" />
    <label class="dash-label">Texte dans l’encadré</label>
    <textarea class="dash-input" id="lp-desc" rows="3" maxlength="2000" placeholder="N’hésitez pas à me suivre de partout !">${App.escapeHtml(cfg.description || '')}</textarea>
    <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:8px">
      <div><label class="dash-label">Couleur de la barre</label><input type="color" id="lp-color" value="${App.escapeHtml(/^#[0-9a-fA-F]{6}$/.test(String(cfg.color || '')) ? cfg.color : '#e07a5f')}" /></div>
      <div style="flex:1;min-width:180px"><label class="dash-label">Grande image (URL https)</label>
        <input class="dash-input" id="lp-image" maxlength="500" placeholder="https://…/image.png" value="${App.escapeHtml(cfg.image || '')}" /></div>
    </div>
    <label class="dash-label">Pied de l’encadré (optionnel, vide = aucun)</label>
    <input class="dash-input" id="lp-footer" maxlength="200" placeholder="" value="${App.escapeHtml(cfg.footer || '')}" />`;

  const c2 = Dashboard.card(root, 'Boutons (2 par ligne)', 'Chaque bouton ouvre un site. Emoji + nom, comme TikTok / YouTube / Instagram.');
  c2.innerHTML += `<div id="lp-list"></div><button type="button" class="dash-btn dash-btn-sm" id="lp-add">＋ Ajouter un bouton</button>`;

  const preview = App.el(`<div id="lp-preview" class="lp-preview"></div>`);
  c2.appendChild(preview);

  const fill = (s) => String(s || '').split('{server}').join(serverName);
  const paint = () => {
    const title = fill(c.querySelector('#lp-title').value.trim()) || 'Liens utiles';
    const desc = fill(c.querySelector('#lp-desc').value.trim()) || 'N’hésitez pas à me suivre de partout !';
    const above = fill(c.querySelector('#lp-content').value.trim());
    const color = c.querySelector('#lp-color').value;
    const img = String(c.querySelector('#lp-image').value.trim());
    const btns = linksData.filter((l) => l.label || l.url).map((l) => {
      const name = App.escapeHtml(l.label || 'Ouvrir');
      return `<span class="lp-fake-btn">${App.escapeHtml(l.emoji || '')} ${name} <span class="lp-ext" aria-hidden="true">↗</span></span>`;
    }).join('') || `<div class="dash-empty" style="padding:12px">Aucun bouton · ajoutez TikTok, YouTube…</div>`;
    const imgHtml = /^https?:\/\//i.test(img) ? `<div class="lp-emb-img">${App.escapeHtml(img)}</div>` : '';
    preview.innerHTML = `
      <div class="dash-label" style="margin:12px 0 8px">Aperçu sur Discord</div>
      <div class="lp-discord">
        ${above ? `<div class="lp-above">${App.escapeHtml(above).replace(/\n/g, '<br>')}</div>` : ''}
        <div class="lp-emb" style="border-left:4px solid ${App.escapeHtml(color)}">
          <b>${App.escapeHtml(title)}</b>
          <div class="lp-emb-body">${App.escapeHtml(desc).replace(/\n/g, '<br>')}</div>
          ${imgHtml}
        </div>
        <div class="lp-btns">${btns}</div>
      </div>`;
  };

  const renderLinks = () => {
    const el = c2.querySelector('#lp-list');
    el.innerHTML = '';
    if (!linksData.length) el.appendChild(App.el(`<div class="dash-empty" style="padding:12px;margin-bottom:8px">Aucun bouton · cliquez sur « Ajouter un bouton ».</div>`));
    linksData.forEach((x, i) => {
      const row = App.el(`<div class="lp-item">
        <div class="lp-item-head">
          <input class="dash-input" data-k="emoji" value="${App.escapeHtml(x.emoji)}" placeholder="💙" style="max-width:64px;text-align:center" />
          <input class="dash-input" data-k="label" value="${App.escapeHtml(x.label)}" placeholder="TikTok" style="flex:1;min-width:120px" />
          <button type="button" class="dash-btn dash-btn-danger dash-btn-sm" data-del>Supprimer</button>
        </div>
        <label class="dash-label">Adresse (https://…)</label>
        <input class="dash-input" data-k="url" value="${App.escapeHtml(x.url)}" placeholder="https://tiktok.com/@…" />
      </div>`);
      row.querySelectorAll('[data-k]').forEach((inp) => {
        inp.addEventListener('input', () => { x[inp.getAttribute('data-k')] = inp.value; paint(); });
      });
      row.querySelector('[data-del]').onclick = () => { linksData.splice(i, 1); renderLinks(); paint(); };
      el.appendChild(row);
    });
    paint();
  };
  renderLinks();
  c2.querySelector('#lp-add').onclick = () => {
    if (linksData.length >= 10) return App.toast('Maximum 10 boutons.', 'error');
    linksData.push({ id: `l${Date.now()}`, label: '', emoji: '💙', url: '' });
    renderLinks();
  };
  ['lp-content', 'lp-title', 'lp-desc', 'lp-image', 'lp-footer'].forEach((id) => {
    c.querySelector('#' + id).addEventListener('input', paint);
  });
  c.querySelector('#lp-color').addEventListener('input', paint);
  paint();

  const actions = App.el(`<div style="margin-top:14px;display:flex;gap:9px;flex-wrap:wrap">
    <button class="dash-save-action dash-btn dash-btn-primary" id="lp-save">Enregistrer</button>
    <button class="dash-btn" id="lp-send">Envoyer le panneau</button>
  </div>`);
  c2.appendChild(actions);

  const collect = () => ({
    channel: c.querySelector('#lp-channel').value,
    content: c.querySelector('#lp-content').value,
    title: c.querySelector('#lp-title').value,
    description: c.querySelector('#lp-desc').value,
    color: c.querySelector('#lp-color').value,
    image: c.querySelector('#lp-image').value,
    footer: c.querySelector('#lp-footer').value,
    links: linksData,
  });
  c2.querySelector('#lp-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/linkpanel`, { method: 'PUT', body: collect() });
      App.retourEnregistrement(bouton);
      App.toast('Panneau de liens enregistré.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
  c2.querySelector('#lp-send').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/linkpanel`, { method: 'PUT', body: collect() });
      await App.api(`/bots/${bot.id}/guilds/${guildId}/linkpanel/send`, { method: 'POST', body: { channel: c.querySelector('#lp-channel').value } });
      App.retourEnregistrement(bouton);
      App.toast('Panneau de liens envoyé sur Discord.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
};

// ------------------------------------------------------------
// v362 — Rendu FIDÈLE du Markdown Discord, pour les aperçus du tableau
// de bord (Règles, Sondage). Ligne par ligne, sans expression à
// backtracking : le texte vient de l'utilisateur et peut être volumineux.
// Balises prises en charge : titres #, citations >, listes -, gras,
// italique, souligné, barré, code, bloc de code, spoiler, mentions
// <@&rôle> / <#salon>, séparateurs « ━ ».
// ------------------------------------------------------------
Dashboard.discordInlineMd = (escaped) => {
  let out = escaped;
  // Blocs de code d'abord : leur contenu ne doit JAMAIS être transformé.
  const blocs = [];
  out = out.replace(/```([\s\S]*?)```/g, (_m, corps) => {
    blocs.push(corps.replace(/^\n/, '').replace(/\n$/, ''));
    return `\u0000BLOC${blocs.length - 1}\u0000`;
  });
  const paires = [
    [/\*\*\*([^*\n]+)\*\*\*/g, '<b><i>$1</i></b>'],
    [/\*\*([^*\n]+)\*\*/g, '<b>$1</b>'],
    [/__([^_\n]+)__/g, '<u>$1</u>'],
    [/~~([^~\n]+)~~/g, '<s>$1</s>'],
    [/`([^`\n]+)`/g, '<code>$1</code>'],
    [/\|\|([^|\n]+)\|\|/g, '<span class="dmd-spoiler">$1</span>'],
    [/\*([^*\n]+)\*/g, '<i>$1</i>'],
  ];
  for (const [re, tpl] of paires) out = out.replace(re, tpl);
  // Mentions : après échappement, <@&123> est devenu &lt;@&amp;123&gt;.
  out = out.replace(/&lt;@&amp;(\d{5,25})&gt;/g, '<span class="dmd-mention">rôle sélectionné</span>')
    .replace(/&lt;#(\d{5,25})&gt;/g, '<span class="dmd-mention">#salon sélectionné</span>')
    .replace(/&lt;@!?(\d{5,25})&gt;/g, '<span class="dmd-mention">@membre</span>');
  out = out.replace(/\u0000BLOC(\d+)\u0000/g, (_m, i) => `<pre class="dmd-code">${blocs[Number(i)] || ''}</pre>`);
  return out;
};

Dashboard.discordMarkdownHtml = (texte) => {
  const src = String(texte == null ? '' : texte).replace(/\r\n?/g, '\n');
  if (!src.trim()) return '<div class="dmd-empty">Rien à prévisualiser pour l\u2019instant.</div>';
  const lignes = src.split('\n');
  const parts = [];
  let liste = [];
  const closeListe = () => {
    if (!liste.length) return;
    parts.push(`<ul class="dmd-list">${liste.map((item) => `<li>${Dashboard.discordInlineMd(App.escapeHtml(item))}</li>`).join('')}</ul>`);
    liste = [];
  };
  for (const brut of lignes) {
    const ligne = brut.replace(/\s+$/, '');
    if (/^━+$/.test(ligne.trim())) { closeListe(); parts.push('<hr class="dmd-sep" />'); continue; }
    if (!ligne.trim()) { closeListe(); continue; }
    const cite = ligne.match(/^>\s?(.*)$/);
    if (cite) { closeListe(); parts.push(`<blockquote class="dmd-quote">${Dashboard.discordInlineMd(App.escapeHtml(cite[1]))}</blockquote>`); continue; }
    const puce = ligne.match(/^[-*•]\s+(.*)$/);
    if (puce) { liste.push(puce[1]); continue; }
    const titre = ligne.match(/^(#{1,3})\s+(.*)$/);
    if (titre) {
      closeListe();
      parts.push(`<div class="dmd-h${titre[1].length}">${Dashboard.discordInlineMd(App.escapeHtml(titre[2]))}</div>`);
      continue;
    }
    closeListe();
    parts.push(`<div class="dmd-p">${Dashboard.discordInlineMd(App.escapeHtml(ligne))}</div>`);
  }
  closeListe();
  return parts.join('');
};

// Aperçu du widget de sondage NATIF : cases, barres, pied de page.
// Reproduit la présentation Discord (question en gras, une ligne par choix,
// durée en pied) — pas un inventé : les textes viennent de ce que vous tapez.
Dashboard.discordPollHtml = ({ question, options, duration, allowMultiselect, intro, counts, total, closed }) => {
  const choix = (Array.isArray(options) ? options : []).filter((o) => String(o || '').trim());
  const votes = Array.isArray(counts) ? counts : [];
  const cumul = votes.reduce((a, b) => a + (Number(b) || 0), 0) || Number(total) || 0;
  const lignes = choix.map((texte, index) => {
    const n = Number(votes[index]) || 0;
    const pct = closed && cumul ? Math.round((n / cumul) * 100) : 0;
    const bar = cumul && closed ? `<span class="dpp-bar"><span style="width:${pct}%"></span></span>` : '';
    const num = `<span class="dpp-n">${n}</span>`;
    return `<div class="dpp-row${closed ? ' is-closed' : ''}">
      <span class="dpp-box${allowMultiselect ? ' is-square' : ''}"></span>
      <span class="dpp-txt">${App.escapeHtml(String(texte).slice(0, 55))}</span>
      ${bar}${num}
    </div>`;
  }).join('');
  const duree = Number(duration) || 0;
  const quand = duree >= 24 ? `${App.pluriel(Math.round(duree / 24), 'jour', 'jours')}` : `${App.pluriel(duree, 'heure', 'heures')}`;
  return `<div class="dprev-poll" role="img" aria-label="Aperçu du sondage tel qu'il apparaîtra sur Discord">
    ${intro ? `<div class="dpp-intro">${Dashboard.discordMarkdownHtml(intro)}</div>` : ''}
    <div class="dpp-question">${Dashboard.discordInlineMd(App.escapeHtml(String(question || 'Votre question').slice(0, 300)))}</div>
    ${lignes || '<div class="dpp-empty">Ajoutez au moins deux choix.</div>'}
    <div class="dpp-foot">
      <span>${closed ? `${App.pluriel(cumul, 'vote', 'votes')}` : `${App.pluriel(cumul || 0, 'vote', 'votes')}`}</span>
      <span>⏳ ${closed ? 'Sondage clôturé' : `Le sondage se termine dans ${quand}`}</span>
    </div>
    ${allowMultiselect ? '<div class="dpp-multi">Plusieurs réponses possibles</div>' : ''}
  </div>`;
};

// ============================================================
// v362 — 📜 Règles : panneau Markdown + acceptation + rôle.
// ------------------------------------------------------------
// L'aperçu du bas se met à jour à chaque frappe : ce que vous voyez est ce
// que le bot enverra (mêmes balises, même ordre, même barre de couleur).
// ============================================================
Dashboard.renderers.rules = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const cfg = Object.assign({
    enabled: false, channel: '', role: '', title: '', body: '', color: '#5865F2',
    button_label: '', button_style: 'vert', footer: '', thanks: '', log_channel: '',
    panel_message: '', panel_channel: '', accepts: 0, last_at: 0, recent: [],
    presets: [], using_default: false, button_placement: 'ligne', plan: null, accept_hint: '',
  }, data.rules || {});
  const racine = Dashboard.header(content, '', 'Règles du serveur',
    'Un panneau soigné dans le salon de votre choix, un bouton pour accepter, et le rôle qui suit automatiquement.');
  const salons = (data.channels || []).filter((ch) => !ch.voice && !ch.category);
  const roles = (data.roles || []).filter((r) => r.name !== '@everyone');
  const optionsSalon = (valeur) => [
    '<option value="">— Choisir un salon —</option>',
    ...salons.map((ch) => `<option value="${App.texte(ch.id)}" ${String(valeur) === ch.id ? 'selected' : ''}># ${App.escapeHtml(ch.name)}</option>`),
    Dashboard.currentDiscordOption(valeur, salons),
  ].join('');
  const optionsRole = (valeur) => [
    '<option value="">— Aucun rôle (juste la trace des acceptations) —</option>',
    ...roles.map((r) => `<option value="${App.texte(r.id)}" ${String(valeur) === r.id ? 'selected' : ''}>@ ${App.escapeHtml(r.name)}</option>`),
    Dashboard.currentDiscordOption(valeur, roles),
  ].join('');
  const couleurOk = /^#[0-9a-fA-F]{6}$/.test(String(cfg.color || '')) ? cfg.color : '#5865F2';

  racine.appendChild(App.el(`
    <div class="dash-stats" style="margin-bottom:14px">
      <div class="dash-stat"><div class="val">${Number(cfg.accepts) || 0}</div><div class="lbl">Acceptations enregistrées</div></div>
      <div class="dash-stat"><div class="val">${cfg.panel_message ? 'Oui' : 'Non'}</div><div class="lbl">Panneau en ligne</div></div>
      <div class="dash-stat"><div class="val">${cfg.enabled ? 'Activé' : 'Désactivé'}</div><div class="lbl">Module</div></div>
    </div>`));

  const carte = Dashboard.card(racine, 'Le panneau de règles',
    'Écrivez vos règles, ou partez d\u2019un modèle. Le texte accepte le Markdown Discord : **gras**, *italique*, __souligné__, > citation, - liste, `code`, ||spoiler||.');
  carte.innerHTML += `
    <label style="display:flex;gap:8px;align-items:center;margin:6px 0 12px"><input type="checkbox" id="rl-enabled" ${cfg.enabled ? 'checked' : ''} /> Activer le module sur ce serveur</label>
    <div class="rl-grille">
      <div>
        <label class="dash-label">Salon du panneau</label>
        <select class="dash-select" id="rl-channel">${optionsSalon(cfg.channel)}</select>
      </div>
      <div>
        <label class="dash-label">Rôle donné à qui accepte</label>
        <select class="dash-select" id="rl-role">${optionsRole(cfg.role)}</select>
      </div>
      <div>
        <label class="dash-label">Salon du journal (facultatif)</label>
        <select class="dash-select" id="rl-log">${optionsSalon(cfg.log_channel)}</select>
      </div>
    </div>
    <label class="dash-label">Titre du panneau</label>
    <input class="dash-input" id="rl-title" maxlength="120" value="${App.escapeHtml(cfg.title)}" placeholder="Règles du serveur" />
    <label class="dash-label">Texte des règles <span class="rl-compteur" id="rl-count"></span></label>
    <textarea class="dash-input rl-zone" id="rl-body" rows="12" maxlength="3000"
      placeholder="Collez vos règles ici, ou choisissez un modèle ci-dessous.">${App.escapeHtml(cfg.body)}</textarea>
    <div class="rl-plan" id="rl-plan"></div>
    <div class="rl-modeles">
      <span class="rl-modeles-titre">Modèles livrés · ${(cfg.presets || []).length} panneaux prêts à publier</span>
      <div class="rl-modeles-grille">
        ${(cfg.presets || []).map((p) => `<button type="button" class="rl-modele" data-preset="${App.escapeHtml(p.id)}">
          <span class="rl-modele-nom">${App.escapeHtml(p.label)}</span>
          ${p.hint ? `<span class="rl-modele-hint">${App.escapeHtml(p.hint)}</span>` : ''}
          <span class="rl-modele-taille">${Number(p.blocks) || 0} bloc${(Number(p.blocks) || 0) > 1 ? 's' : ''}${p.airy === false ? ' · regroupés' : ''} · ${Number(p.length) || 0} car.</span>
        </button>`).join('')}
      </div>
    </div>
    <div class="rl-grille rl-grille-2">
      <div>
        <label class="dash-label">Couleur de la barre</label>
        <input type="color" id="rl-color" value="${App.escapeHtml(couleurOk)}" />
      </div>
      <div>
        <label class="dash-label">Style du bouton</label>
        <select class="dash-select" id="rl-style">
          ${[['vert', 'Vert · accepter'], ['bleu', 'Bleu'], ['gris', 'Gris'], ['rouge', 'Rouge']]
    .map(([v, l]) => `<option value="${v}" ${cfg.button_style === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
      <div>
        <label class="dash-label">Texte du bouton</label>
        <input class="dash-input" id="rl-button" maxlength="80" value="${App.escapeHtml(cfg.button_label)}" placeholder="J’accepte les règles" />
      </div>
      <div>
        <label class="dash-label">Pied de page</label>
        <input class="dash-input" id="rl-footer" maxlength="300" value="${App.escapeHtml(cfg.footer)}" placeholder="En acceptant, vous vous engagez à les respecter." />
      </div>
      <div>
        <label class="dash-label">Présentation du bouton</label>
        <select class="dash-select" id="rl-placement">
          ${[['ligne', 'Large · bouton sous le panneau'], ['carte', 'Intégré · bouton à droite, dans le panneau']]
    .map(([v, l]) => `<option value="${v}" ${cfg.button_placement === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </div>
    </div>
    <label class="dash-label">Réponse après un clic (privée, visible par le membre seul)</label>
    <input class="dash-input" id="rl-thanks" maxlength="500" value="${App.escapeHtml(cfg.thanks)}" placeholder="✅ Règles acceptées ! Le rôle {role} vient de vous être donné." />
    <div class="rl-aide">{serveur} = nom du serveur · {role} (ou {rôle}) = rôle accordé · {membres} = nombre d\u2019acceptations. Dans l\u2019aperçu comme sur Discord, ces marqueurs sont remplacés et le Markdown est conservé tel quel.</div>
    <label class="dash-label">Aperçu du panneau, tel qu\u2019il sera publié</label>
    <div id="rl-preview" class="rl-preview"></div>
    <div class="rl-actions">
      <button class="dash-save-action dash-btn dash-btn-primary" id="rl-save">Enregistrer</button>
      <button class="dash-btn" id="rl-send">${cfg.panel_message ? 'Mettre à jour le panneau sur Discord' : 'Publier le panneau dans le salon'}</button>
      ${cfg.panel_message ? '<button class="dash-btn" id="rl-drop">Retirer le panneau</button>' : ''}
    </div>
    <div class="rl-note" id="rl-etat">${cfg.panel_message ? 'Panneau suivi : la mise à jour remplace le message déjà en ligne, sans en créer un deuxième.' : 'Aucun panneau publié pour le moment.'}${cfg.using_default ? ' · Le modèle « essentiel » sera utilisé tant que la zone de texte reste vide.' : ''}</div>`;

  const champ = (id) => carte.querySelector(id);
  const corps = champ('#rl-body');
  const compteur = champ('#rl-count');
  const apercu = champ('#rl-preview');

  const nomServeur = (data.guild && data.guild.name) || 'votre serveur';
  // Mêmes marqueurs, même remplacement que server/discord/rules.js (fill()) :
  // l'aperçu doit dire ce que le membre lira, pas ce que vous avez tapé.
  const remplir = (texte) => {
    const sel = carte.querySelector('#rl-role').value;
    const choisi = roles.find((r) => String(r.id) === String(sel));
    const nomRole = choisi ? `@${choisi.name}` : '—';
    return String(texte == null ? '' : texte)
      .split('{serveur}').join(nomServeur)
      .split('{rôle}').join(nomRole)
      .split('{role}').join(nomRole)
      .split('{membres}').join(String(Number(cfg.accepts) || 0));
  };
  // Mêmes découpe et nettoyage que le serveur (server/discord/rules.js :
  // cleanBody + ui.paragraphs) : un bloc = un paragraphe = un TextDisplay suivi
  // d'un séparateur pleine largeur. L'aperçu montre donc VRAIMENT le panneau,
  // y compris quand Discord regroupe les blocs parce que le plafond de 40
  // composants est atteint (le texte, lui, n'est jamais tronqué).
  const TRAIT = /^[\s\u2501\u2500\u2502\u2503\u2504\u2505\u2506\u2507\u254c\u254d\u25ac\u2014\u2013\-=~\u00b7\u2022]+$/;
  const nettoyer = (t) => String(t == null ? '' : t).replace(/\r\n?/g, '\n').split('\n')
    .filter((l) => { const x = l.trim(); return !(x.length && x.length <= 40 && TRAIT.test(x)); })
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const decoupe = (t) => {
    const out = []; let cur = []; let fence = null;
    for (const line of nettoyer(t).split('\n')) {
      const trimmed = line.trim();
      const mark = /^(```+|~~~+)/.exec(trimmed);
      if (fence) { cur.push(line); if (mark) fence = null; continue; }
      if (mark) { fence = mark[1]; cur.push(line); continue; }
      if (!trimmed) { if (cur.length) out.push(cur.join('\n')); cur = []; continue; }
      cur.push(line);
    }
    if (cur.length) out.push(cur.join('\n'));
    return out;
  };
  const regrouper = (liste, max) => {
    let blocs = liste.slice();
    let groupe = 1;
    while (blocs.length > 1 && blocs.length * 2 - 1 > max) {
      const next = [];
      for (let i = 0; i < blocs.length; i += groupe + 1) next.push(blocs.slice(i, i + groupe + 1).join('\n\n'));
      if (next.length >= blocs.length) { groupe *= 2; if (groupe > blocs.length) break; continue; }
      blocs = next;
    }
    return blocs;
  };
  const planEl = champ('#rl-plan');
  const maj = () => {
    const brut = corps.value || '';
    const blocsBruts = decoupe(brut);
    const maxBlocs = (cfg.plan && Number(cfg.plan.max_blocks)) || 17;
    const budget = maxBlocs * 2 - 1;
    const blocsRendus = regrouper(blocsBruts.length ? blocsBruts : [''], budget);
    const regroupes = blocsRendus.length !== blocsBruts.length;
    compteur.textContent = `${brut.length}/3000 · ${blocsBruts.length} bloc${blocsBruts.length > 1 ? 's' : ''}`;
    compteur.classList.toggle('is-plein', brut.length > 2850);
    if (planEl) {
      planEl.classList.toggle('is-haut', regroupes);
      planEl.innerHTML = regroupes
        ? `${blocsBruts.length} blocs pour un maximum de ${maxBlocs} : à la publication, ils sont <strong>regroupés deux par deux</strong> (aucun texte perdu, le bouton est conservé).`
        : `${blocsBruts.length} bloc${blocsBruts.length > 1 ? 's' : ''} sur ${maxBlocs} · chaque bloc reçoit son séparateur pleine largeur, le bouton est réservé.`;
    }
    const titre = remplir(champ('#rl-title').value || 'Règles du serveur').slice(0, 120);
    const couleur = /^#[0-9a-fA-F]{6}$/i.test(champ('#rl-color').value) ? champ('#rl-color').value : couleurOk;
    const pied = remplir(champ('#rl-footer').value || '').slice(0, 300);
    const bouton = remplir(champ('#rl-button').value || 'J’accepte les règles').slice(0, 80);
    const styleBouton = { vert: 'is-green', bleu: 'is-blurple', gris: 'is-grey', rouge: 'is-red' }[champ('#rl-style').value] || 'is-green';
    const placement = (champ('#rl-placement') || {}).value || 'ligne';
    const indice = remplir(cfg.accept_hint || 'En cliquant sur le bouton, vous confirmez avoir lu et accepté le règlement.').slice(0, 300);
    const rangee = `<span class="dprev-btn ${styleBouton}">${App.escapeHtml(bouton)}</span>`;
    const corpsHtml = blocsRendus.map((b) => `<div class="dmd">${Dashboard.discordMarkdownHtml(remplir(b))}</div>`)
      .join('<div class="dprev-sep"></div>');
    apercu.innerHTML = `<div class="dprev">
      <div class="dprev-embed" style="--dprev-bar:${App.escapeHtml(couleur)}">
        <div class="dprev-body">
          <div class="dprev-title">${App.escapeHtml('' + titre)}</div>
          ${App.assainir(corpsHtml)}
          ${pied ? `<div class="dprev-sep"></div><div class="dprev-foot">${App.escapeHtml(pied)}</div>` : ''}
          ${placement === 'carte' ? `<div class="dprev-sep"></div><div class="dprev-carte"><div class="dprev-carte-texte">${Dashboard.discordMarkdownHtml(indice)}</div><div>${rangee}</div></div>` : ''}
        </div>
      </div>
      ${placement === 'carte' ? '' : `<div class="dprev-btns">${rangee}</div>`}
    </div>`;
  };
  ['#rl-body', '#rl-title', '#rl-footer', '#rl-button'].forEach((id) => { champ(id).oninput = maj; });
  carte.querySelector('#rl-role').onchange = maj;
  if (champ('#rl-placement')) champ('#rl-placement').onchange = maj;
  champ('#rl-color').oninput = maj;
  champ('#rl-style').onchange = maj;
  maj();

  const collecte = () => ({
    enabled: champ('#rl-enabled').checked,
    channel: champ('#rl-channel').value,
    role: champ('#rl-role').value,
    log_channel: champ('#rl-log').value,
    title: champ('#rl-title').value.trim(),
    body: corps.value,
    color: champ('#rl-color').value,
    button_style: champ('#rl-style').value,
    button_label: champ('#rl-button').value.trim(),
    button_placement: (champ('#rl-placement') || {}).value || 'ligne',
    footer: champ('#rl-footer').value.trim(),
    thanks: champ('#rl-thanks').value.trim(),
  });
  const etat = (texte) => { champ('#rl-etat').textContent = texte; };

  carte.querySelectorAll('[data-preset]').forEach((b) => {
    b.onclick = async () => {
      const id = b.dataset.preset;
      const modele = (cfg.presets || []).find((p) => p.id === id);
      if (!modele) return;
      if (corps.value.trim() && !(await App.confirm('Ce modèle remplacera le texte des règles déjà écrit.'))) return;
      corps.value = modele.text;
      maj();
      App.toast(`Modèle « ${modele.label} » appliqué · enregistrez pour le publier.`);
    };
  });

  champ('#rl-save').onclick = async () => {
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/rules`, { method: 'PUT', body: collecte() });
      cfg.panel_message = (r.cfg && r.cfg.panel_message) || cfg.panel_message;
      App.toast('Réglages des règles enregistrés.');
      etat('Enregistré à ' + new Date().toLocaleTimeString('fr-FR') + '.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
  champ('#rl-send').onclick = async () => {
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/rules`, { method: 'PUT', body: collecte() });
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/rules/panel`, { method: 'POST', body: { channel: champ('#rl-channel').value } });
      App.toast(r.mode === 'edit' ? 'Panneau de règles mis à jour sur Discord !' : 'Panneau de règles publié sur Discord !');
      const boutonEnvoyer = champ('#rl-send');
      if (boutonEnvoyer) boutonEnvoyer.textContent = 'Mettre à jour le panneau sur Discord';
      if (!champ('#rl-drop')) {
        const g = App.el('<button class="dash-btn" id="rl-drop">Retirer le panneau</button>');
        g.onclick = retirer;
        champ('#rl-send').after(g);
      }
      // Le serveur relit le message renvoyé par Discord : le bouton y est, ou
      // on le dit. Fini d'annoncer « publié » pour un panneau sans bouton.
      const planTxt = r.plan ? ` ${App.pluriel(r.plan.shown || r.plan.blocks || 0, 'bloc', 'blocs')}, ${r.plan.components || 0}/40 composants.` : '';
      if (r.verified === false) {
        App.toast('Panneau publié, mais le bouton n’a pas été retrouvé sur Discord · essayez la présentation « Intégré ».', 'error');
        etat('Panneau envoyé, bouton non vérifié sur Discord.' + planTxt);
      } else {
        etat('Panneau publié et bouton vérifié sur Discord (id ' + (r.message_id || '—') + ').' + planTxt);
      }
    } catch (e) { App.toast(e.message, 'error'); etat('Échec de la publication : ' + e.message); }
  };
  const retirer = async () => {
    if (!(await App.confirm('Le panneau sera supprimé du salon Discord. Les rôles déjà donnés ne sont pas retirés.'))) return;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/rules/panel/delete`, { method: 'POST' });
      App.toast('Panneau retiré du salon.');
      champ('#rl-drop') && champ('#rl-drop').remove();
      champ('#rl-send').textContent = 'Publier le panneau dans le salon';
      etat('Aucun panneau publié pour le moment.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
  const boutonRetirer = champ('#rl-drop');
  if (boutonRetirer) boutonRetirer.onclick = retirer;

  // Acceptations
  const carte2 = Dashboard.card(racine, 'Acceptations',
    'Chaque clic est relevé ici. Le compteur suit le rôle : un membre qui l\u2019a déjà est reconnu sans doublon.');
  carte2.innerHTML += `
    <div class="rl-puce-ligne" id="rl-recent">
      ${(cfg.recent || []).length
    ? (cfg.recent || []).slice(0, 12).map((m) => `<span class="rl-chip" title="le ${new Date(Number(m.at) || 0).toLocaleDateString('fr-FR')}">${App.escapeHtml(m.tag || m.id)}</span>`).join('')
    : '<span class="rl-vide">Personne n\u2019a encore accepté sur ce serveur.</span>'}
    </div>
    <div class="rl-actions">
      <button class="dash-btn" id="rl-missing">Lister les membres sans le rôle</button>
      <button class="dash-btn" id="rl-reset">Réinitialiser les acceptations</button>
    </div>
    <div id="rl-result" class="rl-result" hidden></div>`;
  carte2.querySelector('#rl-missing').onclick = async () => {
    const zone = carte2.querySelector('#rl-result');
    zone.hidden = false;
    zone.innerHTML = '<div class="rl-vide">Lecture du serveur en cours…</div>';
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/rules/missing`, { method: 'POST', body: { limit: 200 } });
      if (!r.ok) { zone.innerHTML = `<div class="rl-vide">${App.escapeHtml(r.error || 'Liste indisponible.')}</div>`; return; }
      const nb = Number(r.total) || 0;
      zone.innerHTML = `<div class="rl-result-titre">${App.pluriel(nb, 'membre sans le rôle', 'membres sans le rôle')} « ${App.escapeHtml(r.role || '—')} »</div>`
        + (nb ? `<div class="rl-chips">${(r.members || []).map((m) => `<span class="rl-chip">${App.escapeHtml(m.tag)}</span>`).join('')}</div>` : '');
    } catch (e) { zone.innerHTML = `<div class="rl-vide">${App.escapeHtml(e.message)}</div>`; }
  };
  carte2.querySelector('#rl-reset').onclick = async () => {
    if (!(await App.confirm('Le compteur et la liste des acceptations seront remis à zéro. Les rôles déjà attribués ne bougent pas.'))) return;
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/rules/reset`, { method: 'POST' });
      carte2.querySelector('#rl-recent').innerHTML = '<span class="rl-vide">Personne n’a encore accepté sur ce serveur.</span>';
      App.toast('Compteur remis à zéro.');
      const stat = racine.querySelector('.dash-stat .val');
      if (stat) stat.textContent = String((r.cfg && r.cfg.accepts) || 0);
    } catch (e) { App.toast(e.message, 'error'); }
  };
};

// ============================================================
// v324 — 🗳️ Sondages : le VRAI widget de vote de Discord.
// ------------------------------------------------------------
// Un sondage Discord n'est pas un embed : le bot envoie un message portant
// un champ `poll`. Le widget est dessiné par Discord, les votes aussi.
// Limites reprises de l'API : 300 car. de question, 10 choix de 55 car.,
// durée de 1 h à 32 jours, message non modifiable après envoi.
// ============================================================
Dashboard.renderers.polls = async (content, data) => {
  const { bot, guildId } = Dashboard.state;
  const cfg = Object.assign({
    enabled: false, channel: '', duration: 24, allow_multiselect: false, intro: '',
    results_channel: '', auto_report: true, last_message: '', last_channel: '',
  }, data.polls || {});
  const liste = Array.isArray(data.polls && data.polls.list) ? data.polls.list : [];
  const ouverts = liste.filter((row) => !row.closed);
  const racine = Dashboard.header(content, '', 'Sondages',
    'Le sondage natif de Discord : cases à cocher, barres de résultats, fin automatique. Rien à fabriquer vous-même.');
  const salons = (data.channels || []).filter((ch) => !ch.voice && !ch.category);
  const optionsSalon = (valeur) => [
    '<option value="">— Choisir un salon —</option>',
    ...salons.map((ch) => `<option value="${App.texte(ch.id)}" ${String(valeur) === ch.id ? 'selected' : ''}># ${App.escapeHtml(ch.name)}</option>`),
    Dashboard.currentDiscordOption(valeur, salons),
  ].join('');
  const DUREES = [[1, '1 heure'], [2, '2 heures'], [4, '4 heures'], [6, '6 heures'], [12, '12 heures'],
    [24, '1 jour'], [48, '2 jours'], [72, '3 jours'], [168, '7 jours'], [336, '14 jours'], [768, '32 jours (maximum Discord)']];

  racine.appendChild(App.el(`
    <div class="dash-stats" style="margin-bottom:14px">
      <div class="dash-stat"><div class="val">${liste.length}</div><div class="lbl">Sondages publiés</div></div>
      <div class="dash-stat"><div class="val">${ouverts.length}</div><div class="lbl">Encore ouverts</div></div>
      <div class="dash-stat"><div class="val">10</div><div class="lbl">Choix maximum (Discord)</div></div>
    </div>`));

  // 1 — Constructeur
  const carte = Dashboard.card(racine, 'Nouveau sondage',
    'Écrivez la question, ajoutez vos choix. Le sondage publié ne peut plus être modifié après (limite Discord) : on le clôture et on en relance un autre.');
  carte.innerHTML += `
    <label class="dash-label">Question <span class="rl-compteur" id="pp-qcount"></span></label>
    <input class="dash-input" id="pp-question" maxlength="300" placeholder="On mange quoi samedi soir ?" />
    <label class="dash-label">Choix · 10 maximum, 55 caractères chacun</label>
    <div id="pp-opts" class="pp-opts"></div>
    <div class="rl-grille rl-grille-2">
      <div>
        <label class="dash-label">Durée du vote</label>
        <select class="dash-select" id="pp-duration">${DUREES.map(([v, l]) => `<option value="${v}" ${Number(cfg.duration) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <div>
        <label class="dash-label">Salon du sondage</label>
        <select class="dash-select" id="pp-channel">${optionsSalon(cfg.channel)}</select>
      </div>
    </div>
    <label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="pp-multi" ${cfg.allow_multiselect ? 'checked' : ''} /> Autoriser plusieurs réponses (choix multiples)</label>
    <label class="dash-label">Texte au-dessus du sondage (facultatif · gardé comme défaut)</label>
    <textarea class="dash-input" id="pp-intro" rows="3" maxlength="2000" placeholder="On doit trancher avant jeudi. Répondez honnêtement 🙂">${App.escapeHtml(cfg.intro || '')}</textarea>
    <label class="dash-label">Aperçu du message, tel qu\u2019il sera publié</label>
    <div id="pp-preview" class="rl-preview"></div>
    <div class="rl-actions">
      <button class="dash-btn dash-btn-primary" id="pp-send">Publier le sondage sur Discord</button>
    </div>
    <div class="rl-note" id="pp-etat">Le bot doit avoir la permission Discord « Créer des sondages » dans le salon choisi.</div>`;

  let choix = ['Oui, avec plaisir', 'Non, pas cette fois'];
  const blocOpts = carte.querySelector('#pp-opts');
  const question = carte.querySelector('#pp-question');
  const intro = carte.querySelector('#pp-intro');
  const apercu = carte.querySelector('#pp-preview');
  const compteurQ = carte.querySelector('#pp-qcount');

  const dessinerOpts = () => {
    blocOpts.innerHTML = choix.map((valeur, index) => `
      <div class="pp-opt">
        <span class="pp-num">${index + 1}</span>
        <input class="dash-input" data-idx="${index}" maxlength="55" value="${App.escapeHtml(valeur)}" placeholder="Choix ${index + 1}" />
        ${choix.length > 2 ? `<button type="button" class="pp-del" data-del="${index}" title="Retirer ce choix">✕</button>` : ''}
      </div>`).join('')
      + (choix.length < 10 ? '<button type="button" class="dash-btn dash-btn-sm" id="pp-add">Ajouter un choix</button>'
        : '<div class="rl-aide">Limite Discord atteinte : 10 choix.</div>');
    blocOpts.querySelectorAll('input[data-idx]').forEach((input) => {
      input.oninput = () => { choix[Number(input.dataset.idx)] = input.value; maj(); };
    });
    blocOpts.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = () => { choix.splice(Number(b.dataset.del), 1); dessinerOpts(); maj(); };
    });
    const add = blocOpts.querySelector('#pp-add');
    if (add) add.onclick = () => { if (choix.length < 10) { choix.push(''); dessinerOpts(); maj(); } };
  };
  const maj = () => {
    compteurQ.textContent = `${question.value.length}/300`;
    compteurQ.classList.toggle('is-plein', question.value.length > 280);
    apercu.innerHTML = Dashboard.discordPollHtml({
      question: question.value || 'Votre question',
      options: choix.filter((o) => String(o).trim()),
      duration: Number(carte.querySelector('#pp-duration').value) || 24,
      allowMultiselect: carte.querySelector('#pp-multi').checked,
      intro: intro.value,
    });
  };
  carte.querySelector('#pp-duration').onchange = maj;
  carte.querySelector('#pp-multi').onchange = maj;
  question.oninput = maj;
  intro.oninput = maj;
  dessinerOpts();
  maj();

  const etat = (texte) => { carte.querySelector('#pp-etat').textContent = texte; };
  carte.querySelector('#pp-send').onclick = async () => {
    const corps = {
      question: question.value.trim(),
      options: choix.map((o) => String(o).trim()).filter(Boolean),
      duration: Number(carte.querySelector('#pp-duration').value) || 24,
      allow_multiselect: carte.querySelector('#pp-multi').checked,
      channel: carte.querySelector('#pp-channel').value || cfg.channel,
      intro: intro.value,
    };
    if (!corps.channel) { App.toast('Choisissez le salon du sondage.', 'error'); return; }
    const bouton = carte.querySelector('#pp-send');
    bouton.disabled = true;
    try {
      const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/polls/send`, { method: 'POST', body: corps });
      App.toast('Sondage publié sur Discord.');
      etat('Sondage publié (message ' + (r.message_id || '—') + ').');
      Dashboard.hideSaveBar();
      Dashboard.refresh();
    } catch (e) {
      App.toast(e.message, 'error');
      etat('Publication refusée : ' + e.message);
    } finally {
      bouton.disabled = false;
    }
  };

  // 2 — Historique et résultats
  const carte2 = Dashboard.card(racine, 'Sondages publiés',
    'Les compteurs viennent de Discord à la demande : ni cache, ni approximation. La clôture est immédiate et définitive.');
  const lignes = liste.length ? liste.map((row) => {
    const votes = Array.isArray(row.counts) ? row.counts.reduce((a, b) => a + (Number(b) || 0), 0) : 0;
    const fin = Number(row.ends_at) || 0;
    const clos = !!row.closed || (fin > 0 && fin <= Date.now());
    const quand = fin ? (clos ? 'clos' : `fin dans ${Math.max(1, Math.round((fin - Date.now()) / 3600000))} h`) : '—';
    return `<div class="pp-row" data-msg="${App.escapeHtml(String(row.message_id || ''))}">
      <div class="pp-row-tete">
        <span class="pp-letat ${clos ? 'is-clos' : 'is-ouvert'}">${clos ? 'Clos' : 'Ouvert'}</span>
        <span class="pp-question">${App.escapeHtml(String(row.question || '').slice(0, 120))}</span>
        <span class="pp-meta">#${App.escapeHtml(String(row.channel_name || '—'))} · ${App.pluriel(votes, 'vote', 'votes')} · ${quand}</span>
      </div>
      <div class="pp-row-barre">
        <button type="button" class="dash-btn dash-btn-sm" data-act="read">Actualiser les résultats</button>
        ${clos ? '' : '<button type="button" class="dash-btn dash-btn-sm" data-act="close">Clôturer maintenant</button>'}
        <button type="button" class="dash-btn dash-btn-sm" data-act="forget">Oublier d’ici</button>
      </div>
      <div class="pp-row-resultat" hidden></div>
    </div>`;
  }).join('') : '<div class="rl-vide">Aucun sondage publié depuis ce module pour le moment.</div>';
  carte2.innerHTML += `<div class="pp-liste">${lignes}</div>`;

  carte2.querySelectorAll('.pp-row').forEach((ligneEl) => {
    const messageId = ligneEl.dataset.msg;
    const zone = ligneEl.querySelector('.pp-row-resultat');
    const lire = async () => {
      zone.hidden = false;
      zone.innerHTML = '<div class="rl-vide">Lecture du sondage sur Discord…</div>';
      try {
        const r = await App.api(`/bots/${bot.id}/guilds/${guildId}/polls/results`, { method: 'POST', body: { message_id: messageId } });
        const res = r.results || {};
        zone.innerHTML = Dashboard.discordPollHtml({
          question: res.question, options: res.options, duration: 0,
          allowMultiselect: res.allow_multiselect, counts: res.counts, total: res.total, closed: true,
        }) + `<div class="pp-lien"><a href="${App.escapeHtml(res.link || '#')}" target="_blank" rel="noopener noreferrer">Ouvrir le message sur Discord</a>${res.finalized ? ' · décompte définitif' : ' · décompte provisoire'}</div>`
          + `<div class="pp-row-barre"><button type="button" class="dash-btn dash-btn-sm" data-act="voters">Voir qui a voté</button></div>`
          + '<div class="pp-votants" hidden></div>';
        const boutonVotants = zone.querySelector('[data-act="voters"]');
        const zoneVotants = zone.querySelector('.pp-votants');
        boutonVotants.onclick = async () => {
          zoneVotants.hidden = false;
          zoneVotants.innerHTML = '<div class="rl-vide">Lecture de la liste des votants…</div>';
          const regroupes = [];
          for (let index = 1; index <= (res.options || []).length && index <= 10; index += 1) {
            try {
              const v = await App.api(`/bots/${bot.id}/guilds/${guildId}/polls/voters`, { method: 'POST', body: { message_id: messageId, answer_id: index, limit: 100 } });
              regroupes.push({ choix: res.options[index - 1], votants: v.voters || [] });
            } catch { regroupes.push({ choix: res.options[index - 1], votants: [], erreur: true }); }
          }
          zoneVotants.innerHTML = regroupes.map((groupe) => `<div class="pp-votants-ligne">
            <b>${App.escapeHtml(String(groupe.choix || '').slice(0, 55))}</b> —
            ${groupe.erreur ? '<span class="rl-vide">liste indisponible</span>'
    : (groupe.votants.length ? groupe.votants.map((u) => `<span class="rl-chip">${App.escapeHtml(u.tag)}</span>`).join('') : '<span class="rl-vide">aucun vote</span>')}
          </div>`).join('');
        };
      } catch (e) { zone.innerHTML = `<div class="rl-vide">${App.escapeHtml(e.message)}</div>`; }
    };
    ligneEl.querySelectorAll('[data-act]').forEach((b) => {
      b.onclick = async () => {
        const act = b.dataset.act;
        if (act === 'read') { await lire(); return; }
        if (act === 'close') {
          if (!(await App.confirm('Le vote sera arrêté immédiatement et le bilan envoyé dans votre salon de résultats. Sur Discord, cette opération est définitive.'))) return;
          try {
            await App.api(`/bots/${bot.id}/guilds/${guildId}/polls/end`, { method: 'POST', body: { message_id: messageId } });
            App.toast('Sondage clôturé.');
            await lire();
            Dashboard.hideSaveBar();
          } catch (e) { App.toast(e.message, 'error'); }
          return;
        }
        if (act === 'forget') {
          if (!(await App.confirm('Cela retire seulement le sondage de l\u2019historique du tableau de bord. Le message Discord n\u2019est pas touché.'))) return;
          try {
            await App.api(`/bots/${bot.id}/guilds/${guildId}/polls/forget`, { method: 'POST', body: { message_id: messageId } });
            ligneEl.remove();
            App.toast('Sondage retiré de l\u2019historique.');
          } catch (e) { App.toast(e.message, 'error'); }
        }
      };
    });
  });

  // 3 — Réglages par défaut
  const carte3 = Dashboard.card(racine, 'Réglages par défaut',
    'Ce que le module applique quand vous ne changez rien : salon, durée, réponses multiples, et où envoyer le bilan.');
  carte3.innerHTML += `
    <label style="display:flex;gap:8px;align-items:center;margin:6px 0 12px"><input type="checkbox" id="pp-enabled" ${cfg.enabled ? 'checked' : ''} /> Activer le module sur ce serveur</label>
    <div class="rl-grille rl-grille-2">
      <div>
        <label class="dash-label">Salon par défaut</label>
        <select class="dash-select" id="pp-def-channel">${optionsSalon(cfg.channel)}</select>
      </div>
      <div>
        <label class="dash-label">Durée par défaut</label>
        <select class="dash-select" id="pp-def-duration">${DUREES.map(([v, l]) => `<option value="${v}" ${Number(cfg.duration) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <div>
        <label class="dash-label">Salon du bilan (facultatif)</label>
        <select class="dash-select" id="pp-results">${optionsSalon(cfg.results_channel)}</select>
      </div>
    </div>
    <label style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="pp-report" ${cfg.auto_report ? 'checked' : ''} /> Envoyer le bilan automatiquement à la fin du vote</label>
    <label style="display:flex;gap:8px;align-items:center;margin:0 0 10px"><input type="checkbox" id="pp-def-multi" ${cfg.allow_multiselect ? 'checked' : ''} /> Réponses multiples par défaut</label>
    <div class="rl-aide">Un sondage Discord a toujours une fin : l\u2019API ne connaît pas le sondage illimité. Maximum 32 jours.</div>
    <div class="rl-actions"><button class="dash-save-action dash-btn dash-btn-primary" id="pp-save">Enregistrer</button></div>`;
  carte3.querySelector('#pp-save').onclick = async (e) => {
    const bouton = e.currentTarget;
    try {
      await App.api(`/bots/${bot.id}/guilds/${guildId}/polls`, {
        method: 'PUT',
        body: {
          enabled: carte3.querySelector('#pp-enabled').checked,
          channel: carte3.querySelector('#pp-def-channel').value,
          duration: Number(carte3.querySelector('#pp-def-duration').value) || 24,
          allow_multiselect: carte3.querySelector('#pp-def-multi').checked,
          results_channel: carte3.querySelector('#pp-results').value,
          auto_report: carte3.querySelector('#pp-report').checked,
          intro: intro.value,
        },
      });
      App.retourEnregistrement(bouton);
      App.toast('Réglages des sondages enregistrés.');
    } catch (e) { App.toast(e.message, 'error'); }
  };
};
