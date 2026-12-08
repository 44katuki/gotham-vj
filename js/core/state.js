/**
 * GOTHAM VJ — état de l'application (schéma v2 : pile de couches génériques).
 *
 * Le contrôleur est la seule source de vérité : toute action produit un patch
 * appliqué localement, puis diffusé sur le bus (`js/core/sync.js`).
 *
 * v3 : les scènes deviennent des « fonds » (particules, ASCII, rose, noir,
 * grunge, caméra). Chaque couche d'asset porte en plus une disposition
 * (combien d'exemplaires, où) et une animation (comment ils bougent).
 *
 * v2 : chaque visuel est une couche de même nature (logo, symbole, titre,
 * texte, filtre) avec les mêmes réglages. Les champs v1 (`logo`, `symbol`,
 * `text`) sont migrés silencieusement à la lecture.
 *
 * Ce fichier ne dépend de rien et doit être chargé en premier.
 */
(function (GVJ) {
  'use strict';

  /**
   * Palette officielle GOTHAM (GTHM BOOK).
   * L'ancien rose `#F900D9` est obsolète : ne jamais le réintroduire.
   */
  const PALETTE = Object.freeze({
    pink: '#FF1AAC',
    black: '#141414',
    white: '#FFFFFF',
  });

  const STORAGE_KEY = 'gotham-vj-state';
  const SETS_KEY = 'gotham-vj-sets';
  const SCHEMA = 3;
  const MAX_LAYERS = 6;
  const MAX_FILTERS = 3;
  const TEXT_PRESETS = ['GOTHAM', 'GOTHAM SOUND SYSTEM', 'FREE', 'RESIDENCY'];
  const POSITIONS = ['center', 'tl', 'tr', 'bl', 'br'];
  const SCENE_FALLBACK = 'particles';

  /** Modes de fusion canvas, nommés comme dans Photoshop pour le contrôleur. */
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

  /** Styles de titrage au clavier. */
  const STYLES = ['plein', 'contour', 'inverse', 'mixte'];
  const STYLE_LABELS = {
    plein: 'Plein',
    contour: 'Contour',
    inverse: 'Inversé',
    mixte: 'Mixte',
  };

  const KINDS = ['logo', 'symbole', 'titre', 'texte', 'filtre'];
  const KIND_LABELS = {
    logo: 'Logo',
    symbole: 'Symbole',
    titre: 'Titre',
    texte: 'Texte',
    filtre: 'Filtre',
  };

  /** Filtres générés en code (aucun asset). */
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
    un: 'Une fois · centre',
    coins: 'Quatre · coins',
    six: 'Six · 3 × 2',
    huit: 'Huit · 4 × 2',
    neuf: 'Neuf · 3 × 3',
  };

  /** Animations d'une disposition. */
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

  /** Intervalles d'autopilote, en beats. */
  const AUTOPILOT_BEATS = [1, 2, 4, 8, 16, 32, 64];

  const DEFAULT_SCALE = {
    logo: 0.45,
    symbole: 0.3,
    titre: 0.9,
    texte: 1,
    filtre: 1,
  };
  const DEFAULT_POS = {
    logo: 'center',
    symbole: 'br',
    titre: 'center',
    texte: 'bottom',
    filtre: 'center',
  };

  /**
   * @typedef {Object} Layer
   * @property {string} id
   * @property {'logo'|'symbole'|'titre'|'texte'|'filtre'} kind
   * @property {string|null} asset
   * @property {boolean} visible
   * @property {string} pos center|tl|tr|bl|br|bottom
   * @property {number} posX décalage libre, % de la largeur
   * @property {number} posY décalage libre, % de la hauteur
   * @property {number} scale échelle relative à la hauteur
   * @property {number} rotation degrés
   * @property {number} opacity 0-1
   * @property {string} blend source-over|multiply|... (voir BLENDS)
   * @property {string} beat none|pulse|drift|glitch|strobe
   * @property {string} content texte tapé (titre/texte)
   * @property {string} style plein|contour|inverse|mixte
   * @property {string|null} filter filtre généré en code
   * @property {boolean} dim atténue le fond sous un titre centré
   */

  /**
   * @typedef {Object} AppState
   * @property {number} v
   * @property {number} schema
   * @property {{id:string, prev:string|null, transitionMs:number}} scene
   * @property {Layer[]} layers
   * @property {{playing:boolean, loop:boolean}} audio
   * @property {number} reactivity
   * @property {{blackout:boolean, freeze:boolean, autopilot:{on:boolean, everyBeats:number}, punch:boolean}} master
   * @property {string|null} set
   */

  let layerSeq = 0;

  /**
   * @param {string} kind
   * @param {Partial<Layer>} [overrides]
   * @returns {Layer}
   */
  function makeLayer(kind, overrides) {
    layerSeq += 1;
    const base = {
      id: 'l' + Date.now().toString(36) + '-' + layerSeq,
      kind: kind,
      asset: null,
      visible: true,
      pos: DEFAULT_POS[kind] || 'center',
      posX: 0,
      posY: 0,
      scale: DEFAULT_SCALE[kind] || 0.45,
      rotation: 0,
      opacity: 1,
      blend: 'source-over',
      beat: 'none',
      layout: 'un',
      anim: 'fixe',
      content: '',
      style: 'plein',
      filter: null,
      dim: true,
    };
    if (overrides) Object.assign(base, overrides);
    return base;
  }

  /** @returns {AppState} */
  function defaultState() {
    return {
      v: 1,
      schema: SCHEMA,
      scene: { id: 'particles', prev: null, transitionMs: 600 },
      layers: [
        makeLayer('logo', { asset: null, pos: 'center', scale: 0.45, opacity: 1 }),
        makeLayer('symbole', { asset: null, pos: 'br', scale: 0.3, opacity: 0.9 }),
        makeLayer('texte', { pos: 'bottom', scale: 1, opacity: 1 }),
      ],
      audio: { playing: false, loop: true },
      reactivity: 70,
      master: {
        blackout: false,
        freeze: false,
        autopilot: { on: false, everyBeats: 32, fonds: true, assets: false, filtres: false },
        punch: false,
      },
      set: null,
      camera: { deviceId: null },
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
   * @returns {any}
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

  /**
   * Contraint une couche lue dans les rails du schéma.
   * @param {*} raw
   * @param {number} index
   * @returns {Layer}
   */
  function sanitizeLayer(raw, index) {
    if (!isPlainObject(raw)) return makeLayer('logo', { id: 'l' + index });
    const kind = KINDS.indexOf(raw.kind) === -1 ? 'logo' : raw.kind;
    const layer = makeLayer(kind, { id: typeof raw.id === 'string' && raw.id ? raw.id : 'l' + index });
    layer.asset = textOrNull(raw.asset);
    layer.visible = raw.visible !== false;
    layer.pos = POSITIONS.indexOf(raw.pos) === -1 ? (raw.pos === 'bottom' ? 'bottom' : DEFAULT_POS[kind]) : raw.pos;
    layer.posX = numberOr(raw.posX, 0, -100, 100);
    layer.posY = numberOr(raw.posY, 0, -100, 100);
    layer.scale = numberOr(raw.scale, DEFAULT_SCALE[kind], 0.02, 3);
    layer.rotation = numberOr(raw.rotation, 0, -180, 180);
    layer.opacity = numberOr(raw.opacity, 1, 0, 1);
    layer.blend = BLEND_IDS.indexOf(raw.blend) === -1 ? 'source-over' : raw.blend;
    layer.beat = BEATS.indexOf(raw.beat) === -1 ? 'none' : raw.beat;
    layer.layout = LAYOUTS.indexOf(raw.layout) === -1 ? 'un' : raw.layout;
    layer.anim = ANIMS.indexOf(raw.anim) === -1 ? 'fixe' : raw.anim;
    layer.content = typeof raw.content === 'string' ? raw.content.slice(0, 120) : '';
    layer.style = STYLES.indexOf(raw.style) === -1 ? 'plein' : raw.style;
    layer.filter = FILTERS.indexOf(raw.filter) === -1 ? null : raw.filter;
    layer.dim = raw.dim !== false;
    return layer;
  }

  /**
   * Migration silencieuse depuis le schéma v1 (logo / symbol / text).
   * @param {*} raw
   * @returns {Layer[]}
   */
  function migrateV1(raw) {
    const layers = [];
    const logo = isPlainObject(raw.logo) ? raw.logo : {};
    const symbol = isPlainObject(raw.symbol) ? raw.symbol : {};
    const text = isPlainObject(raw.text) ? raw.text : {};

    layers.push(
      makeLayer('logo', {
        asset: textOrNull(logo.asset),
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
        scale: numberOr(symbol.scale, 0.3, 0.02, 1.5),
        opacity: numberOr(symbol.opacity, 0.9, 0, 1),
      }),
    );
    layers.push(
      makeLayer('texte', {
        content: typeof text.content === 'string' ? text.content : '',
        pos: 'bottom',
        scale: numberOr(text.size, 1, 0.3, 3),
        style: 'plein',
      }),
    );
    return layers;
  }

  /**
   * Remet un état lu (localStorage, message réseau, set) dans les rails du
   * schéma v2. Jamais d'exception, migration v1 incluse.
   * @param {*} raw
   * @returns {AppState}
   */
  function sanitize(raw) {
    const state = defaultState();
    if (!isPlainObject(raw)) return state;

    // Un état v2 (schéma 2) a déjà des couches : on le garde tel quel.
    const isV2 = Array.isArray(raw.layers);
    state.v = Math.max(1, Math.floor(numberOr(raw.v, 1, 1, 1e9)));

    const scene = isPlainObject(raw.scene) ? raw.scene : {};
    state.scene.id = textOrNull(scene.id) || SCENE_FALLBACK;
    state.scene.prev = textOrNull(scene.prev);
    state.scene.transitionMs = numberOr(scene.transitionMs, 600, 0, 3000);

    const layers = isV2 ? raw.layers : migrateV1(raw);
    state.layers = layers.slice(0, MAX_LAYERS).map((layer, index) => sanitizeLayer(layer, index));
    if (!state.layers.length) state.layers = defaultState().layers;

    // Au plus MAX_FILTERS filtres : les suivants sont ignorés (visible=false).
    let filterCount = 0;
    for (const layer of state.layers) {
      if (layer.kind !== 'filtre') continue;
      filterCount += 1;
      if (filterCount > MAX_FILTERS) layer.visible = false;
    }

    const audio = isPlainObject(raw.audio) ? raw.audio : {};
    state.audio.playing = Boolean(audio.playing);
    state.audio.loop = audio.loop !== false;

    state.reactivity = Math.round(numberOr(raw.reactivity, 70, 0, 100));

    const master = isPlainObject(raw.master) ? raw.master : {};
    state.master.blackout = Boolean(master.blackout);
    state.master.freeze = Boolean(master.freeze);
    state.master.punch = Boolean(master.punch);
    const autopilot = isPlainObject(master.autopilot) ? master.autopilot : {};
    state.master.autopilot.on = Boolean(autopilot.on);
    state.master.autopilot.everyBeats =
      AUTOPILOT_BEATS.indexOf(autopilot.everyBeats) === -1 ? 32 : autopilot.everyBeats;
    state.master.autopilot.fonds = autopilot.fonds !== false;
    state.master.autopilot.assets = Boolean(autopilot.assets);
    state.master.autopilot.filtres = Boolean(autopilot.filtres);

    const camera = isPlainObject(raw.camera) ? raw.camera : {};
    state.camera.deviceId = textOrNull(camera.deviceId);

    state.set = textOrNull(raw.set);
    state.schema = SCHEMA;
    return state;
  }

  /**
   * Dernier état persisté (la live l'affiche dès son ouverture), ou null.
   * @returns {AppState|null}
   */
  function loadPersisted() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return sanitize(JSON.parse(raw));
    } catch (error) {
      return null;
    }
  }

  /** @param {AppState} state */
  function saveState(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      /* mode privé ou quota : la soirée continue, seul le redémarrage perd l'état */
    }
  }

  /**
   * Sets nommés : instantanés complets de l'état.
   * @returns {Array<{name:string, at:number, state:any}>}
   */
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

  /** @param {number} value @param {number} min @param {number} max */
  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  /** @param {number} a @param {number} b @param {number} t */
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  GVJ.PALETTE = PALETTE;
  GVJ.STORAGE_KEY = STORAGE_KEY;
  GVJ.SETS_KEY = SETS_KEY;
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
  GVJ.KINDS = KINDS;
  GVJ.KIND_LABELS = KIND_LABELS;
  GVJ.FILTERS = FILTERS;
  GVJ.FILTER_LABELS = FILTER_LABELS;
  GVJ.LAYOUTS = LAYOUTS;
  GVJ.LAYOUT_LABELS = LAYOUT_LABELS;
  GVJ.ANIMS = ANIMS;
  GVJ.ANIM_LABELS = ANIM_LABELS;
  GVJ.AUTOPILOT_BEATS = AUTOPILOT_BEATS;
  GVJ.DEFAULT_SCALE = DEFAULT_SCALE;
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

  /** Ratio de pixels utilisé par la live (plafonné à 1,5), lu par les scènes. */
  GVJ.dpr = 1;
})(window.GVJ = window.GVJ || {});
