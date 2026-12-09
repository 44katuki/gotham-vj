/**
 * GOTHAM VJ — contrôleur (schéma v2, pile de couches).
 *
 * Seule source de vérité : chaque action est appliquée localement, persistée,
 * puis diffusée à la live (patch pour les réglages, snapshot pour les
 * changements de structure : ajout / ordre / suppression de couche).
 *
 * Quatre onglets (Scènes, Assets, Texte, Filtres) puis la pile de couches,
 * toujours visible. Colonne audio/maîtres à droite.
 */
(function (GVJ) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SNAPSHOT_MS = 2000;
  const METER_MS = 50;

  /** Presets de filtres prêts à l'emploi (§4 du brief V2). */
  const FILTER_PRESETS = [
    { name: 'GRUNGE', desc: 'TEXTURE_1 · Lumière tamisée · 30 %', asset: 'tex-1', filter: null, blend: 'soft-light', opacity: 0.3, beat: 'pulse' },
    { name: 'GRANIT', desc: 'TEXTURE_2 · Incrustation · 25 %', asset: 'tex-2', filter: null, blend: 'overlay', opacity: 0.25, beat: 'none' },
    { name: 'FUMÉE ROSE', desc: 'Halation rose · Éclaircir · 20 %', asset: null, filter: 'halation', blend: 'lighten', opacity: 0.2, beat: 'pulse' },
    { name: 'ANALOGIQUE', desc: 'VHS · Normal · 60 %', asset: null, filter: 'vhs', blend: 'source-over', opacity: 0.6, beat: 'glitch' },
    { name: 'CATHODIQUE', desc: 'Scanlines · Produit · 15 %', asset: null, filter: 'scanlines', blend: 'multiply', opacity: 0.15, beat: 'none' },
    { name: "BAIN D'ENCRE", desc: 'Encloué · Normal · 80 %', asset: null, filter: 'encloue', blend: 'source-over', opacity: 0.8, beat: 'drift' },
  ];

  let state = GVJ.loadPersisted() || GVJ.defaultState();
  let selectedLayerId = state.layers.length ? state.layers[state.layers.length - 1].id : '';
  let panelLayerId = '';
  let activeTab = 'scenes';
  let textStyle = 'plein';

  const assets = new GVJ.Assets();
  const audio = new GVJ.Audio.FileModule($('audio-host'));
  const bus = new GVJ.SyncBus('controller', {
    onMessage: handleMessage,
    onMode: () => updateStatus(),
  });

  /** @type {Array<{id:string, node:HTMLElement}>} */
  let sceneCards = [];
  let lastMeter = 0;
  let lastSnapshot = 0;
  let audioSyncLock = false;
  let beatCounter = 0;

  // --- État ---------------------------------------------------------------

  /**
   * @param {any} patch
   * @param {{snapshot?: boolean}} [options]
   */
  function commit(patch, options) {
    state.v += 1;
    GVJ.applyPatch(state, patch);
    GVJ.saveState(state);
    bus.send({ type: 'patch', v: state.v, patch: patch });
    if (options && options.snapshot) sendSnapshot();
    render();
  }

  function sendSnapshot() {
    bus.send({ type: 'snapshot', state: state });
    lastSnapshot = performance.now();
  }

  /** @param {any} msg */
  function handleMessage(msg) {
    if (msg.type === 'hello' || msg.type === 'probe') sendSnapshot();
  }

  /**
   * Applique une mutation à la pile : remplacement du tableau, snapshot.
   * @param {(layers: any[]) => void} mutate
   */
  function updateLayers(mutate) {
    const layers = state.layers.map((layer) => Object.assign({}, layer));
    mutate(layers);
    commit({ layers: layers.slice(0, GVJ.MAX_LAYERS) }, { snapshot: true });
  }

  /** @param {string} id */
  function layerById(id) {
    return state.layers.find((layer) => layer.id === id) || null;
  }

  function selectedLayer() {
    return layerById(selectedLayerId) || state.layers[0] || null;
  }

  /** @param {any} layer */
  function layerLabel(layer) {
    if (layer.kind === 'filtre') {
      return layer.asset ? assets.name(layer.asset) : GVJ.FILTER_LABELS[layer.filter] || 'Filtre';
    }
    if (layer.kind === 'texte' || layer.kind === 'titre') {
      return layer.asset ? assets.name(layer.asset) : layer.content || 'Vide';
    }
    return layer.asset ? assets.name(layer.asset) : 'Vide';
  }

  /** @param {string} kind */
  function firstAssetOf(kind) {
    const type = kind === 'titre' ? 'titre' : kind === 'logo' ? 'logo' : kind === 'symbole' ? 'symbole' : '';
    if (!type) return null;
    const list = assets.list(type);
    return list.length ? list[0].id : null;
  }

  // --- Onglets ------------------------------------------------------------

  /** @param {string} name */
  function showTab(name) {
    activeTab = name;
    for (const tab of document.querySelectorAll('.tab')) {
      tab.classList.toggle('active', tab.getAttribute('data-tab') === name);
    }
    for (const panel of document.querySelectorAll('.tab-panel')) {
      panel.classList.toggle('hidden', panel.id !== 'panel-' + name);
    }
  }

  // --- Scènes -------------------------------------------------------------

  function buildScenes() {
    const list = $('scene-list');
    list.textContent = '';
    sceneCards = [];
    const ids = GVJ.Scenes.ids();
    ids.forEach((id, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'scene-card';
      card.dataset.scene = id;

      const thumb = document.createElement('canvas');
      thumb.width = 192;
      thumb.height = 108;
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
      card.addEventListener('click', () => selectScene(id));
      list.appendChild(card);
      sceneCards.push({ id: id, node: card });
      renderThumb(thumb, id);
    });
  }

  /** Premier logo du manifeste, pour les vignettes de la scène ASCII. */
  function thumbLogoId() {
    const logos = assets.list('logo');
    return logos.length ? logos[0].id : null;
  }

  /**
   * Une couche peut-elle nourrir la scène ASCII (logo ou texte visible) ?
   * @param {any} layer
   */
  function isThumbSource(layer) {
    if (!layer.visible) return false;
    if (layer.kind === 'texte') return !!(layer.content || '').trim();
    return layer.kind === 'logo' || layer.kind === 'titre';
  }

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {string} id
   */
  function renderThumb(canvas, id) {
    try {
      GVJ.THUMBNAIL = true;
      const ctx = canvas.getContext('2d');
      const scene = GVJ.Scenes.create(id, ctx, canvas, assets, 2);
      scene.resize(192, 108);
      // La scène ASCII a besoin d'une source : sans texte ni logo, la vignette
      // serait un carré noir. On lui prête le crâne le temps du rendu.
      const thumbState = id === 'ascii' && !state.layers.some(isThumbSource)
        ? Object.assign({}, state, {
            layers: state.layers.concat([
              GVJ.makeLayer('logo', { asset: thumbLogoId(), scale: 0.8 }),
            ]),
          })
        : state;
      scene.update(0.016, null, thumbState, 1.2);
      scene.update(0.2, null, thumbState, 2.1);
      scene.draw(ctx, thumbState);
      scene.destroy();
    } catch (error) {
      console.warn('[gotham-vj] vignette ' + id + ' :', error);
    } finally {
      GVJ.THUMBNAIL = false;
    }
  }

  /** @param {string} id */
  function selectScene(id) {
    if (state.scene.id === id) return;
    commit({ scene: { id: id, prev: state.scene.id } }, { snapshot: true });
  }

  // --- Assets -------------------------------------------------------------

  /** @param {string} kind @param {string} id */
  function assignAsset(kind, id) {
    const target = state.layers.find((layer) => layer.kind === kind);
    if (target) {
      updateLayers((layers) => {
        for (const layer of layers) {
          if (layer.id === target.id) {
            layer.asset = layer.asset === id ? null : id;
            layer.visible = true;
          }
        }
      });
      selectedLayerId = target.id;
      panelLayerId = '';
      render();
      return;
    }
    addLayer(kind, { asset: id });
  }

  /** @param {string} type @param {HTMLElement} container @param {string} kind */
  function buildAssetGrid(type, container, kind) {
    container.textContent = '';
    const entries = assets.list(type);
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Aucun asset — lancer tools/fetch-assets.ps1';
      container.appendChild(empty);
      return;
    }
    for (const entry of entries) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.asset = entry.id;
      chip.title = entry.name;
      const info = assets.info(entry.id);
      if (info.alpha && info.dark) chip.classList.add('dark');
      const img = assets.image(entry.id);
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
      caption.textContent = entry.type === 'symbole' ? entry.id.replace('sym-', '') : entry.name.replace(/\.(png|otf)$/i, '').replace(/^GTHM_/, '').replace(/_/g, ' ');
      chip.appendChild(caption);
      chip.addEventListener('click', () => assignAsset(kind, entry.id));
      container.appendChild(chip);
    }
  }

  function refreshChips() {
    const byKind = { logo: 'logo-grid', symbole: 'symbol-grid', titre: 'title-grid' };
    for (const kind of Object.keys(byKind)) {
      const container = $(byKind[kind]);
      if (!container) continue;
      const active = new Set(
        state.layers.filter((layer) => layer.kind === kind && layer.asset).map((layer) => layer.asset),
      );
      for (const chip of container.querySelectorAll('.chip')) {
        chip.classList.toggle('active', active.has(chip.getAttribute('data-asset')));
      }
    }
  }

  // --- Pile de couches ----------------------------------------------------

  /** @param {string} kind @param {any} [overrides] */
  function addLayer(kind, overrides) {
    if (state.layers.length >= GVJ.MAX_LAYERS) return;
    if (kind === 'filtre' && state.layers.filter((layer) => layer.kind === 'filtre').length >= GVJ.MAX_FILTERS) return;
    const layer = GVJ.makeLayer(kind, overrides || {});
    if ((kind === 'logo' || kind === 'symbole' || kind === 'titre') && !layer.asset) {
      layer.asset = firstAssetOf(kind);
    }
    updateLayers((layers) => {
      layers.push(layer);
    });
    selectedLayerId = layer.id;
    panelLayerId = '';
    render();
  }

  /** @param {string} id */
  function removeLayer(id) {
    updateLayers((layers) => {
      const index = layers.findIndex((layer) => layer.id === id);
      if (index >= 0) layers.splice(index, 1);
    });
    if (selectedLayerId === id) {
      selectedLayerId = state.layers.length ? state.layers[0].id : '';
      panelLayerId = '';
    }
    render();
  }

  /** @param {string} id @param {number} dir */
  function moveLayer(id, dir) {
    updateLayers((layers) => {
      const index = layers.findIndex((layer) => layer.id === id);
      const next = index + dir;
      if (index < 0 || next < 0 || next >= layers.length) return;
      const moved = layers.splice(index, 1)[0];
      layers.splice(next, 0, moved);
    });
  }

  /** @param {string} id */
  function toggleVisible(id) {
    updateLayers((layers) => {
      for (const layer of layers) if (layer.id === id) layer.visible = !layer.visible;
    });
  }

  /** @param {string} id */
  function selectLayer(id) {
    selectedLayerId = id;
    panelLayerId = '';
    render();
  }

  /** @param {any} patch */
  function patchSelected(patch) {
    const layer = selectedLayer();
    if (!layer) return;
    updateLayers((layers) => {
      for (const item of layers) {
        if (item.id === layer.id) Object.assign(item, patch);
      }
    });
  }

  function renderLayerList() {
    const list = $('layer-list');
    list.textContent = '';
    const total = state.layers.length;
    state.layers.forEach((layer, index) => {
      const row = document.createElement('div');
      row.className = 'layer-row';
      row.classList.toggle('selected', layer.id === selectedLayerId);
      row.classList.toggle('off', !layer.visible);

      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      const assetEntry = layer.asset ? assets.entries.find((entry) => entry.id === layer.asset) : null;
      if (assetEntry) swatch.style.backgroundImage = 'url("' + encodeURI(assetEntry.file) + '")';
      else if (layer.kind === 'filtre') swatch.style.background = 'linear-gradient(135deg,#FF1AAC33,#000)';

      const kind = document.createElement('span');
      kind.className = 'layer-kind';
      kind.textContent = GVJ.KIND_LABELS[layer.kind] || layer.kind;

      const name = document.createElement('span');
      name.className = 'layer-name';
      name.textContent = layerLabel(layer);

      const eye = document.createElement('button');
      eye.type = 'button';
      eye.textContent = layer.visible ? '◉' : '◯';
      eye.title = 'Afficher / masquer';
      eye.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleVisible(layer.id);
      });

      const up = document.createElement('button');
      up.type = 'button';
      up.textContent = '↑';
      up.title = 'Monter';
      up.disabled = index === total - 1;
      up.addEventListener('click', (event) => {
        event.stopPropagation();
        moveLayer(layer.id, 1);
      });

      const down = document.createElement('button');
      down.type = 'button';
      down.textContent = '↓';
      down.title = 'Descendre';
      down.disabled = index === 0;
      down.addEventListener('click', (event) => {
        event.stopPropagation();
        moveLayer(layer.id, -1);
      });

      row.appendChild(swatch);
      row.appendChild(kind);
      row.appendChild(name);
      row.appendChild(eye);
      row.appendChild(up);
      row.appendChild(down);
      row.addEventListener('click', () => selectLayer(layer.id));
      list.appendChild(row);
    });
    if (!total) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Pile vide — ajouter une couche.';
      list.appendChild(empty);
    }
  }

  function makeSlider(id, label, value, min, max, step, onInput) {
    const wrap = document.createElement('label');
    wrap.className = 'slider';
    const head = document.createElement('span');
    head.className = 'slider-head';
    const name = document.createElement('span');
    name.textContent = label;
    const output = document.createElement('output');
    output.id = id + '-out';
    output.textContent = formatValue(value, step);
    head.appendChild(name);
    head.appendChild(output);

    const input = document.createElement('input');
    input.type = 'range';
    input.id = id;
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.addEventListener('input', () => {
      const next = Number(input.value);
      output.textContent = formatValue(next, step);
      onInput(next);
    });

    wrap.appendChild(head);
    wrap.appendChild(input);
    return wrap;
  }

  function formatValue(value, step) {
    return step < 0.1 ? value.toFixed(2) : String(Math.round(value));
  }

  function makeSelect(id, options, value, onChange) {
    const select = document.createElement('select');
    select.id = id;
    for (const option of options) {
      const node = document.createElement('option');
      node.value = option.value;
      node.textContent = option.label;
      if (option.value === value) node.selected = true;
      select.appendChild(node);
    }
    select.addEventListener('change', () => onChange(select.value));
    return select;
  }

  function renderLayerPanel(force) {
    const layer = selectedLayer();
    if (!layer) {
      $('layer-panel').textContent = '';
      panelLayerId = '';
      return;
    }
    if (!force && panelLayerId === layer.id) {
      syncPanelValues(layer);
      return;
    }
    panelLayerId = layer.id;
    const panel = $('layer-panel');
    panel.textContent = '';

    const head = document.createElement('div');
    head.className = 'row';
    const title = document.createElement('strong');
    title.style.flex = '1';
    title.style.fontSize = '10px';
    title.style.letterSpacing = '0.16em';
    title.textContent = (GVJ.KIND_LABELS[layer.kind] || layer.kind) + ' · RÉGLAGES';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger';
    remove.textContent = 'Supprimer';
    remove.addEventListener('click', () => removeLayer(layer.id));
    head.appendChild(title);
    head.appendChild(remove);
    panel.appendChild(head);

    if (layer.kind === 'filtre') {
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = 'EFFET';
      panel.appendChild(label);
      const options = [{ value: '', label: 'Asset (texture)' }].concat(
        GVJ.FILTERS.map((id) => ({ value: id, label: GVJ.FILTER_LABELS[id] })),
      );
      panel.appendChild(
        makeSelect('layer-filter', options, layer.filter || '', (value) => {
          patchSelected({ filter: value || null });
        }),
      );
    }

    if (layer.kind === 'titre' || layer.kind === 'texte') {
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = 'TEXTE';
      panel.appendChild(label);
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'text-input';
      input.maxLength = 120;
      input.value = layer.content;
      input.placeholder = 'Taper un texte…';
      input.addEventListener('input', () => {
        const value = input.value;
        patchSelected({ content: value });
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') input.blur();
      });
      panel.appendChild(input);

      const styleLabel = document.createElement('span');
      styleLabel.className = 'field-label';
      styleLabel.textContent = 'STYLE';
      panel.appendChild(styleLabel);
      const styles = document.createElement('div');
      styles.className = 'row tight';
      for (const style of GVJ.STYLES) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.style = style;
        button.textContent = GVJ.STYLE_LABELS[style];
        button.classList.toggle('active', layer.style === style);
        button.addEventListener('click', () => {
          textStyle = style;
          patchSelected({ style: style });
          render(true);
        });
        styles.appendChild(button);
      }
      panel.appendChild(styles);
    }

    if (layer.kind === 'titre') {
      const dim = document.createElement('label');
      dim.className = 'row';
      dim.style.marginTop = '8px';
      const text = document.createElement('span');
      text.textContent = 'Fond atténué';
      text.style.fontSize = '10px';
      text.style.color = '#8a8a8a';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = layer.dim;
      box.style.flex = '0 0 auto';
      box.addEventListener('change', () => patchSelected({ dim: box.checked }));
      dim.appendChild(text);
      dim.appendChild(box);
      panel.appendChild(dim);
    }

    const posLabel = document.createElement('span');
    posLabel.className = 'field-label';
    posLabel.textContent = 'POSITION';
    panel.appendChild(posLabel);
    const positions = document.createElement('div');
    positions.className = 'row tight';
    const zones = [
      { id: 'tl', label: '↖' },
      { id: 'center', label: '●' },
      { id: 'tr', label: '↗' },
      { id: 'bl', label: '↙' },
      { id: 'bottom', label: '↓' },
      { id: 'br', label: '↘' },
    ];
    for (const zone of zones) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pos-btn';
      button.dataset.pos = zone.id;
      button.textContent = zone.label;
      button.title = zone.id;
      button.classList.toggle('active', layer.pos === zone.id);
      button.addEventListener('click', () => {
        patchSelected({ pos: zone.id });
        render(true);
      });
      positions.appendChild(button);
    }
    panel.appendChild(positions);

    panel.appendChild(
      makeSlider('layer-x', 'OFFSET X (%)', layer.posX, -50, 50, 1, (value) => patchSelected({ posX: value })),
    );
    panel.appendChild(
      makeSlider('layer-y', 'OFFSET Y (%)', layer.posY, -50, 50, 1, (value) => patchSelected({ posY: value })),
    );
    panel.appendChild(
      makeSlider('layer-scale', 'ÉCHELLE', layer.scale, 0.02, 2, 0.01, (value) => patchSelected({ scale: value })),
    );
    panel.appendChild(
      makeSlider('layer-rotation', 'ROTATION (°)', layer.rotation, -45, 45, 1, (value) => patchSelected({ rotation: value })),
    );
    panel.appendChild(
      makeSlider('layer-opacity', 'OPACITÉ', layer.opacity, 0, 1, 0.01, (value) => patchSelected({ opacity: value })),
    );

    const blendLabel = document.createElement('span');
    blendLabel.className = 'field-label';
    blendLabel.textContent = 'MODE DE FUSION';
    panel.appendChild(blendLabel);
    panel.appendChild(
      makeSelect(
        'layer-blend',
        GVJ.BLENDS.map((blend) => ({ value: blend.id, label: blend.label })),
        layer.blend,
        (value) => patchSelected({ blend: value }),
      ),
    );

    const isImage = layer.kind === 'logo' || layer.kind === 'symbole' || layer.kind === 'titre';
    if (isImage) {
      const layoutLabel = document.createElement('span');
      layoutLabel.className = 'field-label';
      layoutLabel.textContent = 'DISPOSITION';
      panel.appendChild(layoutLabel);
      panel.appendChild(
        makeSelect(
          'layer-layout',
          GVJ.LAYOUTS.map((id) => ({ value: id, label: GVJ.LAYOUT_LABELS[id] })),
          layer.layout,
          (value) => patchSelected({ layout: value }),
        ),
      );

      const animLabel = document.createElement('span');
      animLabel.className = 'field-label';
      animLabel.textContent = 'ANIMATION';
      panel.appendChild(animLabel);
      panel.appendChild(
        makeSelect(
          'layer-anim',
          GVJ.ANIMS.map((id) => ({ value: id, label: GVJ.ANIM_LABELS[id] })),
          layer.anim,
          (value) => patchSelected({ anim: value }),
        ),
      );
    } else if (layer.kind === 'filtre') {
      const tintHint = document.createElement('p');
      tintHint.className = 'hint';
      tintHint.textContent =
        "Les filtres d'aplat (rose, noir, blanc) s'appliquent avec le mode de fusion choisi plus haut.";
      panel.appendChild(tintHint);
    }

    const beatLabel = document.createElement('span');
    beatLabel.className = 'field-label';
    beatLabel.textContent = 'RÉACTION AU BEAT';
    panel.appendChild(beatLabel);
    panel.appendChild(
      makeSelect(
        'layer-beat',
        GVJ.BEATS.map((beat) => ({ value: beat, label: GVJ.BEAT_LABELS[beat] })),
        layer.beat,
        (value) => patchSelected({ beat: value }),
      ),
    );
  }

  /** @param {any} layer */
  function syncPanelValues(layer) {
    const map = [
      ['layer-x', layer.posX, 1],
      ['layer-y', layer.posY, 1],
      ['layer-scale', layer.scale, 0.01],
      ['layer-rotation', layer.rotation, 1],
      ['layer-opacity', layer.opacity, 0.01],
    ];
    for (const [id, value, step] of map) {
      const input = $(id);
      const output = $(id + '-out');
      if (input && document.activeElement !== input) {
        input.value = String(value);
        if (output) output.textContent = formatValue(value, step);
      }
    }
  }

  // --- Texte --------------------------------------------------------------

  function activeTextLayer() {
    const selected = selectedLayer();
    if (selected && (selected.kind === 'texte' || selected.kind === 'titre')) return selected;
    return state.layers.find((layer) => layer.kind === 'texte') || state.layers.find((layer) => layer.kind === 'titre') || null;
  }

  function applyText() {
    const input = $('text-input');
    const content = input.value;
    let target = activeTextLayer();
    if (!target) {
      addLayer('texte', { content: content, style: textStyle });
      return;
    }
    updateLayers((layers) => {
      for (const layer of layers) {
        if (layer.id === target.id) {
          layer.content = content;
          layer.style = textStyle;
          layer.visible = true;
        }
      }
    });
    selectedLayerId = target.id;
    panelLayerId = '';
    render();
  }

  function buildStyleRow() {
    const row = $('style-row');
    row.textContent = '';
    for (const style of GVJ.STYLES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.style = style;
      button.textContent = GVJ.STYLE_LABELS[style];
      button.classList.toggle('active', textStyle === style);
      button.addEventListener('click', () => {
        textStyle = style;
        for (const item of row.querySelectorAll('button')) item.classList.toggle('active', item === button);
        const target = activeTextLayer();
        if (target) {
          updateLayers((layers) => {
            for (const layer of layers) if (layer.id === target.id) layer.style = style;
          });
        }
      });
      row.appendChild(button);
    }
  }

  // --- Filtres ------------------------------------------------------------

  function buildFilterPresets() {
    const container = $('filter-presets');
    container.textContent = '';
    for (const preset of FILTER_PRESETS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'preset';
      const name = document.createElement('strong');
      name.textContent = preset.name;
      const desc = document.createElement('span');
      desc.textContent = preset.desc;
      button.appendChild(name);
      button.appendChild(desc);
      button.addEventListener('click', () => applyFilterPreset(preset));
      container.appendChild(button);
    }
  }

  /** @param {any} preset */
  function applyFilterPreset(preset) {
    const same = state.layers.find(
      (layer) => layer.kind === 'filtre' && layer.filter === preset.filter && layer.asset === preset.asset,
    );
    if (same) {
      removeLayer(same.id);
      return;
    }
    const filters = state.layers.filter((layer) => layer.kind === 'filtre');
    if (filters.length >= GVJ.MAX_FILTERS) {
      // Remplace le plus ancien filtre de la pile.
      const oldest = filters[0];
      updateLayers((layers) => {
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
      selectedLayerId = oldest.id;
      panelLayerId = '';
      render();
      return;
    }
    addLayer('filtre', {
      asset: preset.asset,
      filter: preset.filter,
      blend: preset.blend,
      opacity: preset.opacity,
      beat: preset.beat,
    });
  }

  function renderFilterList() {
    const container = $('filter-list');
    container.textContent = '';
    const filters = state.layers.filter((layer) => layer.kind === 'filtre');
    if (!filters.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Aucun filtre — cliquer un preset.';
      container.appendChild(empty);
      return;
    }
    for (const layer of filters) {
      const row = document.createElement('div');
      row.className = 'layer-row';
      const name = document.createElement('span');
      name.className = 'layer-name';
      name.textContent = layerLabel(layer) + ' · ' + Math.round(layer.opacity * 100) + ' %';
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.textContent = layer.visible ? '◉' : '◯';
      toggle.addEventListener('click', () => toggleVisible(layer.id));
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = 'Réglages';
      edit.addEventListener('click', () => selectLayer(layer.id));
      row.appendChild(name);
      row.appendChild(toggle);
      row.appendChild(edit);
      container.appendChild(row);
    }
  }

  // --- Sets ---------------------------------------------------------------

  /** @returns {Array<{name:string, at:number, state:any}>} */
  function refreshSets() {
    const sets = GVJ.loadSets();
    const container = $('set-list');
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
      const name = document.createElement('span');
      name.className = 'set-name';
      name.textContent = set.name;
      const load = document.createElement('button');
      load.type = 'button';
      load.textContent = 'Charger';
      load.addEventListener('click', () => loadSet(index));
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'Suppr';
      del.addEventListener('click', () => {
        const next = GVJ.loadSets();
        next.splice(index, 1);
        GVJ.saveSets(next);
        refreshSets();
      });
      row.appendChild(name);
      row.appendChild(load);
      row.appendChild(del);
      container.appendChild(row);
    });
    return sets;
  }

  function saveSet() {
    const input = $('set-name');
    const name = (input.value || '').trim() || 'SET ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const sets = GVJ.loadSets();
    const snapshot = GVJ.sanitize(JSON.parse(JSON.stringify(state)));
    snapshot.set = name;
    const existing = sets.findIndex((set) => set.name.toLowerCase() === name.toLowerCase());
    const entry = { name: name, at: Date.now(), state: snapshot };
    if (existing >= 0) sets[existing] = entry;
    else sets.push(entry);
    GVJ.saveSets(sets);
    input.value = '';
    commit({ set: name }, { snapshot: true });
    refreshSets();
  }

  /** @param {number} index */
  function loadSet(index) {
    const sets = GVJ.loadSets();
    const set = sets[index];
    if (!set) return;
    const next = GVJ.sanitize(JSON.parse(JSON.stringify(set.state)));
    next.v = state.v + 1;
    next.set = set.name;
    state = next;
    GVJ.saveState(state);
    bus.send({ type: 'snapshot', state: state });
    selectedLayerId = state.layers.length ? state.layers[state.layers.length - 1].id : '';
    panelLayerId = '';
    render(true);
    updateStatus();
  }

  function exportSet() {
    $('set-io').value = JSON.stringify(GVJ.sanitize(JSON.parse(JSON.stringify(state))), null, 1);
  }

  function importSet() {
    const text = $('set-io').value;
    if (!text) return;
    try {
      const parsed = JSON.parse(text);
      const next = GVJ.sanitize(parsed);
      next.v = state.v + 1;
      state = next;
      GVJ.saveState(state);
      bus.send({ type: 'snapshot', state: state });
      selectedLayerId = state.layers.length ? state.layers[state.layers.length - 1].id : '';
      panelLayerId = '';
      render(true);
    } catch (error) {
      $('set-io').value = 'JSON invalide : ' + error.message;
    }
  }

  /** Trois sets de démonstration cohérents avec la DA, au premier lancement. */
  function ensureDemoSets() {
    if (GVJ.loadSets().length) return;
    const mk = (scene, layers, extra) => {
      const base = GVJ.defaultState();
      base.scene.id = scene;
      base.layers = layers.map((layer) => GVJ.makeLayer(layer.kind, layer));
      base.reactivity = extra.reactivity;
      base.master.punch = extra.punch;
      base.master.autopilot.on = extra.autopilot;
      return GVJ.sanitize(base);
    };
    const sets = [
      {
        name: 'OPEN MIC',
        at: Date.now(),
        state: mk(
          'particles',
          [
            { kind: 'logo', asset: 'logo-no-text', pos: 'center', scale: 0.4, opacity: 0.95, beat: 'pulse' },
            { kind: 'symbole', asset: 'sym-04', pos: 'br', scale: 0.22, opacity: 0.8 },
            { kind: 'texte', content: 'GOTHAM', pos: 'bottom', style: 'plein', scale: 1 },
          ],
          { reactivity: 55, punch: false, autopilot: false },
        ),
      },
      {
        name: 'DJ SET',
        at: Date.now(),
        state: mk(
          'skyline',
          [
            { kind: 'symbole', asset: 'sym-09', pos: 'br', scale: 0.26, opacity: 0.9, beat: 'drift' },
            { kind: 'filtre', asset: 'tex-1', blend: 'soft-light', opacity: 0.3, beat: 'pulse' },
            { kind: 'titre', asset: 'titre-k1nra', pos: 'center', scale: 0.9, opacity: 1, beat: 'pulse' },
          ],
          { reactivity: 78, punch: true, autopilot: true },
        ),
      },
      {
        name: 'CLOSING',
        at: Date.now(),
        state: mk(
          'grunge',
          [
            { kind: 'titre', asset: 'titre-corla', pos: 'center', scale: 0.85, opacity: 1, beat: 'glitch' },
            { kind: 'filtre', filter: 'vhs', blend: 'source-over', opacity: 0.45, beat: 'glitch' },
            { kind: 'filtre', filter: 'scanlines', blend: 'multiply', opacity: 0.12 },
          ],
          { reactivity: 88, punch: false, autopilot: false },
        ),
      },
    ];
    GVJ.saveSets(sets);
  }

  // --- Autopilot ----------------------------------------------------------

  /**
   * @param {any} frame
   */
  function tickAutopilot(frame) {
    const auto = state.master.autopilot;
    const any = auto.fonds || auto.assets || auto.filtres;
    if (!auto.on || !any) {
      beatCounter = 0;
      return;
    }
    if (!frame || !frame.beat) return;
    beatCounter += 1;
    if (beatCounter < auto.everyBeats) return;
    beatCounter = 0;

    if (auto.fonds) {
      const ids = GVJ.Scenes.ids().filter((id) => id !== state.scene.id);
      if (ids.length) selectScene(ids[Math.floor(Math.random() * ids.length)]);
    }
    if (auto.assets) {
      const targets = state.layers.filter(
        (layer) => layer.visible && (layer.kind === 'logo' || layer.kind === 'symbole' || layer.kind === 'titre'),
      );
      if (targets.length) {
        updateLayers((layers) => {
          for (const layer of layers) {
            if (!targets.some((target) => target.id === layer.id)) continue;
            layer.layout = GVJ.LAYOUTS[Math.floor(Math.random() * GVJ.LAYOUTS.length)];
            layer.anim = GVJ.ANIMS[Math.floor(Math.random() * GVJ.ANIMS.length)];
          }
        });
      }
    }
    if (auto.filtres) {
      toggleFilter(GVJ.FILTERS[Math.floor(Math.random() * GVJ.FILTERS.length)]);
    }
  }

  /** Ajoute le filtre s'il manque, le retire s'il est deja la. */
  function toggleFilter(filterId) {
    const existing = state.layers.find((layer) => layer.kind === 'filtre' && layer.filter === filterId);
    if (existing) {
      removeLayer(existing.id);
      return;
    }
    const filters = state.layers.filter((layer) => layer.kind === 'filtre');
    if (filters.length >= GVJ.MAX_FILTERS) removeLayer(filters[0].id);
    const isTint = filterId.indexOf('teinte') === 0;
    addLayer('filtre', {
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
      opacity: isTint ? 0.55 : 0.6,
    });
  }

  /**
   * Bloc autopilote, repete dans chaque onglet : un interrupteur par categorie
   * et un intervalle commun en beats.
   * @param {HTMLElement} container
   * @param {string} category fonds|assets|filtres
   */
  function buildAutopilotBlock(container, category) {
    if (!container) return;
    container.textContent = '';
    const title = document.createElement('h3');
    title.textContent = 'Autopilote';
    container.appendChild(title);

    const row = document.createElement('div');
    row.className = 'row';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'autopilot-toggle';
    toggle.dataset.category = category;
    toggle.textContent =
      category === 'fonds' ? 'Fonds' : category === 'assets' ? 'Assets' : 'Filtres';
    toggle.addEventListener('click', () => {
      const next = !state.master.autopilot[category];
      beatCounter = 0;
      const patch = { on: next || state.master.autopilot.on };
      patch[category] = next;
      commit({ master: { autopilot: patch } });
      render(true);
    });

    const every = document.createElement('select');
    every.className = 'autopilot-every';
    for (const value of GVJ.AUTOPILOT_BEATS) {
      const option = document.createElement('option');
      option.value = String(value);
      option.textContent = value + (value > 1 ? ' beats' : ' beat');
      every.appendChild(option);
    }
    every.addEventListener('change', () => {
      commit({ master: { autopilot: { everyBeats: Number(every.value) } } });
    });

    row.appendChild(toggle);
    row.appendChild(every);
    container.appendChild(row);

    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent =
      category === 'fonds'
        ? 'Change de fond seul au rythme choisi, sans jamais repeter le precedent.'
        : category === 'assets'
          ? "Change la disposition et l'animation des assets au rythme choisi."
          : 'Allume et eteint des filtres au rythme choisi.';
    container.appendChild(hint);
  }

  function syncAutopilotBlocks() {
    const auto = state.master.autopilot;
    for (const button of document.querySelectorAll('.autopilot-toggle')) {
      const category = button.getAttribute('data-category');
      const on = auto.on && Boolean(auto[category]);
      button.classList.toggle('active', on);
      button.setAttribute('aria-pressed', String(on));
    }
    for (const select of document.querySelectorAll('.autopilot-every')) {
      if (document.activeElement !== select) select.value = String(auto.everyBeats);
    }
  }

  /** Dispositions et animations : puces agissant sur la couche d'asset. */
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
          patchSelected({ layout: id });
          render(true);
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
          patchSelected({ anim: id });
          render(true);
        });
        animRow.appendChild(button);
      }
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
        toggleFilter(id);
        render(true);
      });
      container.appendChild(button);
    }
  }

  /** Liste les cameras disponibles (les noms n'apparaissent qu'apres accord). */
  function refreshCameras() {
    const select = $('camera-select');
    if (!select) return;
    const current = state.camera.deviceId || '';
    select.textContent = '';
    const auto = document.createElement('option');
    auto.value = '';
    auto.textContent = 'Camera par defaut';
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
          option.textContent = device.label || 'Camera ' + index;
          select.appendChild(option);
        }
        finish();
      })
      .catch(finish);
  }

  function allowCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    navigator.mediaDevices
      .getUserMedia({ video: true })
      .then((stream) => {
        for (const track of stream.getTracks()) track.stop();
        refreshCameras();
      })
      .catch(() => {
        /* refus : le fond restera noir */
      });
  }

  // --- Interface ----------------------------------------------------------

  function syncAddButtons() {
    const full = state.layers.length >= GVJ.MAX_LAYERS;
    const filters = state.layers.filter((layer) => layer.kind === 'filtre').length;
    for (const button of document.querySelectorAll('#add-row button[data-add]')) {
      const kind = button.getAttribute('data-add');
      button.disabled = full || (kind === 'filtre' && filters >= GVJ.MAX_FILTERS);
    }
  }

  function render(force) {
    const selected = selectedLayer();
    for (const button of document.querySelectorAll('#layout-row button')) {
      button.classList.toggle(
        'active',
        Boolean(selected) && selected.layout === button.getAttribute('data-layout'),
      );
    }
    for (const button of document.querySelectorAll('#anim-row button')) {
      button.classList.toggle(
        'active',
        Boolean(selected) && selected.anim === button.getAttribute('data-anim'),
      );
    }
    for (const button of document.querySelectorAll('#filter-grid button')) {
      const id = button.getAttribute('data-filter');
      const used = state.layers.some((layer) => layer.kind === 'filtre' && layer.filter === id);
      button.classList.toggle('active', used);
    }
    for (const card of sceneCards) card.node.classList.toggle('active', card.id === state.scene.id);
    syncAddButtons();
    refreshChips();
    renderLayerList();
    renderLayerPanel(Boolean(force));
    renderFilterList();
    syncAudioControls();
    syncMasterControls();
  }

  function syncAudioControls() {
    const play = $('play');
    play.textContent = state.audio.playing ? 'PAUSE' : 'PLAY';
    play.classList.toggle('active', state.audio.playing);
    const loop = $('loop');
    loop.classList.toggle('active', state.audio.loop);
    loop.setAttribute('aria-pressed', String(state.audio.loop));
    const reactivity = $('reactivity');
    if (document.activeElement !== reactivity) reactivity.value = String(state.reactivity);
    $('reactivity-out').textContent = String(state.reactivity);
    $('audio-name').textContent = audio.sourceLabel;
  }

  function syncMasterControls() {
    const blackout = $('blackout');
    blackout.classList.toggle('active', state.master.blackout);
    blackout.setAttribute('aria-pressed', String(state.master.blackout));
    const freeze = $('freeze');
    freeze.classList.toggle('active', state.master.freeze);
    freeze.setAttribute('aria-pressed', String(state.master.freeze));
    const punch = $('punch');
    punch.classList.toggle('active', state.master.punch);
    punch.setAttribute('aria-pressed', String(state.master.punch));
    syncAutopilotBlocks();
  }

  function updateStatus() {
    const channel = bus.mode === 'channel';
    const peer = bus.hasPeer();
    $('sync-status').textContent = channel ? 'sync : canal direct' : 'sync : repli localStorage';
    $('sync-status').classList.toggle('warn', !channel);
    $('peer-status').textContent = peer ? 'live connectée' : 'live absente';
    $('peer-status').classList.toggle('warn', !peer);
  }

  function updateBanner() {
    const message = assets.missingLabel();
    const banner = $('banner');
    banner.textContent = message;
    banner.classList.toggle('visible', Boolean(message));
  }

  /** @param {any} frame */
  function updateMeters(frame) {
    $('level-bar').style.transform = 'scaleX(' + Math.min(1, frame.level || 0).toFixed(3) + ')';
    $('gauge-bass').style.transform = 'scaleY(' + Math.min(1, frame.bass || 0).toFixed(3) + ')';
    $('gauge-mid').style.transform = 'scaleY(' + Math.min(1, frame.mid || 0).toFixed(3) + ')';
    $('gauge-high').style.transform = 'scaleY(' + Math.min(1, frame.high || 0).toFixed(3) + ')';
  }

  // --- Actions ------------------------------------------------------------

  function togglePlay() {
    if (!audio.audio || !audio.audio.src) {
      $('file-input').click();
      return;
    }
    if (audio.playing) {
      audio.pause();
      commit({ audio: { playing: false } });
    } else {
      audio.play().then(() => commit({ audio: { playing: true } }));
    }
  }

  function toggleBlackout() {
    commit({ master: { blackout: !state.master.blackout } });
  }

  function toggleFreeze() {
    commit({ master: { freeze: !state.master.freeze } });
  }

  function togglePunch() {
    commit({ master: { punch: !state.master.punch } });
  }

  function cycleBlend() {
    const layer = selectedLayer();
    if (!layer) return;
    const index = GVJ.BLEND_IDS.indexOf(layer.blend);
    const next = GVJ.BLEND_IDS[(index + 1) % GVJ.BLEND_IDS.length];
    patchSelected({ blend: next });
    render(true);
  }

  // --- Câblage ------------------------------------------------------------

  function wire() {
    $('tabs').addEventListener('click', (event) => {
      const tab = event.target.closest('.tab');
      if (tab) showTab(tab.getAttribute('data-tab'));
    });

    $('file-input').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      audio.setLoop(state.audio.loop);
      audio.onEnded = () => {
        commit({ audio: { playing: false } });
      };
      audio.load(file).then(() => commit({ audio: { playing: audio.playing } }));
      event.target.value = '';
    });

    $('load-audio').addEventListener('click', () => $('file-input').click());
    $('play').addEventListener('click', togglePlay);
    $('loop').addEventListener('click', () => {
      const next = !state.audio.loop;
      audio.setLoop(next);
      commit({ audio: { loop: next } });
    });
    $('blackout').addEventListener('click', toggleBlackout);
    $('freeze').addEventListener('click', toggleFreeze);
    $('punch').addEventListener('click', togglePunch);
    $('flash').addEventListener('click', () => bus.send({ type: 'flash' }));

    const cameraSelect = $('camera-select');
    if (cameraSelect) {
      cameraSelect.addEventListener('change', () => {
        commit({ camera: { deviceId: cameraSelect.value || null } });
      });
    }
    const cameraAllow = $('camera-allow');
    if (cameraAllow) cameraAllow.addEventListener('click', allowCamera);

    $('reactivity').addEventListener('input', (event) => {
      const value = Number(event.target.value);
      $('reactivity-out').textContent = String(value);
      commit({ reactivity: value });
    });

    $('add-row').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-add]');
      if (button && !button.disabled) addLayer(button.getAttribute('data-add'));
    });

    $('set-save').addEventListener('click', saveSet);
    $('set-export').addEventListener('click', exportSet);
    $('set-import').addEventListener('click', importSet);
    $('set-name').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') saveSet();
    });

    $('reload-titles').addEventListener('click', () => {
      // Relit le manifeste (titres glissés dans assets/titres puis rechargés).
      loadAssets(true);
    });

    $('text-apply').addEventListener('click', applyText);
    $('text-clear').addEventListener('click', () => {
      const target = activeTextLayer();
      if (!target) return;
      updateLayers((layers) => {
        for (const layer of layers) if (layer.id === target.id) layer.content = '';
      });
      $('text-input').value = '';
    });
    $('text-input').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        applyText();
        event.target.blur();
      }
    });

    document.addEventListener('keydown', (event) => {
      const target = event.target;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (typing) {
        if (event.key === 'Escape') target.blur();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key >= '1' && event.key <= '6') {
        const index = Number(event.key) - 1;
        const ids = GVJ.Scenes.ids();
        if (ids[index]) selectScene(ids[index]);
        event.preventDefault();
        return;
      }
      if (event.key === '0') {
        updateLayers((layers) => {
          for (const layer of layers) layer.visible = false;
        });
        return;
      }
      const key = event.key.toLowerCase();
      const layerKeys = ['q', 'w', 'e', 'r', 't'];
      if (layerKeys.indexOf(key) >= 0) {
        const layer = state.layers[layerKeys.indexOf(key)];
        if (layer) toggleVisible(layer.id);
        return;
      }
      if (key === 'g') {
        cycleBlend();
        return;
      }
      if (key === ' ') {
        togglePlay();
        event.preventDefault();
      } else if (key === 'b') {
        toggleBlackout();
      } else if (key === 'f') {
        toggleFreeze();
      } else if (key === 'Enter') {
        applyText();
      }
    });
  }

  // --- Boucle audio -------------------------------------------------------

  function pump(now) {
    window.requestAnimationFrame(pump);
    if (now - lastSnapshot > SNAPSHOT_MS) sendSnapshot();
    if (!audio.playing) {
      if (state.audio.playing && !audioSyncLock) {
        audioSyncLock = true;
        commit({ audio: { playing: false } });
        audioSyncLock = false;
      }
      return;
    }
    const frame = audio.getFrame();
    bus.send({ type: 'audio', f: frame });
    tickAutopilot(frame);
    if (now - lastMeter >= METER_MS) {
      lastMeter = now;
      updateMeters(frame);
    }
  }

  // --- Démarrage ----------------------------------------------------------

  function loadAssets(reload) {
    return assets.load().then(() => {
      buildAssetGrid('logo', $('logo-grid'), 'logo');
      buildAssetGrid('symbole', $('symbol-grid'), 'symbole');
      buildAssetGrid('titre', $('title-grid'), 'titre');
      if (reload) {
        for (const card of sceneCards) {
          const canvas = card.node.querySelector('.scene-thumb');
          if (canvas) renderThumb(canvas, card.id);
        }
      }
      updateBanner();
      render(true);
    });
  }

  assets.read();
  ensureDemoSets();
  buildScenes();
  // Un état enregistré peut désigner un fond supprimé (skyline, strobe) :
  // on retombe sur le premier du registre plutôt que sur une carte vide.
  (function fixUnknownFond() {
    const ids = GVJ.Scenes.ids();
    if (ids.length && ids.indexOf(state.scene.id) === -1) state.scene.id = ids[0];
  })();
  buildFilterPresets();
  buildLayoutRows();
  buildFilterGrid();
  buildAutopilotBlock($('autopilot-fonds'), 'fonds');
  buildAutopilotBlock($('autopilot-assets'), 'assets');
  buildAutopilotBlock($('autopilot-filtres'), 'filtres');
  refreshCameras();
  buildStyleRow();
  refreshSets();
  wire();
  showTab('scenes');
  syncAudioControls();
  syncMasterControls();
  render(true);
  updateBanner();
  bus.start();
  sendSnapshot();

  loadAssets(false);
  window.requestAnimationFrame(pump);
  window.setInterval(updateStatus, 500);
  window.addEventListener('beforeunload', () => GVJ.saveState(state));

  // Point d'entrée de diagnostic (console, tests).
  window.GVJ_CONTROLLER = {
    get state() {
      return state;
    },
    get selectedLayerId() {
      return selectedLayerId;
    },
    bus: bus,
    audio: audio,
    assets: assets,
    commit: commit,
    selectScene: selectScene,
    addLayer: addLayer,
    applyFilterPreset: applyFilterPreset,
    loadSet: loadSet,
    saveSet: saveSet,
    tickAutopilot: tickAutopilot,
  };
})(window.GVJ = window.GVJ || {});
