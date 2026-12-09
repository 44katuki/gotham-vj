/**
 * GOTHAM VJ — contrôleur : pile de couches (haut → bas, AZERTY A Z E R T Y)
 * et inspecteur compact côte à côte avec synchronisation complète.
 */
(function (GVJ) {
  'use strict';

  const C = GVJ.Ctrl;
  const $ = C.$;
  const AZERTY_KEYS = ['A', 'Z', 'E', 'R', 'T', 'Y'];

  function formatValue(value, step) {
    return step < 0.1 ? Number(value).toFixed(2) : String(Math.round(Number(value)));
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

  function renderLayerList() {
    const list = $('layer-list');
    if (!list) return;
    list.textContent = '';
    const total = C.state.layers.length;

    if (!total) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Pile vide — ajouter une couche ci-dessus.';
      list.appendChild(empty);
      return;
    }

    // Ordre intuitif du HAUT vers le BAS : la couche du dessus (index total-1) est en haut.
    // ↑ monte visuellement ET en z-index (+1), ↓ descend visuellement ET en z-index (-1).
    for (let visual = 0; visual < total; visual += 1) {
      const index = total - 1 - visual;
      const layer = C.state.layers[index];

      const row = document.createElement('div');
      row.className = 'layer-row';
      row.classList.toggle('selected', layer.id === C.selectedLayerId);
      row.classList.toggle('off', !layer.visible);

      const badgeKey = document.createElement('span');
      badgeKey.className = 'layer-key';
      badgeKey.textContent = AZERTY_KEYS[visual] || String(visual + 1);
      badgeKey.title = 'Touche ' + badgeKey.textContent + ' : afficher / masquer';

      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      const assetEntry = layer.asset
        ? C.assets.entries.find((entry) => entry.id === layer.asset)
        : null;
      if (assetEntry) {
        swatch.style.backgroundImage = 'url("' + encodeURI(assetEntry.file) + '")';
      } else if (layer.kind === 'filtre') {
        swatch.classList.add('filter-swatch');
      } else if (layer.kind === 'texte' || layer.kind === 'titre') {
        swatch.classList.add('text-swatch');
        swatch.textContent = 'T';
      }

      const kind = document.createElement('span');
      kind.className = 'layer-kind';
      kind.textContent = GVJ.KIND_LABELS[layer.kind] || layer.kind;

      const name = document.createElement('span');
      name.className = 'layer-name';
      name.textContent = C.layerLabel(layer);

      row.appendChild(badgeKey);
      row.appendChild(swatch);
      row.appendChild(kind);
      row.appendChild(name);

      if (layer.dj) {
        const djBadge = document.createElement('span');
        djBadge.className = 'layer-badge';
        djBadge.textContent = 'DJ';
        row.appendChild(djBadge);
      } else if (layer.autoSwitch && GVJ.ASSET_KINDS.indexOf(layer.kind) !== -1) {
        const autoBadge = document.createElement('span');
        autoBadge.className = 'layer-badge';
        autoBadge.textContent = 'AUTO';
        row.appendChild(autoBadge);
      }

      const vis = document.createElement('button');
      vis.type = 'button';
      vis.textContent = layer.visible ? 'ON' : 'OFF';
      vis.classList.toggle('active', layer.visible);
      vis.title = 'Afficher / masquer (' + badgeKey.textContent + ')';
      vis.addEventListener('click', (event) => {
        event.stopPropagation();
        C.toggleVisible(layer.id);
      });

      const up = document.createElement('button');
      up.type = 'button';
      up.textContent = '↑';
      up.title = 'Monter (au-dessus)';
      up.disabled = index === total - 1;
      up.addEventListener('click', (event) => {
        event.stopPropagation();
        C.moveLayer(layer.id, 1);
      });

      const down = document.createElement('button');
      down.type = 'button';
      down.textContent = '↓';
      down.title = 'Descendre (en dessous)';
      down.disabled = index === 0;
      down.addEventListener('click', (event) => {
        event.stopPropagation();
        C.moveLayer(layer.id, -1);
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '×';
      del.className = 'danger';
      del.title = 'Supprimer la couche';
      del.addEventListener('click', (event) => {
        event.stopPropagation();
        C.removeLayer(layer.id);
      });

      row.appendChild(vis);
      row.appendChild(up);
      row.appendChild(down);
      row.appendChild(del);
      row.addEventListener('click', () => C.selectLayer(layer.id));
      list.appendChild(row);
    }
  }

  function renderLayerPanel(force) {
    const panel = $('layer-panel');
    if (!panel) return;
    const layer = C.selectedLayer();
    if (!layer) {
      panel.textContent = '';
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Sélectionner une couche pour ses réglages.';
      panel.appendChild(empty);
      C.panelLayerId = '';
      return;
    }
    if (!force && C.panelLayerId === layer.id) {
      syncPanelValues(layer);
      return;
    }
    C.panelLayerId = layer.id;
    panel.textContent = '';

    // En-tête inspecteur
    const head = document.createElement('div');
    head.className = 'row nowrap';
    head.style.marginBottom = '6px';
    const title = document.createElement('strong');
    title.style.flex = '1';
    title.style.fontSize = '10px';
    title.style.letterSpacing = '0.14em';
    title.style.textTransform = 'uppercase';
    title.textContent = (GVJ.KIND_LABELS[layer.kind] || layer.kind) + ' · ' + C.layerLabel(layer);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger';
    remove.style.flex = '0 0 auto';
    remove.style.padding = '4px 8px';
    remove.style.fontSize = '9px';
    remove.textContent = 'Suppr';
    remove.addEventListener('click', () => C.removeLayer(layer.id));
    head.appendChild(title);
    head.appendChild(remove);
    panel.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'inspector-grid';

    // Sélecteur d'effet pour les filtres
    if (layer.kind === 'filtre') {
      const wrap = document.createElement('div');
      wrap.className = 'inspector-full';
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = 'EFFET';
      const options = [{ value: '', label: 'Texture (asset)' }].concat(
        GVJ.FILTERS.map((id) => ({ value: id, label: GVJ.FILTER_LABELS[id] })),
      );
      wrap.appendChild(label);
      wrap.appendChild(
        makeSelect('layer-filter', options, layer.filter || '', (value) => {
          C.patchSelected({ filter: value || null });
        }),
      );
      grid.appendChild(wrap);
    }

    // Champ texte + Style pour texte/titre
    if (layer.kind === 'titre' || layer.kind === 'texte') {
      const wrap = document.createElement('div');
      wrap.className = 'inspector-full';
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = layer.dj ? 'TEXTE (DJ PROTÉGÉ)' : 'TEXTE';
      const input = document.createElement('input');
      input.type = 'text';
      input.id = 'layer-content';
      input.className = 'text-input';
      input.maxLength = 120;
      input.value = layer.content;
      input.placeholder = 'Taper un texte…';
      input.addEventListener('input', () => {
        C.patchSelected({ content: input.value });
        if (layer.dj) C.commit({ dj: { name: input.value } });
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') input.blur();
      });
      wrap.appendChild(label);
      wrap.appendChild(input);

      const styleLabel = document.createElement('span');
      styleLabel.className = 'field-label';
      styleLabel.textContent = 'STYLE';
      const styles = document.createElement('div');
      styles.className = 'row tight';
      styles.id = 'layer-style-row';
      for (const style of GVJ.STYLES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.style = style;
        btn.textContent = GVJ.STYLE_LABELS[style];
        btn.style.padding = '4px 7px';
        btn.style.fontSize = '9px';
        btn.classList.toggle('active', layer.style === style);
        btn.addEventListener('click', () => {
          C.textStyle = style;
          C.patchSelected({ style: style });
        });
        styles.appendChild(btn);
      }
      wrap.appendChild(styleLabel);
      wrap.appendChild(styles);
      grid.appendChild(wrap);
    }

    // Sélecteur de couleur (Auto / Blanc / Rose / Noir) pour assets & textes
    if (layer.kind !== 'filtre') {
      const colorWrap = document.createElement('div');
      colorWrap.className = 'inspector-full';
      const colorLabel = document.createElement('span');
      colorLabel.className = 'field-label';
      colorLabel.textContent = 'COULEUR';
      const colorRow = document.createElement('div');
      colorRow.className = 'row tight';
      colorRow.id = 'layer-color-row';
      for (const col of GVJ.COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.color = col;
        btn.textContent = GVJ.COLOR_LABELS[col];
        btn.style.padding = '4px 8px';
        btn.style.fontSize = '9px';
        btn.classList.toggle('active', (layer.color || 'auto') === col);
        btn.addEventListener('click', () => C.patchSelected({ color: col }));
        colorRow.appendChild(btn);
      }
      colorWrap.appendChild(colorLabel);
      colorWrap.appendChild(colorRow);
      grid.appendChild(colorWrap);
    }

    // Position rapide (non-filtres)
    if (layer.kind !== 'filtre') {
      const posWrap = document.createElement('div');
      posWrap.className = 'inspector-full';
      const posLabel = document.createElement('span');
      posLabel.className = 'field-label';
      posLabel.textContent = 'POSITION';
      const positions = document.createElement('div');
      positions.className = 'pos-row';
      positions.id = 'layer-pos-row';
      const zones = [
        { id: 'tl', label: '↖' },
        { id: 'center', label: '●' },
        { id: 'tr', label: '↗' },
        { id: 'bl', label: '↙' },
        { id: 'bottom', label: '↓' },
        { id: 'br', label: '↘' },
      ];
      for (const zone of zones) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pos-btn';
        btn.dataset.pos = zone.id;
        btn.textContent = zone.label;
        btn.classList.toggle('active', layer.pos === zone.id);
        btn.addEventListener('click', () => C.patchSelected({ pos: zone.id }));
        positions.appendChild(btn);
      }
      posWrap.appendChild(posLabel);
      posWrap.appendChild(positions);
      grid.appendChild(posWrap);
    }

    // Sliders sur 2 colonnes
    grid.appendChild(
      makeSlider('layer-opacity', 'OPACITÉ', layer.opacity, 0, 1, 0.01, (v) => C.patchSelected({ opacity: v })),
    );
    if (layer.kind !== 'filtre') {
      grid.appendChild(
        makeSlider('layer-scale', 'ÉCHELLE', layer.scale, 0.05, 2, 0.01, (v) => C.patchSelected({ scale: v })),
      );
      grid.appendChild(
        makeSlider('layer-x', 'OFFSET X (%)', layer.posX, -50, 50, 1, (v) => C.patchSelected({ posX: v })),
      );
      grid.appendChild(
        makeSlider('layer-y', 'OFFSET Y (%)', layer.posY, -50, 50, 1, (v) => C.patchSelected({ posY: v })),
      );
      grid.appendChild(
        makeSlider('layer-rotation', 'ROTATION (°)', layer.rotation, -45, 45, 1, (v) => C.patchSelected({ rotation: v })),
      );
    }

    // Mode de fusion + Réaction beat
    const blendWrap = document.createElement('div');
    const blendLabel = document.createElement('span');
    blendLabel.className = 'field-label';
    blendLabel.textContent = 'FUSION [G]';
    blendWrap.appendChild(blendLabel);
    blendWrap.appendChild(
      makeSelect(
        'layer-blend',
        GVJ.BLENDS.map((b) => ({ value: b.id, label: b.label })),
        layer.blend,
        (v) => C.patchSelected({ blend: v }),
      ),
    );
    grid.appendChild(blendWrap);

    const beatWrap = document.createElement('div');
    const beatLabel = document.createElement('span');
    beatLabel.className = 'field-label';
    beatLabel.textContent = 'BEAT';
    beatWrap.appendChild(beatLabel);
    beatWrap.appendChild(
      makeSelect(
        'layer-beat',
        GVJ.BEATS.map((b) => ({ value: b, label: GVJ.BEAT_LABELS[b] })),
        layer.beat,
        (v) => C.patchSelected({ beat: v }),
      ),
    );
    grid.appendChild(beatWrap);

    // Disposition & Animation pour les couches image
    const isImage = GVJ.ASSET_KINDS.indexOf(layer.kind) !== -1 || layer.kind === 'titre';
    if (isImage) {
      const layoutWrap = document.createElement('div');
      const layoutLabel = document.createElement('span');
      layoutLabel.className = 'field-label';
      layoutLabel.textContent = 'DISPOSITION';
      layoutWrap.appendChild(layoutLabel);
      layoutWrap.appendChild(
        makeSelect(
          'layer-layout',
          GVJ.LAYOUTS.map((id) => ({ value: id, label: GVJ.LAYOUT_LABELS[id] })),
          layer.layout,
          (v) => C.patchSelected({ layout: v }),
        ),
      );
      grid.appendChild(layoutWrap);

      const animWrap = document.createElement('div');
      const animLabel = document.createElement('span');
      animLabel.className = 'field-label';
      animLabel.textContent = 'ANIMATION';
      animWrap.appendChild(animLabel);
      animWrap.appendChild(
        makeSelect(
          'layer-anim',
          GVJ.ANIMS.map((id) => ({ value: id, label: GVJ.ANIM_LABELS[id] })),
          layer.anim,
          (v) => C.patchSelected({ anim: v }),
        ),
      );
      grid.appendChild(animWrap);
    }

    // Auto-switch d'asset par couche (logo, symbole, cyber, graff uniquement)
    if (GVJ.ASSET_KINDS.indexOf(layer.kind) !== -1) {
      const autoWrap = document.createElement('div');
      autoWrap.className = 'inspector-full';
      autoWrap.style.borderTop = '1px solid #2E2E2E';
      autoWrap.style.paddingTop = '6px';
      autoWrap.style.marginTop = '4px';

      const autoHead = document.createElement('div');
      autoHead.className = 'row tight';
      autoHead.style.marginBottom = '5px';

      const chkAuto = document.createElement('label');
      chkAuto.className = 'check-line';
      const boxAuto = document.createElement('input');
      boxAuto.type = 'checkbox';
      boxAuto.id = 'layer-auto-switch';
      boxAuto.checked = Boolean(layer.autoSwitch);
      boxAuto.addEventListener('change', () => C.patchSelected({ autoSwitch: boxAuto.checked }));
      chkAuto.appendChild(boxAuto);
      chkAuto.appendChild(document.createTextNode("Auto-switch d'asset"));

      const chkVary = document.createElement('label');
      chkVary.className = 'check-line';
      const boxVary = document.createElement('input');
      boxVary.type = 'checkbox';
      boxVary.id = 'layer-auto-vary';
      boxVary.checked = Boolean(layer.autoVary);
      boxVary.addEventListener('change', () => C.patchSelected({ autoVary: boxVary.checked }));
      chkVary.appendChild(boxVary);
      chkVary.appendChild(document.createTextNode('Varier dispo/anim'));

      autoHead.appendChild(chkAuto);
      autoHead.appendChild(chkVary);
      autoWrap.appendChild(autoHead);

      const autoSelects = document.createElement('div');
      autoSelects.className = 'row';
      autoSelects.appendChild(
        makeSelect(
          'layer-auto-beats',
          GVJ.ASSET_AUTO_BEATS.map((n) => ({ value: String(n), label: n + ' beats' })),
          String(layer.autoBeats || 8),
          (v) => C.patchSelected({ autoBeats: Number(v) }),
        ),
      );
      autoSelects.appendChild(
        makeSelect(
          'layer-auto-pool',
          [
            { value: 'same', label: 'Même catégorie' },
            { value: 'mixed', label: 'Pool mixte' },
          ],
          layer.autoPool || 'same',
          (v) => C.patchSelected({ autoPool: v }),
        ),
      );
      autoWrap.appendChild(autoSelects);
      grid.appendChild(autoWrap);
    }

    // Fond atténué pour les titres
    if (layer.kind === 'titre') {
      const dimWrap = document.createElement('div');
      dimWrap.className = 'inspector-full';
      const chk = document.createElement('label');
      chk.className = 'check-line';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.id = 'layer-dim';
      box.checked = Boolean(layer.dim);
      box.addEventListener('change', () => C.patchSelected({ dim: box.checked }));
      chk.appendChild(box);
      chk.appendChild(document.createTextNode('Atténuer le fond sous le titre'));
      dimWrap.appendChild(chk);
      grid.appendChild(dimWrap);
    }

    panel.appendChild(grid);
  }

  /** Synchronise TOUS les contrôles de l'inspecteur (y compris selects/boutons changés par l'autopilote). */
  function syncPanelValues(layer) {
    const sliders = [
      ['layer-x', layer.posX, 1],
      ['layer-y', layer.posY, 1],
      ['layer-scale', layer.scale, 0.01],
      ['layer-rotation', layer.rotation, 1],
      ['layer-opacity', layer.opacity, 0.01],
    ];
    for (const [id, value, step] of sliders) {
      const input = $(id);
      const output = $(id + '-out');
      if (input && document.activeElement !== input) {
        input.value = String(value);
        if (output) output.textContent = formatValue(value, step);
      }
    }

    const selects = [
      ['layer-blend', layer.blend],
      ['layer-beat', layer.beat],
      ['layer-layout', layer.layout],
      ['layer-anim', layer.anim],
      ['layer-filter', layer.filter || ''],
      ['layer-auto-beats', String(layer.autoBeats || 8)],
      ['layer-auto-pool', layer.autoPool || 'same'],
    ];
    for (const [id, value] of selects) {
      const el = $(id);
      if (el && document.activeElement !== el) el.value = value;
    }

    const checks = [
      ['layer-auto-switch', Boolean(layer.autoSwitch)],
      ['layer-auto-vary', Boolean(layer.autoVary)],
      ['layer-dim', Boolean(layer.dim)],
    ];
    for (const [id, checked] of checks) {
      const el = $(id);
      if (el) el.checked = checked;
    }

    const content = $('layer-content');
    if (content && document.activeElement !== content) content.value = layer.content || '';

    const colorRow = $('layer-color-row');
    if (colorRow) {
      for (const btn of colorRow.querySelectorAll('button[data-color]')) {
        btn.classList.toggle('active', btn.getAttribute('data-color') === (layer.color || 'auto'));
      }
    }

    const posRow = $('layer-pos-row');
    if (posRow) {
      for (const btn of posRow.querySelectorAll('button[data-pos]')) {
        btn.classList.toggle('active', btn.getAttribute('data-pos') === layer.pos);
      }
    }

    const styleRow = $('layer-style-row');
    if (styleRow) {
      for (const btn of styleRow.querySelectorAll('button[data-style]')) {
        btn.classList.toggle('active', btn.getAttribute('data-style') === layer.style);
      }
    }
  }

  function syncAddButtons() {
    const full = C.state.layers.length >= GVJ.MAX_LAYERS;
    const filters = C.state.layers.filter((layer) => layer.kind === 'filtre').length;
    for (const button of document.querySelectorAll('#add-row button[data-add]')) {
      const kind = button.getAttribute('data-add');
      button.disabled = full || (kind === 'filtre' && filters >= GVJ.MAX_FILTERS);
    }
  }

  C.renderLayerList = renderLayerList;
  C.renderLayerPanel = renderLayerPanel;
  C.syncAddButtons = syncAddButtons;
})(window.GVJ = window.GVJ || {});
