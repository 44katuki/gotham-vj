/**
 * GOTHAM VJ — contrôleur : état, commits sans double IPC, DJ atomique, sets
 * et moteur AUTOPILOT v0.6.0 (4 piliers + horloge autonome si silence + skip immédiat).
 */
(function (GVJ) {
  'use strict';

  const $ = (id) => document.getElementById(id);

  /** Presets de filtres prêts à l'emploi (100 % MAJUSCULES). */
  const FILTER_PRESETS = [
    { name: 'GRUNGE TEX', desc: 'TEXTURE 1 · OVERLAY · 30 %', asset: 'tex-1', filter: null, blend: 'overlay', opacity: 0.3, beat: 'pulse' },
    { name: 'GRANIT', desc: 'TEXTURE 2 · SUPERPOS. · 25 %', asset: 'tex-2', filter: null, blend: 'screen', opacity: 0.25, beat: 'none' },
    { name: 'FUMÉE ROSE', desc: 'HALATION · ÉCLAIRCIR · 22 %', asset: null, filter: 'halation', blend: 'lighten', opacity: 0.22, beat: 'pulse' },
    { name: 'ANALOGIQUE', desc: 'VHS · NORMAL · 55 %', asset: null, filter: 'vhs', blend: 'source-over', opacity: 0.55, beat: 'glitch' },
    { name: 'CATHODIQUE', desc: 'SCANLINES · PRODUIT · 22 %', asset: null, filter: 'scanlines', blend: 'multiply', opacity: 0.22, beat: 'none' },
    { name: "BAIN D'ENCRE", desc: 'ENCLOUÉ · NORMAL · 70 %', asset: null, filter: 'encloue', blend: 'source-over', opacity: 0.7, beat: 'drift' },
  ];

  /** Combinaisons cohérentes pour l'Autopilote Filtres. */
  const AUTO_FILTER_COMBOS = [
    [{ filter: 'scanlines', blend: 'multiply', opacity: 0.22 }],
    [{ filter: 'aberration', blend: 'source-over', opacity: 0.55 }],
    [{ filter: 'grain', blend: 'source-over', opacity: 0.4 }, { filter: 'lignes', blend: 'multiply', opacity: 0.25 }],
    [{ filter: 'vhs', blend: 'source-over', opacity: 0.5 }],
    [{ filter: 'halation', blend: 'lighten', opacity: 0.24 }],
    [{ filter: 'teinte-rose', blend: 'overlay', opacity: 0.4 }, { filter: 'scanlines', blend: 'multiply', opacity: 0.18 }],
    [{ filter: 'noir', blend: 'source-over', opacity: 0.85 }, { filter: 'grain', blend: 'source-over', opacity: 0.32 }],
    [{ filter: 'bandes', blend: 'multiply', opacity: 0.3 }],
    [],
  ];

  const CG_AUTO_BLENDS = ['overlay', 'difference', 'mask', 'exclusion', 'screen', 'source-over'];
  const SYM_AUTO_COLORS = ['pink', 'white', 'black', 'auto'];
  const CALM_ANIMS = ['fixe', 'derive', 'tourne'];
  const KICK_ANIMS = ['pulse', 'glitch', 'flash', 'defile'];
  const CALM_LAYOUTS = ['un', 'coins'];
  const KICK_LAYOUTS = ['coins', 'six', 'huit', 'neuf'];
  const AGGRESSIVE_FX = ['strobe', 'glitchCut', 'zoomSlam', 'flash', 'flashWhite', 'blackCut'];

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

  function initialSelectedId(layers) {
    const firstSym = layers.find((l) => l.kind === 'symbole');
    if (firstSym) return firstSym.id;
    const firstAsset = layers.find((l) => GVJ.ASSET_KINDS.indexOf(l.kind) !== -1);
    if (firstAsset) return firstAsset.id;
    return layers.length ? layers[layers.length - 1].id : '';
  }

  // Compteurs autopilote indépendants par pilier
  let fondsBeatCount = 0;
  let symBeatCount = 0;
  let animBeatCount = 0;
  let cgBeatCount = 0;
  let overlayBeatCount = 0;
  let filtresBeatCount = 0;
  let fxBeatCount = 0;
  let chillBeatParity = false;
  let lastAutoAnim = '';
  let lastAutoOverlayId = '';
  let lastAutoBeatMs = -1e9;
  let lastSilentBeatMs = -1e9;
  let lastDropColorMs = -1e9;
  let lastDropFxMs = -1e9;
  let lastComboIdx = -1;
  let lastFxIdx = -1;
  let autoFxTimer = 0;
  let lastAutoSeq = 0;
  const layerAssetHistory = new Map();

  const C = {
    $: $,
    FILTER_PRESETS: FILTER_PRESETS,
    state: stateObj,
    assets: assets,
    bus: bus,
    selectedLayerId: initialSelectedId(stateObj.layers),
    panelLayerId: '',
    activeTab: 'autopilot',
    currentVibe: 'chill',
    currentDrumScore: 0,
    lastSnapshot: 0,
    sceneCards: [],
    render: function () {},
    updateStatus: function () {},
    refreshSets: function () {},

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

    updateLayers(mutate, extraPatch) {
      const layers = C.state.layers.map((layer) => Object.assign({}, layer));
      mutate(layers);
      const patch = Object.assign({ layers: layers.slice(0, GVJ.MAX_LAYERS) }, extraPatch || {});
      C.commit(patch, { snapshot: true });
    },

    layerById(id) {
      return C.state.layers.find((layer) => layer.id === id) || null;
    },

    selectedLayer() {
      return C.layerById(C.selectedLayerId) || C.state.layers[C.state.layers.length - 1] || null;
    },

    /** Cible un calque asset (priorité au calque sélectionné s'il correspond au type demandé). */
    targetAssetLayer(autoSelect, preferredKind) {
      const sel = C.selectedLayer();
      if (sel && GVJ.ASSET_KINDS.indexOf(sel.kind) !== -1) {
        if (!preferredKind || sel.kind === preferredKind) return sel;
      }
      const list = C.state.layers;
      let target = null;
      if (preferredKind) {
        target = list.find((l) => l.visible && l.kind === preferredKind) || list.find((l) => l.kind === preferredKind) || null;
      }
      if (!target) {
        target =
          list.find((l) => l.visible && GVJ.ASSET_KINDS.indexOf(l.kind) !== -1) ||
          list.find((l) => GVJ.ASSET_KINDS.indexOf(l.kind) !== -1) ||
          null;
      }
      if (target && autoSelect) {
        C.selectedLayerId = target.id;
        C.panelLayerId = '';
      }
      return target;
    },

    patchAssetTarget(patch, preferredKind) {
      const target = C.targetAssetLayer(true, preferredKind);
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
        return layer.asset ? C.assets.name(layer.asset) : GVJ.FILTER_LABELS[layer.filter] || 'FILTRE';
      }
      if (layer.kind === 'texte') {
        return layer.content || (layer.dj ? 'DJ (VIDE)' : 'VIDE');
      }
      return layer.asset ? C.assets.name(layer.asset) : 'VIDE';
    },

    firstAssetOf(kind) {
      const list = C.assets.list(kind);
      return list.length ? list[0].id : null;
    },

    selectScene(id, instant) {
      if (C.state.scene.id === id) return;
      C.commit({ scene: { id: id, prev: C.state.scene.id, instant: Boolean(instant) } }, { snapshot: true });
      C.state.scene.instant = false;
    },

    selectGrungeColor(colorId) {
      if (GVJ.GRUNGE_COLOR_IDS.indexOf(colorId) === -1) return;
      const patch = { scene: { color: colorId } };
      if (C.state.scene.id !== 'grunge') {
        patch.scene.id = 'grunge';
        patch.scene.prev = C.state.scene.id;
      }
      C.commit(patch, { snapshot: true });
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

    /** Mise à jour atomique d'un calque texte (évite tout double commit si calque DJ). */
    updateSelectedTextContent(value) {
      const layer = C.selectedLayer();
      if (!layer) return;
      const extra = layer.dj ? { dj: { name: String(value || '').slice(0, 80) } } : null;
      C.updateLayers((layers) => {
        for (const item of layers) {
          if (item.id === layer.id) item.content = value;
        }
      }, extra);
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

    /** Déclenche un court burst FX avec seq horodaté (robuste après F5). */
    triggerAutoFx(fxKey, durationMs) {
      const pad = GVJ.FX_PADS.find((p) => p.id === fxKey);
      if (!pad) return;
      const ms = Math.max(80, Math.min(1200, Math.round(durationMs || pad.burstMs || 240)));
      const nowSeq = Date.now();
      const seq = nowSeq <= lastAutoSeq ? lastAutoSeq + 1 : nowSeq;
      lastAutoSeq = seq;
      if (autoFxTimer) window.clearTimeout(autoFxTimer);
      C.commit({ master: { autoFx: { key: fxKey, seq: seq, durationMs: ms } } });
      autoFxTimer = window.setTimeout(() => {
        if (C.state.master.autoFx && C.state.master.autoFx.seq === seq) {
          C.commit({ master: { autoFx: { key: null, seq: seq, durationMs: 0 } } });
        }
      }, ms);
    },

    // --- DJ EN COURS (protégé de l'Autopilot, style PLEIN étiré 1.8) -------

    findDjLayer() {
      return C.state.layers.find((layer) => layer.dj) || null;
    },

    setDjName(name, showNow) {
      const clean = String(name || '').slice(0, 80);
      const existing = C.findDjLayer();
      const shouldShow = typeof showNow === 'boolean' ? showNow : C.state.dj.visible;

      if (existing) {
        C.updateLayers(
          (layers) => {
            for (const layer of layers) {
              if (layer.id === existing.id) {
                layer.content = clean;
                layer.style = 'plein';
                if (typeof showNow === 'boolean') layer.visible = showNow;
              }
            }
          },
          { dj: { name: clean, visible: shouldShow } },
        );
        return;
      }

      if (shouldShow && clean) {
        C.updateLayers(
          (layers) => {
            const emptyText = layers.find((l) => l.kind === 'texte' && !l.content);
            if (emptyText) {
              emptyText.dj = true;
              emptyText.content = clean;
              emptyText.visible = true;
              emptyText.style = 'plein';
              emptyText.pos = 'center';
            } else if (layers.length < GVJ.MAX_LAYERS) {
              layers.push(
                GVJ.makeLayer('texte', {
                  dj: true,
                  content: clean,
                  visible: true,
                  style: 'plein',
                  pos: 'center',
                  scale: 0.95,
                }),
              );
            }
          },
          { dj: { name: clean, visible: true } },
        );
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

    // --- Filtres & Overlays Grunge -----------------------------------------

    activeOverlayLayer() {
      return (
        C.state.layers.find((layer) => layer.kind === 'filtre' && (layer.filter === 'overlay-tex' || (layer.asset && layer.asset.indexOf('ov-') === 0))) ||
        null
      );
    },

    toggleOverlayTexture(assetId) {
      const existing = C.activeOverlayLayer();
      if (existing) {
        if (existing.asset === assetId) {
          C.removeLayer(existing.id);
          return;
        }
        C.updateLayers((layers) => {
          for (const layer of layers) {
            if (layer.id === existing.id) {
              layer.filter = 'overlay-tex';
              layer.asset = assetId;
              layer.visible = true;
            }
          }
        });
        C.selectedLayerId = existing.id;
        C.panelLayerId = '';
        C.render(true);
        return;
      }
      const filters = C.state.layers.filter((layer) => layer.kind === 'filtre');
      if (filters.length >= GVJ.MAX_FILTERS) C.removeLayer(filters[0].id);
      C.addLayer('filtre', {
        filter: 'overlay-tex',
        asset: assetId,
        opacity: 0.2,
        blend: 'screen',
        anim: 'beat-flip',
        beat: 'none',
      });
    },

    setOverlayAnim(anim) {
      const existing = C.activeOverlayLayer();
      if (!existing) return;
      C.updateLayers((layers) => {
        for (const layer of layers) {
          if (layer.id === existing.id) layer.anim = anim;
        }
      });
    },

    toggleFilter(filterId) {
      if (filterId === 'overlay-tex') {
        const list = C.assets.list('overlay');
        if (list.length) C.toggleOverlayTexture(list[0].id);
        return;
      }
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
        blend: filterId === 'teinte-noir' ? 'multiply' : isTint ? 'overlay' : 'source-over',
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
      if (existing.length) return;

      const mk = (colorId, layers, presetKey, autoOn) => {
        const base = GVJ.defaultState();
        base.scene.id = 'grunge';
        base.scene.color = colorId;
        base.layers = layers.map((layer) => GVJ.makeLayer(layer.kind, layer));
        Object.assign(base.master.autopilot, GVJ.AUTOPILOT_PRESETS[presetKey] || GVJ.AUTOPILOT_PRESETS.club);
        base.master.autopilot.preset = presetKey;
        base.master.autopilot.on = autoOn;
        return GVJ.sanitize(base);
      };

      const sets = [
        {
          name: 'WARM UP',
          at: Date.now(),
          state: mk(
            'noir',
            [
              { kind: 'cyber-graff', asset: 'cyber-01', plane: 'back', scale: 1.45, opacity: 0.55, blend: 'overlay', anim: 'derive' },
              { kind: 'symbole', asset: 'sym-no-text', pos: 'center', scale: 0.45, opacity: 0.95, anim: 'pulse' },
            ],
            'calme',
            true,
          ),
        },
        {
          name: 'DJ SET',
          at: Date.now(),
          state: mk(
            'rose',
            [
              { kind: 'cyber-graff', asset: 'graff-01', plane: 'back', scale: 1.5, opacity: 0.75, blend: 'overlay', anim: 'zoom' },
              { kind: 'symbole', asset: 'sym-09', layout: 'coins', scale: 0.42, opacity: 0.95, anim: 'pulse', color: 'white' },
              { kind: 'filtre', filter: 'scanlines', blend: 'multiply', opacity: 0.2 },
            ],
            'club',
            true,
          ),
        },
        {
          name: 'PEAK TIME',
          at: Date.now(),
          state: mk(
            'rouge',
            [
              { kind: 'cyber-graff', asset: 'cyber-04', plane: 'front', scale: 1.55, opacity: 0.85, blend: 'difference', anim: 'glitch' },
              { kind: 'symbole', asset: 'sym-soundsystem', layout: 'neuf', scale: 0.44, opacity: 1, anim: 'defile', color: 'pink' },
              { kind: 'filtre', filter: 'vhs', blend: 'source-over', opacity: 0.45, beat: 'glitch' },
            ],
            'energie',
            true,
          ),
        },
      ];
      GVJ.saveSets(sets);
    },

    saveSet() {
      const input = $('set-name');
      const name =
        ((input && input.value) || '').trim().toUpperCase() ||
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
        box.value = 'JSON INVALIDE : ' + error.message;
      }
    },

    // --- Moteur AUTOPILOT v0.6.0 -------------------------------------------

    applyAutopilotPreset(presetKey) {
      const p = GVJ.AUTOPILOT_PRESETS[presetKey];
      if (!p) return;
      C.resetAutopilotCounters();
      C.commit({
        master: {
          autopilot: Object.assign({ preset: presetKey }, p),
        },
      });
    },

    resetAutopilotCounters() {
      fondsBeatCount = 0;
      symBeatCount = 0;
      animBeatCount = 0;
      cgBeatCount = 0;
      overlayBeatCount = 0;
      filtresBeatCount = 0;
      fxBeatCount = 0;
      chillBeatParity = false;
    },

    /** Progression 0..1 parmi TOUS les piliers actifs (jamais bloqué à 0). */
    autopilotProgress() {
      const ap = C.state.master.autopilot;
      if (!ap || !ap.on) return 0;
      let maxRatio = 0;
      if (ap.fonds) maxRatio = Math.max(maxRatio, fondsBeatCount / Math.max(1, ap.fondsEveryBeats || 16));
      if (ap.symboles) maxRatio = Math.max(maxRatio, symBeatCount / Math.max(1, ap.symbolesEveryBeats || 8));
      if (ap.animAuto) maxRatio = Math.max(maxRatio, animBeatCount / Math.max(1, ap.animEveryBeats || 8));
      if (ap.cyberGraff) maxRatio = Math.max(maxRatio, cgBeatCount / Math.max(1, ap.cyberGraffEveryBeats || 16));
      if (ap.overlays) maxRatio = Math.max(maxRatio, overlayBeatCount / Math.max(1, ap.overlaysEveryBeats || 8));
      if (ap.filtres) maxRatio = Math.max(maxRatio, filtresBeatCount / Math.max(1, ap.filtresEveryBeats || 16));
      if (ap.fx) maxRatio = Math.max(maxRatio, fxBeatCount / Math.max(1, ap.fxEveryBeats || 8));
      return Math.min(1, maxRatio);
    },

    _pickNextGrungeColor() {
      const pool = (C.state.master.autopilot && C.state.master.autopilot.colorPool) || {};
      const allowed = GVJ.GRUNGE_COLOR_IDS.filter((id) => Boolean(pool[id]));
      const candidates = allowed.filter((id) => id !== C.state.scene.color);
      const list = candidates.length ? candidates : allowed;
      if (!list.length) return C.state.scene.color;
      return list[Math.floor(Math.random() * list.length)];
    },

    _pickNextAsset(layer, kindPool) {
      const pool = C.assets
        .list(kindPool)
        .filter((e) => C.assets.image(e.id) || C.assets.hasMask(e.id))
        .map((e) => e.id);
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

    _stepFonds(instantCut) {
      const ap = C.state.master.autopilot;
      if (ap.includeCamera && Math.random() < 0.25) {
        const nextScene = C.state.scene.id === 'camera' ? 'grunge' : 'camera';
        C.selectScene(nextScene, Boolean(instantCut));
        return;
      }
      const nextColor = C._pickNextGrungeColor();
      C.commit(
        { scene: { id: 'grunge', prev: C.state.scene.id, color: nextColor, instant: Boolean(instantCut) } },
        { snapshot: true },
      );
      C.state.scene.instant = false;
    },

    _effectiveVibe(isAudioActive) {
      const ap = C.state.master.autopilot;
      if (!ap || !ap.adaptVibe || !isAudioActive) return 'groove';
      return C.currentVibe || 'groove';
    },

    _stepSymboles(vibe) {
      const ap = C.state.master.autopilot;
      const targets = C.state.layers.filter((l) => l.visible && l.kind === 'symbole' && !l.dj);
      if (!targets.length) return;
      const ids = new Set(targets.map((l) => l.id));
      const layoutPool =
        vibe === 'chill' ? CALM_LAYOUTS : vibe === 'peak' ? KICK_LAYOUTS : GVJ.LAYOUTS;

      C.updateLayers((layers) => {
        for (const layer of layers) {
          if (!ids.has(layer.id)) continue;
          if (ap.symSwitch) {
            const next = C._pickNextAsset(layer, 'symbole');
            if (next) layer.asset = next;
          }
          if (ap.symVaryLayout) {
            layer.layout = layoutPool[Math.floor(Math.random() * layoutPool.length)];
          }
          if (ap.symVaryColor) {
            layer.color = SYM_AUTO_COLORS[Math.floor(Math.random() * SYM_AUTO_COLORS.length)];
          }
        }
      });
    },

    /**
     * Changement d'animation par BLOCS DE BEATS (4 / 8 / 16 / 32 beats) :
     * maintient UNE animation constante pendant tout le bloc, puis bascule sur une
     * autre animation différente (filtrée selon CHILL vs KICKS).
     */
    _stepAnimations(vibe) {
      const ap = C.state.master.autopilot;
      const pool = vibe === 'chill' ? CALM_ANIMS : vibe === 'peak' ? KICK_ANIMS : GVJ.SYMBOLE_ANIMS;
      const candidates = pool.filter((a) => a !== lastAutoAnim);
      const list = candidates.length ? candidates : pool;
      const chosen = list[Math.floor(Math.random() * list.length)];
      lastAutoAnim = chosen;

      const symTargets = C.state.layers.filter((l) => l.visible && l.kind === 'symbole' && !l.dj);
      const txtTargets = ap.animText
        ? C.state.layers.filter((l) => l.visible && l.kind === 'texte' && Boolean(l.content))
        : [];
      if (!symTargets.length && !txtTargets.length) return;

      const symIds = new Set(symTargets.map((l) => l.id));
      const txtIds = new Set(txtTargets.map((l) => l.id));

      C.updateLayers((layers) => {
        for (const layer of layers) {
          if (symIds.has(layer.id)) {
            layer.anim = chosen;
            if (vibe === 'chill' && (layer.layout === 'six' || layer.layout === 'huit' || layer.layout === 'neuf')) {
              layer.layout = CALM_LAYOUTS[Math.floor(Math.random() * CALM_LAYOUTS.length)];
            }
          } else if (txtIds.has(layer.id)) {
            // Jamais toucher content ni dj : uniquement l'animation du bloc
            layer.anim = chosen;
          }
        }
      });
    },

    _stepOverlays() {
      const pool = C.assets.list('overlay').map((e) => e.id);
      if (!pool.length) return;
      const candidates = pool.filter((id) => id !== lastAutoOverlayId);
      const list = candidates.length ? candidates : pool;
      const chosen = list[Math.floor(Math.random() * list.length)];
      lastAutoOverlayId = chosen;

      const existing = C.activeOverlayLayer();
      if (existing) {
        C.updateLayers((layers) => {
          for (const layer of layers) {
            if (layer.id === existing.id) {
              layer.filter = 'overlay-tex';
              layer.asset = chosen;
              layer.visible = true;
            }
          }
        });
        return;
      }

      if (C.state.layers.length < GVJ.MAX_LAYERS) {
        C.addLayer('filtre', {
          filter: 'overlay-tex',
          asset: chosen,
          opacity: 0.2,
          blend: 'screen',
          anim: 'beat-flip',
        });
      }
    },

    _stepCyberGraff(vibe) {
      const ap = C.state.master.autopilot;
      const targets = C.state.layers.filter((l) => l.visible && l.kind === 'cyber-graff' && !l.dj);
      if (!targets.length) return;
      const ids = new Set(targets.map((l) => l.id));
      const anims = vibe === 'chill' ? ['derive', 'zoom'] : ['derive', 'zoom', 'pulse', 'glitch', 'tourne'];
      C.updateLayers((layers) => {
        for (const layer of layers) {
          if (!ids.has(layer.id)) continue;
          if (ap.cgSwitch) {
            const next = C._pickNextAsset(layer, 'cyber-graff');
            if (next) layer.asset = next;
          }
          if (ap.cgFlipPlane) {
            layer.plane = vibe === 'chill' ? 'back' : Math.random() < 0.35 ? 'front' : 'back';
          }
          if (ap.cgVaryBlend) {
            layer.blend = CG_AUTO_BLENDS[Math.floor(Math.random() * CG_AUTO_BLENDS.length)];
          }
          if (ap.cgContinuousDrift) {
            layer.anim = anims[Math.floor(Math.random() * anims.length)];
          }
        }
      });
    },

    _stepFiltres() {
      const ap = C.state.master.autopilot;
      let idx = Math.floor(Math.random() * AUTO_FILTER_COMBOS.length);
      if (idx === lastComboIdx) idx = (idx + 1) % AUTO_FILTER_COMBOS.length;
      lastComboIdx = idx;
      const combo = AUTO_FILTER_COMBOS[idx];
      const maxAllowed = ap.filtresMax === 2 ? 2 : 1;

      C.updateLayers((layers) => {
        // Préserver les couches overlay grunge (`overlay-tex`) lors de la rotation des filtres code
        const kept = layers.filter(
          (layer) => layer.kind !== 'filtre' || layer.filter === 'overlay-tex' || (layer.asset && layer.asset.indexOf('ov-') === 0),
        );
        const room = Math.max(0, GVJ.MAX_LAYERS - kept.length);
        const count = Math.min(room, Math.min(maxAllowed, combo.length));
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

    _pickAutoFx(preferImpact, vibe) {
      const pool = (C.state.master.autopilot && C.state.master.autopilot.fxPool) || {};
      const impactList = ['zoomSlam', 'invert', 'glitchCut', 'flash', 'flashWhite'];
      let allowed = GVJ.FX_PAD_IDS.filter((id) => Boolean(pool[id]));
      if (vibe === 'chill') {
        // En passage CHILL, mettre en pause les FX Pads agressifs
        allowed = allowed.filter((id) => AGGRESSIVE_FX.indexOf(id) === -1);
      }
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

    /** Force un cycle de variation immédiat (bouton SKIP MAINTENANT). */
    skipNow() {
      const ap = C.state.master.autopilot;
      C.resetAutopilotCounters();
      if (ap.fonds) C._stepFonds(true);
      if (ap.symboles) C._stepSymboles('groove');
      if (ap.animAuto) C._stepAnimations('groove');
      if (ap.cyberGraff) C._stepCyberGraff('groove');
      if (ap.overlays) C._stepOverlays();
      if (ap.filtres) C._stepFiltres();
      if (ap.fx) {
        const fxKey = C._pickAutoFx(true, 'groove');
        if (fxKey) C.triggerAutoFx(fxKey);
      }
    },

    tickAutopilot(frame, isAudioActive) {
      // Mettre à jour l'indicateur CHILL / GROOVE / KICKS même si Autopilot est OFF
      if (frame && isAudioActive && typeof frame.drumScore === 'number') {
        C.currentDrumScore = frame.drumScore;
        C.currentVibe = frame.vibe || 'groove';
      } else {
        C.currentDrumScore = 0;
        C.currentVibe = 'chill';
      }

      const ap = C.state.master.autopilot;
      if (!ap || !ap.on) {
        C.resetAutopilotCounters();
        return;
      }

      const now = (frame && frame.t) || performance.now();
      const bpm = (frame && frame.bpm) || (C.state.audio && C.state.audio.manualBpm) || 125;
      const beatMs = 60000 / Math.max(60, Math.min(200, bpm));
      const vibe = C._effectiveVibe(isAudioActive);

      // Seuil de drop calibré par `ap.dropSens` (0..100)
      const sens = (typeof ap.dropSens === 'number' ? ap.dropSens : 65) / 100;
      const energyThresh = 2.05 - sens * 0.6;
      const bassThresh = 0.85 - sens * 0.25;
      const isStrongDrop =
        Boolean(frame) &&
        isAudioActive &&
        sens > 0.05 &&
        vibe !== 'chill' &&
        typeof frame.energy === 'number' &&
        frame.energy >= energyThresh &&
        (frame.bass || 0) >= bassThresh;

      if (ap.fonds && ap.dropColorCut && isStrongDrop && now - lastDropColorMs >= 3800) {
        lastDropColorMs = now;
        fondsBeatCount = 0;
        C._stepFonds(true);
      }

      if (
        ap.fx &&
        (ap.fxMode === 'drops' || ap.fxMode === 'hybride') &&
        isStrongDrop &&
        now - lastDropFxMs >= 2200
      ) {
        const fxKey = C._pickAutoFx(true, vibe);
        if (fxKey) {
          lastDropFxMs = now;
          fxBeatCount = 0;
          const pad = GVJ.FX_PADS.find((p) => p.id === fxKey);
          const dur = pad && pad.strobeSafe ? pad.burstMs : Math.min(380, Math.max(180, Math.round(beatMs * 0.5)));
          C.triggerAutoFx(fxKey, dur);
        }
      }

      // Source de beat : audio / PLL, ou horloge autonome interne si silence + silentClock actif
      let isBeat = Boolean(frame && (frame.beat || frame.clockBeat));
      if (!isBeat && !isAudioActive && ap.silentClock) {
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

      // En passage CHILL (adaptation active), ralentir la cadence de changement ×2
      if (vibe === 'chill') {
        chillBeatParity = !chillBeatParity;
        if (chillBeatParity) return;
      }

      // Pilier 1 : FOND & PALETTE COULEURS
      if (ap.fonds) {
        fondsBeatCount += 1;
        if (fondsBeatCount >= (ap.fondsEveryBeats || 16)) {
          fondsBeatCount = 0;
          C._stepFonds(false);
        }
      }

      // Pilier 2a : SYMBOLES (switch visuel / grilles / couleurs)
      if (ap.symboles) {
        symBeatCount += 1;
        if (symBeatCount >= (ap.symbolesEveryBeats || 8)) {
          symBeatCount = 0;
          C._stepSymboles(vibe);
        }
      }

      // Pilier 2b : PRESETS D'ANIMATION PAR BLOCS DE BEATS (4 / 8 / 16 / 32 beats)
      if (ap.animAuto) {
        animBeatCount += 1;
        if (animBeatCount >= (ap.animEveryBeats || 8)) {
          animBeatCount = 0;
          C._stepAnimations(vibe);
        }
      }

      // Pilier 3 : CYBER & GRAFF
      if (ap.cyberGraff) {
        cgBeatCount += 1;
        if (cgBeatCount >= (ap.cyberGraffEveryBeats || 16)) {
          cgBeatCount = 0;
          C._stepCyberGraff(vibe);
        }
      }

      // Pilier 4a : OVERLAYS GRUNGE (assets/overlay/)
      if (ap.overlays) {
        overlayBeatCount += 1;
        if (overlayBeatCount >= (ap.overlaysEveryBeats || 8)) {
          overlayBeatCount = 0;
          C._stepOverlays();
        }
      }

      // Pilier 4b : FILTRES CODE
      if (ap.filtres) {
        filtresBeatCount += 1;
        if (filtresBeatCount >= (ap.filtresEveryBeats || 16)) {
          filtresBeatCount = 0;
          C._stepFiltres();
        }
      }

      // Pilier 4c : RACK FX (en pause si CHILL)
      if (ap.fx && vibe !== 'chill' && (ap.fxMode === 'beats' || ap.fxMode === 'hybride')) {
        fxBeatCount += 1;
        if (fxBeatCount >= (ap.fxEveryBeats || 8)) {
          fxBeatCount = 0;
          const density = (ap.fxDensity || 75) / 100;
          const boost = vibe === 'peak' ? 1.2 : 1.0;
          if (Math.random() <= Math.min(1, density * boost)) {
            const fxKey = C._pickAutoFx(vibe === 'peak', vibe);
            if (fxKey) {
              const pad = GVJ.FX_PADS.find((p) => p.id === fxKey);
              const dur = pad && pad.strobeSafe ? pad.burstMs : Math.min(380, Math.max(180, Math.round(beatMs * 0.5)));
              C.triggerAutoFx(fxKey, dur);
            }
          }
        }
      }
    },
  };

  GVJ.Ctrl = C;
})(window.GVJ = window.GVJ || {});
