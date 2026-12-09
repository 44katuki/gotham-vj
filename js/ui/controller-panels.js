/**
 * GOTHAM VJ — contrôleur : 5 onglets (Fonds, Assets, Texte, Filtres, Sets)
 * et mini-aperçu live léger (~15 fps, désactivable avec persistance localStorage).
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
      const logos = C.assets.list('logo');
      const thumbState =
        id === 'ascii'
          ? Object.assign({}, C.state, {
              asciiSize: 'gros',
              layers: [GVJ.makeLayer('logo', { asset: logos.length ? logos[0].id : 'logo-no-text', scale: 0.8 })],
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
      btn.addEventListener('click', () => {
        C.commit({ scene: { transitionMs: item.ms } });
      });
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
      btn.addEventListener('click', () => {
        C.commit({ asciiSize: size });
      });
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
    // Incrémente retryToken pour relancer getUserMedia côté live (sans boucle infinie).
    const nextToken = ((C.state.camera && C.state.camera.retryToken) || 0) + 1;
    C.commit({ camera: { retryToken: nextToken } });
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    navigator.mediaDevices
      .getUserMedia({ video: true })
      .then((stream) => {
        for (const track of stream.getTracks()) track.stop();
        refreshCameras();
      })
      .catch(() => {
        /* refus : le fond reste noir */
      });
  }

  // --- Onglet 2 : ASSETS (Logos, Symboles, Cyber, Graff, Titres PNG) -------

  function assignAsset(kind, id) {
    // Modifie la couche sélectionnée si son type correspond, sinon crée/sélectionne.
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
          ? 'Déposer des images dans assets/' + type + '/ puis lancer tools/fetch-assets.ps1'
          : 'Aucun asset — lancer tools/fetch-assets.ps1';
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
      caption.textContent =
        entry.type === 'symbole'
          ? entry.id.replace('sym-', '')
          : entry.name.replace(/\.(png|jpg|jpeg|webp|otf)$/i, '').replace(/^GTHM_/, '').replace(/_/g, ' ');
      chip.appendChild(caption);
      chip.addEventListener('click', () => assignAsset(kind, entry.id));
      container.appendChild(chip);
    }
  }

  function buildAllAssetGrids() {
    buildAssetGrid('logo', $('logo-grid'), 'logo');
    buildAssetGrid('symbole', $('symbol-grid'), 'symbole');
    buildAssetGrid('cyber', $('cyber-grid'), 'cyber');
    buildAssetGrid('graff', $('graff-grid'), 'graff');
    buildAssetGrid('titre', $('title-grid'), 'titre');
  }

  function refreshChips() {
    const byKind = {
      logo: 'logo-grid',
      symbole: 'symbol-grid',
      cyber: 'cyber-grid',
      graff: 'graff-grid',
      titre: 'title-grid',
    };
    for (const kind of Object.keys(byKind)) {
      const container = $(byKind[kind]);
      if (!container) continue;
      const active = new Set(
        C.state.layers.filter((layer) => layer.asset).map((layer) => layer.asset),
      );
      for (const chip of container.querySelectorAll('.chip')) {
        chip.classList.toggle('active', active.has(chip.getAttribute('data-asset')));
      }
    }
  }

  function buildLayoutRows() {
    const layoutRow = $('layout-row');
    if (layoutRow) {
      layoutRow.textContent = '';
      for (const id of GVJ.LAYOUTS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.layout = id;
        button.textContent = GVJ.LAYOUT_LABELS[id];
        button.addEventListener('click', () => {
          C.patchSelected({ layout: id });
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
          C.patchSelected({ anim: id });
          C.render(true);
        });
        animRow.appendChild(button);
      }
    }
  }

  // --- Onglet 3 : TEXTE (4 presets + 4 styles) -----------------------------

  function activeTextLayer() {
    const selected = C.selectedLayer();
    if (selected && (selected.kind === 'texte' || selected.kind === 'titre')) return selected;
    return (
      C.state.layers.find((layer) => layer.kind === 'texte' && !layer.dj) ||
      C.state.layers.find((layer) => layer.kind === 'texte') ||
      C.state.layers.find((layer) => layer.kind === 'titre') ||
      null
    );
  }

  function applyText(forcedText) {
    const input = $('text-input');
    const content = typeof forcedText === 'string' ? forcedText : (input ? input.value : '');
    if (input && typeof forcedText === 'string') input.value = forcedText;
    const target = activeTextLayer();
    if (!target) {
      C.addLayer('texte', { content: content, style: C.textStyle });
      return;
    }
    C.updateLayers((layers) => {
      for (const layer of layers) {
        if (layer.id === target.id) {
          layer.content = content;
          layer.style = C.textStyle;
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

    // 2) Assets (Auto-switch)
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
        "Fait tourner les assets sans jamais répéter les 2 derniers. Le nom du DJ (texte/titre) n'est jamais touché.";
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

      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = 'Alterne 1 à 2 filtres cohérents au rythme des beats (respecte BYPASS FX).';
      filtresBox.appendChild(hint);
    }
  }

  function syncAutopilotUI() {
    const auto = C.state.master.autopilot;
    const masterBtn = $('auto-master');
    if (masterBtn) {
      masterBtn.classList.toggle('active', auto.on);
      masterBtn.textContent = auto.on ? 'AUTOPILOTE ON' : 'AUTOPILOTE OFF';
    }
    const qFonds = $('auto-quick-fonds');
    if (qFonds) qFonds.classList.toggle('active', auto.on && auto.fonds);
    const qAssets = $('auto-quick-assets');
    if (qAssets) qAssets.classList.toggle('active', auto.on && auto.assets);
    const qFiltres = $('auto-quick-filtres');
    if (qFiltres) qFiltres.classList.toggle('active', auto.on && auto.filtres);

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
    const selected = C.selectedLayer();

    for (const card of C.sceneCards) {
      card.node.classList.toggle('active', card.id === C.state.scene.id);
    }
    for (const btn of document.querySelectorAll('#transition-row button')) {
      btn.classList.toggle('active', Number(btn.getAttribute('data-transition')) === C.state.scene.transitionMs);
    }
    for (const btn of document.querySelectorAll('#ascii-size-row button')) {
      btn.classList.toggle('active', btn.getAttribute('data-ascii-size') === C.state.asciiSize);
    }
    for (const btn of document.querySelectorAll('#layout-row button')) {
      btn.classList.toggle('active', Boolean(selected) && selected.layout === btn.getAttribute('data-layout'));
    }
    for (const btn of document.querySelectorAll('#anim-row button')) {
      btn.classList.toggle('active', Boolean(selected) && selected.anim === btn.getAttribute('data-anim'));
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
  }

  // --- Mini-aperçu en direct (~15 fps, léger, toggle persisté) -------------

  const preview = (function () {
    let enabled = true;
    try {
      const saved = window.localStorage.getItem(GVJ.PREVIEW_KEY);
      if (saved === '0') enabled = false;
    } catch (error) {
      /* silencieux */
    }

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

    function drawLayerPreview(ctx, layer, w, h) {
      if (layer.kind === 'texte' || (layer.kind === 'titre' && !layer.asset)) {
        if (!layer.content) return;
        ctx.save();
        ctx.globalAlpha = layer.opacity;
        const onRose = C.state.scene.id === 'rose';
        const size = Math.max(9, Math.round((layer.kind === 'titre' ? h * 0.2 : h * 0.1) * layer.scale));
        ctx.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const y = layer.pos === 'bottom' ? h * 0.84 : h * 0.5;
        const fill =
          layer.color === 'black'
            ? '#141414'
            : layer.color === 'pink'
              ? '#FF1AAC'
              : layer.color === 'white'
                ? '#FFFFFF'
                : onRose
                  ? '#141414'
                  : '#FFFFFF';
        if (layer.style === 'inverse') {
          const tw = Math.min(w * 0.9, ctx.measureText(layer.content).width + 10);
          ctx.fillStyle = onRose ? '#141414' : '#FF1AAC';
          ctx.fillRect((w - tw) / 2, y - size * 0.7, tw, size * 1.4);
          ctx.fillStyle = onRose ? '#FFFFFF' : '#141414';
        } else {
          ctx.fillStyle = fill;
        }
        ctx.fillText(layer.content, w / 2, y, w * 0.92);
        ctx.restore();
        return;
      }

      const img = layer.asset ? C.assets.image(layer.asset) : null;
      if (!img) return;
      ctx.save();
      ctx.globalAlpha = layer.opacity;
      ctx.globalCompositeOperation = layer.blend || 'source-over';
      const ratio = img.width / img.height;
      const dh = Math.min(h * 0.85, h * layer.scale);
      const dw = dh * ratio;
      let x = (w - dw) / 2;
      let y = (h - dh) / 2;
      if (layer.pos === 'tl') { x = 8; y = 8; }
      else if (layer.pos === 'tr') { x = w - dw - 8; y = 8; }
      else if (layer.pos === 'bl') { x = 8; y = h - dh - 8; }
      else if (layer.pos === 'br') { x = w - dw - 8; y = h - dh - 8; }
      x += ((layer.posX || 0) / 100) * w;
      y += ((layer.posY || 0) / 100) * h;
      ctx.drawImage(img, x, y, dw, dh);
      ctx.restore();
    }

    function tick(nowMs, audioFrame) {
      if (!enabled) return;
      if (nowMs - lastDrawMs < 66) return; // ~15 fps max
      const dt = lastDrawMs ? Math.min(0.1, (nowMs - lastDrawMs) / 1000) : 0.066;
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

      GVJ.THUMBNAIL = true;
      if (!C.state.master.freeze) {
        scene.update(dt, audioFrame, C.state, nowMs / 1000);
      }
      ctx.fillStyle = GVJ.PALETTE.black;
      ctx.fillRect(0, 0, w, h);
      scene.draw(ctx, C.state);
      GVJ.THUMBNAIL = false;

      // Couches visibles
      for (const layer of C.state.layers) {
        if (!layer.visible || layer.kind === 'filtre') continue;
        drawLayerPreview(ctx, layer, w, h);
      }

      // Aplats filtres simples (respecte bypassFx)
      if (!C.state.master.bypassFx) {
        for (const layer of C.state.layers) {
          if (!layer.visible || layer.kind !== 'filtre') continue;
          if (layer.filter === 'teinte-rose' || layer.filter === 'teinte-noir' || layer.filter === 'teinte-blanc') {
            ctx.save();
            ctx.globalAlpha = layer.opacity;
            ctx.globalCompositeOperation = layer.blend || 'source-over';
            ctx.fillStyle =
              layer.filter === 'teinte-rose'
                ? GVJ.PALETTE.pink
                : layer.filter === 'teinte-noir'
                  ? GVJ.PALETTE.black
                  : GVJ.PALETTE.white;
            ctx.fillRect(0, 0, w, h);
            ctx.restore();
          }
        }
      }

      const hold = C.state.master.hold || {};
      if (hold.invert) {
        ctx.save();
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
      if (hold.flash) {
        ctx.fillStyle = GVJ.PALETTE.pink;
        ctx.fillRect(0, 0, w, h);
      }
    }

    return { syncButton: syncButton, toggle: toggle, tick: tick, isEnabled: () => enabled };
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
  C.buildAutopilotBlocks = buildAutopilotBlocks;
  C.syncPanelsUI = syncPanelsUI;
  C.preview = preview;
})(window.GVJ = window.GVJ || {});
