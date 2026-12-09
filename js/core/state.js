/**
 * GOTHAM VJ — état de l'application (schéma v5 : autopilote 4 piliers, 9 FX pads, scaleY texte).
 *
 * Le contrôleur est la seule source de vérité : toute action produit un patch
 * ou un snapshot appliqué localement, puis diffusé sur le bus (`js/core/sync.js`).
 *
 * Compatibilité ascendante : `sanitize()` migre silencieusement tout état
 * `localStorage` ou Set v1/v2/v3/v4 (y compris anciennes couches `titre`).
 *
 * Ce fichier ne dépend de rien et doit être chargé en premier.
 */
(function (GVJ) {
  'use strict';

  /** Palette officielle GOTHAM (GTHM BOOK). */
  const PALETTE = Object.freeze({
    pink: '#FF1AAC',
    black: '#141414',
    white: '#FFFFFF',
    red: '#D92626',
  });

  const STORAGE_KEY = 'gotham-vj-state';
  const SETS_KEY = 'gotham-vj-sets';
  const PREVIEW_KEY = 'gotham-vj-preview';
  const SCHEMA = 5;
  const MAX_LAYERS = 6;
  const MAX_FILTERS = 3;
  const TEXT_PRESETS = ['GOTHAM', 'GOTHAM SOUND SYSTEM', 'FREE', 'RESIDENCY'];
  const POSITIONS = ['center', 'tl', 'tr', 'bl', 'br'];
  const SCENE_FALLBACK = 'particles';

  /** Modes de fusion canvas, nommés comme dans Photoshop. */
  const BLENDS = [
    { id: 'source-over', label: 'Normal' },
    { id: 'multiply', label: 'Produit' },
    { id: 'screen', label: 'Superposition' },
    { id: 'overlay', label: 'Incrustation' },
    { id: 'darken', label: 'Obscurcir' },
    { id: 'lighten', label: 'Éclaircir' },
    { id: 'color-dodge', label: 'Densité couleur +' },
    { id: 'color-burn', label: 'Densité couleur -' },
    { id: 'hard-light', label: 'Lumière crue' },
    { id: 'soft-light', label: 'Lumière tamisée' },
    { id: 'difference', label: 'Différence' },
    { id: 'exclusion', label: 'Exclusion' },
    { id: 'hue', label: 'Teinte' },
    { id: 'saturation', label: 'Saturation' },
    { id: 'color', label: 'Couleur' },
    { id: 'luminosity', label: 'Luminosité' },
  ];
  const BLEND_IDS = BLENDS.map((blend) => blend.id);

  /** Réactions au beat, par couche. */
  const BEATS = ['none', 'pulse', 'drift', 'glitch', 'strobe'];
  const BEAT_LABELS = {
    none: 'Aucune',
    pulse: 'Pulse',
    drift: 'Dérive',
    glitch: 'Glitch',
    strobe: 'Strobe',
  };

  /** Styles de texte live. */
  const STYLES = ['plein', 'contour', 'inverse', 'mixte'];
  const STYLE_LABELS = {
    plein: 'Plein',
    contour: 'Contour',
    inverse: 'Inversé',
    mixte: 'Mixte',
  };

  /** Couleur de rendu par calque (assets & textes). */
  const COLORS = ['auto', 'pink', 'white', 'black'];
  const COLOR_LABELS = {
    auto: 'Auto',
    pink: 'Rose',
    white: 'Blanc',
    black: 'Noir',
  };

  /** Taille de grille du fond ASCII. */
  const ASCII_SIZES = ['gros', 'moyen', 'fin'];
  const ASCII_SIZE_LABELS = {
    gros: 'Gros',
    moyen: 'Moyen',
    fin: 'Fin',
  };

  /** Vitesses de transition entre fonds. */
  const TRANSITIONS = [
    { ms: 0, label: 'Cut (0 ms)' },
    { ms: 250, label: 'Rapide (250 ms)' },
    { ms: 600, label: 'Doux (600 ms)' },
  ];

  /** Types de calques (Logos et Symboles fusionnés en `symbole`, sans Titres PNG). */
  const KINDS = ['symbole', 'cyber', 'graff', 'texte', 'filtre'];
  const ASSET_KINDS = ['symbole', 'cyber', 'graff'];
  const KIND_LABELS = {
    symbole: 'Symbole',
    cyber: 'Cyber',
    graff: 'Graff',
    texte: 'Texte',
    filtre: 'Filtre',
  };

  /** Filtres générés en code. */
  const FILTERS = [
    'scanlines',
    'halation',
    'bloom',
    'vhs',
    'encloue',
    'grain',
    'lignes',
    'bandes',
    'aberration',
    'noir',
    'teinte-rose',
    'teinte-noir',
    'teinte-blanc',
  ];
  const FILTER_LABELS = {
    scanlines: 'Scanlines',
    halation: 'Halation',
    bloom: 'Bloom',
    vhs: 'VHS',
    encloue: 'Encloué',
    grain: 'Grain fort',
    lignes: 'Lignes verticales',
    bandes: 'Bandes qui défilent',
    aberration: 'Aberration',
    noir: 'Noir & blanc',
    'teinte-rose': 'Rose uni',
    'teinte-noir': 'Noir uni',
    'teinte-blanc': 'Blanc uni',
  };

  /** Dispositions d'un asset : combien de fois, et où. */
  const LAYOUTS = ['un', 'coins', 'six', 'huit', 'neuf'];
  const LAYOUT_LABELS = {
    un: 'Un · centre',
    coins: 'Quatre · coins',
    six: 'Six · 3×2',
    huit: 'Huit · 4×2',
    neuf: 'Neuf · 3×3',
  };

  /** Animations d'un calque. */
  const ANIMS = ['fixe', 'pulse', 'flash', 'derive', 'glitch', 'defile', 'tourne'];
  const ANIM_LABELS = {
    fixe: 'Fixe',
    pulse: 'Pulse',
    flash: 'Flash',
    derive: 'Dérive',
    glitch: 'Glitch',
    defile: 'Défilé',
    tourne: 'Rotation',
  };

  /** Rack 9 FX Pads (Numpad 1..9 + automatisation autopilote). */
  const FX_PADS = [
    { id: 'flash', num: 1, label: 'FLASH ROSE', autoDefault: true, strobeSafe: true, burstMs: 110 },
    { id: 'invert', num: 2, label: 'INVERT', autoDefault: true, strobeSafe: false, burstMs: 260 },
    { id: 'strobe', num: 3, label: 'STROBE', autoDefault: false, strobeSafe: true, burstMs: 360 },
    { id: 'flashWhite', num: 4, label: 'FLASH BLANC', autoDefault: true, strobeSafe: true, burstMs: 90 },
    { id: 'glitchCut', num: 5, label: 'GLITCH CUT', autoDefault: true, strobeSafe: false, burstMs: 280 },
    { id: 'zoomSlam', num: 6, label: 'ZOOM SLAM', autoDefault: true, strobeSafe: false, burstMs: 260 },
    { id: 'miroir', num: 7, label: 'MIROIR', autoDefault: true, strobeSafe: false, burstMs: 360 },
    { id: 'duotone', num: 8, label: 'DUOTONE', autoDefault: true, strobeSafe: false, burstMs: 340 },
    { id: 'blackCut', num: 9, label: 'BLACK CUT', autoDefault: false, strobeSafe: false, burstMs: 180 },
  ];
  const FX_PAD_IDS = FX_PADS.map((p) => p.id);

  /** Modes d'automatisation FX. */
  const FX_MODES = ['beats', 'drops', 'hybride'];
  const FX_MODE_LABELS = {
    beats: 'Beats',
    drops: 'Drops',
    hybride: 'Hybride',
  };

  /** Intervalles d'autopilote, en beats. */
  const AUTOPILOT_BEATS = [4, 8, 16, 32, 64];
  const ASSET_AUTO_BEATS = [2, 4, 8, 16, 32];
  const FX_AUTO_BEATS = [4, 8, 16, 32];
  const ASSET_POOLS = ['same', 'mixed'];
  const ASSET_POOL_LABELS = {
    same: 'Même catégorie',
    mixed: 'Pool mixte (Symboles + Cyber + Graff)',
  };

  /** 3 profils de tempérament autopilote en 1 clic. */
  const AUTOPILOT_PROFILES = {
    calme: {
      label: 'Calme',
      everyBeats: 32,
      assetsEveryBeats: 16,
      filtresEveryBeats: 32,
      fxEveryBeats: 16,
      fxMode: 'drops',
      reactDrops: false,
    },
    club: {
      label: 'Club',
      everyBeats: 16,
      assetsEveryBeats: 8,
      filtresEveryBeats: 16,
      fxEveryBeats: 8,
      fxMode: 'hybride',
      reactDrops: true,
    },
    energie: {
      label: 'Énergie',
      everyBeats: 8,
      assetsEveryBeats: 4,
      filtresEveryBeats: 8,
      fxEveryBeats: 4,
      fxMode: 'hybride',
      reactDrops: true,
    },
  };

  const DEFAULT_SCALE = {
    symbole: 0.45,
    cyber: 0.44,
    graff: 0.48,
    texte: 1,
    filtre: 1,
  };
  const DEFAULT_POS = {
    symbole: 'center',
    cyber: 'center',
    graff: 'center',
    texte: 'bottom',
    filtre: 'center',
  };

  function emptyHold() {
    const obj = {};
    for (let i = 0; i < FX_PAD_IDS.length; i += 1) obj[FX_PAD_IDS[i]] = false;
    return obj;
  }

  function defaultFxPool() {
    const pool = {};
    for (let i = 0; i < FX_PADS.length; i += 1) pool[FX_PADS[i].id] = FX_PADS[i].autoDefault;
    return pool;
  }

  let layerSeq = 0;

  /**
   * @param {string} kind
   * @param {Partial<any>} [overrides]
   */
  function makeLayer(kind, overrides) {
    layerSeq += 1;
    const safeKind = KINDS.indexOf(kind) === -1 ? 'texte' : kind;
    const base = {
      id: 'l' + Date.now().toString(36) + '-' + layerSeq,
      kind: safeKind,
      asset: null,
      visible: true,
      pos: DEFAULT_POS[safeKind] || 'center',
      posX: 0,
      posY: 0,
      scale: DEFAULT_SCALE[safeKind] || 0.45,
      scaleY: 1.15,
      rotation: 0,
      opacity: 1,
      blend: 'source-over',
      beat: 'none',
      layout: 'un',
      anim: 'fixe',
      color: 'auto',
      content: '',
      style: 'plein',
      filter: null,
      dim: true,
      dj: false,
      autoSwitch: false,
      autoBeats: 8,
      autoPool: 'same',
      autoVary: false,
    };
    if (overrides) Object.assign(base, overrides);
    return base;
  }

  function defaultState() {
    return {
      v: 1,
      schema: SCHEMA,
      scene: { id: 'particles', prev: null, transitionMs: 250, instant: false },
      asciiSize: 'moyen',
      layers: [
        makeLayer('symbole', { asset: 'sym-no-text', pos: 'center', scale: 0.45, opacity: 1 }),
        makeLayer('cyber', { asset: null, pos: 'center', scale: 0.44, opacity: 0.9 }),
        makeLayer('texte', { pos: 'bottom', scale: 1, scaleY: 1.15, opacity: 1 }),
      ],
      dj: { name: '', visible: false },
      audio: {
        mode: 'file',
        playing: false,
        loop: true,
        agc: false,
        micDeviceId: null,
        bpmMode: 'auto',
        manualBpm: 125,
      },
      reactivity: 70,
      master: {
        blackout: false,
        freeze: false,
        punch: false,
        bypassFx: false,
        hold: emptyHold(),
        autoFx: { key: null, seq: 0, durationMs: 0 },
        autopilot: {
          on: false,
          profile: 'club',
          everyBeats: 16,
          fonds: true,
          includeCamera: false,
          reactDrops: true,
          assets: false,
          assetsEveryBeats: 8,
          assetsPool: 'same',
          assetsVary: true,
          filtres: false,
          filtresEveryBeats: 16,
          fx: true,
          fxMode: 'hybride',
          fxEveryBeats: 8,
          fxPool: defaultFxPool(),
        },
      },
      set: null,
      camera: { deviceId: null, retryToken: 0 },
    };
  }

  /** @param {*} value */
  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  /**
   * Applique un patch en profondeur (les objets fusionnent, le reste remplace).
   * @param {any} target
   * @param {any} patch
   */
  function applyPatch(target, patch) {
    if (!isPlainObject(patch)) return target;
    for (const key of Object.keys(patch)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      const value = patch[key];
      if (typeof value === 'undefined') continue;
      if (isPlainObject(value) && isPlainObject(target[key])) {
        applyPatch(target[key], value);
      } else {
        target[key] = value;
      }
    }
    return target;
  }

  /** @param {*} value @param {number} fallback @param {number} min @param {number} max */
  function numberOr(value, fallback, min, max) {
    const n = typeof value === 'number' && isFinite(value) ? value : fallback;
    return Math.min(max, Math.max(min, n));
  }

  /** @param {*} value */
  function textOrNull(value) {
    return typeof value === 'string' && value !== '' ? value : null;
  }

  /** Migre un ancien ID d'asset `logo-*` vers son équivalent fusionné `sym-*`. */
  function migrateAssetId(id) {
    if (!id) return null;
    if (id.indexOf('logo-') === 0) return 'sym-' + id.slice(5);
    return id;
  }

  /**
   * Contraint une couche lue dans les rails du schéma v5.
   * Migre silencieusement toute ancienne couche `logo` → `symbole` et `titre` → `texte`.
   * @param {*} raw
   * @param {number} index
   */
  function sanitizeLayer(raw, index) {
    if (!isPlainObject(raw)) return makeLayer('symbole', { id: 'l' + index });
    let kind = raw.kind;
    const wasTitre = kind === 'titre';
    if (wasTitre) kind = 'texte';
    if (kind === 'logo') kind = 'symbole';
    if (KINDS.indexOf(kind) === -1) kind = 'symbole';

    const layer = makeLayer(kind, { id: typeof raw.id === 'string' && raw.id ? raw.id : 'l' + index });
    layer.asset = wasTitre ? null : migrateAssetId(textOrNull(raw.asset));
    layer.visible = raw.visible !== false;
    layer.pos = POSITIONS.indexOf(raw.pos) === -1 ? (raw.pos === 'bottom' ? 'bottom' : DEFAULT_POS[kind]) : raw.pos;
    layer.posX = numberOr(raw.posX, 0, -100, 100);
    layer.posY = numberOr(raw.posY, 0, -100, 100);
    layer.scale = numberOr(raw.scale, DEFAULT_SCALE[kind], 0.02, 3);
    layer.scaleY = numberOr(raw.scaleY, 1.15, 0.5, 3.0);
    layer.rotation = numberOr(raw.rotation, 0, -180, 180);
    layer.opacity = numberOr(raw.opacity, 1, 0, 1);
    layer.blend = BLEND_IDS.indexOf(raw.blend) === -1 ? 'source-over' : raw.blend;
    layer.beat = BEATS.indexOf(raw.beat) === -1 ? 'none' : raw.beat;
    layer.layout = LAYOUTS.indexOf(raw.layout) === -1 ? 'un' : raw.layout;
    layer.anim = ANIMS.indexOf(raw.anim) === -1 ? 'fixe' : raw.anim;
    layer.color = COLORS.indexOf(raw.color) === -1 ? 'auto' : raw.color;
    layer.content = typeof raw.content === 'string' ? raw.content.slice(0, 120) : '';
    layer.style = STYLES.indexOf(raw.style) === -1 ? 'plein' : raw.style;
    layer.filter = FILTERS.indexOf(raw.filter) === -1 ? null : raw.filter;
    layer.dim = raw.dim !== false;
    layer.dj = Boolean(raw.dj);
    layer.autoSwitch = Boolean(raw.autoSwitch);
    layer.autoBeats = ASSET_AUTO_BEATS.indexOf(raw.autoBeats) === -1 ? 8 : raw.autoBeats;
    layer.autoPool = ASSET_POOLS.indexOf(raw.autoPool) === -1 ? 'same' : raw.autoPool;
    layer.autoVary = Boolean(raw.autoVary);
    return layer;
  }

  /** Migration silencieuse depuis le schéma v1 (logo / symbol / text). */
  function migrateV1(raw) {
    const layers = [];
    const logo = isPlainObject(raw.logo) ? raw.logo : {};
    const symbol = isPlainObject(raw.symbol) ? raw.symbol : {};
    const text = isPlainObject(raw.text) ? raw.text : {};

    layers.push(
      makeLayer('symbole', {
        asset: migrateAssetId(textOrNull(logo.asset)),
        pos: POSITIONS.indexOf(logo.pos) === -1 ? 'center' : logo.pos,
        scale: numberOr(logo.scale, 0.45, 0.02, 1.5),
        opacity: numberOr(logo.opacity, 1, 0, 1),
        beat: 'none',
      }),
    );
    layers.push(
      makeLayer('symbole', {
        asset: textOrNull(symbol.asset),
        pos: POSITIONS.indexOf(symbol.pos) === -1 ? 'br' : symbol.pos,
        scale: numberOr(symbol.scale, 0.34, 0.02, 1.5),
        opacity: numberOr(symbol.opacity, 0.9, 0, 1),
      }),
    );
    layers.push(
      makeLayer('texte', {
        content: typeof text.content === 'string' ? text.content : '',
        pos: 'bottom',
        scale: numberOr(text.size, 1, 0.3, 3),
        scaleY: 1.15,
        style: 'plein',
      }),
    );
    return layers;
  }

  /**
   * Remet un état lu (localStorage, message réseau, set) dans les rails du
   * schéma v5. Jamais d'exception, migration v1/v2/v3/v4 incluse.
   * @param {*} raw
   */
  function sanitize(raw) {
    const state = defaultState();
    if (!isPlainObject(raw)) return state;

    const hasLayers = Array.isArray(raw.layers);
    state.v = Math.max(1, Math.floor(numberOr(raw.v, 1, 1, 1e9)));

    const scene = isPlainObject(raw.scene) ? raw.scene : {};
    const allowedScenes = ['particles', 'ascii', 'rose', 'noir', 'grunge', 'camera'];
    const rawScene = textOrNull(scene.id) || SCENE_FALLBACK;
    state.scene.id = allowedScenes.indexOf(rawScene) === -1 ? SCENE_FALLBACK : rawScene;
    state.scene.prev = textOrNull(scene.prev);
    state.scene.transitionMs = numberOr(scene.transitionMs, 250, 0, 3000);
    state.scene.instant = Boolean(scene.instant);

    state.asciiSize = ASCII_SIZES.indexOf(raw.asciiSize) === -1 ? 'moyen' : raw.asciiSize;

    const rawLayers = hasLayers ? raw.layers : migrateV1(raw);
    const cleaned = [];
    for (let i = 0; i < rawLayers.length && cleaned.length < MAX_LAYERS; i += 1) {
      const item = rawLayers[i];
      // Ignore les anciens Titres PNG (asset sans texte) pour ne pas laisser de calque vide.
      if (isPlainObject(item) && item.kind === 'titre' && textOrNull(item.asset) && !item.content) {
        continue;
      }
      cleaned.push(sanitizeLayer(item, i));
    }
    state.layers = cleaned.length ? cleaned : defaultState().layers;

    let filterCount = 0;
    for (const layer of state.layers) {
      if (layer.kind !== 'filtre') continue;
      filterCount += 1;
      if (filterCount > MAX_FILTERS) layer.visible = false;
    }

    const dj = isPlainObject(raw.dj) ? raw.dj : {};
    state.dj.name = typeof dj.name === 'string' ? dj.name.slice(0, 80) : '';
    state.dj.visible = Boolean(dj.visible);
    const djLayer = state.layers.find((layer) => layer.dj);
    if (djLayer && !state.dj.name && djLayer.content) {
      state.dj.name = djLayer.content;
      state.dj.visible = djLayer.visible;
    }

    const audio = isPlainObject(raw.audio) ? raw.audio : {};
    state.audio.mode = audio.mode === 'mic' ? 'mic' : 'file';
    state.audio.playing = Boolean(audio.playing);
    state.audio.loop = audio.loop !== false;
    state.audio.agc = typeof audio.agc === 'boolean' ? audio.agc : state.audio.mode === 'mic';
    state.audio.micDeviceId = textOrNull(audio.micDeviceId);
    state.audio.bpmMode = audio.bpmMode === 'tap' ? 'tap' : 'auto';
    state.audio.manualBpm = Math.round(numberOr(audio.manualBpm, 125, 60, 220));

    state.reactivity = Math.round(numberOr(raw.reactivity, 70, 0, 100));

    const master = isPlainObject(raw.master) ? raw.master : {};
    state.master.blackout = Boolean(master.blackout);
    state.master.freeze = Boolean(master.freeze);
    state.master.punch = Boolean(master.punch);
    state.master.bypassFx = Boolean(master.bypassFx);

    const hold = isPlainObject(master.hold) ? master.hold : {};
    for (let i = 0; i < FX_PAD_IDS.length; i += 1) {
      const k = FX_PAD_IDS[i];
      state.master.hold[k] = Boolean(hold[k]);
    }

    const autoFx = isPlainObject(master.autoFx) ? master.autoFx : {};
    state.master.autoFx.key = FX_PAD_IDS.indexOf(autoFx.key) === -1 ? null : autoFx.key;
    state.master.autoFx.seq = Math.floor(numberOr(autoFx.seq, 0, 0, 1e9));
    state.master.autoFx.durationMs = Math.floor(numberOr(autoFx.durationMs, 0, 0, 2000));

    const autopilot = isPlainObject(master.autopilot) ? master.autopilot : {};
    state.master.autopilot.on = Boolean(autopilot.on);
    state.master.autopilot.profile =
      autopilot.profile === 'calme' || autopilot.profile === 'club' || autopilot.profile === 'energie'
        ? autopilot.profile
        : 'club';
    state.master.autopilot.everyBeats =
      AUTOPILOT_BEATS.indexOf(autopilot.everyBeats) === -1 ? 16 : autopilot.everyBeats;
    state.master.autopilot.fonds = autopilot.fonds !== false;
    state.master.autopilot.includeCamera = Boolean(autopilot.includeCamera);
    state.master.autopilot.reactDrops = autopilot.reactDrops !== false;
    state.master.autopilot.assets = Boolean(autopilot.assets);
    state.master.autopilot.assetsEveryBeats =
      ASSET_AUTO_BEATS.indexOf(autopilot.assetsEveryBeats) === -1 ? 8 : autopilot.assetsEveryBeats;
    state.master.autopilot.assetsPool =
      ASSET_POOLS.indexOf(autopilot.assetsPool) === -1 ? 'same' : autopilot.assetsPool;
    state.master.autopilot.assetsVary = autopilot.assetsVary !== false;
    state.master.autopilot.filtres = Boolean(autopilot.filtres);
    state.master.autopilot.filtresEveryBeats =
      AUTOPILOT_BEATS.indexOf(autopilot.filtresEveryBeats) === -1 ? 16 : autopilot.filtresEveryBeats;
    state.master.autopilot.fx = autopilot.fx !== false;
    state.master.autopilot.fxMode =
      FX_MODES.indexOf(autopilot.fxMode) === -1 ? 'hybride' : autopilot.fxMode;
    state.master.autopilot.fxEveryBeats =
      FX_AUTO_BEATS.indexOf(autopilot.fxEveryBeats) === -1 ? 8 : autopilot.fxEveryBeats;

    const rawFxPool = isPlainObject(autopilot.fxPool) ? autopilot.fxPool : {};
    for (let i = 0; i < FX_PADS.length; i += 1) {
      const p = FX_PADS[i];
      state.master.autopilot.fxPool[p.id] =
        typeof rawFxPool[p.id] === 'boolean' ? rawFxPool[p.id] : p.autoDefault;
    }

    const camera = isPlainObject(raw.camera) ? raw.camera : {};
    state.camera.deviceId = textOrNull(camera.deviceId);
    state.camera.retryToken = Math.floor(numberOr(camera.retryToken, 0, 0, 1e9));

    state.set = textOrNull(raw.set);
    state.schema = SCHEMA;
    return state;
  }

  /** Dernier état persisté (la live l'affiche dès son ouverture), ou null. */
  function loadPersisted() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = sanitize(JSON.parse(raw));
      parsed.master.hold = emptyHold();
      parsed.master.autoFx = { key: null, seq: 0, durationMs: 0 };
      return parsed;
    } catch (error) {
      return null;
    }
  }

  /** @param {any} state */
  function saveState(state) {
    try {
      const clone = Object.assign({}, state, {
        master: Object.assign({}, state.master, {
          hold: emptyHold(),
          autoFx: { key: null, seq: 0, durationMs: 0 },
        }),
      });
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clone));
    } catch (error) {
      /* mode privé ou quota */
    }
  }

  function loadSets() {
    try {
      const raw = window.localStorage.getItem(SETS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((set) => set && typeof set.name === 'string') : [];
    } catch (error) {
      return [];
    }
  }

  /** @param {Array<{name:string, at:number, state:any}>} sets */
  function saveSets(sets) {
    try {
      window.localStorage.setItem(SETS_KEY, JSON.stringify(sets.slice(0, 40)));
    } catch (error) {
      /* silencieux */
    }
  }

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  GVJ.PALETTE = PALETTE;
  GVJ.STORAGE_KEY = STORAGE_KEY;
  GVJ.SETS_KEY = SETS_KEY;
  GVJ.PREVIEW_KEY = PREVIEW_KEY;
  GVJ.SCHEMA = SCHEMA;
  GVJ.MAX_LAYERS = MAX_LAYERS;
  GVJ.MAX_FILTERS = MAX_FILTERS;
  GVJ.TEXT_PRESETS = TEXT_PRESETS;
  GVJ.POSITIONS = POSITIONS;
  GVJ.BLENDS = BLENDS;
  GVJ.BLEND_IDS = BLEND_IDS;
  GVJ.BEATS = BEATS;
  GVJ.BEAT_LABELS = BEAT_LABELS;
  GVJ.STYLES = STYLES;
  GVJ.STYLE_LABELS = STYLE_LABELS;
  GVJ.COLORS = COLORS;
  GVJ.COLOR_LABELS = COLOR_LABELS;
  GVJ.ASCII_SIZES = ASCII_SIZES;
  GVJ.ASCII_SIZE_LABELS = ASCII_SIZE_LABELS;
  GVJ.TRANSITIONS = TRANSITIONS;
  GVJ.KINDS = KINDS;
  GVJ.ASSET_KINDS = ASSET_KINDS;
  GVJ.KIND_LABELS = KIND_LABELS;
  GVJ.FILTERS = FILTERS;
  GVJ.FILTER_LABELS = FILTER_LABELS;
  GVJ.LAYOUTS = LAYOUTS;
  GVJ.LAYOUT_LABELS = LAYOUT_LABELS;
  GVJ.ANIMS = ANIMS;
  GVJ.ANIM_LABELS = ANIM_LABELS;
  GVJ.FX_PADS = FX_PADS;
  GVJ.FX_PAD_IDS = FX_PAD_IDS;
  GVJ.FX_MODES = FX_MODES;
  GVJ.FX_MODE_LABELS = FX_MODE_LABELS;
  GVJ.AUTOPILOT_BEATS = AUTOPILOT_BEATS;
  GVJ.ASSET_AUTO_BEATS = ASSET_AUTO_BEATS;
  GVJ.FX_AUTO_BEATS = FX_AUTO_BEATS;
  GVJ.ASSET_POOLS = ASSET_POOLS;
  GVJ.ASSET_POOL_LABELS = ASSET_POOL_LABELS;
  GVJ.AUTOPILOT_PROFILES = AUTOPILOT_PROFILES;
  GVJ.DEFAULT_SCALE = DEFAULT_SCALE;
  GVJ.DEFAULT_POS = DEFAULT_POS;
  GVJ.emptyHold = emptyHold;
  GVJ.defaultFxPool = defaultFxPool;
  GVJ.makeLayer = makeLayer;
  GVJ.defaultState = defaultState;
  GVJ.applyPatch = applyPatch;
  GVJ.sanitize = sanitize;
  GVJ.sanitizeLayer = sanitizeLayer;
  GVJ.loadPersisted = loadPersisted;
  GVJ.saveState = saveState;
  GVJ.loadSets = loadSets;
  GVJ.saveSets = saveSets;
  GVJ.clamp = clamp;
  GVJ.lerp = lerp;
  GVJ.dpr = 1;
})(window.GVJ = window.GVJ || {});
