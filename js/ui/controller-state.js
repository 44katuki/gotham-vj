/**
 * GOTHAM VJ — contrôleur V2.0 : état, 100 % AUTOPILOT, slider maître d'énergie,
 * presets complets, pools cochables, textes sauvegardés et réordonnancement des 6 calques.
 */
(function (GVJ) {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const CALM_LAYOUTS = ['un', 'coins'];
  const CALM_SYM_ANIMS = ['fixe', 'derive'];
  const ENERGETIC_SYM_ANIMS = ['pulse', 'flash', 'glitch', 'defile'];
  const CALM_CYBER_ANIMS = ['fixe', 'derive', 'zoom'];
  const ENERGETIC_CYBER_ANIMS = ['pulse', 'flash', 'glitch', 'tourne'];
  const CALM_TEXT_ANIMS = ['fixe'];
  const ENERGETIC_TEXT_ANIMS = ['pulse', 'flash', 'glitch'];
  const CALM_TEX_ANIMS = ['fixe', 'derive'];
  const ENERGETIC_TEX_ANIMS = ['pulse', 'beat-flip', 'glitch'];
  const AGGRESSIVE_FX = ['strobe', 'glitchCut', 'zoomSlam', 'flash', 'flashWhite', 'blackCut'];

  const stateObj = GVJ.loadPersisted() || GVJ.defaultState();
  const assets = new GVJ.Assets();

  // Compteurs autopilote indépendants par calque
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

  const symHistory = [];
  const cyberHistory = [];
  let lastTexId = '';
  let lastFilterId = '';
  let lastFxId = '';
  let lastSymAnim = '';
  let lastCyberAnim = '';
  let lastTxtAnim = '';
  let lastTexAnim = '';

  const bus = new GVJ.SyncBus('controller', {
    onMessage: (msg) => {
      if (msg.type === 'hello' || msg.type === 'probe') {
        C.sendSnapshot();
      } else if (msg.type === 'video-ended') {
        if (C.state.layers.fond.active === msg.id) {
          pendingVideoSwitch = true;
        }
      }
    },
    onMode: () => {
      if (typeof C.updateStatus === 'function') C.updateStatus();
    },
  });

  if (GVJ.VideoFond) {
    GVJ.VideoFond.onEnded((fondId) => {
      if (C.state.layers.fond.active === fondId) {
        pendingVideoSwitch = true;
      }
    });
  }

  /** Multiplicateur de cadence piloté par le slider maître Énergie (0% -> ×3, 50% -> ×1, 100% -> ÷2). */
  function energyBeatMult(energy) {
    const e = Math.max(0, Math.min(100, typeof energy === 'number' ? energy : 50)) / 100;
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

  const C = {
    $: $,
    state: stateObj,
    assets: assets,
    bus: bus,
    /** Calque ouvert dans la colonne du milieu (`null` = Vue Générale Autopilot & Presets). */
    openLayer: null,
    currentVibe: 'chill',
    currentDrumScore: 0,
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

    // --- Navigation colonne du milieu --------------------------------------

    setOpenLayer(layerId) {
      if (!layerId || C.openLayer === layerId) {
        C.openLayer = null;
      } else if (GVJ.ALL_LAYERS.indexOf(layerId) !== -1) {
        C.openLayer = layerId;
      }
      C.render(true);
    },

    closeLayerView() {
      if (C.openLayer !== null) {
        C.openLayer = null;
        C.render(true);
      }
    },

    // --- Activation & réordonnancement des 6 calques -----------------------

    toggleLayerEnabled(layerId) {
      if (layerId === 'fond' || !C.state.layers[layerId]) return;
      const next = !C.state.layers[layerId].enabled;
      const patch = { layers: {} };
      patch.layers[layerId] = { enabled: next };
      C.commit(patch);
    },

    toggleLayerByVisualIndex(idx) {
      const id = C.state.layerOrder[idx];
      if (id) C.toggleLayerEnabled(id);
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

    nudgeLayer(layerId, delta) {
      if (layerId === 'fond') return;
      const order = C.state.layerOrder.slice();
      const idx = order.indexOf(layerId);
      const next = idx + delta;
      if (idx === -1 || next < 0 || next >= order.length) return;
      const tmp = order[next];
      order[next] = order[idx];
      order[idx] = tmp;
      C.commit({ layerOrder: order }, { snapshot: true });
    },

    // --- Helpers pools cochables -------------------------------------------

    isDynamicChecked(layerId, assetId) {
      const pool = C.state.layers[layerId].pool || {};
      return pool[assetId] !== false;
    },

    checkedAssets(layerId, assetType) {
      const list = C.assets.list(assetType);
      return list.filter((e) => C.isDynamicChecked(layerId, e.id)).map((e) => e.id);
    },

    toggleDynamicPool(layerId, assetId) {
      const cur = C.isDynamicChecked(layerId, assetId);
      const patch = { layers: {} };
      patch.layers[layerId] = { pool: {} };
      patch.layers[layerId].pool[assetId] = !cur;
      // Si on coche un asset et qu'aucun n'est actif, l'afficher immédiatement
      if (!cur && !C.state.layers[layerId].asset) {
        patch.layers[layerId].asset = assetId;
      }
      C.commit(patch);
    },

    setDynamicPoolAll(layerId, assetType, value) {
      const entries = C.assets.list(assetType);
      const pool = {};
      for (const e of entries) pool[e.id] = Boolean(value);
      const patch = { layers: {} };
      patch.layers[layerId] = { pool: pool };
      C.commit(patch, { snapshot: true });
    },

    setFixedPoolAll(layerId, ids, value) {
      const pool = {};
      for (const id of ids) pool[id] = Boolean(value);
      const patch = { layers: {} };
      patch.layers[layerId] = { pool: pool };
      C.commit(patch, { snapshot: true });
    },

    ensureDefaultAssets() {
      let changed = false;
      const overlays = C.assets.list('overlay');
      if (overlays.length && (!C.state.layers.textures.asset || !overlays.some((e) => e.id === C.state.layers.textures.asset))) {
        C.state.layers.textures.asset = overlays[0].id;
        changed = true;
      }
      const syms = C.assets.list('symbole');
      if (syms.length && !syms.some((e) => e.id === C.state.layers.symboles.asset)) {
        C.state.layers.symboles.asset = syms[0].id;
        changed = true;
      }
      const cgs = C.assets.list('cyber-graff');
      if (cgs.length && !cgs.some((e) => e.id === C.state.layers.cyber.asset)) {
        C.state.layers.cyber.asset = cgs[0].id;
        changed = true;
      }
      if (changed) C.sendSnapshot();
    },

    // --- Textes sauvegardés (DJs / Textes) ---------------------------------

    addAndApplyText(rawText) {
      const clean = (rawText || '').trim().slice(0, 120);
      if (!clean) return;
      const list = C.state.layers.texte.savedTexts.slice();
      const upper = clean.toUpperCase();
      if (!list.some((t) => t.toUpperCase() === upper)) {
        list.unshift(upper);
      }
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
      const upper = (text || '').trim().toUpperCase();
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
      const upper = (text || '').trim().toUpperCase();
      const list = C.state.layers.texte.savedTexts.filter((t) => t.toUpperCase() !== upper);
      const patch = { layers: { texte: { savedTexts: list } } };
      if (C.state.layers.texte.content.toUpperCase() === upper) {
        patch.layers.texte.content = '';
        patch.layers.texte.enabled = false;
      }
      C.commit(patch, { snapshot: true });
    },

    // --- Hold & Auto-FX (9 FX Pads) ----------------------------------------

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

    // --- Presets complets d'Autopilotage -----------------------------------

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

    loadPreset(presetId) {
      const presets = GVJ.loadPresets();
      const found = presets.find((p) => p.id === presetId);
      if (!found) return;
      const next = GVJ.sanitize(JSON.parse(JSON.stringify(found.state)));
      next.v = C.state.v + 1;
      next.activePreset = found.name;
      // Préserver la source audio et les périphériques actifs
      next.audio = Object.assign({}, C.state.audio);
      next.layers.fond.camera = Object.assign({}, C.state.layers.fond.camera);
      C.state = next;
      GVJ.saveState(C.state);
      C.resetCounters();
      C.sendSnapshot();
      C.render(true);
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

    // --- Moteur 100 % AUTOPILOT V2.0 ---------------------------------------

    resetCounters() {
      fondBeats = 0;
      symBeats = 0;
      cyberBeats = 0;
      texBeats = 0;
      txtBeats = 0;
      filtresBeats = 0;
      fxBeats = 0;
    },

    energyBeatMult: energyBeatMult,
    effectiveBeats: effectiveBeats,

    _stepFond(forceSwitchFromVideo) {
      const f = C.state.layers.fond;
      const allowed = GVJ.FOND_IDS.filter((id) => Boolean(f.pool[id]));
      if (!allowed.length) return;
      const others = allowed.filter((id) => id !== f.active);

      if (others.length) {
        // Si la vidéo vient de finir, la remettre à 0 pour sa prochaine apparition
        if (forceSwitchFromVideo && f.active.indexOf('video:') === 0 && GVJ.VideoFond) {
          GVJ.VideoFond.resetVideo(f.active);
        }
        const chosen = others[Math.floor(Math.random() * others.length)];
        C.commit({ layers: { fond: { active: chosen } } }, { snapshot: true });
      } else if (forceSwitchFromVideo && f.active.indexOf('video:') === 0) {
        // Vidéo seule cochée : redémarrer proprement à 0 au prochain beat
        if (GVJ.VideoFond) GVJ.VideoFond.resetVideo(f.active);
        C.commit(
          { layers: { fond: { videoResetSeq: (f.videoResetSeq || 0) + 1 } } },
          { snapshot: true },
        );
      }
    },

    _stepSymboles() {
      const s = C.state.layers.symboles;
      if (!s.enabled) return;
      const e = C.state.energy;
      const patch = {};

      if (s.auto.switchAsset) {
        const pool = C.checkedAssets('symboles', 'symbole');
        if (pool.length) {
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

      if (s.auto.varyLayout) {
        const layPool = e < 30 ? CALM_LAYOUTS : GVJ.LAYOUTS;
        patch.layout = pickDifferent(layPool, s.layout);
      } else if (e < 20 && (s.layout === 'six' || s.layout === 'neuf')) {
        patch.layout = 'un';
      }

      if (s.auto.varyAnim) {
        const animPool = e < 30 ? CALM_SYM_ANIMS : e >= 70 ? ENERGETIC_SYM_ANIMS : GVJ.SYMBOLE_ANIMS;
        const chosen = pickDifferent(animPool, lastSymAnim || s.anim);
        lastSymAnim = chosen;
        patch.anim = chosen;
      }

      if (s.auto.varyColor) {
        patch.color = pickDifferent(GVJ.COLORS, s.color);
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
        if (pool.length) {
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

      if (cy.auto.varyAnim) {
        const animPool = e < 30 ? CALM_CYBER_ANIMS : e >= 70 ? ENERGETIC_CYBER_ANIMS : GVJ.CYBER_ANIMS;
        const chosen = pickDifferent(animPool, lastCyberAnim || cy.anim);
        lastCyberAnim = chosen;
        patch.anim = chosen;
      }

      if (cy.auto.varyColor) {
        patch.color = pickDifferent(GVJ.COLORS, cy.color);
      }

      if (cy.auto.varyBlend) {
        const blendIds = GVJ.CYBER_BLENDS.map((b) => b.id);
        patch.blend = pickDifferent(blendIds, cy.blend);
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
        if (pool.length) {
          const chosen = pickDifferent(pool, lastTexId || tx.asset);
          lastTexId = chosen;
          patch.asset = chosen;
        }
      }

      if (tx.auto.varyAnim) {
        const animPool = e < 30 ? CALM_TEX_ANIMS : e >= 70 ? ENERGETIC_TEX_ANIMS : GVJ.TEXTURE_ANIMS;
        const chosen = pickDifferent(animPool, lastTexAnim || tx.anim);
        lastTexAnim = chosen;
        patch.anim = chosen;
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

      if (t.auto.varyLayout) {
        const layPool = e < 30 ? CALM_LAYOUTS : GVJ.LAYOUTS;
        patch.layout = pickDifferent(layPool, t.layout);
      }
      if (t.auto.varyAnim) {
        const animPool = e < 30 ? CALM_TEXT_ANIMS : e >= 70 ? ENERGETIC_TEXT_ANIMS : GVJ.TEXT_ANIMS;
        const chosen = pickDifferent(animPool, lastTxtAnim || t.anim);
        lastTxtAnim = chosen;
        patch.anim = chosen;
      }
      if (t.auto.varyColor) {
        patch.color = pickDifferent(GVJ.COLORS, t.color);
      }

      if (Object.keys(patch).length) {
        C.commit({ layers: { texte: patch } });
      }
    },

    _stepFiltres() {
      const fl = C.state.layers.filtres;
      if (!fl.enabled || !fl.auto.on) return;
      const checked = GVJ.FILTER_IDS.filter((id) => Boolean(fl.pool[id]));
      if (!checked.length) {
        if (fl.active !== null) C.commit({ layers: { filtres: { active: null } } });
        return;
      }
      // 20 % de chance de relâcher sans filtre si énergie < 65 % pour laisser respirer
      if (C.state.energy < 65 && fl.active && Math.random() < 0.2) {
        C.commit({ layers: { filtres: { active: null } } });
        return;
      }
      const chosen = pickDifferent(checked, lastFilterId || fl.active);
      lastFilterId = chosen;
      C.commit({ layers: { filtres: { active: chosen } } });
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

    /** Force un cycle global immédiat sur tous les calques actifs. */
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

    /**
     * Boucle 100 % AUTOPILOT V2.0 :
     *  - `hasRealAudio` distingue un vrai signal audio d'un Tap Tempo manuel sans son
     *    (évite qu'un Tap Tempo silencieux force AUTO ÉNERGIE vers CHILL).
     */
    tickAutopilot(frame, hasRealAudio, hasBeatClock) {
      const now = (frame && frame.t) || performance.now();

      if (frame && hasRealAudio && typeof frame.drumScore === 'number') {
        C.currentDrumScore = frame.drumScore;
        C.currentVibe = frame.vibe || 'groove';

        // AUTO ÉNERGIE : fait glisser le slider d'énergie en continu selon drumScore
        if (C.state.autoEnergy) {
          let targetEnergy;
          if (frame.drumScore < 0.3) {
            targetEnergy = 10 + (frame.drumScore / 0.3) * 15; // 10..25 %
          } else if (frame.drumScore < 0.68) {
            targetEnergy = 40 + ((frame.drumScore - 0.3) / 0.38) * 25; // 40..65 %
          } else {
            targetEnergy = 80 + ((frame.drumScore - 0.68) / 0.32) * 20; // 80..100 %
          }
          const nextEnergy = Math.round(C.state.energy + (targetEnergy - C.state.energy) * 0.14);
          if (nextEnergy !== C.state.energy && now - lastAutoEnergyCommitMs >= 220) {
            lastAutoEnergyCommitMs = now;
            C.commit({ energy: Math.max(0, Math.min(100, nextEnergy)) }, { silent: false });
          }
        }
      } else if (!hasRealAudio) {
        C.currentDrumScore = 0;
        C.currentVibe = 'chill';
      }

      const bpm = (frame && frame.bpm) || (C.state.audio && C.state.audio.manualBpm) || 125;
      const beatMs = 60000 / Math.max(60, Math.min(200, bpm));

      // Détection de drops (uniquement sur vrai signal audio + énergie >= 30 %)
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

      // Source de beat : audio / Tap PLL, ou horloge autonome si silence
      let isBeat = Boolean(frame && hasBeatClock && (frame.beat || frame.clockBeat));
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

      // PRIORITÉ 1 : fin de vidéo -> switch immédiat au tout prochain beat !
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

      // SYMBOLES (par blocs de beats modulés par Énergie)
      if (C.state.layers.symboles.enabled) {
        symBeats += 1;
        if (symBeats >= effectiveBeats(C.state.layers.symboles.auto.everyBeats)) {
          symBeats = 0;
          C._stepSymboles();
        }
      }

      // CYBER
      if (C.state.layers.cyber.enabled) {
        cyberBeats += 1;
        if (cyberBeats >= effectiveBeats(C.state.layers.cyber.auto.everyBeats)) {
          cyberBeats = 0;
          C._stepCyber();
        }
      }

      // TEXTURES
      if (C.state.layers.textures.enabled && (C.state.layers.textures.auto.on || C.state.layers.textures.auto.varyAnim)) {
        texBeats += 1;
        if (texBeats >= effectiveBeats(C.state.layers.textures.auto.everyBeats)) {
          texBeats = 0;
          C._stepTextures();
        }
      }

      // TEXTE
      const txtAuto = C.state.layers.texte.auto;
      if (
        C.state.layers.texte.enabled &&
        C.state.layers.texte.content &&
        (txtAuto.varyLayout || txtAuto.varyAnim || txtAuto.varyColor)
      ) {
        txtBeats += 1;
        if (txtBeats >= effectiveBeats(txtAuto.everyBeats)) {
          txtBeats = 0;
          C._stepTexte();
        }
      }

      // FILTRES
      if (C.state.layers.filtres.enabled && C.state.layers.filtres.auto.on) {
        filtresBeats += 1;
        if (filtresBeats >= effectiveBeats(C.state.layers.filtres.auto.everyBeats)) {
          filtresBeats = 0;
          C._stepFiltres();
        }
      }

      // RACK FX (en veille si énergie < 30 % et tous les pads autorisés sont agressifs)
      if (
        C.state.layers.filtres.enabled &&
        fxCfg.on &&
        (fxCfg.mode === 'beats' || fxCfg.mode === 'hybride')
      ) {
        fxBeats += 1;
        if (fxBeats >= effectiveBeats(fxCfg.everyBeats)) {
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
