/**
 * GOTHAM VJ — V2.0 state schema (Autopilot ON/OFF · Pool vs Live Manual · CHILL/MEDIUM/NRV).
 */
(function (GVJ) {
  'use strict';

  const PALETTE = Object.freeze({
    pink: '#FF1AAC',
    black: '#141414',
    white: '#FFFFFF',
    red: '#D92626',
  });

  const GRUNGE_COLORS = [
    { id: 'noir', label: 'BLACK', hex: '#141414', tint: null },
    { id: 'rose', label: 'PINK', hex: '#FF1AAC', tint: '#FF1AAC' },
    { id: 'rouge', label: 'RED', hex: '#E6192E', tint: '#E6192E' },
    { id: 'violet', label: 'VIOLET', hex: '#7B1AFF', tint: '#7B1AFF' },
    { id: 'bleu', label: 'BLUE', hex: '#0066FF', tint: '#0066FF' },
    { id: 'cyan', label: 'CYAN', hex: '#00E5D4', tint: '#00E5D4' },
    { id: 'vert', label: 'GREEN', hex: '#39FF14', tint: '#39FF14' },
    { id: 'orange', label: 'AMBER', hex: '#FF6B00', tint: '#FF6B00' },
  ];
  const GRUNGE_COLOR_IDS = GRUNGE_COLORS.map((c) => c.id);

  const VIDEO_FONDS = [
    { id: 'video:subway', key: 'subway', label: 'SUBWAY', file: 'assets/videos/subway_surfers.mp4' },
    { id: 'video:slime', key: 'slime', label: 'SLIME', file: 'assets/videos/slime.mp4' },
  ];

  const FOND_ITEMS = GRUNGE_COLORS.map((c) => ({
    id: 'grunge:' + c.id,
    kind: 'grunge',
    colorId: c.id,
    label: c.label,
    hex: c.hex,
  }))
    .concat([{ id: 'camera', kind: 'camera', label: 'CAMERA', hex: '#242424' }])
    .concat(
      VIDEO_FONDS.map((v) => ({
        id: v.id,
        kind: 'video',
        key: v.key,
        label: v.label,
        file: v.file,
        hex: '#242424',
      })),
    );
  const FOND_IDS = FOND_ITEMS.map((f) => f.id);

  const STORAGE_KEY = 'gotham-vj-state-v2';
  const PRESETS_KEY = 'gotham-vj-presets-v2';
  const PREVIEW_KEY = 'gotham-vj-preview-v2';
  const SCHEMA = 21;
  const TEXT_SCALE_Y = 1.8;

  const MOVABLE_LAYERS = ['filtres', 'textures', 'texte', 'symboles', 'cyber'];
  const ALL_LAYERS = ['filtres', 'textures', 'texte', 'symboles', 'cyber', 'fond'];
  const LAYER_LABELS = {
    filtres: 'FILTERS',
    textures: 'TEXTURES',
    texte: 'TEXT',
    symboles: 'SYMBOLS',
    cyber: 'CYBER',
    fond: 'BG',
  };
  const LAYER_KEYS = {
    filtres: 'A',
    textures: 'Z',
    texte: 'E',
    symboles: 'R',
    cyber: 'T',
    fond: 'Y',
  };
  const LAYER_DIGITS = {
    filtres: '1',
    textures: '2',
    texte: '3',
    symboles: '4',
    cyber: '5',
    fond: '6',
  };

  const LAYOUTS = ['un', 'coins', 'six', 'neuf'];
  const LAYOUT_LABELS = { un: '1', coins: '4', six: '6', neuf: '9' };

  const COLORS = ['auto', 'pink', 'white', 'black'];
  const COLOR_LABELS = { auto: 'AUTO', pink: 'PINK', white: 'WHITE', black: 'BLACK' };
  const MOSAIC_TARGETS = ['fond', 'textures', 'texte', 'symboles', 'cyber'];

  function normalizeHex(raw) {
    if (typeof raw !== 'string') return null;
    let s = raw.trim().toUpperCase();
    if (s.charAt(0) === '#') s = s.slice(1);
    if (/^[0-9A-F]{3}$/.test(s)) {
      s = s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2);
    }
    if (!/^[0-9A-F]{6}$/.test(s)) return null;
    return '#' + s;
  }

  function isHexColor(val) {
    return typeof val === 'string' && /^#[0-9A-F]{6}$/i.test(val);
  }

  function sanitizeCustomColors(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (let i = 0; i < raw.length; i += 1) {
      const hex = normalizeHex(raw[i]);
      if (hex && out.indexOf(hex) === -1) out.push(hex);
      if (out.length >= 16) break;
    }
    return out;
  }

  function allColorsOf(state) {
    const custom = state && Array.isArray(state.customColors) ? state.customColors : [];
    return COLORS.concat(custom);
  }

  const TEXT_WEIGHTS = [
    { id: 'light', label: 'LIGHT', css: 300 },
    { id: 'normal', label: 'NORMAL', css: 400 },
    { id: 'medium', label: 'MEDIUM', css: 500 },
    { id: 'bold', label: 'BOLD', css: 700 },
  ];
  const TEXT_WEIGHT_IDS = TEXT_WEIGHTS.map((w) => w.id);
  const TEXT_SCALE_STEPS = [
    { step: 0, label: 'SMALL', scale: 3.0 },
    { step: 1, label: 'MEDIUM', scale: 5.0 },
    { step: 2, label: 'LARGE', scale: 8.5 },
  ];
  const TEXT_SCALE_POOL_KEYS = ['0', '1', '2'];

  const FILTER_BLENDS = [
    { id: 'source-over', label: 'NORMAL' },
    { id: 'screen', label: 'SCREEN' },
    { id: 'multiply', label: 'MULTIPLY' },
    { id: 'difference', label: 'INVERT' },
    { id: 'lighten', label: 'LIGHTEN' },
    { id: 'soft-light', label: 'SOFT' },
  ];
  const TEXTURE_BLENDS = [
    { id: 'screen', label: 'SCREEN' },
    { id: 'source-over', label: 'NORMAL' },
    { id: 'multiply', label: 'MULTIPLY' },
    { id: 'difference', label: 'INVERT' },
  ];
  const TEXT_BLENDS = [
    { id: 'source-over', label: 'NORMAL' },
    { id: 'difference', label: 'INVERT' },
  ];
  const SYMBOLE_BLENDS = [
    { id: 'source-over', label: 'NORMAL' },
    { id: 'difference', label: 'INVERT' },
    { id: 'screen', label: 'SCREEN' },
    { id: 'multiply', label: 'MULTIPLY' },
  ];
  const CYBER_BLENDS = [
    { id: 'source-over', label: 'NORMAL' },
    { id: 'difference', label: 'INVERT' },
    { id: 'screen', label: 'SCREEN' },
  ];

  const TEXTURE_ANIMS = ['fixe', 'pulse', 'beat-flip', 'derive', 'glitch'];
  const TEXT_ANIMS = ['fixe', 'pulse', 'flash', 'glitch'];
  const SYMBOLE_ANIMS = ['fixe', 'pulse', 'flash', 'glitch', 'tourne'];
  const CYBER_ANIMS = ['fixe', 'derive', 'zoom', 'pulse', 'flash', 'glitch', 'tourne'];
  const ANIM_LABELS = {
    fixe: 'STATIC',
    pulse: 'PULSE',
    flash: 'FLASH',
    derive: 'DRIFT',
    zoom: 'ZOOM',
    glitch: 'GLITCH',
    tourne: 'ROTATE',
    'beat-flip': 'FLIP',
  };

  const FULL_BEATS = ['none', 'pulse', 'drift', 'glitch', 'strobe'];
  const TEXT_BEATS = ['none', 'pulse', 'glitch', 'strobe'];
  const BEAT_LABELS = {
    none: 'OFF',
    pulse: 'PULSE',
    drift: 'DRIFT',
    glitch: 'GLITCH',
    strobe: 'STROBE',
  };

  /** Cleaned filter pool: MOSAIC (was MOSAIC 1), GRUNGE 1, GRANITE, BLOOM (white), SCANLINES, GRAIN, V-LINES, BANDS, B&W. */
  const FILTER_ITEMS = [
    { id: 'mosaic', label: 'MOSAIC', defaultOn: true },
    { id: 'tex-1', label: 'GRUNGE 1', defaultOn: true },
    { id: 'tex-2', label: 'GRANITE', defaultOn: false },
    { id: 'bloom', label: 'BLOOM', defaultOn: true },
    { id: 'scanlines', label: 'SCANLINES', defaultOn: true },
    { id: 'grain', label: 'GRAIN', defaultOn: true },
    { id: 'lignes', label: 'V-LINES', defaultOn: false },
    { id: 'bandes', label: 'BANDS', defaultOn: false },
    { id: 'noir', label: 'B&W', defaultOn: false },
  ];
  const FILTER_IDS = FILTER_ITEMS.map((f) => f.id);
  const LEGACY_FILTER_MAP = {
    mosaic1: 'mosaic',
    mosaic2: 'mosaic',
    mosaic3: 'mosaic',
    halation: 'bloom',
    vhs: null,
    encloue: null,
    aberration: null,
  };

  const FX_PADS = [
    { id: 'flash', num: 1, label: 'PINK FLASH', autoDefault: true, strobeSafe: true, burstMs: 120 },
    { id: 'invert', num: 2, label: 'INVERT', autoDefault: true, strobeSafe: false, burstMs: 260 },
    { id: 'strobe', num: 3, label: 'STROBE', autoDefault: false, strobeSafe: true, burstMs: 360 },
    { id: 'flashWhite', num: 4, label: 'WHITE FLASH', autoDefault: true, strobeSafe: true, burstMs: 110 },
    { id: 'glitchCut', num: 5, label: 'GLITCH', autoDefault: true, strobeSafe: false, burstMs: 280 },
    { id: 'zoomSlam', num: 6, label: 'ZOOM SLAM', autoDefault: true, strobeSafe: false, burstMs: 260 },
    { id: 'miroir', num: 7, label: 'MIRROR', autoDefault: true, strobeSafe: false, burstMs: 360 },
    { id: 'duotone', num: 8, label: 'DUOTONE', autoDefault: true, strobeSafe: false, burstMs: 340 },
    { id: 'blackCut', num: 9, label: 'BLACK FLASH', autoDefault: false, strobeSafe: false, burstMs: 180 },
  ];
  const FX_PAD_IDS = FX_PADS.map((p) => p.id);

  const FX_MODES = ['beats', 'drops', 'hybride'];
  const FX_MODE_LABELS = { beats: 'BEATS', drops: 'DROPS', hybride: 'HYBRID' };
  const FX_DENSITIES = [25, 50, 75, 100];

  const BEATS_4_64 = [4, 8, 16, 32, 64];
  const BEATS_2_32 = [2, 4, 8, 16, 32];
  const BEATS_4_32 = [4, 8, 16, 32];

  const BASE_PRESET_NAMES = ['CHILL', 'MEDIUM', 'NRV'];

  function grungeColorById(id) {
    if (isHexColor(id)) {
      const norm = normalizeHex(id);
      return { id: norm, label: norm, hex: norm, tint: norm };
    }
    return GRUNGE_COLORS.find((c) => c.id === id) || GRUNGE_COLORS[1];
  }

  function fondItemsOf(state) {
    const custom =
      state && state.layers && state.layers.fond && Array.isArray(state.layers.fond.customColors)
        ? state.layers.fond.customColors
        : [];
    if (!custom.length) return FOND_ITEMS;
    return FOND_ITEMS.concat(
      custom.map((hex) => ({
        id: 'grunge:' + hex,
        kind: 'grunge',
        colorId: hex,
        label: hex,
        hex: hex,
        custom: true,
      })),
    );
  }

  function fondIdsOf(state) {
    return fondItemsOf(state).map((f) => f.id);
  }

  function mapFromList(keys, enabledKeys) {
    const out = {};
    const onSet = enabledKeys === true ? null : new Set(enabledKeys || []);
    for (let i = 0; i < keys.length; i += 1) {
      out[keys[i]] = enabledKeys === true ? true : onSet.has(keys[i]);
    }
    return out;
  }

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

  function defaultFilterPool() {
    const pool = {};
    for (let i = 0; i < FILTER_ITEMS.length; i += 1) pool[FILTER_ITEMS[i].id] = FILTER_ITEMS[i].defaultOn;
    return pool;
  }

  function defaultFondPool() {
    const pool = {};
    for (let i = 0; i < FOND_ITEMS.length; i += 1) {
      pool[FOND_ITEMS[i].id] = FOND_ITEMS[i].kind === 'grunge';
    }
    return pool;
  }

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function numberOr(value, fallback, min, max) {
    const n = typeof value === 'number' && isFinite(value) ? value : fallback;
    return Math.min(max, Math.max(min, n));
  }

  function pickOne(val, list, fallback) {
    return list.indexOf(val) !== -1 ? val : fallback;
  }

  function scaleStepFromLegacyScale(scale) {
    if (typeof scale !== 'number' || !isFinite(scale)) return 0;
    if (scale >= 6.5) return 2;
    if (scale >= 3.8) return 1;
    return 0;
  }

  function sanitizeSavedTexts(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (let i = 0; i < raw.length; i += 1) {
      const entry = raw[i];
      const rawText = typeof entry === 'string' ? entry : isPlainObject(entry) && typeof entry.text === 'string' ? entry.text : '';
      const clean = rawText.trim().slice(0, 120).toUpperCase();
      if (clean && out.indexOf(clean) === -1) {
        out.push(clean);
        if (out.length >= 50) break;
      }
    }
    return out;
  }

  function defaultState() {
    const filterBlendIds = FILTER_BLENDS.map((b) => b.id);
    const texBlendIds = TEXTURE_BLENDS.map((b) => b.id);
    const textBlendIds = TEXT_BLENDS.map((b) => b.id);
    const symBlendIds = SYMBOLE_BLENDS.map((b) => b.id);
    const cyberBlendIds = CYBER_BLENDS.map((b) => b.id);

    return {
      v: 1,
      schema: SCHEMA,
      layerOrder: MOVABLE_LAYERS.slice(),
      autopilotEnabled: true,
      energy: 55,
      autoEnergy: true,
      autoEnergyMult: 1.0,
      autoPreset: false,
      activePreset: 'MEDIUM',
      customColors: [],
      general: {
        amplitude: 100,
        dropSens: 65,
        silentClock: true,
        dualCamPreview: false,
        pulseCorrection: true,
      },
      layers: {
        filtres: {
          enabled: true,
          active: null,
          mosaicTarget: 'fond',
          blend: 'source-over',
          beat: 'none',
          pool: defaultFilterPool(),
          blendPool: mapFromList(filterBlendIds, ['source-over']),
          beatPool: mapFromList(FULL_BEATS, ['none']),
          auto: { on: true, everyBeats: 16 },
          fx: {
            on: true,
            mode: 'hybride',
            everyBeats: 8,
            density: 75,
            pool: defaultFxPool(),
          },
        },
        textures: {
          enabled: true,
          asset: null,
          opacity: 0.2,
          blend: 'screen',
          anim: 'beat-flip',
          pool: {},
          blendPool: mapFromList(texBlendIds, ['screen']),
          animPool: mapFromList(TEXTURE_ANIMS, true),
          auto: { on: true, everyBeats: 8, varyAnim: true },
        },
        texte: {
          enabled: false,
          content: '',
          savedTexts: [],
          weight: 'bold',
          scaleStep: 0,
          ratioXY: 1.0,
          layout: 'un',
          color: 'auto',
          blend: 'source-over',
          anim: 'fixe',
          beat: 'none',
          mosaic: false,
          weightPool: mapFromList(TEXT_WEIGHT_IDS, ['bold']),
          scalePool: mapFromList(TEXT_SCALE_POOL_KEYS, true),
          layoutPool: mapFromList(LAYOUTS, ['un']),
          colorPool: mapFromList(COLORS, ['auto']),
          blendPool: mapFromList(textBlendIds, ['source-over']),
          animPool: mapFromList(TEXT_ANIMS, true),
          beatPool: mapFromList(TEXT_BEATS, ['none']),
          auto: { everyBeats: 8, varyScale: false, varyLayout: false, varyAnim: true, varyColor: false, varyMosaic: false },
        },
        symboles: {
          enabled: true,
          asset: 'sym-no-text',
          layout: 'un',
          scale: 1.0,
          rotation: 0,
          color: 'auto',
          blend: 'source-over',
          anim: 'pulse',
          beat: 'none',
          pool: {},
          layoutPool: mapFromList(LAYOUTS, true),
          colorPool: mapFromList(COLORS, true),
          blendPool: mapFromList(symBlendIds, ['source-over']),
          animPool: mapFromList(SYMBOLE_ANIMS, true),
          beatPool: mapFromList(FULL_BEATS, ['none']),
          auto: {
            everyBeats: 8,
            switchAsset: true,
            varyLayout: true,
            varyAnim: true,
            varyColor: true,
            animRotation: false,
          },
        },
        cyber: {
          enabled: true,
          asset: 'cyber-01',
          scale: 1.45,
          rotation: 0,
          color: 'auto',
          blend: 'screen',
          anim: 'derive',
          beat: 'none',
          pool: {},
          colorPool: mapFromList(COLORS, true),
          blendPool: mapFromList(cyberBlendIds, true),
          animPool: mapFromList(CYBER_ANIMS, true),
          beatPool: mapFromList(FULL_BEATS, ['none']),
          auto: {
            everyBeats: 16,
            switchAsset: true,
            varyAnim: true,
            varyColor: true,
            varyBlend: true,
          },
        },
        fond: {
          active: 'grunge:rose',
          videoResetSeq: 0,
          customColors: [],
          pool: defaultFondPool(),
          auto: { everyBeats: 16, cutOnDrop: true },
          camera: { deviceId: null, deviceLabel: '', retryToken: 0 },
        },
      },
      audio: {
        mode: 'mic',
        playing: false,
        loop: true,
        agc: true,
        deviceId: null,
        deviceLabel: '',
        pcMicDeviceId: null,
        pcMicDeviceLabel: '',
        bpmMode: 'auto',
        manualBpm: 125,
      },
      hold: emptyHold(),
      autoFx: { key: null, seq: 0, durationMs: 0 },
    };
  }

  function sanitizeOrder(rawOrder) {
    const out = [];
    if (Array.isArray(rawOrder)) {
      for (const id of rawOrder) {
        if (MOVABLE_LAYERS.indexOf(id) !== -1 && out.indexOf(id) === -1) out.push(id);
      }
    }
    for (const id of MOVABLE_LAYERS) {
      if (out.indexOf(id) === -1) out.push(id);
    }
    return out;
  }

  function sanitizeBoolMap(raw, keys, fallbackMap) {
    const out = {};
    const src = isPlainObject(raw) ? raw : {};
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      out[k] = typeof src[k] === 'boolean' ? src[k] : Boolean(fallbackMap[k]);
    }
    return out;
  }

  function sanitizeDynamicPool(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    for (const k of Object.keys(raw)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (typeof raw[k] === 'boolean') out[k] = raw[k];
    }
    return out;
  }

  function migrateFilterId(fid) {
    if (!fid || typeof fid !== 'string') return null;
    if (FILTER_IDS.indexOf(fid) !== -1) return fid;
    if (Object.prototype.hasOwnProperty.call(LEGACY_FILTER_MAP, fid)) return LEGACY_FILTER_MAP[fid];
    return null;
  }

  function sanitizeFilterPool(raw) {
    const def = defaultFilterPool();
    if (!isPlainObject(raw)) return def;
    const out = sanitizeBoolMap(raw, FILTER_IDS, def);
    if (typeof raw.mosaic !== 'boolean' && typeof raw.mosaic1 === 'boolean') {
      out.mosaic = raw.mosaic1;
    }
    return out;
  }

  function sanitize(raw) {
    const s = defaultState();
    if (!isPlainObject(raw)) return s;

    s.v = Math.max(1, Math.floor(numberOr(raw.v, 1, 1, 1e9)));
    s.layerOrder = sanitizeOrder(raw.layerOrder);
    s.autopilotEnabled = raw.autopilotEnabled !== false;
    s.energy = Math.round(numberOr(raw.energy, 55, 0, 100));
    s.autoEnergy = raw.autoEnergy !== false;
    s.autoEnergyMult = Math.round(numberOr(raw.autoEnergyMult, 1.0, 0.25, 2.5) * 100) / 100;
    s.autoPreset = Boolean(raw.autoPreset);

    const rawPreset = typeof raw.activePreset === 'string' ? raw.activePreset.slice(0, 60) : '';
    const presetRename = { 'WARM UP': 'CHILL', CALM: 'CHILL', CLUB: 'MEDIUM', 'PEAK TIME': 'NRV' };
    s.activePreset = presetRename[rawPreset.toUpperCase()] || rawPreset;
    s.customColors = sanitizeCustomColors(raw.customColors);
    const allowedColors = COLORS.concat(s.customColors);

    const g = isPlainObject(raw.general) ? raw.general : {};
    s.general.amplitude = Math.round(numberOr(g.amplitude, 100, 0, 150));
    s.general.dropSens = Math.round(numberOr(g.dropSens, 65, 0, 100));
    s.general.silentClock = g.silentClock !== false;
    s.general.dualCamPreview = Boolean(g.dualCamPreview);
    s.general.pulseCorrection = g.pulseCorrection !== false;

    const L = isPlainObject(raw.layers) ? raw.layers : {};
    const filterBlendIds = FILTER_BLENDS.map((b) => b.id);
    const texBlendIds = TEXTURE_BLENDS.map((b) => b.id);
    const textBlendIds = TEXT_BLENDS.map((b) => b.id);
    const symBlendIds = SYMBOLE_BLENDS.map((b) => b.id);
    const cyberBlendIds = CYBER_BLENDS.map((b) => b.id);

    // 1. FILTERS
    const rf = isPlainObject(L.filtres) ? L.filtres : {};
    s.layers.filtres.enabled = rf.enabled !== false;
    s.layers.filtres.active = migrateFilterId(rf.active);
    s.layers.filtres.mosaicTarget = pickOne(rf.mosaicTarget, MOSAIC_TARGETS, 'fond');
    s.layers.filtres.blend = pickOne(rf.blend, filterBlendIds, 'source-over');
    s.layers.filtres.beat = pickOne(rf.beat, FULL_BEATS, 'none');
    s.layers.filtres.pool = sanitizeFilterPool(rf.pool);
    s.layers.filtres.blendPool = sanitizeBoolMap(
      rf.blendPool,
      filterBlendIds,
      mapFromList(filterBlendIds, [s.layers.filtres.blend]),
    );
    s.layers.filtres.beatPool = sanitizeBoolMap(
      rf.beatPool,
      FULL_BEATS,
      mapFromList(FULL_BEATS, [s.layers.filtres.beat]),
    );
    const rfa = isPlainObject(rf.auto) ? rf.auto : {};
    s.layers.filtres.auto.on = rfa.on !== false;
    s.layers.filtres.auto.everyBeats = pickOne(rfa.everyBeats, BEATS_4_64, 16);
    const rfx = isPlainObject(rf.fx) ? rf.fx : {};
    s.layers.filtres.fx.on = rfx.on !== false;
    s.layers.filtres.fx.mode = pickOne(rfx.mode, FX_MODES, 'hybride');
    s.layers.filtres.fx.everyBeats = pickOne(rfx.everyBeats, BEATS_2_32, 8);
    s.layers.filtres.fx.density = pickOne(rfx.density, FX_DENSITIES, 75);
    s.layers.filtres.fx.pool = sanitizeBoolMap(rfx.pool, FX_PAD_IDS, defaultFxPool());

    // 2. TEXTURES
    const rt = isPlainObject(L.textures) ? L.textures : {};
    s.layers.textures.enabled = rt.enabled !== false;
    s.layers.textures.asset = rt.asset === null ? null : typeof rt.asset === 'string' && rt.asset ? rt.asset : null;
    s.layers.textures.opacity = Math.round(numberOr(rt.opacity, 0.2, 0, 1) * 10) / 10;
    s.layers.textures.blend = pickOne(rt.blend, texBlendIds, 'screen');
    s.layers.textures.anim = pickOne(rt.anim, TEXTURE_ANIMS, 'beat-flip');
    s.layers.textures.pool = sanitizeDynamicPool(rt.pool);
    s.layers.textures.blendPool = sanitizeBoolMap(
      rt.blendPool,
      texBlendIds,
      mapFromList(texBlendIds, [s.layers.textures.blend]),
    );
    s.layers.textures.animPool = sanitizeBoolMap(rt.animPool, TEXTURE_ANIMS, mapFromList(TEXTURE_ANIMS, true));
    const rta = isPlainObject(rt.auto) ? rt.auto : {};
    s.layers.textures.auto.on = rta.on !== false;
    s.layers.textures.auto.everyBeats = pickOne(rta.everyBeats, BEATS_4_64, 8);
    s.layers.textures.auto.varyAnim = rta.varyAnim !== false;

    // 3. TEXT
    const rx = isPlainObject(L.texte) ? L.texte : {};
    s.layers.texte.enabled = Boolean(rx.enabled);
    s.layers.texte.content = typeof rx.content === 'string' ? rx.content.slice(0, 120) : '';
    s.layers.texte.savedTexts = sanitizeSavedTexts(rx.savedTexts);
    s.layers.texte.weight = pickOne(rx.weight, TEXT_WEIGHT_IDS, 'bold');
    s.layers.texte.scaleStep =
      typeof rx.scaleStep === 'number'
        ? Math.round(numberOr(rx.scaleStep, 0, 0, 2))
        : scaleStepFromLegacyScale(rx.scale);
    s.layers.texte.ratioXY = Math.round(numberOr(rx.ratioXY, 1.0, 0.4, 2.2) * 100) / 100;
    s.layers.texte.layout = pickOne(rx.layout, LAYOUTS, 'un');
    const rxCol = isHexColor(rx.color) ? normalizeHex(rx.color) : rx.color;
    s.layers.texte.color = pickOne(rxCol, allowedColors, 'auto');
    s.layers.texte.blend = pickOne(rx.blend, textBlendIds, 'source-over');
    s.layers.texte.anim = pickOne(rx.anim, TEXT_ANIMS, 'fixe');
    s.layers.texte.beat = pickOne(rx.beat, TEXT_BEATS, 'none');
    s.layers.texte.mosaic = Boolean(rx.mosaic);
    s.layers.texte.weightPool = sanitizeBoolMap(
      rx.weightPool,
      TEXT_WEIGHT_IDS,
      mapFromList(TEXT_WEIGHT_IDS, [s.layers.texte.weight]),
    );
    const rawScalePool = isPlainObject(rx.scalePool) ? rx.scalePool : {};
    const normScalePool = {
      '0': typeof rawScalePool['0'] === 'boolean' ? rawScalePool['0'] : typeof rawScalePool.small === 'boolean' ? rawScalePool.small : true,
      '1': typeof rawScalePool['1'] === 'boolean' ? rawScalePool['1'] : typeof rawScalePool.medium === 'boolean' ? rawScalePool.medium : true,
      '2': typeof rawScalePool['2'] === 'boolean' ? rawScalePool['2'] : typeof rawScalePool.large === 'boolean' ? rawScalePool.large : true,
    };
    s.layers.texte.scalePool = normScalePool;
    s.layers.texte.layoutPool = sanitizeBoolMap(
      rx.layoutPool,
      LAYOUTS,
      mapFromList(LAYOUTS, [s.layers.texte.layout]),
    );
    s.layers.texte.colorPool = sanitizeBoolMap(
      rx.colorPool,
      allowedColors,
      mapFromList(allowedColors, [s.layers.texte.color]),
    );
    s.layers.texte.blendPool = sanitizeBoolMap(
      rx.blendPool,
      textBlendIds,
      mapFromList(textBlendIds, [s.layers.texte.blend]),
    );
    s.layers.texte.animPool = sanitizeBoolMap(rx.animPool, TEXT_ANIMS, mapFromList(TEXT_ANIMS, true));
    s.layers.texte.beatPool = sanitizeBoolMap(
      rx.beatPool,
      TEXT_BEATS,
      mapFromList(TEXT_BEATS, [s.layers.texte.beat]),
    );
    const rxa = isPlainObject(rx.auto) ? rx.auto : {};
    s.layers.texte.auto.everyBeats = pickOne(rxa.everyBeats, BEATS_4_32, 8);
    s.layers.texte.auto.varyScale = Boolean(rxa.varyScale);
    s.layers.texte.auto.varyLayout = Boolean(rxa.varyLayout);
    s.layers.texte.auto.varyAnim = rxa.varyAnim !== false;
    s.layers.texte.auto.varyColor = Boolean(rxa.varyColor);
    s.layers.texte.auto.varyMosaic = Boolean(rxa.varyMosaic);

    // 4. SYMBOLS
    const rs = isPlainObject(L.symboles) ? L.symboles : {};
    s.layers.symboles.enabled = rs.enabled !== false;
    s.layers.symboles.asset =
      rs.asset === null ? null : typeof rs.asset === 'string' && rs.asset ? rs.asset : 'sym-no-text';
    s.layers.symboles.layout = pickOne(rs.layout, LAYOUTS, 'un');
    s.layers.symboles.scale = numberOr(rs.scale, 1.0, 0.7, 1.3);
    s.layers.symboles.rotation = Math.round(numberOr(rs.rotation, 0, -45, 45));
    const rsCol = isHexColor(rs.color) ? normalizeHex(rs.color) : rs.color;
    s.layers.symboles.color = pickOne(rsCol, allowedColors, 'auto');
    s.layers.symboles.blend = pickOne(rs.blend, symBlendIds, 'source-over');
    s.layers.symboles.anim = pickOne(rs.anim, SYMBOLE_ANIMS, 'pulse');
    s.layers.symboles.beat = pickOne(rs.beat, FULL_BEATS, 'none');
    s.layers.symboles.pool = sanitizeDynamicPool(rs.pool);
    s.layers.symboles.layoutPool = sanitizeBoolMap(rs.layoutPool, LAYOUTS, mapFromList(LAYOUTS, true));
    s.layers.symboles.colorPool = sanitizeBoolMap(rs.colorPool, allowedColors, mapFromList(allowedColors, true));
    s.layers.symboles.blendPool = sanitizeBoolMap(
      rs.blendPool,
      symBlendIds,
      mapFromList(symBlendIds, [s.layers.symboles.blend]),
    );
    s.layers.symboles.animPool = sanitizeBoolMap(rs.animPool, SYMBOLE_ANIMS, mapFromList(SYMBOLE_ANIMS, true));
    s.layers.symboles.beatPool = sanitizeBoolMap(
      rs.beatPool,
      FULL_BEATS,
      mapFromList(FULL_BEATS, [s.layers.symboles.beat]),
    );
    const rsa = isPlainObject(rs.auto) ? rs.auto : {};
    s.layers.symboles.auto.everyBeats = pickOne(rsa.everyBeats, BEATS_2_32, 8);
    s.layers.symboles.auto.switchAsset = rsa.switchAsset !== false;
    s.layers.symboles.auto.varyLayout = rsa.varyLayout !== false;
    s.layers.symboles.auto.varyAnim = rsa.varyAnim !== false;
    s.layers.symboles.auto.varyColor = rsa.varyColor !== false;
    s.layers.symboles.auto.animRotation = Boolean(rsa.animRotation);

    // 5. CYBER
    const rc = isPlainObject(L.cyber) ? L.cyber : {};
    s.layers.cyber.enabled = rc.enabled !== false;
    s.layers.cyber.asset =
      rc.asset === null ? null : typeof rc.asset === 'string' && rc.asset ? rc.asset : 'cyber-01';
    s.layers.cyber.scale = numberOr(rc.scale, 1.45, 1.15, 2.6);
    s.layers.cyber.rotation = Math.round(numberOr(rc.rotation, 0, -45, 45));
    const rcCol = isHexColor(rc.color) ? normalizeHex(rc.color) : rc.color;
    s.layers.cyber.color = pickOne(rcCol, allowedColors, 'auto');
    s.layers.cyber.blend = pickOne(rc.blend, cyberBlendIds, 'screen');
    s.layers.cyber.anim = pickOne(rc.anim, CYBER_ANIMS, 'derive');
    s.layers.cyber.beat = pickOne(rc.beat, FULL_BEATS, 'none');
    s.layers.cyber.pool = sanitizeDynamicPool(rc.pool);
    s.layers.cyber.colorPool = sanitizeBoolMap(rc.colorPool, allowedColors, mapFromList(allowedColors, true));
    s.layers.cyber.blendPool = sanitizeBoolMap(rc.blendPool, cyberBlendIds, mapFromList(cyberBlendIds, true));
    s.layers.cyber.animPool = sanitizeBoolMap(rc.animPool, CYBER_ANIMS, mapFromList(CYBER_ANIMS, true));
    s.layers.cyber.beatPool = sanitizeBoolMap(
      rc.beatPool,
      FULL_BEATS,
      mapFromList(FULL_BEATS, [s.layers.cyber.beat]),
    );
    const rca = isPlainObject(rc.auto) ? rc.auto : {};
    s.layers.cyber.auto.everyBeats = pickOne(rca.everyBeats, BEATS_4_64, 16);
    s.layers.cyber.auto.switchAsset = rca.switchAsset !== false;
    s.layers.cyber.auto.varyAnim = rca.varyAnim !== false;
    s.layers.cyber.auto.varyColor = rca.varyColor !== false;
    s.layers.cyber.auto.varyBlend = rca.varyBlend !== false;

    // 6. BG (locked at bottom)
    const rfo = isPlainObject(L.fond) ? L.fond : {};
    s.layers.fond.customColors = sanitizeCustomColors(rfo.customColors).slice(0, 12);
    const customFondIds = s.layers.fond.customColors.map((hex) => 'grunge:' + hex);
    const allowedFondIds = FOND_IDS.concat(customFondIds);
    const rawActiveFond =
      typeof rfo.active === 'string' && rfo.active.indexOf('grunge:#') === 0
        ? 'grunge:' + (normalizeHex(rfo.active.slice(7)) || '')
        : rfo.active;
    s.layers.fond.active = rawActiveFond === null ? null : pickOne(rawActiveFond, allowedFondIds, 'grunge:rose');
    s.layers.fond.videoResetSeq = Math.floor(numberOr(rfo.videoResetSeq, 0, 0, 1e9));
    const fallbackFondPool = Object.assign(defaultFondPool(), mapFromList(customFondIds, true));
    s.layers.fond.pool = sanitizeBoolMap(rfo.pool, allowedFondIds, fallbackFondPool);
    const rfoa = isPlainObject(rfo.auto) ? rfo.auto : {};
    s.layers.fond.auto.everyBeats = pickOne(rfoa.everyBeats, BEATS_4_64, 16);
    s.layers.fond.auto.cutOnDrop = rfoa.cutOnDrop !== false;
    const rcam = isPlainObject(rfo.camera) ? rfo.camera : {};
    s.layers.fond.camera.deviceId = typeof rcam.deviceId === 'string' && rcam.deviceId ? rcam.deviceId : null;
    s.layers.fond.camera.deviceLabel = typeof rcam.deviceLabel === 'string' ? rcam.deviceLabel.slice(0, 160) : '';
    s.layers.fond.camera.retryToken = Math.floor(numberOr(rcam.retryToken, 0, 0, 1e9));

    // Audio
    const ra = isPlainObject(raw.audio) ? raw.audio : {};
    s.audio.mode =
      ra.mode === 'file' ? 'file' : ra.mode === 'system' ? 'system' : ra.mode === 'pcmic' ? 'pcmic' : 'mic';
    s.audio.playing = Boolean(ra.playing);
    s.audio.loop = ra.loop !== false;
    s.audio.agc = typeof ra.agc === 'boolean' ? ra.agc : s.audio.mode !== 'file';
    s.audio.deviceId = typeof ra.deviceId === 'string' && ra.deviceId ? ra.deviceId : null;
    s.audio.deviceLabel = typeof ra.deviceLabel === 'string' ? ra.deviceLabel.slice(0, 160) : '';
    s.audio.pcMicDeviceId = typeof ra.pcMicDeviceId === 'string' && ra.pcMicDeviceId ? ra.pcMicDeviceId : null;
    s.audio.pcMicDeviceLabel = typeof ra.pcMicDeviceLabel === 'string' ? ra.pcMicDeviceLabel.slice(0, 160) : '';
    s.audio.bpmMode = ra.bpmMode === 'tap' ? 'tap' : 'auto';
    s.audio.manualBpm = Math.round(numberOr(ra.manualBpm, 125, 60, 220));

    // Hold & Auto-FX
    const rh = isPlainObject(raw.hold) ? raw.hold : {};
    for (let i = 0; i < FX_PAD_IDS.length; i += 1) {
      const k = FX_PAD_IDS[i];
      s.hold[k] = Boolean(rh[k]);
    }
    const raf = isPlainObject(raw.autoFx) ? raw.autoFx : {};
    s.autoFx.key = FX_PAD_IDS.indexOf(raf.key) !== -1 ? raf.key : null;
    s.autoFx.seq = Math.floor(numberOr(raf.seq, 0, 0, 1e15));
    s.autoFx.durationMs = Math.floor(numberOr(raf.durationMs, 0, 0, 2000));

    s.schema = SCHEMA;
    return s;
  }

  function applyPatch(target, patch) {
    if (!isPlainObject(patch)) return target;
    for (const key of Object.keys(patch)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      const val = patch[key];
      if (typeof val === 'undefined') continue;
      if (isPlainObject(val) && isPlainObject(target[key])) {
        applyPatch(target[key], val);
      } else {
        target[key] = val;
      }
    }
    return target;
  }

  function cloneForPreset(state) {
    const copy = sanitize(JSON.parse(JSON.stringify(state)));
    delete copy.autoPreset;
    delete copy.autopilotEnabled;
    copy.hold = emptyHold();
    copy.autoFx = { key: null, seq: 0, durationMs: 0 };
    copy.audio.playing = false;
    return copy;
  }

  /** 4 default presets baked from user's live configuration: CHILL, MEDIUM, NRV, SUBWAY. */
  const DEFAULT_PRESET_SPECS = [
    {
      id: 'preset-chill',
      name: 'CHILL',
      state: {
        layerOrder: ['filtres', 'textures', 'texte', 'symboles', 'cyber'],
        energy: 48,
        autoEnergy: true,
        autoEnergyMult: 0.7,
        activePreset: 'CHILL',
        customColors: [],
        general: {
          amplitude: 70,
          dropSens: 40,
          silentClock: true,
          dualCamPreview: false,
          pulseCorrection: true,
        },
        layers: {
          filtres: {
            enabled: true,
            active: null,
            mosaicTarget: 'fond',
            blend: 'difference',
            beat: 'none',
            pool: {
              mosaic: true,
              'tex-1': true,
              'tex-2': false,
              bloom: true,
              scanlines: true,
              grain: true,
              lignes: false,
              bandes: false,
              noir: false,
            },
            blendPool: {
              'source-over': false,
              screen: true,
              multiply: true,
              difference: true,
              lighten: false,
              'soft-light': false,
            },
            beatPool: { none: true, pulse: false, drift: false, glitch: false, strobe: false },
            auto: { on: false, everyBeats: 16 },
            fx: {
              on: true,
              mode: 'drops',
              everyBeats: 16,
              density: 25,
              pool: {
                flash: true,
                invert: true,
                strobe: false,
                flashWhite: true,
                glitchCut: false,
                zoomSlam: false,
                miroir: true,
                duotone: true,
                blackCut: false,
              },
            },
          },
          textures: {
            enabled: true,
            asset: 'ov-mike-hindle-pc1yzqxutv8-unsplash',
            opacity: 0.2,
            blend: 'screen',
            anim: 'glitch',
            pool: {},
            blendPool: { screen: true, 'source-over': false, multiply: false, difference: false },
            animPool: { fixe: true, pulse: false, 'beat-flip': true, derive: true, glitch: true },
            auto: { on: true, everyBeats: 16, varyAnim: true },
          },
          texte: {
            enabled: true,
            content: 'KINRA',
            savedTexts: ['KINRA'],
            weight: 'bold',
            scaleStep: 0,
            ratioXY: 1,
            layout: 'un',
            color: 'pink',
            blend: 'source-over',
            anim: 'glitch',
            beat: 'none',
            mosaic: true,
            weightPool: { light: false, normal: false, medium: false, bold: true },
            scalePool: { '0': true, '1': true, '2': true },
            layoutPool: { un: true, coins: true, six: false, neuf: false },
            colorPool: { auto: false, pink: true, white: true, black: false },
            blendPool: { 'source-over': true, difference: false },
            animPool: { fixe: true, pulse: true, flash: true, glitch: true },
            beatPool: { none: true, pulse: false, glitch: false, strobe: false },
            auto: {
              everyBeats: 8,
              varyScale: false,
              varyLayout: false,
              varyAnim: true,
              varyColor: false,
              varyMosaic: false,
            },
          },
          symboles: {
            enabled: true,
            asset: 'sym-09',
            layout: 'un',
            scale: 1,
            rotation: 0,
            color: 'white',
            blend: 'difference',
            anim: 'glitch',
            beat: 'none',
            pool: { 'sym-soundsystem': false, 'sym-no-text': false, 'sym-antifa-1': false },
            layoutPool: { un: true, coins: true, six: true, neuf: true },
            colorPool: { auto: true, pink: true, white: true, black: true },
            blendPool: { 'source-over': true, difference: true, screen: false, multiply: false },
            animPool: { fixe: true, pulse: true, flash: true, glitch: true, tourne: true },
            beatPool: { none: true, pulse: false, drift: false, glitch: false, strobe: false },
            auto: {
              everyBeats: 16,
              switchAsset: true,
              varyLayout: false,
              varyAnim: true,
              varyColor: true,
              animRotation: true,
            },
          },
          cyber: {
            enabled: true,
            asset: 'graff-08',
            scale: 1.45,
            rotation: 0,
            color: 'black',
            blend: 'screen',
            anim: 'glitch',
            beat: 'drift',
            pool: {
              'graff-06': false,
              'cyber-07': false,
              'graff-03': false,
              'cyber-10': false,
              'graff-04': false,
            },
            colorPool: { auto: true, pink: true, white: true, black: true },
            blendPool: { 'source-over': true, difference: true, screen: true },
            animPool: {
              fixe: true,
              derive: true,
              zoom: true,
              pulse: false,
              flash: true,
              glitch: true,
              tourne: true,
            },
            beatPool: { none: true, pulse: false, drift: true, glitch: false, strobe: false },
            auto: {
              everyBeats: 32,
              switchAsset: true,
              varyAnim: true,
              varyColor: true,
              varyBlend: true,
            },
          },
          fond: {
            active: 'grunge:bleu',
            videoResetSeq: 0,
            customColors: [],
            pool: {
              'grunge:noir': true,
              'grunge:rose': true,
              'grunge:rouge': false,
              'grunge:violet': true,
              'grunge:bleu': true,
              'grunge:cyan': true,
              'grunge:vert': false,
              'grunge:orange': false,
              camera: false,
              'video:subway': false,
              'video:slime': false,
            },
            auto: { everyBeats: 32, cutOnDrop: false },
            camera: { deviceId: null, deviceLabel: '', retryToken: 0 },
          },
        },
        audio: {
          mode: 'system',
          playing: false,
          loop: true,
          agc: true,
          deviceId: null,
          deviceLabel: '',
          pcMicDeviceId: null,
          pcMicDeviceLabel: '',
          bpmMode: 'auto',
          manualBpm: 125,
        },
      },
    },
    {
      id: 'preset-medium',
      name: 'MEDIUM',
      state: {
        layerOrder: ['filtres', 'textures', 'texte', 'symboles', 'cyber'],
        energy: 81,
        autoEnergy: true,
        autoEnergyMult: 1,
        activePreset: 'MEDIUM',
        customColors: [],
        general: {
          amplitude: 100,
          dropSens: 65,
          silentClock: true,
          dualCamPreview: false,
          pulseCorrection: true,
        },
        layers: {
          filtres: {
            enabled: true,
            active: null,
            mosaicTarget: 'texte',
            blend: 'difference',
            beat: 'none',
            pool: {
              mosaic: true,
              'tex-1': true,
              'tex-2': false,
              bloom: true,
              scanlines: true,
              grain: true,
              lignes: false,
              bandes: false,
              noir: true,
            },
            blendPool: {
              'source-over': false,
              screen: true,
              multiply: true,
              difference: true,
              lighten: false,
              'soft-light': false,
            },
            beatPool: { none: true, pulse: false, drift: false, glitch: false, strobe: false },
            auto: { on: true, everyBeats: 16 },
            fx: {
              on: true,
              mode: 'hybride',
              everyBeats: 8,
              density: 75,
              pool: {
                flash: true,
                invert: true,
                strobe: false,
                flashWhite: true,
                glitchCut: true,
                zoomSlam: false,
                miroir: true,
                duotone: true,
                blackCut: false,
              },
            },
          },
          textures: {
            enabled: true,
            asset: 'ov-valeria-reverdo-dwy2mebfqw8-unsplash',
            opacity: 0.3,
            blend: 'multiply',
            anim: 'derive',
            pool: {},
            blendPool: { screen: false, 'source-over': false, multiply: true, difference: false },
            animPool: { fixe: true, pulse: false, 'beat-flip': true, derive: true, glitch: true },
            auto: { on: true, everyBeats: 8, varyAnim: true },
          },
          texte: {
            enabled: true,
            content: 'KINRA',
            savedTexts: ['KINRA'],
            weight: 'bold',
            scaleStep: 0,
            ratioXY: 1,
            layout: 'un',
            color: 'auto',
            blend: 'source-over',
            anim: 'fixe',
            beat: 'none',
            mosaic: true,
            weightPool: { light: false, normal: false, medium: false, bold: true },
            scalePool: { '0': true, '1': false, '2': true },
            layoutPool: { un: true, coins: true, six: false, neuf: false },
            colorPool: { auto: true, pink: true, white: true, black: false },
            blendPool: { 'source-over': true, difference: true },
            animPool: { fixe: true, pulse: true, flash: true, glitch: true },
            beatPool: { none: true, pulse: false, glitch: false, strobe: false },
            auto: {
              everyBeats: 8,
              varyScale: true,
              varyLayout: true,
              varyAnim: true,
              varyColor: false,
              varyMosaic: false,
            },
          },
          symboles: {
            enabled: true,
            asset: 'sym-15',
            layout: 'coins',
            scale: 1,
            rotation: 0,
            color: 'white',
            blend: 'source-over',
            anim: 'pulse',
            beat: 'none',
            pool: { 'sym-soundsystem': false, 'sym-no-text': false, 'sym-antifa-1': false },
            layoutPool: { un: true, coins: true, six: true, neuf: true },
            colorPool: { auto: true, pink: true, white: true, black: true },
            blendPool: { 'source-over': true, difference: false, screen: false, multiply: false },
            animPool: { fixe: true, pulse: true, flash: true, glitch: true, tourne: true },
            beatPool: { none: true, pulse: false, drift: false, glitch: false, strobe: false },
            auto: {
              everyBeats: 8,
              switchAsset: true,
              varyLayout: true,
              varyAnim: true,
              varyColor: true,
              animRotation: true,
            },
          },
          cyber: {
            enabled: true,
            asset: 'cyber-05',
            scale: 1.45,
            rotation: 0,
            color: 'pink',
            blend: 'difference',
            anim: 'zoom',
            beat: 'drift',
            pool: { 'graff-04': false, 'graff-05': false, 'graff-10': false },
            colorPool: { auto: true, pink: true, white: true, black: true },
            blendPool: { 'source-over': true, difference: true, screen: true },
            animPool: {
              fixe: true,
              derive: true,
              zoom: true,
              pulse: true,
              flash: true,
              glitch: true,
              tourne: true,
            },
            beatPool: { none: true, pulse: false, drift: true, glitch: false, strobe: false },
            auto: {
              everyBeats: 16,
              switchAsset: true,
              varyAnim: true,
              varyColor: true,
              varyBlend: true,
            },
          },
          fond: {
            active: 'grunge:rose',
            videoResetSeq: 0,
            customColors: [],
            pool: {
              'grunge:noir': true,
              'grunge:rose': true,
              'grunge:rouge': false,
              'grunge:violet': true,
              'grunge:bleu': true,
              'grunge:cyan': true,
              'grunge:vert': false,
              'grunge:orange': true,
              camera: false,
              'video:subway': false,
              'video:slime': false,
            },
            auto: { everyBeats: 16, cutOnDrop: true },
            camera: { deviceId: null, deviceLabel: '', retryToken: 0 },
          },
        },
        audio: {
          mode: 'system',
          playing: false,
          loop: true,
          agc: true,
          deviceId: null,
          deviceLabel: '',
          pcMicDeviceId: null,
          pcMicDeviceLabel: '',
          bpmMode: 'auto',
          manualBpm: 125,
        },
      },
    },
    {
      id: 'preset-nrv',
      name: 'NRV',
      state: {
        layerOrder: ['filtres', 'textures', 'texte', 'symboles', 'cyber'],
        energy: 87,
        autoEnergy: true,
        autoEnergyMult: 1.45,
        activePreset: 'NRV',
        customColors: [],
        general: {
          amplitude: 135,
          dropSens: 88,
          silentClock: true,
          dualCamPreview: false,
          pulseCorrection: true,
        },
        layers: {
          filtres: {
            enabled: true,
            active: 'scanlines',
            mosaicTarget: 'fond',
            blend: 'source-over',
            beat: 'strobe',
            pool: {
              mosaic: true,
              'tex-1': true,
              'tex-2': false,
              bloom: true,
              scanlines: true,
              grain: true,
              lignes: false,
              bandes: true,
              noir: false,
            },
            blendPool: {
              'source-over': true,
              screen: false,
              multiply: false,
              difference: false,
              lighten: false,
              'soft-light': false,
            },
            beatPool: { none: true, pulse: false, drift: false, glitch: false, strobe: true },
            auto: { on: true, everyBeats: 8 },
            fx: {
              on: true,
              mode: 'hybride',
              everyBeats: 4,
              density: 100,
              pool: {
                flash: true,
                invert: true,
                strobe: true,
                flashWhite: true,
                glitchCut: true,
                zoomSlam: false,
                miroir: true,
                duotone: true,
                blackCut: true,
              },
            },
          },
          textures: {
            enabled: true,
            asset: 'ov-valeria-reverdo-dwy2mebfqw8-unsplash',
            opacity: 0.3,
            blend: 'screen',
            anim: 'beat-flip',
            pool: {},
            blendPool: { screen: true, 'source-over': false, multiply: true, difference: true },
            animPool: { fixe: true, pulse: false, 'beat-flip': true, derive: true, glitch: true },
            auto: { on: true, everyBeats: 4, varyAnim: true },
          },
          texte: {
            enabled: true,
            content: 'KINRA',
            savedTexts: ['KINRA'],
            weight: 'bold',
            scaleStep: 0,
            ratioXY: 1,
            layout: 'un',
            color: 'white',
            blend: 'source-over',
            anim: 'pulse',
            beat: 'none',
            mosaic: true,
            weightPool: { light: false, normal: false, medium: false, bold: true },
            scalePool: { '0': true, '1': false, '2': true },
            layoutPool: { un: true, coins: true, six: true, neuf: true },
            colorPool: { auto: true, pink: true, white: true, black: false },
            blendPool: { 'source-over': true, difference: false },
            animPool: { fixe: true, pulse: true, flash: true, glitch: true },
            beatPool: { none: true, pulse: false, glitch: true, strobe: true },
            auto: {
              everyBeats: 8,
              varyScale: true,
              varyLayout: true,
              varyAnim: true,
              varyColor: true,
              varyMosaic: false,
            },
          },
          symboles: {
            enabled: true,
            asset: 'sym-05',
            layout: 'six',
            scale: 1,
            rotation: 0,
            color: 'black',
            blend: 'source-over',
            anim: 'pulse',
            beat: 'none',
            pool: { 'sym-soundsystem': false, 'sym-no-text': false, 'sym-antifa-1': false },
            layoutPool: { un: true, coins: true, six: true, neuf: true },
            colorPool: { auto: true, pink: true, white: true, black: true },
            blendPool: { 'source-over': true, difference: false, screen: false, multiply: false },
            animPool: { fixe: true, pulse: true, flash: true, glitch: true, tourne: true },
            beatPool: { none: true, pulse: false, drift: false, glitch: false, strobe: false },
            auto: {
              everyBeats: 4,
              switchAsset: true,
              varyLayout: true,
              varyAnim: true,
              varyColor: true,
              animRotation: true,
            },
          },
          cyber: {
            enabled: true,
            asset: 'graff-10',
            scale: 1.45,
            rotation: 0,
            color: 'black',
            blend: 'source-over',
            anim: 'pulse',
            beat: 'glitch',
            pool: { 'graff-04': false, 'graff-05': false },
            colorPool: { auto: true, pink: true, white: true, black: true },
            blendPool: { 'source-over': true, difference: true, screen: true },
            animPool: {
              fixe: true,
              derive: true,
              zoom: true,
              pulse: true,
              flash: true,
              glitch: true,
              tourne: true,
            },
            beatPool: { none: true, pulse: false, drift: true, glitch: true, strobe: false },
            auto: {
              everyBeats: 8,
              switchAsset: true,
              varyAnim: true,
              varyColor: true,
              varyBlend: true,
            },
          },
          fond: {
            active: 'grunge:rouge',
            videoResetSeq: 0,
            customColors: [],
            pool: {
              'grunge:noir': true,
              'grunge:rose': true,
              'grunge:rouge': true,
              'grunge:violet': true,
              'grunge:bleu': false,
              'grunge:cyan': false,
              'grunge:vert': true,
              'grunge:orange': true,
              camera: true,
              'video:subway': false,
              'video:slime': true,
            },
            auto: { everyBeats: 8, cutOnDrop: true },
            camera: { deviceId: null, deviceLabel: '', retryToken: 0 },
          },
        },
        audio: {
          mode: 'system',
          playing: false,
          loop: true,
          agc: true,
          deviceId: null,
          deviceLabel: '',
          pcMicDeviceId: null,
          pcMicDeviceLabel: '',
          bpmMode: 'auto',
          manualBpm: 125,
        },
      },
    },
    {
      id: 'preset-subway',
      name: 'SUBWAY',
      state: {
        layerOrder: ['filtres', 'textures', 'texte', 'symboles', 'cyber'],
        energy: 97,
        autoEnergy: true,
        autoEnergyMult: 1.45,
        activePreset: 'SUBWAY',
        customColors: [],
        general: {
          amplitude: 135,
          dropSens: 88,
          silentClock: true,
          dualCamPreview: false,
          pulseCorrection: true,
        },
        layers: {
          filtres: {
            enabled: true,
            active: 'tex-1',
            mosaicTarget: 'fond',
            blend: 'source-over',
            beat: 'strobe',
            pool: {
              mosaic: true,
              'tex-1': true,
              'tex-2': false,
              bloom: true,
              scanlines: true,
              grain: true,
              lignes: false,
              bandes: true,
              noir: false,
            },
            blendPool: {
              'source-over': true,
              screen: false,
              multiply: false,
              difference: false,
              lighten: false,
              'soft-light': false,
            },
            beatPool: { none: true, pulse: false, drift: false, glitch: false, strobe: true },
            auto: { on: true, everyBeats: 8 },
            fx: {
              on: true,
              mode: 'hybride',
              everyBeats: 4,
              density: 100,
              pool: {
                flash: true,
                invert: true,
                strobe: true,
                flashWhite: true,
                glitchCut: true,
                zoomSlam: false,
                miroir: true,
                duotone: true,
                blackCut: true,
              },
            },
          },
          textures: {
            enabled: true,
            asset: 'ov-mike-hindle-pc1yzqxutv8-unsplash',
            opacity: 0.3,
            blend: 'screen',
            anim: 'beat-flip',
            pool: {},
            blendPool: { screen: true, 'source-over': false, multiply: true, difference: true },
            animPool: { fixe: true, pulse: false, 'beat-flip': true, derive: true, glitch: true },
            auto: { on: true, everyBeats: 4, varyAnim: true },
          },
          texte: {
            enabled: true,
            content: 'KINRA',
            savedTexts: ['KINRA'],
            weight: 'bold',
            scaleStep: 0,
            ratioXY: 1,
            layout: 'coins',
            color: 'white',
            blend: 'source-over',
            anim: 'pulse',
            beat: 'strobe',
            mosaic: true,
            weightPool: { light: false, normal: false, medium: false, bold: true },
            scalePool: { '0': true, '1': false, '2': true },
            layoutPool: { un: true, coins: true, six: false, neuf: false },
            colorPool: { auto: true, pink: true, white: true, black: false },
            blendPool: { 'source-over': true, difference: false },
            animPool: { fixe: true, pulse: true, flash: true, glitch: true },
            beatPool: { none: true, pulse: false, glitch: true, strobe: true },
            auto: {
              everyBeats: 8,
              varyScale: true,
              varyLayout: true,
              varyAnim: true,
              varyColor: true,
              varyMosaic: false,
            },
          },
          symboles: {
            enabled: true,
            asset: 'sym-05',
            layout: 'six',
            scale: 1,
            rotation: 0,
            color: 'pink',
            blend: 'source-over',
            anim: 'flash',
            beat: 'none',
            pool: { 'sym-soundsystem': false, 'sym-no-text': false, 'sym-antifa-1': false },
            layoutPool: { un: true, coins: true, six: true, neuf: true },
            colorPool: { auto: true, pink: true, white: true, black: true },
            blendPool: { 'source-over': true, difference: false, screen: false, multiply: false },
            animPool: { fixe: true, pulse: true, flash: true, glitch: true, tourne: true },
            beatPool: { none: true, pulse: false, drift: false, glitch: false, strobe: false },
            auto: {
              everyBeats: 4,
              switchAsset: true,
              varyLayout: true,
              varyAnim: true,
              varyColor: true,
              animRotation: true,
            },
          },
          cyber: {
            enabled: false,
            asset: 'graff-08',
            scale: 1.45,
            rotation: 0,
            color: 'black',
            blend: 'difference',
            anim: 'glitch',
            beat: 'drift',
            pool: { 'graff-04': false, 'graff-05': false },
            colorPool: { auto: true, pink: true, white: true, black: true },
            blendPool: { 'source-over': true, difference: true, screen: true },
            animPool: {
              fixe: true,
              derive: true,
              zoom: true,
              pulse: true,
              flash: true,
              glitch: true,
              tourne: true,
            },
            beatPool: { none: true, pulse: false, drift: true, glitch: true, strobe: false },
            auto: {
              everyBeats: 8,
              switchAsset: true,
              varyAnim: true,
              varyColor: true,
              varyBlend: true,
            },
          },
          fond: {
            active: 'video:subway',
            videoResetSeq: 0,
            customColors: [],
            pool: {
              'grunge:noir': false,
              'grunge:rose': false,
              'grunge:rouge': false,
              'grunge:violet': false,
              'grunge:bleu': false,
              'grunge:cyan': false,
              'grunge:vert': false,
              'grunge:orange': false,
              camera: false,
              'video:subway': true,
              'video:slime': true,
            },
            auto: { everyBeats: 32, cutOnDrop: true },
            camera: { deviceId: null, deviceLabel: '', retryToken: 0 },
          },
        },
        audio: {
          mode: 'system',
          playing: false,
          loop: true,
          agc: true,
          deviceId: null,
          deviceLabel: '',
          pcMicDeviceId: null,
          pcMicDeviceLabel: '',
          bpmMode: 'auto',
          manualBpm: 125,
        },
      },
    },
  ];

  function buildDefaultPresets() {
    return DEFAULT_PRESET_SPECS.map((spec) => ({
      id: spec.id,
      name: spec.name,
      state: cloneForPreset(spec.state),
    }));
  }

  function migratePresets(list) {
    const defaults = buildDefaultPresets();
    const byKey = {
      'preset-warmup': defaults[0],
      'WARM UP': defaults[0],
      'preset-calm': defaults[0],
      CALM: defaults[0],
      'preset-club': defaults[1],
      CLUB: defaults[1],
      'preset-peak': defaults[2],
      'PEAK TIME': defaults[2],
    };
    let changed = false;
    const seen = new Set();
    const out = [];
    for (const p of list) {
      if (!p || typeof p.name !== 'string' || !isPlainObject(p.state)) continue;
      const upper = p.name.trim().toUpperCase();
      const repl = byKey[p.id] || byKey[upper];
      if (repl) {
        changed = true;
        if (!seen.has(repl.name)) {
          seen.add(repl.name);
          const clean = cloneForPreset(p.state);
          clean.activePreset = repl.name;
          out.push({
            id: repl.id,
            name: repl.name,
            state: p.id === 'preset-calm' || upper === 'CALM' ? clean : repl.state,
          });
        }
      } else if (!seen.has(upper)) {
        seen.add(upper);
        const cleanState = cloneForPreset(p.state);
        cleanState.activePreset = upper;
        out.push({ id: p.id || 'preset-' + out.length, name: upper, state: cleanState });
      }
    }
    return { list: out, changed: changed };
  }

  function loadPersisted() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = sanitize(JSON.parse(raw));
      parsed.hold = emptyHold();
      parsed.autoFx = { key: null, seq: 0, durationMs: 0 };
      return parsed;
    } catch (err) {
      return null;
    }
  }

  function saveState(state) {
    try {
      const copy = Object.assign({}, state, {
        hold: emptyHold(),
        autoFx: { key: null, seq: 0, durationMs: 0 },
      });
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
    } catch (err) {
      /* silent */
    }
  }

  function loadPresets() {
    try {
      const raw = window.localStorage.getItem(PRESETS_KEY);
      if (!raw) {
        const defaults = buildDefaultPresets();
        savePresets(defaults);
        return defaults;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || !parsed.length) {
        const defaults = buildDefaultPresets();
        savePresets(defaults);
        return defaults;
      }
      const migrated = migratePresets(parsed);
      if (!migrated.list.length) {
        const defaults = buildDefaultPresets();
        savePresets(defaults);
        return defaults;
      }
      if (migrated.changed) savePresets(migrated.list);
      return migrated.list;
    } catch (err) {
      return buildDefaultPresets();
    }
  }

  function savePresets(presets) {
    try {
      window.localStorage.setItem(PRESETS_KEY, JSON.stringify(presets.slice(0, 60)));
    } catch (err) {
      /* silent */
    }
  }

  GVJ.PALETTE = PALETTE;
  GVJ.GRUNGE_COLORS = GRUNGE_COLORS;
  GVJ.GRUNGE_COLOR_IDS = GRUNGE_COLOR_IDS;
  GVJ.VIDEO_FONDS = VIDEO_FONDS;
  GVJ.FOND_ITEMS = FOND_ITEMS;
  GVJ.FOND_IDS = FOND_IDS;
  GVJ.STORAGE_KEY = STORAGE_KEY;
  GVJ.PRESETS_KEY = PRESETS_KEY;
  GVJ.PREVIEW_KEY = PREVIEW_KEY;
  GVJ.SCHEMA = SCHEMA;
  GVJ.TEXT_SCALE_Y = TEXT_SCALE_Y;
  GVJ.MOVABLE_LAYERS = MOVABLE_LAYERS;
  GVJ.ALL_LAYERS = ALL_LAYERS;
  GVJ.LAYER_LABELS = LAYER_LABELS;
  GVJ.LAYER_KEYS = LAYER_KEYS;
  GVJ.LAYER_DIGITS = LAYER_DIGITS;
  GVJ.LAYOUTS = LAYOUTS;
  GVJ.LAYOUT_LABELS = LAYOUT_LABELS;
  GVJ.COLORS = COLORS;
  GVJ.COLOR_LABELS = COLOR_LABELS;
  GVJ.MOSAIC_TARGETS = MOSAIC_TARGETS;
  GVJ.normalizeHex = normalizeHex;
  GVJ.isHexColor = isHexColor;
  GVJ.allColorsOf = allColorsOf;
  GVJ.TEXT_WEIGHTS = TEXT_WEIGHTS;
  GVJ.TEXT_WEIGHT_IDS = TEXT_WEIGHT_IDS;
  GVJ.TEXT_SCALE_STEPS = TEXT_SCALE_STEPS;
  GVJ.TEXT_SCALE_POOL_KEYS = TEXT_SCALE_POOL_KEYS;
  GVJ.FILTER_BLENDS = FILTER_BLENDS;
  GVJ.TEXTURE_BLENDS = TEXTURE_BLENDS;
  GVJ.TEXT_BLENDS = TEXT_BLENDS;
  GVJ.SYMBOLE_BLENDS = SYMBOLE_BLENDS;
  GVJ.CYBER_BLENDS = CYBER_BLENDS;
  GVJ.TEXTURE_ANIMS = TEXTURE_ANIMS;
  GVJ.TEXT_ANIMS = TEXT_ANIMS;
  GVJ.SYMBOLE_ANIMS = SYMBOLE_ANIMS;
  GVJ.CYBER_ANIMS = CYBER_ANIMS;
  GVJ.ANIM_LABELS = ANIM_LABELS;
  GVJ.FULL_BEATS = FULL_BEATS;
  GVJ.TEXT_BEATS = TEXT_BEATS;
  GVJ.BEAT_LABELS = BEAT_LABELS;
  GVJ.FILTER_ITEMS = FILTER_ITEMS;
  GVJ.FILTER_IDS = FILTER_IDS;
  GVJ.FX_PADS = FX_PADS;
  GVJ.FX_PAD_IDS = FX_PAD_IDS;
  GVJ.FX_MODES = FX_MODES;
  GVJ.FX_MODE_LABELS = FX_MODE_LABELS;
  GVJ.FX_DENSITIES = FX_DENSITIES;
  GVJ.BEATS_4_64 = BEATS_4_64;
  GVJ.BEATS_2_32 = BEATS_2_32;
  GVJ.BEATS_4_32 = BEATS_4_32;
  GVJ.BASE_PRESET_NAMES = BASE_PRESET_NAMES;
  GVJ.grungeColorById = grungeColorById;
  GVJ.fondItemsOf = fondItemsOf;
  GVJ.fondIdsOf = fondIdsOf;
  GVJ.emptyHold = emptyHold;
  GVJ.defaultState = defaultState;
  GVJ.sanitize = sanitize;
  GVJ.applyPatch = applyPatch;
  GVJ.cloneForPreset = cloneForPreset;
  GVJ.loadPersisted = loadPersisted;
  GVJ.saveState = saveState;
  GVJ.loadPresets = loadPresets;
  GVJ.savePresets = savePresets;
  GVJ.dpr = 1;
})(window.GVJ = window.GVJ || {});
