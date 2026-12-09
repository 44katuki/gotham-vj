/**
 * GOTHAM VJ — contrôleur : 5 onglets (Fonds, Assets, Texte, Filtres, Sets),
 * Rack 9 FX Pads (Numpad 1–9) et mini-aperçu fidèle à la live (via `GVJ.Render`).
 */
(function (GVJ) {
  'use strict';

  const C = GVJ.Ctrl;
  const $ = C.$;

  // --- Onglets -------------------------------------------------------------

  function showTab(name) {
    C.activeTab = name;
    for (const tab of document.querySelectorAll('.tab')) {
      tab.classList.toggle('active', tab.getAttribute('data-tab') === name);
    }
    for (const panel of document.querySelectorAll('.tab-panel')) {
      panel.classList.toggle('hidden', panel.id !== 'panel-' + name);
    }
  }

  // --- Onglet 1 : FONDS ----------------------------------------------------

  function buildScenes() {
    const list = $('scene-list');
    if (!list) return;
    list.textContent = '';
    C.sceneCards = [];
    const ids = GVJ.Scenes.ids();
    ids.forEach((id, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'scene-card';
      card.dataset.scene = id;

      const thumb = document.createElement('canvas');
      thumb.width = 160;
      thumb.height = 90;
      thumb.className = 'scene-thumb';

      const meta = document.createElement('span');
      meta.className = 'scene-meta';
      const name = document.createElement('strong');
      name.textContent = GVJ.Scenes.nameOf(id);
      const key = document.createElement('em');
      key.textContent = String(index + 1);
      meta.appendChild(name);
      meta.appendChild(key);

      card.appendChild(thumb);
      card.appendChild(meta);
      card.addEventListener('click', () => C.selectScene(id));
      list.appendChild(card);
      C.sceneCards.push({ id: id, node: card });
      renderThumb(thumb, id);
    });
  }

  function renderThumb(canvas, id) {
    try {
      GVJ.THUMBNAIL = true;
      const ctx = canvas.getContext('2d');
      const scene = GVJ.Scenes.create(id, ctx, canvas, C.assets, 2);
      scene.resize(canvas.width, canvas.height);
      const syms = C.assets.list('symbole');
      const thumbState =
        id === 'ascii'
          ? Object.assign({}, C.state, {
              asciiSize: 'gros',
              layers: [GVJ.makeLayer('symbole', { asset: C.assets.hasMask('sym-no-text') ? 'sym-no-text' : (syms.length ? syms[0].id : 'sym-no-text'), scale: 0.8 })],
            })
          : C.state;
      scene.update(0.016, null, thumbState, 1.2);
      scene.update(0.2, null, thumbState, 2.1);
      scene.draw(ctx, thumbState);
      scene.destroy();
    } catch (error) {
      /* silencieux */
    } finally {
      GVJ.THUMBNAIL = false;
    }
  }

  function buildTransitionRow() {
    const row = $('transition-row');
    if (!row) return;
    row.textContent = '';
    for (const item of GVJ.TRANSITIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.transition = String(item.ms);
      btn.textContent = item.label;
      btn.addEventListener('click', () => C.commit({ scene: { transitionMs: item.ms } }));
      row.appendChild(btn);
    }
  }

  function buildAsciiSizeRow() {
    const row = $('ascii-size-row');
    if (!row) return;
    row.textContent = '';
    for (const size of GVJ.ASCII_SIZES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.asciiSize = size;
      btn.textContent = GVJ.ASCII_SIZE_LABELS[size];
      btn.addEventListener('click', () => C.commit({ asciiSize: size }));
      row.appendChild(btn);
    }
  }

  function refreshCameras() {
    const select = $('camera-select');
    if (!select) return;
    const current = C.state.camera.deviceId || '';
    select.textContent = '';
    const auto = document.createElement('option');
    auto.value = '';
    auto.textContent = 'Caméra par défaut';
    select.appendChild(auto);
    const finish = () => {
      select.value = current;
    };
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      finish();
      return;
    }
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        let index = 0;
        for (const device of devices) {
          if (device.kind !== 'videoinput') continue;
          index += 1;
          const option = document.createElement('option');
          option.value = device.deviceId;
          option.textContent = device.label || 'Caméra ' + index;
          select.appendChild(option);
        }
        finish();
      })
      .catch(finish);
  }

  function allowCamera() {
    const nextToken = ((C.state.camera && C.state.camera.retryToken) || 0) + 1;
    C.commit({ camera: { retryToken: nextToken } });
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    navigator.mediaDevices
      .getUserMedia({ video: true })
      .then((stream) => {
        for (const track of stream.getTracks()) track.stop();
        refreshCameras();
      })
      .catch(() => {});
  }

  // --- Onglet 2 : ASSETS (Logos, Symboles, Cyber, Graff — sans Titres PNG) -

  function assignAsset(kind, id) {
    const selected = C.selectedLayer();
    let target = selected && selected.kind === kind ? selected : null;
    if (!target) {
      target = C.state.layers.find((layer) => layer.kind === kind) || null;
    }
    if (target) {
      C.updateLayers((layers) => {
        for (const layer of layers) {
          if (layer.id === target.id) {
            layer.asset = layer.asset === id ? null : id;
            layer.visible = true;
          }
        }
      });
      C.selectedLayerId = target.id;
      C.panelLayerId = '';
      C.render(true);
      return;
    }
    C.addLayer(kind, { asset: id });
  }

  function buildAssetGrid(type, container, kind) {
    if (!container) return;
    container.textContent = '';
    const entries = C.assets.list(type);
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent =
        type === 'cyber' || type === 'graff'
          ? 'Déposer les PNG dans assets/' + type + '/ puis exécuter tools/fetch-assets.ps1'
          : 'Aucun asset — exécuter tools/fetch-assets.ps1';
      container.appendChild(empty);
      return;
    }
    for (const entry of entries) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.asset = entry.id;
      chip.title = entry.name;
      const info = C.assets.info(entry.id);
      if (info.alpha && info.dark) chip.classList.add('dark');
      const img = C.assets.image(entry.id);
      if (img) {
        const thumb = document.createElement('img');
        thumb.src = encodeURI(entry.file);
        thumb.alt = entry.name;
        chip.appendChild(thumb);
      } else {
        const missing = document.createElement('span');
        missing.className = 'chip-missing';
        missing.textContent = '?';
        chip.appendChild(missing);
      }
      const caption = document.createElement('span');
      caption.className = 'chip-label';
      const baseName = entry.name.replace(/\.(png|jpg|jpeg|webp|otf)$/i, '').replace(/^GTHM_/, '').replace(/_/g, ' ');
      caption.textContent =
        entry.type === 'symbole' && /^\d+$/.test(baseName)
          ? baseName.padStart(2, '0')
          : entry.type === 'graff' && /^\d+$/.test(baseName)
            ? baseName.padStart(2, '0')
            : baseName;
      chip.appendChild(caption);
      chip.addEventListener('click', () => assignAsset(kind, entry.id));
      container.appendChild(chip);
    }
  }

  function buildAllAssetGrids() {
    buildAssetGrid('symbole', $('symbol-grid'), 'symbole');
    buildAssetGrid('cyber', $('cyber-grid'), 'cyber');
    buildAssetGrid('graff', $('graff-grid'), 'graff');
  }

  function refreshChips() {
    const byKind = {
      symbole: 'symbol-grid',
      cyber: 'cyber-grid',
      graff: 'graff-grid',
    };
    const active = new Set(C.state.layers.filter((layer) => layer.asset).map((layer) => layer.asset));
    for (const kind of Object.keys(byKind)) {
      const container = $(byKind[kind]);
      if (!container) continue;
      for (const chip of container.querySelectorAll('.chip')) {
        chip.classList.toggle('active', active.has(chip.getAttribute('data-asset')));
      }
    }
  }

  function buildLayoutRows() {
    // Rangée Couleur (AUTO · ROSE · BLANC · NOIR) en 1 clic dans l'onglet ASSETS
    const colorRow = $('asset-color-row');
    if (colorRow) {
      colorRow.textContent = '';
      for (const id of GVJ.COLORS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.assetColor = id;
        button.textContent = GVJ.COLOR_LABELS[id];
        button.addEventListener('click', () => {
          C.patchAssetTarget({ color: id });
          C.render(true);
        });
        colorRow.appendChild(button);
      }
    }

    const layoutRow = $('layout-row');
    if (layoutRow) {
      layoutRow.textContent = '';
      for (const id of GVJ.LAYOUTS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.layout = id;
        button.textContent = GVJ.LAYOUT_LABELS[id];
        button.addEventListener('click', () => {
          C.patchAssetTarget({ layout: id });
          C.render(true);
        });
        layoutRow.appendChild(button);
      }
    }

    const animRow = $('anim-row');
    if (animRow) {
      animRow.textContent = '';
      for (const id of GVJ.ANIMS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.anim = id;
        button.textContent = GVJ.ANIM_LABELS[id];
        button.addEventListener('click', () => {
          C.patchAssetTarget({ anim: id });
          C.render(true);
        });
        animRow.appendChild(button);
      }
    }
  }

  // --- Onglet 3 : TEXTE (4 presets + 4 styles + étirement vertical scaleY) -

  function activeTextLayer() {
    const selected = C.selectedLayer();
    if (selected && selected.kind === 'texte') return selected;
    return (
      C.state.layers.find((layer) => layer.kind === 'texte' && !layer.dj) ||
      C.state.layers.find((layer) => layer.kind === 'texte') ||
      null
    );
  }

  function applyText(forcedText) {
    const input = $('text-input');
    const content = typeof forcedText === 'string' ? forcedText : input ? input.value : '';
    if (input && typeof forcedText === 'string') input.value = forcedText;
    const scaleYEl = $('text-scaley');
    const scaleY = scaleYEl ? Number(scaleYEl.value) : 1.15;
    const target = activeTextLayer();
    if (!target) {
      C.addLayer('texte', { content: content, style: C.textStyle, scaleY: scaleY });
      return;
    }
    C.updateLayers((layers) => {
      for (const layer of layers) {
        if (layer.id === target.id) {
          layer.content = content;
          layer.style = C.textStyle;
          layer.scaleY = scaleY;
          layer.visible = true;
        }
      }
    });
    C.selectedLayerId = target.id;
    C.panelLayerId = '';
    C.render(true);
  }

  function buildTextControls() {
    const presetsRow = $('text-presets-row');
    if (presetsRow) {
      presetsRow.textContent = '';
      for (const preset of GVJ.TEXT_PRESETS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = preset;
        btn.addEventListener('click', () => applyText(preset));
        presetsRow.appendChild(btn);
      }
    }

    const row = $('style-row');
    if (row) {
      row.textContent = '';
      for (const style of GVJ.STYLES) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.style = style;
        button.textContent = GVJ.STYLE_LABELS[style];
        button.classList.toggle('active', C.textStyle === style);
        button.addEventListener('click', () => {
          C.textStyle = style;
          for (const item of row.querySelectorAll('button')) {
            item.classList.toggle('active', item === button);
          }
          const target = activeTextLayer();
          if (target) {
            C.updateLayers((layers) => {
              for (const layer of layers) if (layer.id === target.id) layer.style = style;
            });
          }
        });
        row.appendChild(button);
      }
    }

    const syInput = $('text-scaley');
    const syOut = $('text-scaley-out');
    const syReset = $('text-scaley-reset');
    if (syInput) {
      syInput.addEventListener('input', () => {
        const val = Number(syInput.value);
        if (syOut) syOut.textContent = val.toFixed(2);
        const target = activeTextLayer();
        if (target) {
          C.updateLayers((layers) => {
            for (const layer of layers) if (layer.id === target.id) layer.scaleY = val;
          });
        }
      });
    }
    if (syReset) {
      syReset.addEventListener('click', () => {
        if (syInput) syInput.value = '1.15';
        if (syOut) syOut.textContent = '1.15';
        const target = activeTextLayer();
        if (target) {
          C.updateLayers((layers) => {
            for (const layer of layers) if (layer.id === target.id) layer.scaleY = 1.15;
          });
        }
      });
    }
  }

  // --- Onglet 4 : FILTRES --------------------------------------------------

  function buildFilterPresets() {
    const container = $('filter-presets');
    if (!container) return;
    container.textContent = '';
    for (const preset of C.FILTER_PRESETS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'preset';
      button.dataset.preset = preset.name;
      const name = document.createElement('strong');
      name.textContent = preset.name;
      const desc = document.createElement('span');
      desc.textContent = preset.desc;
      button.appendChild(name);
      button.appendChild(desc);
      button.addEventListener('click', () => C.applyFilterPreset(preset));
      container.appendChild(button);
    }
  }

  function buildFilterGrid() {
    const container = $('filter-grid');
    if (!container) return;
    container.textContent = '';
    for (const id of GVJ.FILTERS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.filter = id;
      button.textContent = GVJ.FILTER_LABELS[id];
      button.addEventListener('click', () => {
        C.toggleFilter(id);
        C.render(true);
      });
      container.appendChild(button);
    }
  }

  function renderFilterList() {
    const container = $('filter-list');
    if (!container) return;
    container.textContent = '';
    const filters = C.state.layers.filter((layer) => layer.kind === 'filtre');
    if (!filters.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Aucun filtre actif — cliquer un preset ou un filtre ci-dessous.';
      container.appendChild(empty);
      return;
    }
    for (const layer of filters) {
      const row = document.createElement('div');
      row.className = 'layer-row';
      row.classList.toggle('off', !layer.visible);
      const name = document.createElement('span');
      name.className = 'layer-name';
      name.textContent = C.layerLabel(layer) + ' · ' + Math.round(layer.opacity * 100) + ' %';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.textContent = layer.visible ? 'ON' : 'OFF';
      toggle.classList.toggle('active', layer.visible);
      toggle.addEventListener('click', () => C.toggleVisible(layer.id));
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = 'Réglages';
      edit.addEventListener('click', () => C.selectLayer(layer.id));
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '×';
      del.className = 'danger';
      del.addEventListener('click', () => C.removeLayer(layer.id));
      row.appendChild(name);
      row.appendChild(toggle);
      row.appendChild(edit);
      row.appendChild(del);
      container.appendChild(row);
    }
  }

  // --- Onglet 5 : SETS -----------------------------------------------------

  function refreshSets() {
    const sets = GVJ.loadSets();
    const container = $('set-list');
    if (!container) return sets;
    container.textContent = '';
    if (!sets.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Aucun set sauvegardé.';
      container.appendChild(empty);
      return sets;
    }
    sets.forEach((set, index) => {
      const row = document.createElement('div');
      row.className = 'set-row';
      if (index < 9) {
        const key = document.createElement('span');
        key.className = 'set-key';
        key.textContent = 'Maj+' + (index + 1);
        row.appendChild(key);
      }
      const name = document.createElement('span');
      name.className = 'set-name';
      name.textContent = set.name;
      const load = document.createElement('button');
      load.type = 'button';
      load.textContent = 'Charger';
      load.classList.toggle('active', C.state.set === set.name);
      load.addEventListener('click', () => C.loadSet(index));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'danger';
      del.textContent = 'Suppr';
      del.addEventListener('click', () => C.deleteSet(index));
      row.appendChild(name);
      row.appendChild(load);
      row.appendChild(del);
      container.appendChild(row);
    });
    return sets;
  }

  // --- Rack 9 FX Pads (Numpad 1–9 + coin [A] pour Autopilote FX) -----------

  function buildFxRack() {
    const rack = $('fx-rack');
    if (!rack) return;
    rack.textContent = '';
    for (const pad of GVJ.FX_PADS) {
      const wrap = document.createElement('div');
      wrap.className = 'fx-pad-wrap';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fx-pad';
      btn.id = 'fx-pad-' + pad.id;
      btn.dataset.fx = pad.id;

      const num = document.createElement('span');
      num.className = 'fx-pad-num';
      num.textContent = 'NUM ' + pad.num;

      const lbl = document.createElement('span');
      lbl.className = 'fx-pad-lbl';
      lbl.textContent = pad.label;

      btn.appendChild(num);
      btn.appendChild(lbl);

      btn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        if (btn.setPointerCapture) {
          try {
            btn.setPointerCapture(event.pointerId);
          } catch (err) {
            /* silencieux */
          }
        }
        C.setHold(pad.id, true);
      });
      const end = () => C.setHold(pad.id, false);
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointercancel', end);
      btn.addEventListener('lostpointercapture', end);

      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.className = 'fx-auto-flag';
      autoBtn.id = 'fx-auto-' + pad.id;
      autoBtn.dataset.fxAuto = pad.id;
      autoBtn.textContent = 'A';
      autoBtn.title = 'Autoriser ' + pad.label + " dans l'Autopilote FX";
      autoBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        const cur = Boolean(C.state.master.autopilot.fxPool && C.state.master.autopilot.fxPool[pad.id]);
        const patchPool = {};
        patchPool[pad.id] = !cur;
        C.commit({ master: { autopilot: { fxPool: patchPool } } });
      });

      wrap.appendChild(btn);
      wrap.appendChild(autoBtn);
      rack.appendChild(wrap);
    }
  }

  function syncFxRack() {
    const hold = (C.state.master && C.state.master.hold) || {};
    const autoFxKey = C.state.master && C.state.master.autoFx ? C.state.master.autoFx.key : null;
    const pool = (C.state.master.autopilot && C.state.master.autopilot.fxPool) || {};
    for (const pad of GVJ.FX_PADS) {
      const btn = $('fx-pad-' + pad.id);
      if (btn) {
        btn.classList.toggle('held', Boolean(hold[pad.id]));
        btn.classList.toggle('auto-active', autoFxKey === pad.id);
      }
      const flag = $('fx-auto-' + pad.id);
      if (flag) flag.classList.toggle('on', Boolean(pool[pad.id]));
    }
    const modeSel = $('auto-fx-mode');
    if (modeSel && document.activeElement !== modeSel) {
      modeSel.value = C.state.master.autopilot.fxMode || 'hybride';
    }
    const everySel = $('auto-fx-every');
    if (everySel && document.activeElement !== everySel) {
      everySel.value = String(C.state.master.autopilot.fxEveryBeats || 8);
    }
  }

  // --- Blocs Autopilote (Fonds / Assets / Filtres) -------------------------

  function buildAutopilotBlocks() {
    // 1) Fonds
    const fondsBox = $('autopilot-fonds');
    if (fondsBox) {
      fondsBox.textContent = '';
      const h = document.createElement('h3');
      h.textContent = 'Autopilote · Fonds';
      fondsBox.appendChild(h);

      const row = document.createElement('div');
      row.className = 'row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'ap-fonds-toggle';
      btn.textContent = 'Rotation Fonds';
      btn.addEventListener('click', () => {
        const next = !C.state.master.autopilot.fonds;
        C.commit({ master: { autopilot: { fonds: next, on: next || C.state.master.autopilot.on } } });
      });

      const every = document.createElement('select');
      every.id = 'ap-fonds-every';
      for (const n of GVJ.AUTOPILOT_BEATS) {
        const opt = document.createElement('option');
        opt.value = String(n);
        opt.textContent = 'Tous les ' + n + ' beats';
        every.appendChild(opt);
      }
      every.addEventListener('change', () => {
        C.commit({ master: { autopilot: { everyBeats: Number(every.value) } } });
      });
      row.appendChild(btn);
      row.appendChild(every);
      fondsBox.appendChild(row);

      const opts = document.createElement('div');
      opts.className = 'row tight';
      opts.style.marginTop = '6px';

      const lblCam = document.createElement('label');
      lblCam.className = 'check-line';
      const chkCam = document.createElement('input');
      chkCam.type = 'checkbox';
      chkCam.id = 'ap-include-cam';
      chkCam.addEventListener('change', () => {
        C.commit({ master: { autopilot: { includeCamera: chkCam.checked } } });
      });
      lblCam.appendChild(chkCam);
      lblCam.appendChild(document.createTextNode('Inclure Caméra'));

      const lblDrops = document.createElement('label');
      lblDrops.className = 'check-line';
      const chkDrops = document.createElement('input');
      chkDrops.type = 'checkbox';
      chkDrops.id = 'ap-react-drops';
      chkDrops.addEventListener('change', () => {
        C.commit({ master: { autopilot: { reactDrops: chkDrops.checked } } });
      });
      lblDrops.appendChild(chkDrops);
      lblDrops.appendChild(document.createTextNode('Réagir aux drops (Cut)'));

      opts.appendChild(lblCam);
      opts.appendChild(lblDrops);
      fondsBox.appendChild(opts);
    }

    // 2) Assets
    const assetsBox = $('autopilot-assets');
    if (assetsBox) {
      assetsBox.textContent = '';
      const h = document.createElement('h3');
      h.textContent = "Auto-switch d'assets";
      assetsBox.appendChild(h);

      const row = document.createElement('div');
      row.className = 'row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'ap-assets-toggle';
      btn.textContent = 'Auto-switch Assets';
      btn.addEventListener('click', () => {
        const next = !C.state.master.autopilot.assets;
        C.commit({ master: { autopilot: { assets: next, on: next || C.state.master.autopilot.on } } });
      });

      const every = document.createElement('select');
      every.id = 'ap-assets-every';
      for (const n of GVJ.ASSET_AUTO_BEATS) {
        const opt = document.createElement('option');
        opt.value = String(n);
        opt.textContent = 'Tous les ' + n + ' beats';
        every.appendChild(opt);
      }
      every.addEventListener('change', () => {
        C.commit({ master: { autopilot: { assetsEveryBeats: Number(every.value) } } });
      });
      row.appendChild(btn);
      row.appendChild(every);
      assetsBox.appendChild(row);

      const row2 = document.createElement('div');
      row2.className = 'row';
      row2.style.marginTop = '6px';

      const pool = document.createElement('select');
      pool.id = 'ap-assets-pool';
      for (const p of GVJ.ASSET_POOLS) {
        const opt = document.createElement('option');
        opt.value = p;
        opt.textContent = GVJ.ASSET_POOL_LABELS[p];
        pool.appendChild(opt);
      }
      pool.addEventListener('change', () => {
        C.commit({ master: { autopilot: { assetsPool: pool.value } } });
      });

      const lblVary = document.createElement('label');
      lblVary.className = 'check-line';
      lblVary.style.flex = '0 0 auto';
      const chkVary = document.createElement('input');
      chkVary.type = 'checkbox';
      chkVary.id = 'ap-assets-vary';
      chkVary.addEventListener('change', () => {
        C.commit({ master: { autopilot: { assetsVary: chkVary.checked } } });
      });
      lblVary.appendChild(chkVary);
      lblVary.appendChild(document.createTextNode('Varier disposition/anim'));

      row2.appendChild(pool);
      row2.appendChild(lblVary);
      assetsBox.appendChild(row2);

      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent =
        "Tourne sans jamais répéter les 2 derniers assets. Le nom du DJ n'est jamais touché.";
      assetsBox.appendChild(hint);
    }

    // 3) Filtres
    const filtresBox = $('autopilot-filtres');
    if (filtresBox) {
      filtresBox.textContent = '';
      const h = document.createElement('h3');
      h.textContent = 'Autopilote · Filtres';
      filtresBox.appendChild(h);

      const row = document.createElement('div');
      row.className = 'row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'ap-filtres-toggle';
      btn.textContent = 'Rotation Filtres';
      btn.addEventListener('click', () => {
        const next = !C.state.master.autopilot.filtres;
        C.commit({ master: { autopilot: { filtres: next, on: next || C.state.master.autopilot.on } } });
      });

      const every = document.createElement('select');
      every.id = 'ap-filtres-every';
      for (const n of GVJ.AUTOPILOT_BEATS) {
        const opt = document.createElement('option');
        opt.value = String(n);
        opt.textContent = 'Tous les ' + n + ' beats';
        every.appendChild(opt);
      }
      every.addEventListener('change', () => {
        C.commit({ master: { autopilot: { filtresEveryBeats: Number(every.value) } } });
      });
      row.appendChild(btn);
      row.appendChild(every);
      filtresBox.appendChild(row);
    }
  }

  function syncAutopilotUI() {
    const auto = C.state.master.autopilot;
    const masterBtn = $('auto-master');
    if (masterBtn) {
      masterBtn.classList.toggle('active', auto.on);
      masterBtn.textContent = auto.on ? 'AUTOPILOTE ON [Num0]' : 'AUTOPILOTE OFF [Num0]';
    }
    for (const btn of document.querySelectorAll('#auto-profile-row button[data-profile]')) {
      btn.classList.toggle('active', btn.getAttribute('data-profile') === auto.profile);
    }
    const qFonds = $('auto-quick-fonds');
    if (qFonds) qFonds.classList.toggle('active', auto.on && auto.fonds);
    const qAssets = $('auto-quick-assets');
    if (qAssets) qAssets.classList.toggle('active', auto.on && auto.assets);
    const qFiltres = $('auto-quick-filtres');
    if (qFiltres) qFiltres.classList.toggle('active', auto.on && auto.filtres);
    const qFx = $('auto-quick-fx');
    if (qFx) qFx.classList.toggle('active', auto.on && auto.fx);

    const apFonds = $('ap-fonds-toggle');
    if (apFonds) apFonds.classList.toggle('active', auto.on && auto.fonds);
    const apFondsEvery = $('ap-fonds-every');
    if (apFondsEvery && document.activeElement !== apFondsEvery) apFondsEvery.value = String(auto.everyBeats);
    const apCam = $('ap-include-cam');
    if (apCam) apCam.checked = Boolean(auto.includeCamera);
    const apDrops = $('ap-react-drops');
    if (apDrops) apDrops.checked = Boolean(auto.reactDrops);

    const apAssets = $('ap-assets-toggle');
    if (apAssets) apAssets.classList.toggle('active', auto.on && auto.assets);
    const apAssetsEvery = $('ap-assets-every');
    if (apAssetsEvery && document.activeElement !== apAssetsEvery) {
      apAssetsEvery.value = String(auto.assetsEveryBeats || 8);
    }
    const apAssetsPool = $('ap-assets-pool');
    if (apAssetsPool && document.activeElement !== apAssetsPool) {
      apAssetsPool.value = auto.assetsPool || 'same';
    }
    const apAssetsVary = $('ap-assets-vary');
    if (apAssetsVary) apAssetsVary.checked = Boolean(auto.assetsVary);

    const apFiltres = $('ap-filtres-toggle');
    if (apFiltres) apFiltres.classList.toggle('active', auto.on && auto.filtres);
    const apFiltresEvery = $('ap-filtres-every');
    if (apFiltresEvery && document.activeElement !== apFiltresEvery) {
      apFiltresEvery.value = String(auto.filtresEveryBeats || 16);
    }
  }

  function syncPanelsUI() {
    const assetTarget = C.targetAssetLayer(false);
    const targetLbl = $('asset-target-label');
    if (targetLbl) {
      targetLbl.textContent = assetTarget
        ? 'Cible : ' + (GVJ.KIND_LABELS[assetTarget.kind] || assetTarget.kind) + ' · ' + C.layerLabel(assetTarget)
        : 'Cible : aucun calque asset (cliquer un asset pour créer)';
    }

    for (const card of C.sceneCards) {
      card.node.classList.toggle('active', card.id === C.state.scene.id);
    }
    for (const btn of document.querySelectorAll('#transition-row button')) {
      btn.classList.toggle('active', Number(btn.getAttribute('data-transition')) === C.state.scene.transitionMs);
    }
    for (const btn of document.querySelectorAll('#ascii-size-row button')) {
      btn.classList.toggle('active', btn.getAttribute('data-ascii-size') === C.state.asciiSize);
    }
    for (const btn of document.querySelectorAll('#asset-color-row button')) {
      btn.classList.toggle(
        'active',
        Boolean(assetTarget) && (assetTarget.color || 'auto') === btn.getAttribute('data-asset-color'),
      );
    }
    for (const btn of document.querySelectorAll('#layout-row button')) {
      btn.classList.toggle('active', Boolean(assetTarget) && assetTarget.layout === btn.getAttribute('data-layout'));
    }
    for (const btn of document.querySelectorAll('#anim-row button')) {
      btn.classList.toggle('active', Boolean(assetTarget) && assetTarget.anim === btn.getAttribute('data-anim'));
    }

    // Sync slider étirement vertical dans onglet TEXTE
    const txtLayer = activeTextLayer();
    const syInput = $('text-scaley');
    const syOut = $('text-scaley-out');
    if (txtLayer && syInput && document.activeElement !== syInput) {
      const sy = typeof txtLayer.scaleY === 'number' ? txtLayer.scaleY : 1.15;
      syInput.value = String(sy);
      if (syOut) syOut.textContent = sy.toFixed(2);
    }

    for (const btn of document.querySelectorAll('#filter-grid button')) {
      const id = btn.getAttribute('data-filter');
      const used = C.state.layers.some((layer) => layer.kind === 'filtre' && layer.filter === id);
      btn.classList.toggle('active', used);
    }
    for (const btn of document.querySelectorAll('#filter-presets button')) {
      const name = btn.getAttribute('data-preset');
      const preset = C.FILTER_PRESETS.find((p) => p.name === name);
      const used =
        Boolean(preset) &&
        C.state.layers.some(
          (layer) => layer.kind === 'filtre' && layer.filter === preset.filter && layer.asset === preset.asset,
        );
      btn.classList.toggle('active', used);
    }

    refreshChips();
    renderFilterList();
    syncAutopilotUI();
    syncFxRack();
  }

  // --- Mini-aperçu fidèle à la live (~20 fps, léger, basé sur GVJ.Render) --

  const preview = (function () {
    let enabled = true;
    try {
      const saved = window.localStorage.getItem(GVJ.PREVIEW_KEY);
      if (saved === '0') enabled = false;
    } catch (error) {
      /* silencieux */
    }

    const previewBudget = new GVJ.Scenes.StrobeBudget();
    const previewFlash = new GVJ.Scenes.FlashGuard(previewBudget);
    const renderer = GVJ.Render.createRenderer(C.assets, previewBudget, previewFlash);

    let scene = null;
    let sceneId = '';
    let lastDrawMs = 0;

    function syncButton() {
      const btn = $('preview-toggle');
      const canvas = $('preview-canvas');
      if (btn) {
        btn.textContent = enabled ? 'APERÇU ON' : 'APERÇU OFF';
        btn.classList.toggle('active', enabled);
      }
      if (canvas) canvas.classList.toggle('hidden', !enabled);
    }

    function toggle() {
      enabled = !enabled;
      try {
        window.localStorage.setItem(GVJ.PREVIEW_KEY, enabled ? '1' : '0');
      } catch (error) {
        /* silencieux */
      }
      if (!enabled && scene) {
        if (typeof scene.destroy === 'function') scene.destroy();
        scene = null;
        sceneId = '';
      }
      syncButton();
    }

    function clearCaches() {
      renderer.clearCaches();
    }

    function tick(nowMs, audioFrame) {
      if (!enabled) return;
      if (nowMs - lastDrawMs < 50) return; // ~20 fps max, fluide et léger
      const dt = lastDrawMs ? Math.min(0.1, (nowMs - lastDrawMs) / 1000) : 0.05;
      lastDrawMs = nowMs;

      const canvas = $('preview-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;

      if (C.state.master.blackout) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        return;
      }

      const wanted = C.state.scene.id;
      if (wanted !== sceneId || !scene) {
        if (scene && typeof scene.destroy === 'function') scene.destroy();
        GVJ.THUMBNAIL = true;
        scene = GVJ.Scenes.create(wanted, ctx, canvas, C.assets, 2);
        scene.resize(w, h);
        GVJ.THUMBNAIL = false;
        sceneId = wanted;
      }

      const frozen = Boolean(C.state.master.freeze);
      GVJ.THUMBNAIL = true;
      if (!frozen) {
        scene.update(dt, audioFrame, C.state, nowMs / 1000);
      }
      renderer.updateReactions(C.state, frozen ? null : audioFrame, frozen ? 0 : dt, nowMs);
      previewFlash.update(nowMs);

      const energy = audioFrame && typeof audioFrame.energy === 'number' ? audioFrame.energy : 1;
      const energyFactor = Math.min(2.0, Math.max(0.75, 0.78 + 0.35 * energy));
      const slam = renderer.getZoomSlamTransform();
      const zoom = 1 + slam.zoom;
      const rad = (slam.angleDeg * Math.PI) / 180;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.fillStyle = GVJ.PALETTE.black;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      if (zoom !== 1 || rad !== 0) {
        ctx.translate(w / 2, h / 2);
        if (rad !== 0) ctx.rotate(rad);
        ctx.scale(zoom, zoom);
        ctx.translate(-w / 2, -h / 2);
      }
      scene.draw(ctx, C.state);
      GVJ.THUMBNAIL = false;

      renderer.drawContentLayers(ctx, C.state, w, h, nowMs, energyFactor);
      renderer.drawFilterLayers(ctx, canvas, C.state, w, h, nowMs, energyFactor);
      ctx.restore();

      renderer.drawFxPads(ctx, canvas, C.state, w, h, nowMs, audioFrame);
    }

    return { syncButton: syncButton, toggle: toggle, tick: tick, clearCaches: clearCaches, isEnabled: () => enabled };
  })();

  C.showTab = showTab;
  C.buildScenes = buildScenes;
  C.renderThumb = renderThumb;
  C.buildTransitionRow = buildTransitionRow;
  C.buildAsciiSizeRow = buildAsciiSizeRow;
  C.refreshCameras = refreshCameras;
  C.allowCamera = allowCamera;
  C.buildAllAssetGrids = buildAllAssetGrids;
  C.buildLayoutRows = buildLayoutRows;
  C.buildTextControls = buildTextControls;
  C.applyText = applyText;
  C.activeTextLayer = activeTextLayer;
  C.buildFilterPresets = buildFilterPresets;
  C.buildFilterGrid = buildFilterGrid;
  C.refreshSets = refreshSets;
  C.buildFxRack = buildFxRack;
  C.buildAutopilotBlocks = buildAutopilotBlocks;
  C.syncPanelsUI = syncPanelsUI;
  C.preview = preview;
})(window.GVJ = window.GVJ || {});
