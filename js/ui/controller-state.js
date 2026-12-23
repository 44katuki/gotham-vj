/**
 * GOTHAM VJ — V2.0 controller state & Autopilot engine.
 *
 * Dual Column 2 logic:
 *  - AUTOPILOT ON  : clicking items/settings checks/unchecks them in their Autopilot pool.
 *                    Strict pool rules: >=2 checked -> roll only among checked;
 *                    1 checked -> apply immediately & pin; 0 checked -> clear visual (assets/filters/BG)
 *                    or neutral fallback (attributes).
 *  - AUTOPILOT OFF : freezes all automatic beat/drop switches (while audio-reactive animations stay live);
 *                    clicking any item/setting applies it live immediately without touching pools.
 *
 * AUTO PRESET is strictly locked to the 3 base presets: CHILL / MEDIUM / NRV.
 */
(function (GVJ) {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const CALM_LAYOUTS = ['un', 'coins'];
  const CALM_SYM_ANIMS = ['fixe', 'pulse'];
  const ENERGETIC_SYM_ANIMS = ['pulse', 'flash', 'glitch', 'tourne'];
  const CALM_CYBER_ANIMS = ['fixe', 'derive', 'zoom'];
  const ENERGETIC_CYBER_ANIMS = ['pulse', 'flash', 'glitch', 'tourne'];
  const CALM_TEXT_ANIMS = ['fixe'];
  const ENERGETIC_TEXT_ANIMS = ['pulse', 'flash', 'glitch'];
  const CALM_TEX_ANIMS = ['fixe', 'derive'];
  const ENERGETIC_TEX_ANIMS = ['pulse', 'beat-flip', 'glitch'];
  const AGGRESSIVE_FX = ['strobe', 'glitchCut', 'zoomSlam', 'flash', 'flashWhite', 'blackCut'];

  const stateObj = GVJ.loadPersisted() || GVJ.defaultState();
  const assets = new GVJ.Assets();

  let fondBeats = 0;
  let symBeats = 0;
  let cyberBeats = 0;
  let texBeats = 0;
  let txtBeats = 0;
  let filtresBeats = 0;
  let fxBeats = 0;
  let lastAutoBeatMs = -1e9;
  let lastSilentBeatMs = -1e9;
  let lastDropFondMs = -1e9;
  let lastDropFxMs = -1e9;
  let lastAutoEnergyCommitMs = 0;
  let lastAutoSeq = 0;
  let autoFxTimer = 0;
  let pendingVideoSwitch = false;
  let lastVideoEndMs = -1e9;
  let smoothedIntensity = 50;
  let lastIntensityTickMs = 0;
  let lastAutoPresetSwitchMs = -1e9;
  let beatsSincePresetSwitch = 999;
  let prevRms = 0;

  const symHistory = [];
  const cyberHistory = [];
  let lastTexId = '';
  let lastFilterId = '';
  let lastFxId = '';
  let lastSymAnim = '';
  let lastCyberAnim = '';
  let lastTxtAnim = '';
  let lastTexAnim = '';

  function handleVideoEnded(fondId) {
    if (!fondId || C.state.layers.fond.active !== fondId) return;
    const now = performance.now();
    if (now - lastVideoEndMs < 1200) return;
    lastVideoEndMs = now;
    pendingVideoSwitch = true;
  }

  const bus = new GVJ.SyncBus('controller', {
    onMessage: (msg) => {
      if (msg.type === 'hello' || msg.type === 'probe') {
        C.sendSnapshot();
      } else if (msg.type === 'video-ended') {
        handleVideoEnded(msg.id);
      }
    },
    onMode: () => {
      if (typeof C.updateStatus === 'function') C.updateStatus();
    },
  });

  if (GVJ.VideoFond) {
    GVJ.VideoFond.onEnded((fondId) => {
      handleVideoEnded(fondId);
    });
  }

  function energyBeatMult(energy) {
    const e = Math.max(0, Math.min(100, typeof energy === 'number' ? energy : 55)) / 100;
    return e <= 0.5 ? 3 - e * 4 : 1 - (e - 0.5);
  }

  function effectiveBeats(baseBeats) {
    const mult = energyBeatMult(C.state.energy);
    return Math.max(1, Math.round((baseBeats || 8) * mult));
  }

  function pickDifferent(list, lastVal) {
    if (!list.length) return null;
    if (list.length === 1) return list[0];
    const filtered = list.filter((v) => v !== lastVal);
    const pool = filtered.length ? filtered : list;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function checkedFromMap(map, allIds) {
    const src = map || {};
    return allIds.filter((id) => Boolean(src[id]));
  }

  /** Intersects a checked attribute pool with an optional energy-preferred subset, falling back cleanly. */
  function rollFromAttrPool(checked, preferred, currentVal, neutralVal) {
    if (!checked.length) return neutralVal;
    if (checked.length === 1) return checked[0];
    const sub = preferred ? checked.filter((id) => preferred.indexOf(id) !== -1) : checked;
    const pool = sub.length ? sub : checked;
    return pickDifferent(pool, currentVal);
  }

  const C = {
    $: $,
    state: stateObj,
    assets: assets,
    bus: bus,
    openLayer: 'filtres',
    currentVibe: 'chill',
    currentDrumScore: 0,
    autoPresetScore: 50,
    beatCount: 1,
    beatPhraseFlashUntil: 0,
    lastSnapshot: 0,
    render: function () {},
    updateStatus: function () {},

    commit(patch, options) {
      C.state.v += 1;
      GVJ.applyPatch(C.state, patch);
      GVJ.saveState(C.state);
      if (options && options.snapshot) {
        C.sendSnapshot();
      } else {
        C.bus.send({ type: 'patch', v: C.state.v, patch: patch });
      }
      if (!options || !options.silent) C.render();
    },

    sendSnapshot() {
      C.bus.send({ type: 'snapshot', state: C.state });
      C.lastSnapshot = performance.now();
    },

    toggleAutopilot() {
      const next = !C.state.autopilotEnabled;
      C.commit({ autopilotEnabled: next });
    },

    // --- Column 2 navigation -----------------------------------------------

    setOpenLayer(layerId) {
      if (layerId && GVJ.ALL_LAYERS.indexOf(layerId) !== -1 && C.openLayer !== layerId) {
        C.openLayer = layerId;
        C.render(true);
      }
    },

    switchBgNow() {
      fondBeats = 0;
      C._stepFond(false);
    },

    // --- 6 layers activation & reordering ----------------------------------

    toggleLayerEnabled(layerId) {
      if (layerId === 'fond' || !C.state.layers[layerId]) return;
      const next = !C.state.layers[layerId].enabled;
      const patch = { layers: {} };
      patch.layers[layerId] = { enabled: next };
      C.commit(patch);
    },

    moveLayer(fromId, toId) {
      if (fromId === toId || fromId === 'fond' || toId === 'fond') return;
      const order = C.state.layerOrder.slice();
      const fromIdx = order.indexOf(fromId);
      const toIdx = order.indexOf(toId);
      if (fromIdx === -1 || toIdx === -1) return;
      order.splice(fromIdx, 1);
      order.splice(toIdx, 0, fromId);
      C.commit({ layerOrder: order }, { snapshot: true });
    },

    // --- Dual Logic (AUTOPILOT ON = Pool / Roll | OFF = Live Manual) -------

    isDynamicChecked(layerId, assetId) {
      const pool = C.state.layers[layerId].pool || {};
      return pool[assetId] !== false;
    },

    checkedAssets(layerId, assetType) {
      const list = C.assets.list(assetType);
      return list.filter((e) => C.isDynamicChecked(layerId, e.id)).map((e) => e.id);
    },

    /** Asset pool item click (SYMBOLS / CYBER / TEXTURES). */
    handleAssetClick(layerId, assetType, assetId) {
      if (!C.state.autopilotEnabled) {
        const patch = { layers: {} };
        patch.layers[layerId] = { asset: assetId };
        C.commit(patch);
        return;
      }
      const cur = C.isDynamicChecked(layerId, assetId);
      const nextVal = !cur;
      const nextPool = Object.assign({}, C.state.layers[layerId].pool || {});
      nextPool[assetId] = nextVal;

      const list = C.assets.list(assetType);
      const checked = list.filter((e) => nextPool[e.id] !== false).map((e) => e.id);
      const layerPatch = { pool: {} };
      layerPatch.pool[assetId] = nextVal;

      const curAsset = C.state.layers[layerId].asset;
      if (checked.length === 0) {
        layerPatch.asset = null;
      } else if (checked.length === 1) {
        layerPatch.asset = checked[0];
      } else if (!curAsset || checked.indexOf(curAsset) === -1) {
        layerPatch.asset = checked[0];
      }

      const patch = { layers: {} };
      patch.layers[layerId] = layerPatch;
      C.commit(patch);
    },

    /** Picks a random single active layer for FILTERS -> MOSAIC (fond always eligible; texte only if non-empty). */
    pickRandomMosaicTarget() {
      const L = C.state.layers;
      const eligible = ['fond'];
      if (L.textures && L.textures.enabled) eligible.push('textures');
      if (L.texte && L.texte.enabled && L.texte.content && L.texte.content.trim()) eligible.push('texte');
      if (L.symboles && L.symboles.enabled) eligible.push('symboles');
      if (L.cyber && L.cyber.enabled) eligible.push('cyber');
      if (!eligible.length) return 'fond';
      return eligible[Math.floor(Math.random() * eligible.length)];
    },

    /** Adds a custom #RRGGBB color to state.customColors and enables it in color pools by default. */
    addCustomColor(rawHex, sourceLayerId) {
      const hex = GVJ.normalizeHex(rawHex);
      if (!hex) return false;
      const cur = Array.isArray(C.state.customColors) ? C.state.customColors.slice() : [];
      if (cur.indexOf(hex) === -1) {
        if (cur.length >= 16) return false;
        cur.push(hex);
      }
      const patch = {
        customColors: cur,
        layers: {
          texte: { colorPool: {} },
          symboles: { colorPool: {} },
          cyber: { colorPool: {} },
        },
      };
      patch.layers.texte.colorPool[hex] = true;
      patch.layers.symboles.colorPool[hex] = true;
      patch.layers.cyber.colorPool[hex] = true;
      if (C.state.autopilotEnabled === false && sourceLayerId && patch.layers[sourceLayerId]) {
        patch.layers[sourceLayerId].color = hex;
      }
      C.commit(patch, { snapshot: true });
      C.render(true);
      return true;
    },

    /** Removes a custom #RRGGBB color (never base colors) and falls back cleanly on any layer using it. */
    removeCustomColor(rawHex) {
      const hex = GVJ.normalizeHex(rawHex);
      if (!hex || GVJ.COLORS.indexOf(hex) !== -1) return;
      const cur = Array.isArray(C.state.customColors) ? C.state.customColors : [];
      const nextCustom = cur.filter((c) => c !== hex);
      const remainingAll = GVJ.COLORS.concat(nextCustom);

      C.state.customColors = nextCustom;
      for (const layerId of ['texte', 'symboles', 'cyber']) {
        const layer = C.state.layers[layerId];
        if (!layer) continue;
        if (layer.colorPool && Object.prototype.hasOwnProperty.call(layer.colorPool, hex)) {
          delete layer.colorPool[hex];
        }
        if (layer.color === hex) {
          const checked = remainingAll.filter((c) => Boolean(layer.colorPool && layer.colorPool[c]));
          layer.color = checked.length ? checked[0] : 'auto';
        }
      }
      C.state.v += 1;
      GVJ.saveState(C.state);
      C.sendSnapshot();
      C.render(true);
    },

    /** Adds a custom Grunge #RRGGBB background color to state.layers.fond.customColors. */
    addCustomBgColor(rawHex) {
      const hex = GVJ.normalizeHex(rawHex);
      if (!hex) return false;
      const fo = C.state.layers.fond;
      const cur = Array.isArray(fo.customColors) ? fo.customColors.slice() : [];
      if (cur.indexOf(hex) === -1) {
        if (cur.length >= 12) return false;
        cur.push(hex);
      }
      const fondId = 'grunge:' + hex;
      const fondPatch = { customColors: cur, pool: {} };
      fondPatch.pool[fondId] = true;
      if (C.state.autopilotEnabled === false) {
        fondPatch.active = fondId;
      }
      C.commit({ layers: { fond: fondPatch } }, { snapshot: true });
      C.render(true);
      return true;
    },

    /** Removes a custom Grunge background color and falls back cleanly if it was active. */
    removeCustomBgColor(rawHex) {
      const hex = GVJ.normalizeHex(rawHex);
      if (!hex) return;
      const fo = C.state.layers.fond;
      const fondId = 'grunge:' + hex;
      fo.customColors = (Array.isArray(fo.customColors) ? fo.customColors : []).filter((c) => c !== hex);
      if (fo.pool && Object.prototype.hasOwnProperty.call(fo.pool, fondId)) {
        delete fo.pool[fondId];
      }
      if (fo.active === fondId) {
        const remaining = GVJ.fondIdsOf(C.state).filter((id) => Boolean(fo.pool[id]));
        fo.active = remaining.length ? remaining[0] : 'grunge:rose';
      }
      C.state.v += 1;
      GVJ.saveState(C.state);
      C.sendSnapshot();
      C.render(true);
    },

    /** Handles TEXT SCALE 3-button click (SMALL=0, MEDIUM=1, LARGE=2) with Pool / Manual dual logic. */
    handleTextScaleClick(stepNum) {
      const idx = Math.max(0, Math.min(2, Math.round(Number(stepNum) || 0)));
      const key = String(idx);
      if (!C.state.autopilotEnabled) {
        C.commit({ layers: { texte: { scaleStep: idx } } });
        return;
      }
      const curPool = C.state.layers.texte.scalePool || {};
      const nextVal = !Boolean(curPool[key]);
      const nextPool = Object.assign({}, curPool);
      nextPool[key] = nextVal;
      const checked = GVJ.TEXT_SCALE_POOL_KEYS.filter((k) => Boolean(nextPool[k]));
      const patch = { scalePool: {} };
      patch.scalePool[key] = nextVal;
      const curKey = String(C.state.layers.texte.scaleStep || 0);
      if (checked.length === 0) {
        patch.scaleStep = 0;
      } else if (checked.length === 1) {
        patch.scaleStep = Number(checked[0]);
      } else if (checked.indexOf(curKey) === -1) {
        patch.scaleStep = Number(checked[0]);
      }
      C.commit({ layers: { texte: patch } });
    },

    /** Fixed pool item click (FILTERS / BG). */
    handleFixedPoolClick(layerId, allIds, itemId) {
      if (!C.state.autopilotEnabled) {
        const patch = { layers: {} };
        if (layerId === 'filtres') {
          const next = C.state.layers.filtres.active === itemId ? null : itemId;
          patch.layers.filtres = { active: next };
          if (next === 'mosaic') patch.layers.filtres.mosaicTarget = C.pickRandomMosaicTarget();
          C.commit(patch);
        } else {
          patch.layers.fond = { active: itemId };
          C.commit(patch, { snapshot: true });
        }
        return;
      }

      const cur = Boolean(C.state.layers[layerId].pool[itemId]);
      const nextVal = !cur;
      const nextPool = Object.assign({}, C.state.layers[layerId].pool);
      nextPool[itemId] = nextVal;
      const checked = allIds.filter((id) => Boolean(nextPool[id]));

      const layerPatch = { pool: {} };
      layerPatch.pool[itemId] = nextVal;
      const curActive = C.state.layers[layerId].active;

      if (checked.length === 0) {
        layerPatch.active = null;
      } else if (checked.length === 1) {
        layerPatch.active = checked[0];
      } else if (curActive && checked.indexOf(curActive) === -1) {
        layerPatch.active = checked[0];
      } else if (layerId === 'fond' && !curActive) {
        layerPatch.active = checked[0];
      }
      if (layerId === 'filtres' && layerPatch.active === 'mosaic') {
        layerPatch.mosaicTarget = C.pickRandomMosaicTarget();
      }

      const patch = { layers: {} };
      patch.layers[layerId] = layerPatch;
      if (layerId === 'fond' && itemId === 'camera' && !nextVal && GVJ.CameraPool) {
        GVJ.CameraPool.release();
      }
      C.commit(patch, layerId === 'fond' ? { snapshot: true } : undefined);
    },

    /** Attribute button click (COLOR / BLEND / ANIM / GRID / BEAT / WEIGHT). */
    handleAttrClick(layerId, attrKey, poolKey, allIds, neutralVal, value) {
      if (!C.state.autopilotEnabled) {
        const patch = { layers: {} };
        patch.layers[layerId] = {};
        patch.layers[layerId][attrKey] = value;
        C.commit(patch);
        return;
      }

      const curPool = C.state.layers[layerId][poolKey] || {};
      const nextVal = !Boolean(curPool[value]);
      const nextPool = Object.assign({}, curPool);
      nextPool[value] = nextVal;
      const checked = allIds.filter((id) => Boolean(nextPool[id]));

      const layerPatch = {};
      layerPatch[poolKey] = {};
      layerPatch[poolKey][value] = nextVal;

      const curAttr = C.state.layers[layerId][attrKey];
      if (checked.length === 0) {
        layerPatch[attrKey] = neutralVal;
      } else if (checked.length === 1) {
        layerPatch[attrKey] = checked[0];
      } else if (checked.indexOf(curAttr) === -1) {
        layerPatch[attrKey] = checked[0];
      }

      const patch = { layers: {} };
      patch.layers[layerId] = layerPatch;
      C.commit(patch);
    },

    setDynamicPoolAll(layerId, assetType, value) {
      const entries = C.assets.list(assetType);
      const pool = {};
      for (const e of entries) pool[e.id] = Boolean(value);
      const layerPatch = { pool: pool };
      if (!value) {
        layerPatch.asset = null;
      } else if (entries.length && !C.state.layers[layerId].asset) {
        layerPatch.asset = entries[0].id;
      }
      const patch = { layers: {} };
      patch.layers[layerId] = layerPatch;
      C.commit(patch, { snapshot: true });
    },

    setFixedPoolAll(layerId, ids, value) {
      const pool = {};
      for (const id of ids) pool[id] = Boolean(value);
      const layerPatch = { pool: pool };
      if (!value) {
        layerPatch.active = null;
      } else if (ids.length && !C.state.layers[layerId].active && layerId === 'fond') {
        layerPatch.active = ids[0];
      }
      const patch = { layers: {} };
      patch.layers[layerId] = layerPatch;
      if (layerId === 'fond' && !value && GVJ.CameraPool) {
        GVJ.CameraPool.release();
      }
      C.commit(patch, { snapshot: true });
    },

    ensureDefaultAssets() {
      let changed = false;
      const syncOne = (layerId, type) => {
        const entries = C.assets.list(type);
        if (!entries.length) return;
        const checked = C.checkedAssets(layerId, type);
        const cur = C.state.layers[layerId].asset;
        if (!checked.length) {
          if (cur !== null) {
            C.state.layers[layerId].asset = null;
            changed = true;
          }
          return;
        }
        if (cur && !entries.some((e) => e.id === cur)) {
          C.state.layers[layerId].asset = checked[0];
          changed = true;
        } else if (cur === null && checked.length === entries.length && layerId === 'textures') {
          C.state.layers[layerId].asset = checked[0];
          changed = true;
        }
      };
      syncOne('textures', 'overlay');
      syncOne('symboles', 'symbole');
      syncOne('cyber', 'cyber-graff');
      if (changed) C.sendSnapshot();
    },

    // --- Saved TEXT strings (string[], independent of visual style) --------

    addAndApplyText(rawText) {
      const clean = (rawText || '').trim().slice(0, 120);
      if (!clean) return;
      const t = C.state.layers.texte;
      const upper = clean.toUpperCase();
      const list = (Array.isArray(t.savedTexts) ? t.savedTexts : []).filter(
        (item) => typeof item === 'string' && item.toUpperCase() !== upper,
      );
      list.unshift(upper);
      C.commit(
        {
          layers: {
            texte: {
              content: upper,
              enabled: true,
              savedTexts: list.slice(0, 50),
            },
          },
        },
        { snapshot: true },
      );
    },

    selectSavedText(text) {
      const raw = typeof text === 'string' ? text : text && typeof text.text === 'string' ? text.text : '';
      const upper = raw.trim().slice(0, 120).toUpperCase();
      if (!upper) return;
      C.commit({
        layers: {
          texte: {
            content: upper,
            enabled: true,
          },
        },
      });
    },

    deleteSavedText(text) {
      const raw = typeof text === 'string' ? text : text && typeof text.text === 'string' ? text.text : '';
      const upper = raw.trim().toUpperCase();
      const list = (Array.isArray(C.state.layers.texte.savedTexts) ? C.state.layers.texte.savedTexts : []).filter(
        (item) => typeof item === 'string' && item.toUpperCase() !== upper,
      );
      const patch = { layers: { texte: { savedTexts: list } } };
      if (C.state.layers.texte.content.toUpperCase() === upper) {
        patch.layers.texte.content = '';
        patch.layers.texte.enabled = false;
      }
      C.commit(patch, { snapshot: true });
    },

    // --- Hold & Auto-FX ----------------------------------------------------

    setHold(key, down) {
      if (GVJ.FX_PAD_IDS.indexOf(key) === -1) return;
      const next = Boolean(down);
      if (C.state.hold[key] === next) return;
      const holdPatch = {};
      holdPatch[key] = next;
      C.commit({ hold: holdPatch });
    },

    releaseAllHolds() {
      const any = GVJ.FX_PAD_IDS.some((k) => C.state.hold[k]);
      if (any) C.commit({ hold: GVJ.emptyHold() });
    },

    triggerAutoFx(key, durationMs) {
      const pad = GVJ.FX_PADS.find((p) => p.id === key);
      if (!pad) return;
      const dur = typeof durationMs === 'number' && durationMs > 0 ? durationMs : pad.burstMs;
      const nowSeq = Date.now();
      const seq = nowSeq > lastAutoSeq ? nowSeq : lastAutoSeq + 1;
      lastAutoSeq = seq;
      if (autoFxTimer) window.clearTimeout(autoFxTimer);
      C.commit({ autoFx: { key: key, seq: seq, durationMs: dur } });
      autoFxTimer = window.setTimeout(() => {
        autoFxTimer = 0;
        if (C.state.autoFx && C.state.autoFx.seq === seq) {
          C.commit({ autoFx: { key: null, seq: seq, durationMs: 0 } });
        }
      }, dur + 30);
    },

    // --- Presets (CHILL / MEDIUM / NRV + custom) ---------------------------

    savePreset(rawName) {
      const name = (rawName || '').trim().toUpperCase().slice(0, 40) || 'PRESET ' + (GVJ.loadPresets().length + 1);
      const presets = GVJ.loadPresets();
      const snap = GVJ.cloneForPreset(C.state);
      snap.activePreset = name;
      const existing = presets.find((p) => p.name.toUpperCase() === name);
      if (existing) {
        existing.state = snap;
      } else {
        presets.push({ id: 'preset-' + Date.now().toString(36), name: name, state: snap });
      }
      GVJ.savePresets(presets);
      C.commit({ activePreset: name });
    },

    loadPreset(presetId, options) {
      const presets = GVJ.loadPresets();
      const found = presets.find((p) => p.id === presetId);
      if (!found) return;
      const fromAuto = Boolean(options && options.fromAuto);
      const next = GVJ.sanitize(JSON.parse(JSON.stringify(found.state)));
      next.v = C.state.v + 1;
      next.activePreset = found.name;
      // Preserve master autopilotEnabled; manual click turns AUTO PRESET OFF
      next.autopilotEnabled = Boolean(C.state.autopilotEnabled);
      next.autoPreset = fromAuto ? Boolean(C.state.autoPreset) : false;
      next.audio = Object.assign({}, C.state.audio);
      next.layers.fond.camera = Object.assign({}, C.state.layers.fond.camera);
      C.state = next;
      GVJ.saveState(C.state);
      C.resetCounters();
      C.sendSnapshot();
      C.render(true);
    },

    loadPresetByIndex(idx) {
      const presets = GVJ.loadPresets();
      if (idx >= 0 && idx < presets.length) {
        C.loadPreset(presets[idx].id);
      }
    },

    _switchAutoPreset(targetName, now) {
      // Strictly locked to base presets CHILL / MEDIUM / NRV
      if (GVJ.BASE_PRESET_NAMES.indexOf(targetName) === -1) return;
      const presets = GVJ.loadPresets();
      const found = presets.find((p) => p.name.toUpperCase() === targetName);
      if (!found) return;
      lastAutoPresetSwitchMs = now;
      beatsSincePresetSwitch = 0;
      C.loadPreset(found.id, { fromAuto: true });
    },

    updatePreset(presetId) {
      const presets = GVJ.loadPresets();
      const found = presets.find((p) => p.id === presetId);
      if (!found) return;
      const snap = GVJ.cloneForPreset(C.state);
      snap.activePreset = found.name;
      found.state = snap;
      GVJ.savePresets(presets);
      C.commit({ activePreset: found.name });
    },

    deletePreset(presetId) {
      const presets = GVJ.loadPresets().filter((p) => p.id !== presetId);
      GVJ.savePresets(presets);
      C.render(true);
    },

    // --- Autopilot Engine --------------------------------------------------

    resetCounters() {
      fondBeats = 0;
      symBeats = 0;
      cyberBeats = 0;
      texBeats = 0;
      txtBeats = 0;
      filtresBeats = 0;
      fxBeats = 0;
    },

    resetBeatCount() {
      C.beatCount = 1;
      C.beatPhraseFlashUntil = performance.now() + 180;
      C.resetCounters();
    },

    energyBeatMult: energyBeatMult,
    effectiveBeats: effectiveBeats,

    _stepFond(forceSwitchFromVideo) {
      const f = C.state.layers.fond;
      const allowed = GVJ.fondIdsOf(C.state).filter((id) => Boolean(f.pool[id]));
      if (!allowed.length) {
        if (f.active !== null) C.commit({ layers: { fond: { active: null } } }, { snapshot: true });
        return;
      }
      const others = allowed.filter((id) => id !== f.active);
      if (others.length) {
        if (forceSwitchFromVideo && f.active && f.active.indexOf('video:') === 0 && GVJ.VideoFond) {
          GVJ.VideoFond.resetVideo(f.active);
        }
        const chosen = others[Math.floor(Math.random() * others.length)];
        C.commit({ layers: { fond: { active: chosen } } }, { snapshot: true });
      } else if (f.active !== allowed[0]) {
        C.commit({ layers: { fond: { active: allowed[0] } } }, { snapshot: true });
      } else if (forceSwitchFromVideo && f.active && f.active.indexOf('video:') === 0) {
        if (GVJ.VideoFond) GVJ.VideoFond.resetVideo(f.active);
        C.commit({ layers: { fond: { videoResetSeq: (f.videoResetSeq || 0) + 1 } } }, { snapshot: true });
      }
    },

    _stepSymboles() {
      const s = C.state.layers.symboles;
      if (!s.enabled) return;
      const e = C.state.energy;
      const patch = {};

      if (s.auto.switchAsset) {
        const pool = C.checkedAssets('symboles', 'symbole');
        if (!pool.length) {
          if (s.asset !== null) patch.asset = null;
        } else if (pool.length === 1) {
          if (s.asset !== pool[0]) patch.asset = pool[0];
        } else {
          const blocked = new Set(symHistory);
          if (s.asset) blocked.add(s.asset);
          let cands = pool.filter((id) => !blocked.has(id));
          if (!cands.length) cands = pool.filter((id) => id !== s.asset);
          if (!cands.length) cands = pool;
          const chosen = cands[Math.floor(Math.random() * cands.length)];
          if (s.asset) {
            symHistory.push(s.asset);
            while (symHistory.length > 2) symHistory.shift();
          }
          patch.asset = chosen;
        }
      }

      const layChecked = checkedFromMap(s.layoutPool, GVJ.LAYOUTS);
      if (s.auto.varyLayout && layChecked.length >= 1) {
        const nextL = rollFromAttrPool(layChecked, e < 30 ? CALM_LAYOUTS : null, s.layout, 'un');
        if (nextL !== s.layout) patch.layout = nextL;
      }

      const animChecked = checkedFromMap(s.animPool, GVJ.SYMBOLE_ANIMS);
      if (s.auto.varyAnim && animChecked.length >= 1) {
        const pref = e < 30 ? CALM_SYM_ANIMS : e >= 70 ? ENERGETIC_SYM_ANIMS : null;
        const chosen = rollFromAttrPool(animChecked, pref, lastSymAnim || s.anim, 'fixe');
        lastSymAnim = chosen;
        if (chosen !== s.anim) patch.anim = chosen;
      }

      const colChecked = checkedFromMap(s.colorPool, GVJ.allColorsOf(C.state));
      if (s.auto.varyColor && colChecked.length >= 1) {
        const nextC = rollFromAttrPool(colChecked, null, s.color, 'auto');
        if (nextC !== s.color) patch.color = nextC;
      }

      const blendIds = GVJ.SYMBOLE_BLENDS.map((b) => b.id);
      const blendChecked = checkedFromMap(s.blendPool, blendIds);
      if (blendChecked.length > 1) {
        const nextB = rollFromAttrPool(blendChecked, null, s.blend, 'source-over');
        if (nextB !== s.blend) patch.blend = nextB;
      }

      const beatChecked = checkedFromMap(s.beatPool, GVJ.FULL_BEATS);
      if (beatChecked.length > 1) {
        const nextBt = rollFromAttrPool(beatChecked, null, s.beat, 'none');
        if (nextBt !== s.beat) patch.beat = nextBt;
      }

      if (Object.keys(patch).length) {
        C.commit({ layers: { symboles: patch } });
      }
    },

    _stepCyber() {
      const cy = C.state.layers.cyber;
      if (!cy.enabled) return;
      const e = C.state.energy;
      const patch = {};

      if (cy.auto.switchAsset) {
        const pool = C.checkedAssets('cyber', 'cyber-graff');
        if (!pool.length) {
          if (cy.asset !== null) patch.asset = null;
        } else if (pool.length === 1) {
          if (cy.asset !== pool[0]) patch.asset = pool[0];
        } else {
          const blocked = new Set(cyberHistory);
          if (cy.asset) blocked.add(cy.asset);
          let cands = pool.filter((id) => !blocked.has(id));
          if (!cands.length) cands = pool.filter((id) => id !== cy.asset);
          if (!cands.length) cands = pool;
          const chosen = cands[Math.floor(Math.random() * cands.length)];
          if (cy.asset) {
            cyberHistory.push(cy.asset);
            while (cyberHistory.length > 2) cyberHistory.shift();
          }
          patch.asset = chosen;
        }
      }

      const animChecked = checkedFromMap(cy.animPool, GVJ.CYBER_ANIMS);
      if (cy.auto.varyAnim && animChecked.length >= 1) {
        const pref = e < 30 ? CALM_CYBER_ANIMS : e >= 70 ? ENERGETIC_CYBER_ANIMS : null;
        const chosen = rollFromAttrPool(animChecked, pref, lastCyberAnim || cy.anim, 'fixe');
        lastCyberAnim = chosen;
        if (chosen !== cy.anim) patch.anim = chosen;
      }

      const colChecked = checkedFromMap(cy.colorPool, GVJ.allColorsOf(C.state));
      if (cy.auto.varyColor && colChecked.length >= 1) {
        const nextC = rollFromAttrPool(colChecked, null, cy.color, 'auto');
        if (nextC !== cy.color) patch.color = nextC;
      }

      const blendIds = GVJ.CYBER_BLENDS.map((b) => b.id);
      const blendChecked = checkedFromMap(cy.blendPool, blendIds);
      if (cy.auto.varyBlend && blendChecked.length >= 1) {
        const nextB = rollFromAttrPool(blendChecked, null, cy.blend, 'source-over');
        if (nextB !== cy.blend) patch.blend = nextB;
      }

      const beatChecked = checkedFromMap(cy.beatPool, GVJ.FULL_BEATS);
      if (beatChecked.length > 1) {
        const nextBt = rollFromAttrPool(beatChecked, null, cy.beat, 'none');
        if (nextBt !== cy.beat) patch.beat = nextBt;
      }

      if (Object.keys(patch).length) {
        C.commit({ layers: { cyber: patch } });
      }
    },

    _stepTextures() {
      const tx = C.state.layers.textures;
      if (!tx.enabled) return;
      const e = C.state.energy;
      const patch = {};

      if (tx.auto.on) {
        const pool = C.checkedAssets('textures', 'overlay');
        if (!pool.length) {
          if (tx.asset !== null) patch.asset = null;
        } else if (pool.length === 1) {
          if (tx.asset !== pool[0]) patch.asset = pool[0];
        } else {
          const chosen = pickDifferent(pool, lastTexId || tx.asset);
          lastTexId = chosen;
          patch.asset = chosen;
        }
      }

      const animChecked = checkedFromMap(tx.animPool, GVJ.TEXTURE_ANIMS);
      if (tx.auto.varyAnim && animChecked.length >= 1) {
        const pref = e < 30 ? CALM_TEX_ANIMS : e >= 70 ? ENERGETIC_TEX_ANIMS : null;
        const chosen = rollFromAttrPool(animChecked, pref, lastTexAnim || tx.anim, 'fixe');
        lastTexAnim = chosen;
        if (chosen !== tx.anim) patch.anim = chosen;
      }

      const blendIds = GVJ.TEXTURE_BLENDS.map((b) => b.id);
      const blendChecked = checkedFromMap(tx.blendPool, blendIds);
      if (blendChecked.length > 1) {
        const nextB = rollFromAttrPool(blendChecked, null, tx.blend, 'screen');
        if (nextB !== tx.blend) patch.blend = nextB;
      }

      if (Object.keys(patch).length) {
        C.commit({ layers: { textures: patch } });
      }
    },

    _stepTexte() {
      const t = C.state.layers.texte;
      if (!t.enabled || !t.content) return;
      const e = C.state.energy;
      const patch = {};

      const wChecked = checkedFromMap(t.weightPool, GVJ.TEXT_WEIGHT_IDS);
      if (wChecked.length > 1) {
        const nextW = rollFromAttrPool(wChecked, null, t.weight, 'bold');
        if (nextW !== t.weight) patch.weight = nextW;
      }

      const scChecked = checkedFromMap(t.scalePool, GVJ.TEXT_SCALE_POOL_KEYS);
      if (t.auto.varyScale && scChecked.length >= 1) {
        const nextS = Number(rollFromAttrPool(scChecked, null, String(t.scaleStep || 0), '0'));
        if (nextS !== t.scaleStep) patch.scaleStep = nextS;
      }

      const layChecked = checkedFromMap(t.layoutPool, GVJ.LAYOUTS);
      if (t.auto.varyLayout && layChecked.length >= 1) {
        const nextL = rollFromAttrPool(layChecked, e < 30 ? CALM_LAYOUTS : null, t.layout, 'un');
        if (nextL !== t.layout) patch.layout = nextL;
      }

      const animChecked = checkedFromMap(t.animPool, GVJ.TEXT_ANIMS);
      if (t.auto.varyAnim && animChecked.length >= 1) {
        const pref = e < 30 ? CALM_TEXT_ANIMS : e >= 70 ? ENERGETIC_TEXT_ANIMS : null;
        const chosen = rollFromAttrPool(animChecked, pref, lastTxtAnim || t.anim, 'fixe');
        lastTxtAnim = chosen;
        if (chosen !== t.anim) patch.anim = chosen;
      }

      const colChecked = checkedFromMap(t.colorPool, GVJ.allColorsOf(C.state));
      if (t.auto.varyColor && colChecked.length >= 1) {
        const nextC = rollFromAttrPool(colChecked, null, t.color, 'auto');
        if (nextC !== t.color) patch.color = nextC;
      }

      if (t.auto.varyMosaic) {
        const nextM = Math.random() < 0.5;
        if (nextM !== Boolean(t.mosaic)) patch.mosaic = nextM;
      }

      const blendIds = GVJ.TEXT_BLENDS.map((b) => b.id);
      const blendChecked = checkedFromMap(t.blendPool, blendIds);
      if (blendChecked.length > 1) {
        const nextB = rollFromAttrPool(blendChecked, null, t.blend, 'source-over');
        if (nextB !== t.blend) patch.blend = nextB;
      }

      const beatChecked = checkedFromMap(t.beatPool, GVJ.TEXT_BEATS);
      if (beatChecked.length > 1) {
        const nextBt = rollFromAttrPool(beatChecked, null, t.beat, 'none');
        if (nextBt !== t.beat) patch.beat = nextBt;
      }

      if (Object.keys(patch).length) {
        C.commit({ layers: { texte: patch } });
      }
    },

    _stepFiltres() {
      const fl = C.state.layers.filtres;
      if (!fl.enabled) return;
      const patch = {};

      if (fl.auto.on) {
        const checked = GVJ.FILTER_IDS.filter((id) => Boolean(fl.pool[id]));
        if (!checked.length) {
          if (fl.active !== null) patch.active = null;
        } else if (checked.length === 1) {
          if (fl.active !== checked[0]) patch.active = checked[0];
          if (checked[0] === 'mosaic') patch.mosaicTarget = C.pickRandomMosaicTarget();
        } else if (C.state.energy < 65 && fl.active && Math.random() < 0.2) {
          patch.active = null;
        } else {
          const chosen = pickDifferent(checked, lastFilterId || fl.active);
          lastFilterId = chosen;
          patch.active = chosen;
          if (chosen === 'mosaic') patch.mosaicTarget = C.pickRandomMosaicTarget();
        }
      }

      const blendIds = GVJ.FILTER_BLENDS.map((b) => b.id);
      const blendChecked = checkedFromMap(fl.blendPool, blendIds);
      if (blendChecked.length > 1) {
        const nextB = rollFromAttrPool(blendChecked, null, fl.blend, 'source-over');
        if (nextB !== fl.blend) patch.blend = nextB;
      }

      const beatChecked = checkedFromMap(fl.beatPool, GVJ.FULL_BEATS);
      if (beatChecked.length > 1) {
        const nextBt = rollFromAttrPool(beatChecked, null, fl.beat, 'none');
        if (nextBt !== fl.beat) patch.beat = nextBt;
      }

      if (Object.keys(patch).length) {
        C.commit({ layers: { filtres: patch } });
      }
    },

    _pickAutoFx(preferImpact) {
      const fx = C.state.layers.filtres.fx;
      const e = C.state.energy;
      const impactList = ['zoomSlam', 'invert', 'glitchCut', 'flash', 'flashWhite'];
      let allowed = GVJ.FX_PAD_IDS.filter((id) => Boolean(fx.pool[id]));
      if (e < 30) {
        allowed = allowed.filter((id) => AGGRESSIVE_FX.indexOf(id) === -1);
      }
      if (preferImpact) {
        const impacts = allowed.filter((id) => impactList.indexOf(id) !== -1);
        if (impacts.length) allowed = impacts;
      }
      if (!allowed.length) return null;
      const chosen = pickDifferent(allowed, lastFxId);
      lastFxId = chosen;
      return chosen;
    },

    skipNow() {
      C.resetCounters();
      C._stepFond(false);
      C._stepSymboles();
      C._stepCyber();
      C._stepTextures();
      C._stepTexte();
      C._stepFiltres();
      if (C.state.layers.filtres.enabled && C.state.layers.filtres.fx.on) {
        const fxKey = C._pickAutoFx(true);
        if (fxKey) C.triggerAutoFx(fxKey);
      }
    },

    tickAutopilot(frame, hasRealAudio, hasBeatClock) {
      const now = (frame && frame.t) || performance.now();
      const autopilotOn = C.state.autopilotEnabled !== false;

      if (frame && hasRealAudio && typeof frame.drumScore === 'number') {
        C.currentDrumScore = frame.drumScore;
        C.currentVibe = frame.vibe || 'groove';

        const mult = typeof C.state.autoEnergyMult === 'number' ? C.state.autoEnergyMult : 1.0;

        // Smoothed intensity score (0..100 over ~2.2s)
        const rms = Math.max(0, Math.min(1, frame.level || 0));
        const bassVal = Math.max(0, Math.min(1, frame.bass || 0));
        const highVal = Math.max(0, Math.min(1, frame.high || 0));
        const drumVal = Math.max(0, Math.min(1, frame.drumScore || 0));
        const transient = Math.max(
          0,
          Math.min(1, ((frame.energy || 1) - 1) * 0.75 + Math.max(0, rms - prevRms) * 2.5),
        );
        prevRms = rms;
        const rawScore = Math.max(
          0,
          Math.min(
            100,
            (rms * 32 + (bassVal * 0.55 + drumVal * 0.45) * 36 + highVal * 18 + transient * 14) * mult,
          ),
        );
        const dtSec = lastIntensityTickMs ? Math.min(0.25, Math.max(0.01, (now - lastIntensityTickMs) / 1000)) : 0.05;
        lastIntensityTickMs = now;
        const alpha = 1 - Math.exp(-dtSec / 2.2);
        smoothedIntensity = smoothedIntensity + (rawScore - smoothedIntensity) * alpha;
        C.autoPresetScore = Math.round(smoothedIntensity);

        // AUTO ENERGY (only when master AUTOPILOT is ON)
        if (autopilotOn && C.state.autoEnergy) {
          let rawAutoEnergy;
          if (frame.drumScore < 0.3) {
            rawAutoEnergy = 10 + (frame.drumScore / 0.3) * 15;
          } else if (frame.drumScore < 0.68) {
            rawAutoEnergy = 40 + ((frame.drumScore - 0.3) / 0.38) * 25;
          } else {
            rawAutoEnergy = 80 + ((frame.drumScore - 0.68) / 0.32) * 20;
          }
          const targetEnergy = Math.max(0, Math.min(100, rawAutoEnergy * mult));
          const nextEnergy = Math.round(C.state.energy + (targetEnergy - C.state.energy) * 0.14);
          if (nextEnergy !== C.state.energy && now - lastAutoEnergyCommitMs >= 220) {
            lastAutoEnergyCommitMs = now;
            C.commit({ energy: Math.max(0, Math.min(100, nextEnergy)) }, { silent: false });
          }
        }
      } else if (!hasRealAudio) {
        C.currentDrumScore = 0;
        C.currentVibe = 'chill';
        lastIntensityTickMs = 0;
        prevRms = 0;
      }

      const bpm = (frame && frame.bpm) || (C.state.audio && C.state.audio.manualBpm) || 125;
      const beatMs = 60000 / Math.max(60, Math.min(200, bpm));

      const sens = (C.state.general.dropSens || 65) / 100;
      const energyThresh = 2.05 - sens * 0.6;
      const bassThresh = 0.85 - sens * 0.25;
      const isStrongDrop =
        Boolean(frame) &&
        hasRealAudio &&
        sens > 0.05 &&
        C.state.energy >= 30 &&
        typeof frame.energy === 'number' &&
        frame.energy >= energyThresh &&
        (frame.bass || 0) >= bassThresh;

      // AUTO PRESET (only when master AUTOPILOT is ON, strictly CHILL / MEDIUM / NRV)
      if (autopilotOn && C.state.autoPreset && hasRealAudio && frame) {
        const curName = (C.state.activePreset || '').toUpperCase();
        const isHighDrop =
          Boolean(frame) &&
          sens > 0.05 &&
          typeof frame.energy === 'number' &&
          frame.energy >= energyThresh &&
          (frame.bass || 0) >= bassThresh;

        if (isHighDrop && curName !== 'NRV' && now - lastAutoPresetSwitchMs >= 1500) {
          C._switchAutoPreset('NRV', now);
        } else if (now - lastAutoPresetSwitchMs >= 6000 && beatsSincePresetSwitch >= 8) {
          let wanted = curName;
          if (curName === 'CHILL') {
            if (smoothedIntensity > 72) wanted = 'NRV';
            else if (smoothedIntensity > 40) wanted = 'MEDIUM';
          } else if (curName === 'NRV') {
            if (smoothedIntensity < 32) wanted = 'CHILL';
            else if (smoothedIntensity < 62) wanted = 'MEDIUM';
          } else {
            if (smoothedIntensity < 32) wanted = 'CHILL';
            else if (smoothedIntensity > 72) wanted = 'NRV';
            else wanted = 'MEDIUM';
          }
          if (GVJ.BASE_PRESET_NAMES.indexOf(wanted) !== -1 && wanted !== curName) {
            C._switchAutoPreset(wanted, now);
          }
        }
      }

      if (autopilotOn) {
        if (C.state.layers.fond.auto.cutOnDrop && isStrongDrop && now - lastDropFondMs >= 3800) {
          lastDropFondMs = now;
          fondBeats = 0;
          C._stepFond(false);
        }

        const fxCfg = C.state.layers.filtres.fx;
        if (
          C.state.layers.filtres.enabled &&
          fxCfg.on &&
          (fxCfg.mode === 'drops' || fxCfg.mode === 'hybride') &&
          isStrongDrop &&
          now - lastDropFxMs >= 2200
        ) {
          const fxKey = C._pickAutoFx(true);
          if (fxKey) {
            lastDropFxMs = now;
            fxBeats = 0;
            const pad = GVJ.FX_PADS.find((p) => p.id === fxKey);
            const dur = pad && pad.strobeSafe ? pad.burstMs : Math.min(380, Math.max(180, Math.round(beatMs * 0.5)));
            C.triggerAutoFx(fxKey, dur);
          }
        }
      }

      // Single authoritative PLL beat clock (clockBeat) -> ZERO double-triggers!
      let isBeat = Boolean(frame && hasBeatClock && frame.clockBeat);
      if (!isBeat && !hasBeatClock && C.state.general.silentClock) {
        if (now - lastSilentBeatMs >= beatMs) {
          lastSilentBeatMs = now;
          isBeat = true;
        }
      } else if (isBeat) {
        lastSilentBeatMs = now;
      }

      if (!isBeat) return;
      if (now - lastAutoBeatMs < 180) return;
      lastAutoBeatMs = now;

      // Global 64-beat phrase counter (always active even when AUTOPILOT is OFF)
      beatsSincePresetSwitch += 1;
      C.beatCount = (C.beatCount % 64) + 1;
      if (C.beatCount === 1 || C.beatCount === 17 || C.beatCount === 33 || C.beatCount === 49) {
        C.beatPhraseFlashUntil = now + 180;
      }

      // Freeze all automatic beat switches when master AUTOPILOT is OFF
      if (!autopilotOn) return;

      if (pendingVideoSwitch) {
        pendingVideoSwitch = false;
        fondBeats = 0;
        C._stepFond(true);
      } else {
        fondBeats += 1;
        if (fondBeats >= effectiveBeats(C.state.layers.fond.auto.everyBeats)) {
          fondBeats = 0;
          C._stepFond(false);
        }
      }

      if (C.state.layers.symboles.enabled) {
        symBeats += 1;
        if (symBeats >= effectiveBeats(C.state.layers.symboles.auto.everyBeats)) {
          symBeats = 0;
          C._stepSymboles();
        }
      }

      if (C.state.layers.cyber.enabled) {
        cyberBeats += 1;
        if (cyberBeats >= effectiveBeats(C.state.layers.cyber.auto.everyBeats)) {
          cyberBeats = 0;
          C._stepCyber();
        }
      }

      if (C.state.layers.textures.enabled) {
        texBeats += 1;
        if (texBeats >= effectiveBeats(C.state.layers.textures.auto.everyBeats)) {
          texBeats = 0;
          C._stepTextures();
        }
      }

      if (C.state.layers.texte.enabled && C.state.layers.texte.content) {
        txtBeats += 1;
        if (txtBeats >= effectiveBeats(C.state.layers.texte.auto.everyBeats)) {
          txtBeats = 0;
          C._stepTexte();
        }
      }

      if (C.state.layers.filtres.enabled) {
        filtresBeats += 1;
        if (filtresBeats >= effectiveBeats(C.state.layers.filtres.auto.everyBeats)) {
          filtresBeats = 0;
          C._stepFiltres();
        }
      }

      const fxCfg = C.state.layers.filtres.fx;
      if (
        C.state.layers.filtres.enabled &&
        fxCfg.on &&
        (fxCfg.mode === 'beats' || fxCfg.mode === 'hybride')
      ) {
        const autoFxBaseBeats = Math.max(1, Math.round((C.state.layers.filtres.auto.everyBeats || 8) / 2));
        fxBeats += 1;
        if (fxBeats >= effectiveBeats(autoFxBaseBeats)) {
          fxBeats = 0;
          const density = (fxCfg.density || 75) / 100;
          const boost = C.state.energy >= 75 ? 1.2 : C.state.energy < 30 ? 0.45 : 1.0;
          if (Math.random() <= Math.min(1, density * boost)) {
            const fxKey = C._pickAutoFx(C.state.energy >= 75);
            if (fxKey) {
              const pad = GVJ.FX_PADS.find((p) => p.id === fxKey);
              const dur = pad && pad.strobeSafe ? pad.burstMs : Math.min(380, Math.max(180, Math.round(beatMs * 0.5)));
              C.triggerAutoFx(fxKey, dur);
            }
          }
        }
      }
    },

    markVideoEndedForTest() {
      pendingVideoSwitch = true;
    },
  };

  GVJ.Ctrl = C;
})(window.GVJ = window.GVJ || {});
