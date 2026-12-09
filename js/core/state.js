/**
 * GOTHAM VJ — schéma d'état V2.0 (100 % AUTOPILOT · 6 calques fixes · Presets complets).
 *
 * 6 calques fixes :
 *   1. FILTRES  (Mosaïque 1/2/3 + filtres + Rack 9 FX Pads)
 *   2. TEXTURES (8 overlays grunge `assets/overlay/` à 20 % `screen`)
 *   3. TEXTE    (PLEIN, 1.8× fixe, centré / grilles 1-4-6-9, liste sauvegardée)
 *   4. SYMBOLES (grilles 1-4-6-9, échelle 0.70–1.30, 100 % si ON)
 *   5. CYBER    (Cyber + Graff réunis, plein cadre débordant 1.15–2.60)
 *   6. FOND     (verrouillé tout en bas : Grunge 8 couleurs + Caméra + SUBWAY + SLIME)
 */
(function (GVJ) {
  'use strict';

  /** Palette officielle GOTHAM (aplats stricts, zéro glow). */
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

  /** 2 fonds vidéos préchargés (assets/videos/). */
  const VIDEO_FONDS = [
    { id: 'video:subway', key: 'subway', label: 'SUBWAY', file: 'assets/videos/subway_surfers.mp4' },
    { id: 'video:slime', key: 'slime', label: 'SLIME', file: 'assets/videos/slime.mp4' },
  ];

  /** Liste unifiée des 11 fonds cochables dans l'onglet FOND. */
  const FOND_ITEMS = GRUNGE_COLORS.map((c) => ({
    id: 'grunge:' + c.id,
    kind: 'grunge',
    colorId: c.id,
    label: c.label,
    hex: c.hex,
  }))
    .concat([{ id: 'camera', kind: 'camera', label: 'CAMÉRA', hex: '#242424' }])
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
  const SCHEMA = 20;
  const TEXT_SCALE_Y = 1.8;

  /** Les 5 calques mobiles (FOND est toujours verrouillé en 6e position en bas). */
  const MOVABLE_LAYERS = ['filtres', 'textures', 'texte', 'symboles', 'cyber'];
  const ALL_LAYERS = ['filtres', 'textures', 'texte', 'symboles', 'cyber', 'fond'];
  const LAYER_LABELS = {
    filtres: 'FILTRES',
    textures: 'TEXTURES',
    texte: 'TEXTE',
    symboles: 'SYMBOLES',
    cyber: 'CYBER',
    fond: 'FOND',
  };

  /** 4 dispositions strictes (1 / 4 / 6 / 9 — ZÉRO 8). */
  const LAYOUTS = ['un', 'coins', 'six', 'neuf'];
  const LAYOUT_LABELS = { un: '1', coins: '4', six: '6', neuf: '9' };

  /** Couleurs par calque. */
  const COLORS = ['auto', 'pink', 'white', 'black'];
  const COLOR_LABELS = { auto: 'AUTO', pink: 'ROSE', white: 'BLANC', black: 'NOIR' };

  /** Modes de fusion stricts par onglet (aucune option superflue). */
  const FILTER_BLENDS = [
    { id: 'source-over', label: 'NORMAL' },
    { id: 'screen', label: 'SUPERPOS.' },
    { id: 'multiply', label: 'PRODUIT' },
    { id: 'difference', label: 'INVERT' },
    { id: 'lighten', label: 'ÉCLAIRCIR' },
    { id: 'soft-light', label: 'TAMISÉE' },
  ];
  const TEXTURE_BLENDS = [
    { id: 'screen', label: 'SUPERPOS.' },
    { id: 'source-over', label: 'NORMAL' },
    { id: 'multiply', label: 'PRODUIT' },
    { id: 'difference', label: 'INVERT' },
  ];
  const TEXT_BLENDS = [
    { id: 'source-over', label: 'NORMAL' },
    { id: 'difference', label: 'INVERT' },
  ];
  const SYMBOLE_BLENDS = [
    { id: 'source-over', label: 'NORMAL' },
    { id: 'difference', label: 'INVERT' },
    { id: 'screen', label: 'SUPERPOS.' },
    { id: 'multiply', label: 'PRODUIT' },
  ];
  const CYBER_BLENDS = [
    { id: 'source-over', label: 'NORMAL' },
    { id: 'difference', label: 'INVERT' },
    { id: 'screen', label: 'SUPERPOS.' },
  ];

  /** Animations strictes par onglet. */
  const TEXTURE_ANIMS = ['fixe', 'pulse', 'beat-flip', 'derive', 'glitch'];
  const TEXT_ANIMS = ['fixe', 'pulse', 'flash', 'glitch'];
  const SYMBOLE_ANIMS = ['fixe', 'pulse', 'flash', 'derive', 'glitch', 'defile', 'tourne'];
  const CYBER_ANIMS = ['fixe', 'derive', 'zoom', 'pulse', 'flash', 'glitch', 'tourne'];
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

  /** Réactions beat strictes. */
  const FULL_BEATS = ['none', 'pulse', 'drift', 'glitch', 'strobe'];
  const TEXT_BEATS = ['none', 'pulse', 'glitch', 'strobe'];
  const BEAT_LABELS = {
    none: 'OFF',
    pulse: 'PULSE',
    drift: 'DÉRIVE',
    glitch: 'GLITCH',
    strobe: 'STROBE',
  };

  /** Pool de filtres cochables (inclut MOSAÏQUE 1 / 2 / 3 sans anticrénelage). */
  const FILTER_ITEMS = [
    { id: 'mosaic1', label: 'MOSAÏQUE 1', defaultOn: true },
    { id: 'mosaic2', label: 'MOSAÏQUE 2', defaultOn: false },
    { id: 'mosaic3', label: 'MOSAÏQUE 3', defaultOn: false },
    { id: 'tex-1', label: 'GRUNGE TEX (TEX 1)', defaultOn: true },
    { id: 'tex-2', label: 'GRANIT (TEX 2)', defaultOn: false },
    { id: 'halation', label: 'FUMÉE ROSE', defaultOn: true },
    { id: 'bloom', label: 'BLOOM', defaultOn: false },
    { id: 'vhs', label: 'VHS', defaultOn: true },
    { id: 'scanlines', label: 'SCANLINES', defaultOn: true },
    { id: 'encloue', label: 'ENCLOUÉ', defaultOn: false },
    { id: 'grain', label: 'GRAIN FORT', defaultOn: true },
    { id: 'lignes', label: 'LIGNES VERT.', defaultOn: false },
    { id: 'bandes', label: 'BANDES', defaultOn: false },
    { id: 'aberration', label: 'ABERRATION', defaultOn: true },
    { id: 'noir', label: 'NOIR & BLANC', defaultOn: false },
  ];
  const FILTER_IDS = FILTER_ITEMS.map((f) => f.id);

  /** Rack 9 FX Pads (Numpad 1–9, flashs en OVERLAY Photoshop). */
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

  const FX_MODES = ['beats', 'drops', 'hybride'];
  const FX_MODE_LABELS = { beats: 'BEATS', drops: 'DROPS', hybride: 'HYBRIDE' };
  const FX_DENSITIES = [25, 50, 75, 100];

  const BEATS_4_64 = [4, 8, 16, 32, 64];
  const BEATS_2_32 = [2, 4, 8, 16, 32];
  const BEATS_4_32 = [4, 8, 16, 32];

  function grungeColorById(id) {
    return GRUNGE_COLORS.find((c) => c.id === id) || GRUNGE_COLORS[1];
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

  function defaultState() {
    return {
      v: 1,
      schema: SCHEMA,
      layerOrder: MOVABLE_LAYERS.slice(),
      energy: 50,
      autoEnergy: true,
      activePreset: 'CLUB',
      general: {
        amplitude: 100,
        dropSens: 65,
        silentClock: true,
        dualCamPreview: false,
      },
      layers: {
        filtres: {
          enabled: true,
          active: null,
          blend: 'source-over',
          beat: 'none',
          pool: defaultFilterPool(),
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
          auto: { on: true, everyBeats: 8, varyAnim: true },
        },
        texte: {
          enabled: false,
          content: '',
          savedTexts: [],
          layout: 'un',
          scale: 1.0,
          color: 'auto',
          blend: 'source-over',
          anim: 'fixe',
          beat: 'none',
          auto: { everyBeats: 8, varyLayout: false, varyAnim: true, varyColor: false },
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

  function sanitize(raw) {
    const s = defaultState();
    if (!isPlainObject(raw)) return s;

    s.v = Math.max(1, Math.floor(numberOr(raw.v, 1, 1, 1e9)));
    s.layerOrder = sanitizeOrder(raw.layerOrder);
    s.energy = Math.round(numberOr(raw.energy, 50, 0, 100));
    s.autoEnergy = raw.autoEnergy !== false;
    s.activePreset = typeof raw.activePreset === 'string' ? raw.activePreset.slice(0, 60) : '';

    const g = isPlainObject(raw.general) ? raw.general : {};
    s.general.amplitude = Math.round(numberOr(g.amplitude, 100, 0, 150));
    s.general.dropSens = Math.round(numberOr(g.dropSens, 65, 0, 100));
    s.general.silentClock = g.silentClock !== false;
    s.general.dualCamPreview = Boolean(g.dualCamPreview);

    const L = isPlainObject(raw.layers) ? raw.layers : {};

    // 1. FILTRES
    const rf = isPlainObject(L.filtres) ? L.filtres : {};
    s.layers.filtres.enabled = rf.enabled !== false;
    s.layers.filtres.active = typeof rf.active === 'string' && FILTER_IDS.indexOf(rf.active) !== -1 ? rf.active : null;
    s.layers.filtres.blend = pickOne(
      rf.blend,
      FILTER_BLENDS.map((b) => b.id),
      'source-over',
    );
    s.layers.filtres.beat = pickOne(rf.beat, FULL_BEATS, 'none');
    s.layers.filtres.pool = sanitizeBoolMap(rf.pool, FILTER_IDS, defaultFilterPool());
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
    s.layers.textures.asset = typeof rt.asset === 'string' && rt.asset ? rt.asset : null;
    s.layers.textures.opacity = numberOr(rt.opacity, 0.2, 0, 1);
    s.layers.textures.blend = pickOne(
      rt.blend,
      TEXTURE_BLENDS.map((b) => b.id),
      'screen',
    );
    s.layers.textures.anim = pickOne(rt.anim, TEXTURE_ANIMS, 'beat-flip');
    s.layers.textures.pool = sanitizeDynamicPool(rt.pool);
    const rta = isPlainObject(rt.auto) ? rt.auto : {};
    s.layers.textures.auto.on = rta.on !== false;
    s.layers.textures.auto.everyBeats = pickOne(rta.everyBeats, BEATS_4_64, 8);
    s.layers.textures.auto.varyAnim = rta.varyAnim !== false;

    // 3. TEXTE
    const rx = isPlainObject(L.texte) ? L.texte : {};
    s.layers.texte.enabled = Boolean(rx.enabled);
    s.layers.texte.content = typeof rx.content === 'string' ? rx.content.slice(0, 120) : '';
    s.layers.texte.savedTexts = Array.isArray(rx.savedTexts)
      ? rx.savedTexts
          .filter((t) => typeof t === 'string' && t.trim())
          .map((t) => t.trim().slice(0, 120))
          .slice(0, 50)
      : [];
    s.layers.texte.layout = pickOne(rx.layout, LAYOUTS, 'un');
    s.layers.texte.scale = numberOr(rx.scale, 1.0, 0.25, 2.2);
    s.layers.texte.color = pickOne(rx.color, COLORS, 'auto');
    s.layers.texte.blend = pickOne(
      rx.blend,
      TEXT_BLENDS.map((b) => b.id),
      'source-over',
    );
    s.layers.texte.anim = pickOne(rx.anim, TEXT_ANIMS, 'fixe');
    s.layers.texte.beat = pickOne(rx.beat, TEXT_BEATS, 'none');
    const rxa = isPlainObject(rx.auto) ? rx.auto : {};
    s.layers.texte.auto.everyBeats = pickOne(rxa.everyBeats, BEATS_4_32, 8);
    s.layers.texte.auto.varyLayout = Boolean(rxa.varyLayout);
    s.layers.texte.auto.varyAnim = rxa.varyAnim !== false;
    s.layers.texte.auto.varyColor = Boolean(rxa.varyColor);

    // 4. SYMBOLES
    const rs = isPlainObject(L.symboles) ? L.symboles : {};
    s.layers.symboles.enabled = rs.enabled !== false;
    s.layers.symboles.asset = typeof rs.asset === 'string' && rs.asset ? rs.asset : 'sym-no-text';
    s.layers.symboles.layout = pickOne(rs.layout, LAYOUTS, 'un');
    s.layers.symboles.scale = numberOr(rs.scale, 1.0, 0.7, 1.3);
    s.layers.symboles.rotation = Math.round(numberOr(rs.rotation, 0, -45, 45));
    s.layers.symboles.color = pickOne(rs.color, COLORS, 'auto');
    s.layers.symboles.blend = pickOne(
      rs.blend,
      SYMBOLE_BLENDS.map((b) => b.id),
      'source-over',
    );
    s.layers.symboles.anim = pickOne(rs.anim, SYMBOLE_ANIMS, 'pulse');
    s.layers.symboles.beat = pickOne(rs.beat, FULL_BEATS, 'none');
    s.layers.symboles.pool = sanitizeDynamicPool(rs.pool);
    const rsa = isPlainObject(rs.auto) ? rs.auto : {};
    s.layers.symboles.auto.everyBeats = pickOne(rsa.everyBeats, BEATS_2_32, 8);
    s.layers.symboles.auto.switchAsset = rsa.switchAsset !== false;
    s.layers.symboles.auto.varyLayout = rsa.varyLayout !== false;
    s.layers.symboles.auto.varyAnim = rsa.varyAnim !== false;
    s.layers.symboles.auto.varyColor = rsa.varyColor !== false;
    s.layers.symboles.auto.animRotation = Boolean(rsa.animRotation);

    // 5. CYBER (Cyber + Graff réunis)
    const rc = isPlainObject(L.cyber) ? L.cyber : {};
    s.layers.cyber.enabled = rc.enabled !== false;
    s.layers.cyber.asset = typeof rc.asset === 'string' && rc.asset ? rc.asset : 'cyber-01';
    s.layers.cyber.scale = numberOr(rc.scale, 1.45, 1.15, 2.6);
    s.layers.cyber.rotation = Math.round(numberOr(rc.rotation, 0, -45, 45));
    s.layers.cyber.color = pickOne(rc.color, COLORS, 'auto');
    s.layers.cyber.blend = pickOne(
      rc.blend,
      CYBER_BLENDS.map((b) => b.id),
      'screen',
    );
    s.layers.cyber.anim = pickOne(rc.anim, CYBER_ANIMS, 'derive');
    s.layers.cyber.beat = pickOne(rc.beat, FULL_BEATS, 'none');
    s.layers.cyber.pool = sanitizeDynamicPool(rc.pool);
    const rca = isPlainObject(rc.auto) ? rc.auto : {};
    s.layers.cyber.auto.everyBeats = pickOne(rca.everyBeats, BEATS_4_64, 16);
    s.layers.cyber.auto.switchAsset = rca.switchAsset !== false;
    s.layers.cyber.auto.varyAnim = rca.varyAnim !== false;
    s.layers.cyber.auto.varyColor = rca.varyColor !== false;
    s.layers.cyber.auto.varyBlend = rca.varyBlend !== false;

    // 6. FOND (verrouillé en bas)
    const rfo = isPlainObject(L.fond) ? L.fond : {};
    s.layers.fond.active = pickOne(rfo.active, FOND_IDS, 'grunge:rose');
    s.layers.fond.videoResetSeq = Math.floor(numberOr(rfo.videoResetSeq, 0, 0, 1e9));
    s.layers.fond.pool = sanitizeBoolMap(rfo.pool, FOND_IDS, defaultFondPool());
    const rfoa = isPlainObject(rfo.auto) ? rfo.auto : {};
    s.layers.fond.auto.everyBeats = pickOne(rfoa.everyBeats, BEATS_4_64, 16);
    s.layers.fond.auto.cutOnDrop = rfoa.cutOnDrop !== false;
    const rcam = isPlainObject(rfo.camera) ? rfo.camera : {};
    s.layers.fond.camera.deviceId = typeof rcam.deviceId === 'string' && rcam.deviceId ? rcam.deviceId : null;
    s.layers.fond.camera.deviceLabel = typeof rcam.deviceLabel === 'string' ? rcam.deviceLabel.slice(0, 160) : '';
    s.layers.fond.camera.retryToken = Math.floor(numberOr(rcam.retryToken, 0, 0, 1e9));

    // Audio
    const ra = isPlainObject(raw.audio) ? raw.audio : {};
    s.audio.mode = ra.mode === 'file' ? 'file' : ra.mode === 'system' ? 'system' : 'mic';
    s.audio.playing = Boolean(ra.playing);
    s.audio.loop = ra.loop !== false;
    s.audio.agc = typeof ra.agc === 'boolean' ? ra.agc : s.audio.mode !== 'file';
    s.audio.deviceId = typeof ra.deviceId === 'string' && ra.deviceId ? ra.deviceId : null;
    s.audio.deviceLabel = typeof ra.deviceLabel === 'string' ? ra.deviceLabel.slice(0, 160) : '';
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
    copy.hold = emptyHold();
    copy.autoFx = { key: null, seq: 0, durationMs: 0 };
    copy.audio.playing = false;
    return copy;
  }

  /** 3 presets complets par défaut au 1er lancement : WARM UP, CLUB, PEAK TIME. */
  function buildDefaultPresets() {
    const warm = defaultState();
    warm.energy = 22;
    warm.autoEnergy = true;
    warm.activePreset = 'WARM UP';
    warm.general.amplitude = 70;
    warm.general.dropSens = 40;
    warm.layers.filtres.enabled = false;
    warm.layers.filtres.auto.on = false;
    warm.layers.filtres.fx.on = true;
    warm.layers.filtres.fx.mode = 'drops';
    warm.layers.filtres.fx.everyBeats = 16;
    warm.layers.filtres.fx.density = 25;
    warm.layers.textures.enabled = true;
    warm.layers.textures.opacity = 0.18;
    warm.layers.textures.anim = 'derive';
    warm.layers.textures.auto.everyBeats = 32;
    warm.layers.symboles.enabled = true;
    warm.layers.symboles.layout = 'un';
    warm.layers.symboles.anim = 'derive';
    warm.layers.symboles.auto.everyBeats = 16;
    warm.layers.symboles.auto.varyLayout = false;
    warm.layers.cyber.enabled = true;
    warm.layers.cyber.anim = 'derive';
    warm.layers.cyber.auto.everyBeats = 32;
    warm.layers.fond.active = 'grunge:noir';
    warm.layers.fond.auto.everyBeats = 32;
    warm.layers.fond.auto.cutOnDrop = false;

    const club = defaultState();
    club.energy = 55;
    club.autoEnergy = true;
    club.activePreset = 'CLUB';

    const peak = defaultState();
    peak.energy = 90;
    peak.autoEnergy = true;
    peak.activePreset = 'PEAK TIME';
    peak.general.amplitude = 135;
    peak.general.dropSens = 88;
    peak.layers.filtres.enabled = true;
    peak.layers.filtres.auto.on = true;
    peak.layers.filtres.auto.everyBeats = 8;
    peak.layers.filtres.pool.mosaic1 = true;
    peak.layers.filtres.pool.mosaic2 = true;
    peak.layers.filtres.fx.on = true;
    peak.layers.filtres.fx.mode = 'hybride';
    peak.layers.filtres.fx.everyBeats = 4;
    peak.layers.filtres.fx.density = 100;
    peak.layers.filtres.fx.pool.strobe = true;
    peak.layers.textures.enabled = true;
    peak.layers.textures.opacity = 0.25;
    peak.layers.textures.anim = 'beat-flip';
    peak.layers.textures.auto.everyBeats = 4;
    peak.layers.symboles.enabled = true;
    peak.layers.symboles.layout = 'coins';
    peak.layers.symboles.anim = 'pulse';
    peak.layers.symboles.auto.everyBeats = 4;
    peak.layers.symboles.auto.varyLayout = true;
    peak.layers.symboles.auto.animRotation = true;
    peak.layers.cyber.enabled = true;
    peak.layers.cyber.blend = 'difference';
    peak.layers.cyber.anim = 'glitch';
    peak.layers.cyber.auto.everyBeats = 8;
    peak.layers.fond.active = 'grunge:rose';
    peak.layers.fond.auto.everyBeats = 8;
    peak.layers.fond.auto.cutOnDrop = true;

    return [
      { id: 'preset-warmup', name: 'WARM UP', state: cloneForPreset(warm) },
      { id: 'preset-club', name: 'CLUB', state: cloneForPreset(club) },
      { id: 'preset-peak', name: 'PEAK TIME', state: cloneForPreset(peak) },
    ];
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
      /* silencieux */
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
      return parsed.filter((p) => p && typeof p.name === 'string' && isPlainObject(p.state));
    } catch (err) {
      return buildDefaultPresets();
    }
  }

  function savePresets(presets) {
    try {
      window.localStorage.setItem(PRESETS_KEY, JSON.stringify(presets.slice(0, 60)));
    } catch (err) {
      /* silencieux */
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
  GVJ.LAYOUTS = LAYOUTS;
  GVJ.LAYOUT_LABELS = LAYOUT_LABELS;
  GVJ.COLORS = COLORS;
  GVJ.COLOR_LABELS = COLOR_LABELS;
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
  GVJ.grungeColorById = grungeColorById;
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
