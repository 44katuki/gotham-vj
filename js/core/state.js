/**
 * GOTHAM VJ — état de l'application (schéma v6 : AUTOPILOT-FIRST, 2 fonds Grunge/Caméra,
 * séparation Symboles vs Cyber & Graff, 100 % MAJUSCULES, zéro Maîtres).
 *
 * Compatibilité ascendante : `sanitize()` migre silencieusement tout état
 * `localStorage` ou Set v1–v5 sans jamais lever d'exception.
 */
(function (GVJ) {
  'use strict';

  /** Palette officielle GOTHAM. */
  const PALETTE = Object.freeze({
    pink: '#FF1AAC',
    black: '#141414',
    white: '#FFFFFF',
    red: '#D92626',
  });

  /** Palette officielle de 8 couleurs en OVERLAY sur le fond GRUNGE noir brut. */
  const GRUNGE_COLORS = [
    { id: 'noir', label: 'NOIR BRUT', hex: '#141414', tint: null },
    { id: 'rose', label: 'ROSE GOTHAM', hex: '#FF1AAC', tint: '#FF1AAC' },
    { id: 'rouge', label: 'ROUGE SANG', hex: '#E6192E', tint: '#E6192E' },
    { id: 'violet', label: 'VIOLET ULTRA', hex: '#7B1AFF', tint: '#7B1AFF' },
    { id: 'bleu', label: 'BLEU ÉLECTRIK', hex: '#0066FF', tint: '#0066FF' },
    { id: 'cyan', label: 'CYAN ACIDE', hex: '#00E5D4', tint: '#00E5D4' },
    { id: 'vert', label: 'VERT ACIDE', hex: '#39FF14', tint: '#39FF14' },
    { id: 'orange', label: 'AMBRE BRUT', hex: '#FF6B00', tint: '#FF6B00' },
  ];
  const GRUNGE_COLOR_IDS = GRUNGE_COLORS.map((c) => c.id);

  const STORAGE_KEY = 'gotham-vj-state';
  const SETS_KEY = 'gotham-vj-sets';
  const PREVIEW_KEY = 'gotham-vj-preview';
  const SCHEMA = 7;
  const MAX_LAYERS = 6;
  const MAX_FILTERS = 3;
  const TEXT_SCALE_Y = 1.8;
  const POSITIONS = ['tl', 'center', 'tr', 'bl', 'bottom', 'br'];
  const SCENE_FALLBACK = 'grunge';
  const ALLOWED_SCENES = ['grunge', 'camera'];

  /** Modes de fusion directs (boutons plats, zéro menu déroulant). */
  const BLENDS = [
    { id: 'source-over', label: 'NORMAL' },
    { id: 'overlay', label: 'OVERLAY' },
    { id: 'difference', label: 'INVERT' },
    { id: 'exclusion', label: 'EXCLUSION' },
    { id: 'multiply', label: 'PRODUIT' },
    { id: 'lighten', label: 'ÉCLAIRCIR' },
    { id: 'screen', label: 'SUPERPOS.' },
    { id: 'mask', label: 'MASQUE' },
  ];
  const BLEND_IDS = BLENDS.map((b) => b.id);
  const EXTRA_VALID_BLENDS = [
    'darken',
    'color-dodge',
    'color-burn',
    'hard-light',
    'soft-light',
    'hue',
    'saturation',
    'color',
    'luminosity',
  ];

  /** Réactions au beat, par calque. */
  const BEATS = ['none', 'pulse', 'drift', 'glitch', 'strobe'];
  const BEAT_LABELS = {
    none: 'OFF',
    pulse: 'PULSE',
    drift: 'DÉRIVE',
    glitch: 'GLITCH',
    strobe: 'STROBE',
  };

  /** Couleur de rendu par calque (symboles, cyber-graff & textes). */
  const COLORS = ['auto', 'pink', 'white', 'black'];
  const COLOR_LABELS = {
    auto: 'AUTO',
    pink: 'ROSE',
    white: 'BLANC',
    black: 'NOIR',
  };

  /** Vitesses de transition entre fonds. */
  const TRANSITIONS = [
    { ms: 0, label: 'CUT (0 MS)' },
    { ms: 250, label: 'RAPIDE (250 MS)' },
    { ms: 600, label: 'DOUX (600 MS)' },
  ];

  /** Types de calques v0.6.0. */
  const KINDS = ['symbole', 'cyber-graff', 'texte', 'filtre'];
  const ASSET_KINDS = ['symbole', 'cyber-graff'];
  const KIND_LABELS = {
    symbole: 'SYMBOLE',
    'cyber-graff': 'CYBER & GRAFF',
    texte: 'TEXTE',
    filtre: 'FILTRE',
  };

  /** Plans de placement pour CYBER & GRAFF. */
  const PLANES = ['back', 'front'];
  const PLANE_LABELS = {
    back: 'DERRIÈRE',
    front: 'DEVANT',
  };

  /** Modes de fusion spécifiques aux overlays grunge (boutons plats). */
  const OVERLAY_BLENDS = [
    { id: 'screen', label: 'ÉCRAN' },
    { id: 'overlay', label: 'OVERLAY' },
    { id: 'lighten', label: 'ÉCLAIRCIR' },
    { id: 'soft-light', label: 'TAMISÉE' },
    { id: 'multiply', label: 'PRODUIT' },
    { id: 'difference', label: 'DIFFÉR.' },
    { id: 'source-over', label: 'NORMAL' },
  ];

  /** Filtres générés en code + overlays grunge (`overlay-tex`). */
  const FILTERS = [
    'overlay-tex',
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
    'overlay-tex': 'OVERLAY GRUNGE',
    scanlines: 'SCANLINES',
    halation: 'HALATION',
    bloom: 'BLOOM',
    vhs: 'VHS',
    encloue: 'ENCLOUÉ',
    grain: 'GRAIN FORT',
    lignes: 'LIGNES VERT.',
    bandes: 'BANDES',
    aberration: 'ABERRATION',
    noir: 'NOIR & BLANC',
    'teinte-rose': 'ROSE UNI',
    'teinte-noir': 'NOIR UNI',
    'teinte-blanc': 'BLANC UNI',
  };

  /** Dispositions en grille (SYMBOLES & TEXTE). */
  const LAYOUTS = ['un', 'coins', 'six', 'huit', 'neuf'];
  const LAYOUT_LABELS = {
    un: '1',
    coins: '4',
    six: '6',
    huit: '8',
    neuf: '9',
  };

  /** Animations : SYMBOLES / TEXTE, CYBER & GRAFF, OVERLAYS GRUNGE. */
  const SYMBOLE_ANIMS = ['fixe', 'pulse', 'flash', 'derive', 'glitch', 'defile', 'tourne'];
  const CG_ANIMS = ['fixe', 'derive', 'zoom', 'pulse', 'glitch', 'tourne'];
  const OVERLAY_ANIMS = ['fixe', 'derive', 'pulse', 'beat-flip', 'glitch'];
  const ANIMS = ['fixe', 'pulse', 'flash', 'derive', 'zoom', 'glitch', 'defile', 'tourne', 'beat-flip'];
  const ANIM_LABELS = {
    fixe: 'FIXE',
    pulse: 'PULSE',
    flash: 'FLASH',
    derive: 'DÉRIVE',
    zoom: 'ZOOM',
    glitch: 'GLITCH',
    defile: 'DÉFILÉ',
    tourne: 'ROTAT.',
    'beat-flip': 'FLIP BEAT',
  };

  /** Rack 9 FX Pads (Numpad 1–9 + automatisation Autopilote). Flashs en OVERLAY. */
  const FX_PADS = [
    { id: 'flash', num: 1, label: 'FLASH ROSE', autoDefault: true, strobeSafe: true, burstMs: 120 },
    { id: 'invert', num: 2, label: 'INVERT', autoDefault: true, strobeSafe: false, burstMs: 260 },
    { id: 'strobe', num: 3, label: 'STROBE', autoDefault: false, strobeSafe: true, burstMs: 360 },
    { id: 'flashWhite', num: 4, label: 'FLASH BLANC', autoDefault: true, strobeSafe: true, burstMs: 110 },
    { id: 'glitchCut', num: 5, label: 'GLITCH CUT', autoDefault: true, strobeSafe: false, burstMs: 280 },
    { id: 'zoomSlam', num: 6, label: 'ZOOM SLAM', autoDefault: true, strobeSafe: false, burstMs: 260 },
    { id: 'miroir', num: 7, label: 'MIROIR', autoDefault: true, strobeSafe: false, burstMs: 360 },
    { id: 'duotone', num: 8, label: 'DUOTONE', autoDefault: true, strobeSafe: false, burstMs: 340 },
    { id: 'blackCut', num: 9, label: 'FLASH NOIR', autoDefault: false, strobeSafe: false, burstMs: 180 },
  ];
  const FX_PAD_IDS = FX_PADS.map((p) => p.id);

  /** Modes et cadences Autopilote. */
  const FX_MODES = ['beats', 'drops', 'hybride'];
  const FX_MODE_LABELS = { beats: 'BEATS', drops: 'DROPS', hybride: 'HYBRIDE' };
  const FONDS_BEATS = [4, 8, 16, 32, 64];
  const SYM_BEATS = [2, 4, 8, 16, 32];
  const ANIM_BEATS = [4, 8, 16, 32];
  const CG_BEATS = [4, 8, 16, 32, 64];
  const OVERLAY_BEATS = [4, 8, 16, 32];
  const FILTRES_BEATS = [4, 8, 16, 32];
  const FX_BEATS = [4, 8, 16, 32];
  const FX_DENSITIES = [25, 50, 75, 100];

  /** 4 presets de démarrage rapide de l'onglet AUTOPILOT (v1.0.0). */
  const AUTOPILOT_PRESETS = {
    calme: {
      label: 'CALME',
      adaptVibe: true,
      modOpacity: 12,
      modScale: 15,
      modMotion: 25,
      dropSens: 40,
      fonds: true,
      fondsEveryBeats: 32,
      dropColorCut: false,
      symboles: true,
      symbolesEveryBeats: 16,
      symSwitch: true,
      symVaryLayout: false,
      symVaryAnim: false,
      symVaryColor: true,
      animAuto: true,
      animEveryBeats: 16,
      animText: false,
      cyberGraff: true,
      cyberGraffEveryBeats: 32,
      cgSwitch: true,
      cgFlipPlane: false,
      cgVaryBlend: false,
      cgContinuousDrift: true,
      overlays: true,
      overlaysEveryBeats: 16,
      filtres: false,
      filtresEveryBeats: 32,
      filtresMax: 1,
      fx: true,
      fxMode: 'drops',
      fxEveryBeats: 16,
      fxDensity: 25,
    },
    club: {
      label: 'CLUB',
      adaptVibe: true,
      modOpacity: 20,
      modScale: 25,
      modMotion: 45,
      dropSens: 65,
      fonds: true,
      fondsEveryBeats: 16,
      dropColorCut: true,
      symboles: true,
      symbolesEveryBeats: 8,
      symSwitch: true,
      symVaryLayout: true,
      symVaryAnim: true,
      symVaryColor: true,
      animAuto: true,
      animEveryBeats: 8,
      animText: false,
      cyberGraff: true,
      cyberGraffEveryBeats: 16,
      cgSwitch: true,
      cgFlipPlane: true,
      cgVaryBlend: true,
      cgContinuousDrift: true,
      overlays: true,
      overlaysEveryBeats: 8,
      filtres: true,
      filtresEveryBeats: 16,
      filtresMax: 1,
      fx: true,
      fxMode: 'hybride',
      fxEveryBeats: 8,
      fxDensity: 75,
    },
    energie: {
      label: 'ÉNERGIE',
      adaptVibe: true,
      modOpacity: 32,
      modScale: 42,
      modMotion: 72,
      dropSens: 82,
      fonds: true,
      fondsEveryBeats: 8,
      dropColorCut: true,
      symboles: true,
      symbolesEveryBeats: 4,
      symSwitch: true,
      symVaryLayout: true,
      symVaryAnim: true,
      symVaryColor: true,
      animAuto: true,
      animEveryBeats: 8,
      animText: true,
      cyberGraff: true,
      cyberGraffEveryBeats: 8,
      cgSwitch: true,
      cgFlipPlane: true,
      cgVaryBlend: true,
      cgContinuousDrift: true,
      overlays: true,
      overlaysEveryBeats: 8,
      filtres: true,
      filtresEveryBeats: 8,
      filtresMax: 2,
      fx: true,
      fxMode: 'hybride',
      fxEveryBeats: 4,
      fxDensity: 75,
    },
    chaos: {
      label: 'CHAOS',
      adaptVibe: true,
      modOpacity: 45,
      modScale: 58,
      modMotion: 95,
      dropSens: 95,
      fonds: true,
      fondsEveryBeats: 4,
      dropColorCut: true,
      symboles: true,
      symbolesEveryBeats: 2,
      symSwitch: true,
      symVaryLayout: true,
      symVaryAnim: true,
      symVaryColor: true,
      animAuto: true,
      animEveryBeats: 4,
      animText: true,
      cyberGraff: true,
      cyberGraffEveryBeats: 4,
      cgSwitch: true,
      cgFlipPlane: true,
      cgVaryBlend: true,
      cgContinuousDrift: true,
      overlays: true,
      overlaysEveryBeats: 4,
      filtres: true,
      filtresEveryBeats: 4,
      filtresMax: 2,
      fx: true,
      fxMode: 'hybride',
      fxEveryBeats: 4,
      fxDensity: 100,
    },
  };

  const DEFAULT_SCALE = {
    symbole: 0.45,
    'cyber-graff': 1.45,
    texte: 1,
    filtre: 1,
  };
  const DEFAULT_POS = {
    symbole: 'center',
    'cyber-graff': 'center',
    texte: 'center',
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

  function defaultColorPool() {
    const pool = {};
    for (let i = 0; i < GRUNGE_COLORS.length; i += 1) pool[GRUNGE_COLORS[i].id] = true;
    return pool;
  }

  function grungeColorById(id) {
    return GRUNGE_COLORS.find((c) => c.id === id) || GRUNGE_COLORS[1];
  }

  let layerSeq = 0;

  /**
   * @param {string} kind
   * @param {Partial<any>} [overrides]
   */
  function makeLayer(kind, overrides) {
    layerSeq += 1;
    const safeKind = KINDS.indexOf(kind) === -1 ? 'symbole' : kind;
    const base = {
      id: 'l' + Date.now().toString(36) + '-' + layerSeq,
      kind: safeKind,
      asset: null,
      visible: true,
      pos: DEFAULT_POS[safeKind] || 'center',
      posX: 0,
      posY: 0,
      scale: DEFAULT_SCALE[safeKind] || 0.45,
      rotation: 0,
      opacity: 1,
      blend: safeKind === 'cyber-graff' ? 'overlay' : 'source-over',
      beat: 'none',
      layout: 'un',
      anim: safeKind === 'cyber-graff' ? 'derive' : 'fixe',
      plane: safeKind === 'cyber-graff' ? 'back' : 'front',
      color: 'auto',
      content: '',
      style: 'plein',
      filter: null,
      dj: false,
    };
    if (overrides) Object.assign(base, overrides);
    if (base.kind === 'cyber-graff') {
      base.layout = 'un';
      base.posX = 0;
      base.posY = 0;
      if (base.scale < 1.1) base.scale = 1.45;
    } else if (base.kind === 'symbole') {
      base.posX = 0;
      base.posY = 0;
    } else if (base.kind === 'texte') {
      base.pos = 'center';
      base.posX = 0;
      base.posY = 0;
      base.style = 'plein';
    }
    return base;
  }

  function defaultState() {
    const club = AUTOPILOT_PRESETS.club;
    return {
      v: 1,
      schema: SCHEMA,
      scene: {
        id: 'grunge',
        prev: null,
        transitionMs: 250,
        instant: false,
        color: 'rose',
        colorOpacity: 0.85,
      },
      layers: [
        makeLayer('cyber-graff', { asset: 'cyber-01', plane: 'back', scale: 1.45, opacity: 0.7, blend: 'overlay', anim: 'derive' }),
        makeLayer('symbole', { asset: 'sym-no-text', pos: 'center', scale: 0.48, opacity: 1, anim: 'pulse' }),
        makeLayer('texte', { pos: 'center', scale: 1, opacity: 1, content: '' }),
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
      reactivity: 75,
      master: {
        hold: emptyHold(),
        autoFx: { key: null, seq: 0, durationMs: 0 },
        autopilot: Object.assign(
          {
            on: false,
            preset: 'club',
            silentClock: true,
            includeCamera: false,
            colorPool: defaultColorPool(),
            fxPool: defaultFxPool(),
          },
          club,
        ),
      },
      set: null,
      camera: { deviceId: null, deviceLabel: '', retryToken: 0 },
    };
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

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

  function numberOr(value, fallback, min, max) {
    const n = typeof value === 'number' && isFinite(value) ? value : fallback;
    return Math.min(max, Math.max(min, n));
  }

  function textOrNull(value) {
    return typeof value === 'string' && value !== '' ? value : null;
  }

  function migrateAssetId(id) {
    if (!id) return null;
    if (id.indexOf('logo-') === 0) return 'sym-' + id.slice(5);
    return id;
  }

  /**
   * Contraint un calque dans les rails du schéma v6.
   * Migre silencieusement `logo` → `symbole`, `cyber`/`graff` → `cyber-graff`, `titre` → `texte`.
   */
  function sanitizeLayer(raw, index) {
    if (!isPlainObject(raw)) return makeLayer('symbole', { id: 'l' + index });
    let kind = raw.kind;
    const wasTitre = kind === 'titre';
    if (wasTitre) kind = 'texte';
    else if (kind === 'logo') kind = 'symbole';
    else if (kind === 'cyber' || kind === 'graff') kind = 'cyber-graff';
    if (KINDS.indexOf(kind) === -1) kind = 'symbole';

    const layer = makeLayer(kind, { id: typeof raw.id === 'string' && raw.id ? raw.id : 'l' + index });
    layer.asset = wasTitre ? null : migrateAssetId(textOrNull(raw.asset));
    layer.visible = raw.visible !== false;
    layer.pos = kind === 'texte' ? 'center' : POSITIONS.indexOf(raw.pos) === -1 ? DEFAULT_POS[kind] : raw.pos;
    layer.posX = 0;
    layer.posY = 0;
    if (kind === 'cyber-graff') {
      layer.scale = numberOr(raw.scale, 1.45, 1.1, 3.0);
      layer.layout = 'un';
      layer.plane = raw.plane === 'front' ? 'front' : 'back';
      layer.anim = CG_ANIMS.indexOf(raw.anim) === -1 ? 'derive' : raw.anim;
    } else if (kind === 'texte') {
      layer.scale = numberOr(raw.scale, 1.0, 0.2, 2.5);
      layer.layout = LAYOUTS.indexOf(raw.layout) !== -1 ? raw.layout : 'un';
      layer.plane = 'front';
      layer.anim = SYMBOLE_ANIMS.indexOf(raw.anim) === -1 ? 'fixe' : raw.anim;
    } else if (kind === 'filtre') {
      layer.scale = 1;
      layer.layout = 'un';
      layer.plane = 'front';
      layer.anim = OVERLAY_ANIMS.indexOf(raw.anim) === -1 ? 'beat-flip' : raw.anim;
    } else {
      layer.scale = numberOr(raw.scale, DEFAULT_SCALE[kind], 0.05, 3.0);
      layer.layout = LAYOUTS.indexOf(raw.layout) !== -1 ? raw.layout : 'un';
      layer.plane = 'front';
      layer.anim = SYMBOLE_ANIMS.indexOf(raw.anim) === -1 ? 'fixe' : raw.anim;
    }
    layer.rotation = numberOr(raw.rotation, 0, -180, 180);
    layer.opacity = numberOr(raw.opacity, 1, 0, 1);
    const validBlend = BLEND_IDS.indexOf(raw.blend) !== -1 || EXTRA_VALID_BLENDS.indexOf(raw.blend) !== -1;
    layer.blend = validBlend ? raw.blend : kind === 'cyber-graff' ? 'overlay' : 'source-over';
    layer.beat = BEATS.indexOf(raw.beat) === -1 ? 'none' : raw.beat;
    layer.color = COLORS.indexOf(raw.color) === -1 ? 'auto' : raw.color;
    layer.content = typeof raw.content === 'string' ? raw.content.slice(0, 120) : '';
    layer.style = 'plein';
    layer.filter = FILTERS.indexOf(raw.filter) === -1 ? null : raw.filter;
    layer.dj = Boolean(raw.dj);
    return layer;
  }

  function migrateV1(raw) {
    const layers = [];
    const logo = isPlainObject(raw.logo) ? raw.logo : {};
    const symbol = isPlainObject(raw.symbol) ? raw.symbol : {};
    const text = isPlainObject(raw.text) ? raw.text : {};
    layers.push(
      makeLayer('symbole', {
        asset: migrateAssetId(textOrNull(logo.asset)) || migrateAssetId(textOrNull(symbol.asset)),
        pos: POSITIONS.indexOf(logo.pos) === -1 ? 'center' : logo.pos,
        scale: numberOr(logo.scale, 0.45, 0.05, 2),
        opacity: numberOr(logo.opacity, 1, 0, 1),
      }),
    );
    layers.push(
      makeLayer('texte', {
        content: typeof text.content === 'string' ? text.content : '',
        pos: 'bottom',
        scale: numberOr(text.size, 1, 0.3, 3),
      }),
    );
    return layers;
  }

  function sanitize(raw) {
    const state = defaultState();
    if (!isPlainObject(raw)) return state;

    const hasLayers = Array.isArray(raw.layers);
    state.v = Math.max(1, Math.floor(numberOr(raw.v, 1, 1, 1e9)));

    const scene = isPlainObject(raw.scene) ? raw.scene : {};
    const rawScene = textOrNull(scene.id) || SCENE_FALLBACK;
    state.scene.id = ALLOWED_SCENES.indexOf(rawScene) === -1 ? SCENE_FALLBACK : rawScene;
    state.scene.prev = textOrNull(scene.prev);
    state.scene.transitionMs = numberOr(scene.transitionMs, 250, 0, 3000);
    state.scene.instant = Boolean(scene.instant);
    state.scene.color = GRUNGE_COLOR_IDS.indexOf(scene.color) === -1 ? 'rose' : scene.color;
    state.scene.colorOpacity = numberOr(scene.colorOpacity, 0.85, 0, 1);

    const rawLayers = hasLayers ? raw.layers : migrateV1(raw);
    const cleaned = [];
    for (let i = 0; i < rawLayers.length && cleaned.length < MAX_LAYERS; i += 1) {
      const item = rawLayers[i];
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

    state.reactivity = Math.round(numberOr(raw.reactivity, 75, 0, 100));

    const master = isPlainObject(raw.master) ? raw.master : {};
    const hold = isPlainObject(master.hold) ? master.hold : {};
    for (let i = 0; i < FX_PAD_IDS.length; i += 1) {
      const k = FX_PAD_IDS[i];
      state.master.hold[k] = Boolean(hold[k]);
    }

    const autoFx = isPlainObject(master.autoFx) ? master.autoFx : {};
    state.master.autoFx.key = FX_PAD_IDS.indexOf(autoFx.key) === -1 ? null : autoFx.key;
    state.master.autoFx.seq = Math.floor(numberOr(autoFx.seq, 0, 0, 1e15));
    state.master.autoFx.durationMs = Math.floor(numberOr(autoFx.durationMs, 0, 0, 2000));

    const ap = isPlainObject(master.autopilot) ? master.autopilot : {};
    const dst = state.master.autopilot;
    dst.on = Boolean(ap.on);
    dst.preset =
      ap.preset === 'calme' || ap.preset === 'club' || ap.preset === 'energie' || ap.preset === 'chaos'
        ? ap.preset
        : ap.profile === 'calme' || ap.profile === 'club' || ap.profile === 'energie'
          ? ap.profile
          : 'club';
    dst.silentClock = ap.silentClock !== false;
    dst.adaptVibe = ap.adaptVibe !== false;

    dst.modOpacity = Math.round(numberOr(ap.modOpacity, 20, 0, 50));
    dst.modScale = Math.round(numberOr(ap.modScale, 25, 0, 60));
    dst.modMotion = Math.round(numberOr(ap.modMotion, 45, 0, 100));
    dst.dropSens = Math.round(numberOr(ap.dropSens, 65, 0, 100));

    dst.fonds = ap.fonds !== false;
    const rawFondsBeats = ap.fondsEveryBeats || ap.everyBeats;
    dst.fondsEveryBeats = FONDS_BEATS.indexOf(rawFondsBeats) === -1 ? 16 : rawFondsBeats;
    dst.dropColorCut = typeof ap.dropColorCut === 'boolean' ? ap.dropColorCut : ap.reactDrops !== false;
    dst.includeCamera = Boolean(ap.includeCamera);

    const rawColorPool = isPlainObject(ap.colorPool) ? ap.colorPool : {};
    for (let i = 0; i < GRUNGE_COLORS.length; i += 1) {
      const cid = GRUNGE_COLORS[i].id;
      dst.colorPool[cid] = typeof rawColorPool[cid] === 'boolean' ? rawColorPool[cid] : true;
    }

    dst.symboles = typeof ap.symboles === 'boolean' ? ap.symboles : ap.assets !== false;
    const rawSymBeats = ap.symbolesEveryBeats || ap.assetsEveryBeats;
    dst.symbolesEveryBeats = SYM_BEATS.indexOf(rawSymBeats) === -1 ? 8 : rawSymBeats;
    dst.symSwitch = ap.symSwitch !== false;
    dst.symVaryLayout = ap.symVaryLayout !== false;
    dst.symVaryAnim = ap.symVaryAnim !== false;
    dst.symVaryColor = ap.symVaryColor !== false;
    dst.animAuto = typeof ap.animAuto === 'boolean' ? ap.animAuto : ap.symVaryAnim !== false;
    dst.animEveryBeats = ANIM_BEATS.indexOf(ap.animEveryBeats) === -1 ? 8 : ap.animEveryBeats;
    dst.animText = Boolean(ap.animText);

    dst.cyberGraff = typeof ap.cyberGraff === 'boolean' ? ap.cyberGraff : true;
    dst.cyberGraffEveryBeats = CG_BEATS.indexOf(ap.cyberGraffEveryBeats) === -1 ? 16 : ap.cyberGraffEveryBeats;
    dst.cgSwitch = ap.cgSwitch !== false;
    dst.cgFlipPlane = ap.cgFlipPlane !== false;
    dst.cgVaryBlend = ap.cgVaryBlend !== false;
    dst.cgContinuousDrift = ap.cgContinuousDrift !== false;

    dst.overlays = ap.overlays !== false;
    dst.overlaysEveryBeats = OVERLAY_BEATS.indexOf(ap.overlaysEveryBeats) === -1 ? 8 : ap.overlaysEveryBeats;

    dst.filtres = Boolean(ap.filtres);
    dst.filtresEveryBeats = FILTRES_BEATS.indexOf(ap.filtresEveryBeats) === -1 ? 16 : ap.filtresEveryBeats;
    dst.filtresMax = ap.filtresMax === 2 ? 2 : 1;

    dst.fx = ap.fx !== false;
    dst.fxMode = FX_MODES.indexOf(ap.fxMode) === -1 ? 'hybride' : ap.fxMode;
    dst.fxEveryBeats = FX_BEATS.indexOf(ap.fxEveryBeats) === -1 ? 8 : ap.fxEveryBeats;
    dst.fxDensity = FX_DENSITIES.indexOf(ap.fxDensity) === -1 ? 75 : ap.fxDensity;

    const rawFxPool = isPlainObject(ap.fxPool) ? ap.fxPool : {};
    for (let i = 0; i < FX_PADS.length; i += 1) {
      const p = FX_PADS[i];
      dst.fxPool[p.id] = typeof rawFxPool[p.id] === 'boolean' ? rawFxPool[p.id] : p.autoDefault;
    }

    const camera = isPlainObject(raw.camera) ? raw.camera : {};
    state.camera.deviceId = textOrNull(camera.deviceId);
    state.camera.deviceLabel = typeof camera.deviceLabel === 'string' ? camera.deviceLabel.slice(0, 160) : '';
    state.camera.retryToken = Math.floor(numberOr(camera.retryToken, 0, 0, 1e9));

    state.set = textOrNull(raw.set);
    state.schema = SCHEMA;
    return state;
  }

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
  GVJ.GRUNGE_COLORS = GRUNGE_COLORS;
  GVJ.GRUNGE_COLOR_IDS = GRUNGE_COLOR_IDS;
  GVJ.grungeColorById = grungeColorById;
  GVJ.STORAGE_KEY = STORAGE_KEY;
  GVJ.SETS_KEY = SETS_KEY;
  GVJ.PREVIEW_KEY = PREVIEW_KEY;
  GVJ.SCHEMA = SCHEMA;
  GVJ.MAX_LAYERS = MAX_LAYERS;
  GVJ.MAX_FILTERS = MAX_FILTERS;
  GVJ.TEXT_SCALE_Y = TEXT_SCALE_Y;
  GVJ.POSITIONS = POSITIONS;
  GVJ.BLENDS = BLENDS;
  GVJ.OVERLAY_BLENDS = OVERLAY_BLENDS;
  GVJ.BLEND_IDS = BLEND_IDS;
  GVJ.BEATS = BEATS;
  GVJ.BEAT_LABELS = BEAT_LABELS;
  GVJ.COLORS = COLORS;
  GVJ.COLOR_LABELS = COLOR_LABELS;
  GVJ.TRANSITIONS = TRANSITIONS;
  GVJ.KINDS = KINDS;
  GVJ.ASSET_KINDS = ASSET_KINDS;
  GVJ.KIND_LABELS = KIND_LABELS;
  GVJ.PLANES = PLANES;
  GVJ.PLANE_LABELS = PLANE_LABELS;
  GVJ.FILTERS = FILTERS;
  GVJ.FILTER_LABELS = FILTER_LABELS;
  GVJ.LAYOUTS = LAYOUTS;
  GVJ.LAYOUT_LABELS = LAYOUT_LABELS;
  GVJ.SYMBOLE_ANIMS = SYMBOLE_ANIMS;
  GVJ.CG_ANIMS = CG_ANIMS;
  GVJ.OVERLAY_ANIMS = OVERLAY_ANIMS;
  GVJ.ANIMS = ANIMS;
  GVJ.ANIM_LABELS = ANIM_LABELS;
  GVJ.FX_PADS = FX_PADS;
  GVJ.FX_PAD_IDS = FX_PAD_IDS;
  GVJ.FX_MODES = FX_MODES;
  GVJ.FX_MODE_LABELS = FX_MODE_LABELS;
  GVJ.FONDS_BEATS = FONDS_BEATS;
  GVJ.SYM_BEATS = SYM_BEATS;
  GVJ.ANIM_BEATS = ANIM_BEATS;
  GVJ.CG_BEATS = CG_BEATS;
  GVJ.OVERLAY_BEATS = OVERLAY_BEATS;
  GVJ.FILTRES_BEATS = FILTRES_BEATS;
  GVJ.FX_BEATS = FX_BEATS;
  GVJ.FX_DENSITIES = FX_DENSITIES;
  GVJ.AUTOPILOT_PRESETS = AUTOPILOT_PRESETS;
  GVJ.DEFAULT_SCALE = DEFAULT_SCALE;
  GVJ.DEFAULT_POS = DEFAULT_POS;
  GVJ.emptyHold = emptyHold;
  GVJ.defaultFxPool = defaultFxPool;
  GVJ.defaultColorPool = defaultColorPool;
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
