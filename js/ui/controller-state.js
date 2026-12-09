/**
 * GOTHAM VJ — contrôleur : état, commits (sans double IPC), ciblage asset,
 * DJ rapide, sets et autopilote 4 piliers (Fonds, Assets, Filtres, FX) + profils.
 */
(function (GVJ) {
  'use strict';

  const $ = (id) => document.getElementById(id);

  /** Presets de filtres prêts à l'emploi. */
  const FILTER_PRESETS = [
    { name: 'GRUNGE', desc: 'TEXTURE_1 · Lumière tamisée · 30 %', asset: 'tex-1', filter: null, blend: 'soft-light', opacity: 0.3, beat: 'pulse' },
    { name: 'GRANIT', desc: 'TEXTURE_2 · Incrustation · 25 %', asset: 'tex-2', filter: null, blend: 'overlay', opacity: 0.25, beat: 'none' },
    { name: 'FUMÉE ROSE', desc: 'Halation rose · Éclaircir · 20 %', asset: null, filter: 'halation', blend: 'lighten', opacity: 0.2, beat: 'pulse' },
    { name: 'ANALOGIQUE', desc: 'VHS · Normal · 55 %', asset: null, filter: 'vhs', blend: 'source-over', opacity: 0.55, beat: 'glitch' },
    { name: 'CATHODIQUE', desc: 'Scanlines · Produit · 20 %', asset: null, filter: 'scanlines', blend: 'multiply', opacity: 0.2, beat: 'none' },
    { name: "BAIN D'ENCRE", desc: 'Encloué · Normal · 70 %', asset: null, filter: 'encloue', blend: 'source-over', opacity: 0.7, beat: 'drift' },
  ];

  /** Combinaisons cohérentes (1 à 2 filtres max) pour l'autopilote filtres. */
  const AUTO_FILTER_COMBOS = [
    [{ filter: 'scanlines', blend: 'multiply', opacity: 0.22 }],
    [{ filter: 'aberration', blend: 'source-over', opacity: 0.55 }],
    [{ filter: 'grain', blend: 'source-over', opacity: 0.42 }, { filter: 'lignes', blend: 'multiply', opacity: 0.28 }],
    [{ filter: 'vhs', blend: 'source-over', opacity: 0.5 }],
    [{ filter: 'halation', blend: 'lighten', opacity: 0.24 }],
    [{ filter: 'teinte-rose', blend: 'overlay', opacity: 0.42 }, { filter: 'scanlines', blend: 'multiply', opacity: 0.18 }],
    [{ filter: 'noir', blend: 'source-over', opacity: 0.85 }, { filter: 'grain', blend: 'source-over', opacity: 0.35 }],
    [{ filter: 'bandes', blend: 'multiply', opacity: 0.32 }],
    [{ filter: 'teinte-blanc', blend: 'soft-light', opacity: 0.3 }],
    [],
  ];

  const stateObj = GVJ.loadPersisted() || GVJ.defaultState();
  const assets = new GVJ.Assets();
  const bus = new GVJ.SyncBus('controller', {
    onMessage: (msg) => {
      if (msg.type === 'hello' || msg.type === 'probe') C.sendSnapshot();
    },
    onMode: () => {
      if (typeof C.updateStatus === 'function') C.updateStatus();
    },
  });

  /** Au démarrage, sélectionne en priorité une couche d'asset plutôt que texte. */
  function initialSelectedId(layers) {
    const firstAsset = layers.find((l) => GVJ.ASSET_KINDS.indexOf(l.kind) !== -1);
    if (firstAsset) return firstAsset.id;
    return layers.length ? layers[layers.length - 1].id : '';
  }

  // Compteurs autopilote indépendants par pilier
  let fondsBeatCount = 0;
  let filtresBeatCount = 0;
  let fxBeatCount = 0;
  let lastAutoBeatMs = -1e9;
  let lastDropCutMs = -1e9;
  let lastDropFxMs = -1e9;
  let lastComboIdx = -1;
  let lastFxIdx = -1;
  let autoFxSeq = 0;
  let autoFxTimer = 0;
  const layerBeatCounts = new Map();
  const layerAssetHistory = new Map();

  const C = {
    $: $,
    FILTER_PRESETS: FILTER_PRESETS,
    state: stateObj,
    assets: assets,
    bus: bus,
    selectedLayerId: initialSelectedId(stateObj.layers),
    panelLayerId: '',
    activeTab: 'scenes',
    textStyle: 'plein',
    lastSnapshot: 0,
    sceneCards: [],
    render: function () {},
    updateStatus: function () {},
    refreshSets: function () {},

    /**
     * Applique un patch et synchronise.
     * Si `options.snapshot` est vrai, n'envoie QUE le snapshot (évite le double envoi IPC).
     */
    commit(patch, options) {
      C.state.v += 1;
      GVJ.applyPatch(C.state, patch);
      GVJ.saveState(C.state);
      if (options && options.snapshot) {
        C.sendSnapshot();
      } else {
        C.bus.send({ type: 'patch', v: C.state.v, patch: patch });
      }
      C.render();
    },

    sendSnapshot() {
      C.bus.send({ type: 'snapshot', state: C.state });
      C.lastSnapshot = performance.now();
    },

    updateLayers(mutate) {
      const layers = C.state.layers.map((layer) => Object.assign({}, layer));
      mutate(layers);
      C.commit({ layers: layers.slice(0, GVJ.MAX_LAYERS) }, { snapshot: true });
    },

    layerById(id) {
      return C.state.layers.find((layer) => layer.id === id) || null;
    },

    selectedLayer() {
      return C.layerById(C.selectedLayerId) || C.state.layers[C.state.layers.length - 1] || null;
    },

    /**
     * Ciblage intelligent pour l'onglet ASSETS (Disposition / Animation / Couleur) :
     * si le calque sélectionné est un asset, le renvoie ; sinon cible le premier
     * calque d'asset visible (ou existant).
     */
    targetAssetLayer(autoSelect) {
      const sel = C.selectedLayer();
      if (sel && GVJ.ASSET_KINDS.indexOf(sel.kind) !== -1) return sel;
      const target =
        C.state.layers.find((l) => l.visible && GVJ.ASSET_KINDS.indexOf(l.kind) !== -1) ||
        C.state.layers.find((l) => GVJ.ASSET_KINDS.indexOf(l.kind) !== -1) ||
        null;
      if (target && autoSelect) {
        C.selectedLayerId = target.id;
        C.panelLayerId = '';
      }
      return target;
    },

    patchAssetTarget(patch) {
      const target = C.targetAssetLayer(true);
      if (!target) return null;
      C.updateLayers((layers) => {
        for (const item of layers) {
          if (item.id === target.id) Object.assign(item, patch);
        }
      });
      return target;
    },

    layerLabel(layer) {
      if (layer.kind === 'filtre') {
        return layer.asset ? C.assets.name(layer.asset) : GVJ.FILTER_LABELS[layer.filter] || 'Filtre';
      }
      if (layer.kind === 'texte') {
        return layer.content || (layer.dj ? 'DJ (vide)' : 'Vide');
      }
      return layer.asset ? C.assets.name(layer.asset) : 'Vide';
    },

    firstAssetOf(kind) {
      const map = { logo: 'logo', symbole: 'symbole', cyber: 'cyber', graff: 'graff' };
      const type = map[kind];
      if (!type) return null;
      const list = C.assets.list(type);
      return list.length ? list[0].id : null;
    },

    selectScene(id, instant) {
      if (C.state.scene.id === id) return;
      const patch = { scene: { id: id, prev: C.state.scene.id, instant: Boolean(instant) } };
      C.commit(patch, { snapshot: true });
      C.state.scene.instant = false;
    },

    addLayer(kind, overrides) {
      if (C.state.layers.length >= GVJ.MAX_LAYERS) return null;
      if (kind === 'filtre' && C.state.layers.filter((l) => l.kind === 'filtre').length >= GVJ.MAX_FILTERS) {
        return null;
      }
      const layer = GVJ.makeLayer(kind, overrides || {});
      if (GVJ.ASSET_KINDS.indexOf(kind) !== -1 && !layer.asset) {
        layer.asset = C.firstAssetOf(kind);
      }
      C.updateLayers((layers) => {
        layers.push(layer);
      });
      C.selectedLayerId = layer.id;
      C.panelLayerId = '';
      C.render(true);
      return layer;
    },

    removeLayer(id) {
      C.updateLayers((layers) => {
        const index = layers.findIndex((layer) => layer.id === id);
        if (index >= 0) layers.splice(index, 1);
      });
      layerBeatCounts.delete(id);
      layerAssetHistory.delete(id);
      if (C.selectedLayerId === id) {
        C.selectedLayerId = initialSelectedId(C.state.layers);
        C.panelLayerId = '';
      }
      C.render(true);
    },

    moveLayer(id, dir) {
      C.updateLayers((layers) => {
        const index = layers.findIndex((layer) => layer.id === id);
        const next = index + dir;
        if (index < 0 || next < 0 || next >= layers.length) return;
        const moved = layers.splice(index, 1)[0];
        layers.splice(next, 0, moved);
      });
    },

    toggleVisible(id) {
      C.updateLayers((layers) => {
        for (const layer of layers) {
          if (layer.id === id) layer.visible = !layer.visible;
        }
      });
    },

    selectLayer(id) {
      C.selectedLayerId = id;
      C.panelLayerId = '';
      C.render(true);
    },

    patchSelected(patch) {
      const layer = C.selectedLayer();
      if (!layer) return;
      C.updateLayers((layers) => {
        for (const item of layers) {
          if (item.id === layer.id) Object.assign(item, patch);
        }
      });
    },

    // --- FX Pads : Hold manuel & Auto-FX burst -----------------------------

    setHold(key, active) {
      const current = Boolean(C.state.master.hold && C.state.master.hold[key]);
      if (current === active) return;
      const holdPatch = {};
      holdPatch[key] = active;
      C.commit({ master: { hold: holdPatch } });
    },

    releaseAllHolds() {
      const hold = C.state.master.hold || {};
      let any = false;
      for (const id of GVJ.FX_PAD_IDS) {
        if (hold[id]) {
          any = true;
          break;
        }
      }
      if (any) C.commit({ master: { hold: GVJ.emptyHold() } });
    },

    /** Déclenche un court burst FX (Autopilote FX ou touche Numpad +). */
    triggerAutoFx(fxKey, durationMs) {
      const pad = GVJ.FX_PADS.find((p) => p.id === fxKey);
      if (!pad) return;
      const ms = Math.max(80, Math.min(1200, Math.round(durationMs || pad.burstMs || 240)));
      autoFxSeq += 1;
      const seq = autoFxSeq;
      if (autoFxTimer) window.clearTimeout(autoFxTimer);
      C.commit({ master: { autoFx: { key: fxKey, seq: seq, durationMs: ms } } });
      autoFxTimer = window.setTimeout(() => {
        if (C.state.master.autoFx && C.state.master.autoFx.seq === seq) {
          C.commit({ master: { autoFx: { key: null, seq: seq, durationMs: 0 } } });
        }
      }, ms);
    },

    // --- DJ EN COURS (changement en 2 s, protégé de l'autopilote) ----------

    findDjLayer() {
      return C.state.layers.find((layer) => layer.dj) || null;
    },

    setDjName(name, showNow) {
      const clean = String(name || '').slice(0, 80);
      const existing = C.findDjLayer();
      const shouldShow = typeof showNow === 'boolean' ? showNow : C.state.dj.visible;

      if (existing) {
        const layers = C.state.layers.map((l) => Object.assign({}, l));
        for (const layer of layers) {
          if (layer.id === existing.id) {
            layer.content = clean;
            if (typeof showNow === 'boolean') layer.visible = showNow;
          }
        }
        C.commit({ dj: { name: clean, visible: shouldShow }, layers: layers }, { snapshot: true });
        return;
      }

      if (shouldShow && clean) {
        const layers = C.state.layers.map((l) => Object.assign({}, l));
        const emptyText = layers.find((l) => l.kind === 'texte' && !l.content);
        if (emptyText) {
          emptyText.dj = true;
          emptyText.content = clean;
          emptyText.visible = true;
          emptyText.style = 'inverse';
          emptyText.pos = 'bottom';
        } else if (layers.length < GVJ.MAX_LAYERS) {
          layers.push(
            GVJ.makeLayer('texte', {
              dj: true,
              content: clean,
              visible: true,
              style: 'inverse',
              pos: 'bottom',
              scale: 0.95,
              scaleY: 1.15,
            }),
          );
        }
        C.commit({ dj: { name: clean, visible: true }, layers: layers }, { snapshot: true });
        return;
      }

      C.commit({ dj: { name: clean, visible: shouldShow } });
    },

    toggleDjVisible(inputName) {
      const name = typeof inputName === 'string' ? inputName.trim() : (C.state.dj.name || '').trim();
      const nextVisible = !C.state.dj.visible;
      if (nextVisible && !name) return;
      C.setDjName(name, nextVisible);
    },

    // --- Filtres -----------------------------------------------------------

    toggleFilter(filterId) {
      const existing = C.state.layers.find((layer) => layer.kind === 'filtre' && layer.filter === filterId);
      if (existing) {
        C.removeLayer(existing.id);
        return;
      }
      const filters = C.state.layers.filter((layer) => layer.kind === 'filtre');
      if (filters.length >= GVJ.MAX_FILTERS) C.removeLayer(filters[0].id);
      const isTint = filterId.indexOf('teinte') === 0;
      C.addLayer('filtre', {
        filter: filterId,
        asset: null,
        blend:
          filterId === 'teinte-rose'
            ? 'overlay'
            : filterId === 'teinte-noir'
              ? 'multiply'
              : isTint
                ? 'soft-light'
                : 'source-over',
        opacity: isTint ? 0.5 : 0.55,
      });
    },

    applyFilterPreset(preset) {
      const same = C.state.layers.find(
        (layer) => layer.kind === 'filtre' && layer.filter === preset.filter && layer.asset === preset.asset,
      );
      if (same) {
        C.removeLayer(same.id);
        return;
      }
      const filters = C.state.layers.filter((layer) => layer.kind === 'filtre');
      if (filters.length >= GVJ.MAX_FILTERS) {
        const oldest = filters[0];
        C.updateLayers((layers) => {
          for (const layer of layers) {
            if (layer.id === oldest.id) {
              layer.asset = preset.asset;
              layer.filter = preset.filter;
              layer.blend = preset.blend;
              layer.opacity = preset.opacity;
              layer.beat = preset.beat;
              layer.visible = true;
            }
          }
        });
        C.selectedLayerId = oldest.id;
        C.panelLayerId = '';
        C.render(true);
        return;
      }
      C.addLayer('filtre', {
        asset: preset.asset,
        filter: preset.filter,
        blend: preset.blend,
        opacity: preset.opacity,
        beat: preset.beat,
      });
    },

    // --- Sets --------------------------------------------------------------

    ensureDemoSets() {
      const existing = GVJ.loadSets();
      if (existing.length) {
        let dirty = false;
        for (const set of existing) {
          if (set && set.state && set.state.scene && set.state.scene.id === 'skyline') {
            set.state.scene.id = 'grunge';
            dirty = true;
          }
        }
        if (dirty) GVJ.saveSets(existing);
        return;
      }

      const mk = (scene, layers, extra) => {
        const base = GVJ.defaultState();
        base.scene.id = scene;
        base.layers = layers.map((layer) => GVJ.makeLayer(layer.kind, layer));
        base.reactivity = extra.reactivity;
        base.master.punch = extra.punch;
        base.master.autopilot.on = extra.autopilot;
        base.master.autopilot.fonds = true;
        base.master.autopilot.assets = Boolean(extra.autoAssets);
        base.master.autopilot.fx = Boolean(extra.autoFx);
        return GVJ.sanitize(base);
      };

      const sets = [
        {
          name: 'OPEN MIC',
          at: Date.now(),
          state: mk(
            'particles',
            [
              { kind: 'logo', asset: 'logo-no-text', pos: 'center', scale: 0.42, opacity: 0.95, anim: 'pulse', autoSwitch: true, autoBeats: 16 },
              { kind: 'symbole', asset: 'sym-04', pos: 'br', scale: 0.28, opacity: 0.85, autoSwitch: true, autoBeats: 8 },
              { kind: 'texte', content: 'GOTHAM', pos: 'bottom', style: 'plein', scale: 1, scaleY: 1.15 },
            ],
            { reactivity: 58, punch: false, autopilot: false, autoAssets: false, autoFx: false },
          ),
        },
        {
          name: 'DJ SET',
          at: Date.now(),
          state: mk(
            'grunge',
            [
              { kind: 'logo', asset: 'logo-no-text', pos: 'center', scale: 0.44, opacity: 0.95, anim: 'pulse', autoSwitch: true, autoBeats: 8, autoPool: 'mixed', autoVary: true },
              { kind: 'symbole', asset: 'sym-09', layout: 'coins', scale: 0.34, opacity: 0.85, anim: 'derive', autoSwitch: true, autoBeats: 4 },
              { kind: 'filtre', asset: 'tex-1', blend: 'soft-light', opacity: 0.28, beat: 'pulse' },
            ],
            { reactivity: 80, punch: true, autopilot: true, autoAssets: true, autoFx: true },
          ),
        },
        {
          name: 'CLOSING',
          at: Date.now(),
          state: mk(
            'grunge',
            [
              { kind: 'logo', asset: 'logo-soundsystem', pos: 'center', scale: 0.55, opacity: 1, anim: 'glitch', autoSwitch: true, autoBeats: 16 },
              { kind: 'filtre', filter: 'vhs', blend: 'source-over', opacity: 0.45, beat: 'glitch' },
              { kind: 'filtre', filter: 'scanlines', blend: 'multiply', opacity: 0.16 },
            ],
            { reactivity: 88, punch: false, autopilot: true, autoAssets: true, autoFx: true },
          ),
        },
      ];
      GVJ.saveSets(sets);
    },

    saveSet() {
      const input = $('set-name');
      const name =
        ((input && input.value) || '').trim() ||
        'SET ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const sets = GVJ.loadSets();
      const snapshot = GVJ.sanitize(JSON.parse(JSON.stringify(C.state)));
      snapshot.set = name;
      const existing = sets.findIndex((set) => set.name.toLowerCase() === name.toLowerCase());
      const entry = { name: name, at: Date.now(), state: snapshot };
      if (existing >= 0) sets[existing] = entry;
      else sets.push(entry);
      GVJ.saveSets(sets);
      if (input) input.value = '';
      C.commit({ set: name }, { snapshot: true });
      C.refreshSets();
    },

    loadSet(index) {
      const sets = GVJ.loadSets();
      const set = sets[index];
      if (!set) return;
      const next = GVJ.sanitize(JSON.parse(JSON.stringify(set.state)));
      next.v = C.state.v + 1;
      next.set = set.name;
      if (C.state.dj && C.state.dj.name && !next.dj.name) {
        next.dj = Object.assign({}, C.state.dj);
      }
      C.state = next;
      GVJ.saveState(C.state);
      C.sendSnapshot();
      C.selectedLayerId = initialSelectedId(C.state.layers);
      C.panelLayerId = '';
      C.render(true);
      C.updateStatus();
    },

    deleteSet(index) {
      const next = GVJ.loadSets();
      next.splice(index, 1);
      GVJ.saveSets(next);
      C.refreshSets();
    },

    exportSet() {
      const box = $('set-io');
      if (box) box.value = JSON.stringify(GVJ.sanitize(JSON.parse(JSON.stringify(C.state))), null, 1);
    },

    importSet() {
      const box = $('set-io');
      const text = box && box.value;
      if (!text) return;
      try {
        const parsed = JSON.parse(text);
        const next = GVJ.sanitize(parsed);
        next.v = C.state.v + 1;
        C.state = next;
        GVJ.saveState(C.state);
        C.sendSnapshot();
        C.selectedLayerId = initialSelectedId(C.state.layers);
        C.panelLayerId = '';
        C.render(true);
      } catch (error) {
        box.value = 'JSON invalide : ' + error.message;
      }
    },

    // --- Autopilote 4 piliers (Fonds / Assets / Filtres / FX) + 3 profils --

    applyAutopilotProfile(profileKey) {
      const p = GVJ.AUTOPILOT_PROFILES[profileKey];
      if (!p) return;
      C.resetAutopilotCounters();
      C.commit({
        master: {
          autopilot: {
            profile: profileKey,
            everyBeats: p.everyBeats,
            assetsEveryBeats: p.assetsEveryBeats,
            filtresEveryBeats: p.filtresEveryBeats,
            fxEveryBeats: p.fxEveryBeats,
            fxMode: p.fxMode,
            reactDrops: p.reactDrops,
          },
        },
      });
    },

    resetAutopilotCounters() {
      fondsBeatCount = 0;
      filtresBeatCount = 0;
      fxBeatCount = 0;
      layerBeatCounts.clear();
    },

    /** Progression 0..1 vers le prochain changement automatique (barre visuelle). */
    autopilotProgress() {
      const auto = C.state.master.autopilot;
      if (!auto || !auto.on) return 0;
      if (auto.fonds) return Math.min(1, fondsBeatCount / Math.max(1, auto.everyBeats || 16));
      if (auto.fx) return Math.min(1, fxBeatCount / Math.max(1, auto.fxEveryBeats || 8));
      if (auto.filtres) return Math.min(1, filtresBeatCount / Math.max(1, auto.filtresEveryBeats || 16));
      return 0;
    },

    _pickNextScene(includeCamera) {
      const ids = GVJ.Scenes.ids().filter((id) => {
        if (id === C.state.scene.id) return false;
        if (!includeCamera && id === 'camera') return false;
        return true;
      });
      if (!ids.length) return null;
      return ids[Math.floor(Math.random() * ids.length)];
    },

    _poolForLayer(layer, globalPool) {
      const mode = layer.autoPool || globalPool || 'same';
      if (mode === 'mixed') {
        const mixed = [];
        for (const kind of GVJ.ASSET_KINDS) {
          const list = C.assets.list(kind);
          for (const entry of list) {
            if (C.assets.image(entry.id) || C.assets.hasMask(entry.id)) {
              mixed.push(entry.id);
            }
          }
        }
        return mixed;
      }
      return C.assets
        .list(layer.kind)
        .filter((entry) => C.assets.image(entry.id) || C.assets.hasMask(entry.id))
        .map((entry) => entry.id);
    },

    _pickNextAsset(layer, pool) {
      if (!pool.length) return null;
      if (pool.length === 1) return pool[0];
      const history = layerAssetHistory.get(layer.id) || [];
      const blocked = new Set(history);
      if (layer.asset) blocked.add(layer.asset);

      let candidates = pool.filter((id) => !blocked.has(id));
      if (!candidates.length) candidates = pool.filter((id) => id !== layer.asset);
      if (!candidates.length) candidates = pool;

      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      const nextHist = history.slice(-1);
      if (layer.asset) nextHist.push(layer.asset);
      layerAssetHistory.set(layer.id, nextHist.slice(-2));
      return chosen;
    },

    _applyAutoFilterCombo() {
      if (C.state.master.bypassFx) return;
      let idx = Math.floor(Math.random() * AUTO_FILTER_COMBOS.length);
      if (idx === lastComboIdx) idx = (idx + 1) % AUTO_FILTER_COMBOS.length;
      lastComboIdx = idx;
      const combo = AUTO_FILTER_COMBOS[idx];

      C.updateLayers((layers) => {
        const kept = layers.filter((layer) => layer.kind !== 'filtre');
        const room = Math.max(0, GVJ.MAX_LAYERS - kept.length);
        const count = Math.min(room, Math.min(2, combo.length));
        for (let i = 0; i < count; i += 1) {
          const spec = combo[i];
          kept.push(
            GVJ.makeLayer('filtre', {
              filter: spec.filter,
              asset: null,
              blend: spec.blend || 'source-over',
              opacity: spec.opacity || 0.45,
              visible: true,
            }),
          );
        }
        layers.length = 0;
        for (const l of kept) layers.push(l);
      });
    },

    _pickAutoFx(preferImpact) {
      const pool = (C.state.master.autopilot && C.state.master.autopilot.fxPool) || {};
      const impactList = ['zoomSlam', 'invert', 'glitchCut', 'flash', 'flashWhite'];
      let allowed = GVJ.FX_PAD_IDS.filter((id) => Boolean(pool[id]));
      if (preferImpact) {
        const impacts = allowed.filter((id) => impactList.indexOf(id) !== -1);
        if (impacts.length) allowed = impacts;
      }
      if (!allowed.length) return null;
      let idx = Math.floor(Math.random() * allowed.length);
      if (allowed.length > 1 && idx === lastFxIdx) idx = (idx + 1) % allowed.length;
      lastFxIdx = idx;
      return allowed[idx];
    },

    tickAutopilot(frame) {
      const auto = C.state.master.autopilot;
      if (!auto || !auto.on) {
        C.resetAutopilotCounters();
        return;
      }
      if (!frame) return;

      const now = frame.t || performance.now();
      const beatMs = 60000 / Math.max(60, Math.min(200, frame.bpm || 125));
      const isStrongDrop =
        typeof frame.energy === 'number' && frame.energy >= 1.62 && (frame.bass || 0) >= 0.7;

      // Drop -> changement de fond en Cut sec si activé
      if (auto.fonds && auto.reactDrops && isStrongDrop && now - lastDropCutMs >= 4500) {
        const nextScene = C._pickNextScene(auto.includeCamera);
        if (nextScene) {
          lastDropCutMs = now;
          fondsBeatCount = 0;
          C.selectScene(nextScene, true);
        }
      }

      // Pilier 4 (mode Drops / Hybride) : impact FX sur gros pic d'énergie
      if (
        auto.fx &&
        (auto.fxMode === 'drops' || auto.fxMode === 'hybride') &&
        isStrongDrop &&
        now - lastDropFxMs >= 2600
      ) {
        const fxKey = C._pickAutoFx(true);
        if (fxKey) {
          lastDropFxMs = now;
          fxBeatCount = 0;
          const pad = GVJ.FX_PADS.find((p) => p.id === fxKey);
          const dur = pad && pad.strobeSafe ? pad.burstMs : Math.min(380, Math.max(180, Math.round(beatMs * 0.5)));
          C.triggerAutoFx(fxKey, dur);
        }
      }

      const isBeat = Boolean(frame.beat || frame.clockBeat);
      if (!isBeat) return;
      if (now - lastAutoBeatMs < 180) return;
      lastAutoBeatMs = now;

      // Pilier 1 : FONDS
      if (auto.fonds) {
        fondsBeatCount += 1;
        if (fondsBeatCount >= (auto.everyBeats || 16)) {
          fondsBeatCount = 0;
          const nextScene = C._pickNextScene(auto.includeCamera);
          if (nextScene) C.selectScene(nextScene, false);
        }
      }

      // Pilier 2 : ASSETS (protection absolue du nom du DJ et des calques texte)
      const assetLayers = C.state.layers.filter(
        (layer) => layer.visible && !layer.dj && GVJ.ASSET_KINDS.indexOf(layer.kind) !== -1,
      );
      if (assetLayers.length) {
        const hasExplicitAuto = assetLayers.some((l) => l.autoSwitch);
        const toMutate = [];
        for (const layer of assetLayers) {
          const activeForLayer = layer.autoSwitch || (auto.assets && !hasExplicitAuto);
          if (!activeForLayer) continue;
          const interval = layer.autoSwitch ? layer.autoBeats || 8 : auto.assetsEveryBeats || 8;
          const count = (layerBeatCounts.get(layer.id) || 0) + 1;
          if (count >= interval) {
            layerBeatCounts.set(layer.id, 0);
            toMutate.push(layer);
          } else {
            layerBeatCounts.set(layer.id, count);
          }
        }

        if (toMutate.length) {
          const mutateIds = new Set(toMutate.map((l) => l.id));
          C.updateLayers((layers) => {
            for (const layer of layers) {
              if (!mutateIds.has(layer.id)) continue;
              if (layer.dj || GVJ.ASSET_KINDS.indexOf(layer.kind) === -1) continue;
              const pool = C._poolForLayer(layer, auto.assetsPool);
              const nextAsset = C._pickNextAsset(layer, pool);
              if (nextAsset) layer.asset = nextAsset;
              const vary = layer.autoSwitch ? layer.autoVary : auto.assetsVary;
              if (vary) {
                layer.layout = GVJ.LAYOUTS[Math.floor(Math.random() * GVJ.LAYOUTS.length)];
                layer.anim = GVJ.ANIMS[Math.floor(Math.random() * GVJ.ANIMS.length)];
              }
            }
          });
        }
      }

      // Pilier 3 : FILTRES
      if (auto.filtres && !C.state.master.bypassFx) {
        filtresBeatCount += 1;
        if (filtresBeatCount >= (auto.filtresEveryBeats || 16)) {
          filtresBeatCount = 0;
          C._applyAutoFilterCombo();
        }
      }

      // Pilier 4 : FX PADS sur grille de beats (modes Beats / Hybride)
      if (auto.fx && (auto.fxMode === 'beats' || auto.fxMode === 'hybride')) {
        fxBeatCount += 1;
        if (fxBeatCount >= (auto.fxEveryBeats || 8)) {
          fxBeatCount = 0;
          const fxKey = C._pickAutoFx(false);
          if (fxKey) {
            const pad = GVJ.FX_PADS.find((p) => p.id === fxKey);
            const dur =
              pad && pad.strobeSafe
                ? pad.burstMs
                : Math.min(380, Math.max(180, Math.round(beatMs * 0.5)));
            C.triggerAutoFx(fxKey, dur);
          }
        }
      }
    },
  };

  GVJ.Ctrl = C;
})(window.GVJ = window.GVJ || {});
