/**
 * GOTHAM VJ — contrôleur : panneau CALQUES permanent (AZERTY A Z E R T Y)
 * et inspecteur 100 % icônes SVG façon Illustrator (ZÉRO menu déroulant `<select>`).
 */
(function (GVJ) {
  'use strict';

  const C = GVJ.Ctrl;
  const $ = C.$;
  const AZERTY_KEYS = ['A', 'Z', 'E', 'R', 'T', 'Y'];

  // --- Bibliothèque d'icônes SVG plates façon Illustrator (18x18 / 14x14) --

  const LAYOUT_SVGS = {
    un: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.4"/><rect x="6" y="6" width="6" height="6"/></svg>',
    coins: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.4"/><rect x="3" y="3" width="4" height="4"/><rect x="11" y="3" width="4" height="4"/><rect x="3" y="11" width="4" height="4"/><rect x="11" y="11" width="4" height="4"/></svg>',
    six: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="2" y="4" width="3.5" height="3.5"/><rect x="7.25" y="4" width="3.5" height="3.5"/><rect x="12.5" y="4" width="3.5" height="3.5"/><rect x="2" y="10.5" width="3.5" height="3.5"/><rect x="7.25" y="10.5" width="3.5" height="3.5"/><rect x="12.5" y="10.5" width="3.5" height="3.5"/></svg>',
    huit: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1.5" y="4" width="2.8" height="3.5"/><rect x="5.6" y="4" width="2.8" height="3.5"/><rect x="9.7" y="4" width="2.8" height="3.5"/><rect x="13.8" y="4" width="2.8" height="3.5"/><rect x="1.5" y="10.5" width="2.8" height="3.5"/><rect x="5.6" y="10.5" width="2.8" height="3.5"/><rect x="9.7" y="10.5" width="2.8" height="3.5"/><rect x="13.8" y="10.5" width="2.8" height="3.5"/></svg>',
    neuf: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="2" y="2" width="3.5" height="3.5"/><rect x="7.25" y="2" width="3.5" height="3.5"/><rect x="12.5" y="2" width="3.5" height="3.5"/><rect x="2" y="7.25" width="3.5" height="3.5"/><rect x="7.25" y="7.25" width="3.5" height="3.5"/><rect x="12.5" y="7.25" width="3.5" height="3.5"/><rect x="2" y="12.5" width="3.5" height="3.5"/><rect x="7.25" y="12.5" width="3.5" height="3.5"/><rect x="12.5" y="12.5" width="3.5" height="3.5"/></svg>',
  };

  const ALIGN_SVGS = {
    tl: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.45"/><rect x="3" y="3" width="5" height="5"/></svg>',
    center: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.45"/><line x1="9" y1="2" x2="9" y2="16" stroke="currentColor" stroke-width="1" opacity="0.45"/><line x1="2" y1="9" x2="16" y2="9" stroke="currentColor" stroke-width="1" opacity="0.45"/><rect x="6" y="6" width="6" height="6"/></svg>',
    tr: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.45"/><rect x="10" y="3" width="5" height="5"/></svg>',
    bl: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.45"/><rect x="3" y="10" width="5" height="5"/></svg>',
    bottom: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.45"/><rect x="4" y="11" width="10" height="4"/></svg>',
    br: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.45"/><rect x="10" y="10" width="5" height="5"/></svg>',
  };

  const PLANE_SVGS = {
    back: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="2" y="2" width="9" height="9"/><rect x="7" y="7" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
    front: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="2" y="2" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.65"/><rect x="7" y="7" width="9" height="9"/></svg>',
  };

  const ANIM_SVGS = {
    fixe: '<svg viewBox="0 0 14 14" fill="currentColor"><rect x="4" y="4" width="6" height="6"/></svg>',
    pulse: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="4.5" y="4.5" width="5" height="5" fill="currentColor"/><rect x="1.5" y="1.5" width="11" height="11"/></svg>',
    flash: '<svg viewBox="0 0 14 14" fill="currentColor"><polygon points="8,1 2,8 7,8 6,13 12,6 7,6"/></svg>',
    derive: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="1,9 4,4 9,10 13,5"/></svg>',
    zoom: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4"><polyline points="1,5 1,1 5,1"/><polyline points="9,1 13,1 13,5"/><polyline points="13,9 13,13 9,13"/><polyline points="5,13 1,13 1,9"/></svg>',
    glitch: '<svg viewBox="0 0 14 14" fill="currentColor"><rect x="1" y="2" width="9" height="2.2"/><rect x="4" y="6" width="9" height="2.2"/><rect x="1" y="10" width="8" height="2.2"/></svg>',
    defile: '<svg viewBox="0 0 14 14" fill="currentColor"><rect x="1" y="5" width="3" height="4" opacity="0.35"/><rect x="5.5" y="5" width="3" height="4" opacity="0.65"/><rect x="10" y="4" width="3" height="6"/></svg>',
    tourne: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11 7A4 4 0 1 1 8.5 3.3"/><polyline points="8,1 11,3.5 8.5,5.5" fill="currentColor" stroke="none"/></svg>',
    'beat-flip': '<svg viewBox="0 0 14 14" fill="currentColor"><polygon points="1,2 6,7 1,12"/><rect x="6.5" y="1" width="1" height="12" opacity="0.5"/><polygon points="13,2 8,7 13,12" opacity="0.55"/></svg>',
  };

  function makeIconBtn(svg, label, title, isMini) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-btn' + (isMini ? ' mini' : '');
    if (title) btn.title = title;
    btn.innerHTML = svg + (label ? '<span>' + label + '</span>' : '');
    return btn;
  }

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

  function renderLayerList() {
    const list = $('layer-list');
    if (!list) return;
    list.textContent = '';
    const total = C.state.layers.length;

    if (!total) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'PILE VIDE — AJOUTER UN CALQUE CI-DESSUS.';
      list.appendChild(empty);
      return;
    }

    // Ordre du HAUT vers le BAS (A Z E R T Y)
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
      badgeKey.title = 'TOUCHE ' + badgeKey.textContent + ' : AFFICHER / MASQUER';

      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      const assetEntry = layer.asset
        ? C.assets.entries.find((entry) => entry.id === layer.asset)
        : null;
      if (assetEntry) {
        swatch.style.backgroundImage = 'url("' + encodeURI(assetEntry.file) + '")';
      } else if (layer.kind === 'filtre') {
        swatch.classList.add('filter-swatch');
      } else if (layer.kind === 'texte') {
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
      } else if (layer.kind === 'cyber-graff') {
        const plBadge = document.createElement('span');
        plBadge.className = 'layer-badge';
        plBadge.textContent = layer.plane === 'front' ? 'DEVANT' : 'FOND';
        row.appendChild(plBadge);
      }

      const vis = document.createElement('button');
      vis.type = 'button';
      vis.textContent = layer.visible ? 'ON' : 'OFF';
      vis.classList.toggle('active', layer.visible);
      vis.addEventListener('click', (event) => {
        event.stopPropagation();
        C.toggleVisible(layer.id);
      });

      const up = document.createElement('button');
      up.type = 'button';
      up.textContent = '↑';
      up.title = 'MONTER';
      up.disabled = index === total - 1;
      up.addEventListener('click', (event) => {
        event.stopPropagation();
        C.moveLayer(layer.id, 1);
      });

      const down = document.createElement('button');
      down.type = 'button';
      down.textContent = '↓';
      down.title = 'DESCENDRE';
      down.disabled = index === 0;
      down.addEventListener('click', (event) => {
        event.stopPropagation();
        C.moveLayer(layer.id, -1);
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '×';
      del.className = 'danger';
      del.title = 'SUPPRIMER';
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

  /** Inspecteur de calque : 100 % icônes plates & boutons directs, ZÉRO `<select>`. */
  function renderLayerPanel(force) {
    const panel = $('layer-panel');
    if (!panel) return;
    const layer = C.selectedLayer();
    if (!layer) {
      panel.textContent = '';
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'SÉLECTIONNER UN CALQUE POUR SES RÉGLAGES.';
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
    title.textContent = (GVJ.KIND_LABELS[layer.kind] || layer.kind) + ' · ' + C.layerLabel(layer);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger';
    remove.style.flex = '0 0 auto';
    remove.style.padding = '4px 8px';
    remove.style.fontSize = '9px';
    remove.textContent = 'SUPPR';
    remove.addEventListener('click', () => C.removeLayer(layer.id));
    head.appendChild(title);
    head.appendChild(remove);
    panel.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'inspector-grid';

    const isOverlayTex = layer.kind === 'filtre' && (layer.filter === 'overlay-tex' || Boolean(layer.asset));

    // 1. FILTRE : grille directe de boutons d'effets (zéro <select>)
    if (layer.kind === 'filtre' && !isOverlayTex) {
      const wrap = document.createElement('div');
      wrap.className = 'inspector-full';
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = 'EFFET';
      const fgrid = document.createElement('div');
      fgrid.className = 'row tight';
      fgrid.id = 'layer-filter-row';
      for (const id of GVJ.FILTERS) {
        if (id === 'overlay-tex') continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.filter = id;
        btn.textContent = GVJ.FILTER_LABELS[id];
        btn.style.padding = '4px 6px';
        btn.style.fontSize = '8px';
        btn.classList.toggle('active', layer.filter === id);
        btn.addEventListener('click', () => C.patchSelected({ filter: id, asset: null }));
        fgrid.appendChild(btn);
      }
      wrap.appendChild(label);
      wrap.appendChild(fgrid);
      grid.appendChild(wrap);
    }

    // 2. TEXTE : champ texte atomique (style PLEIN + étirement 1.8 fixe)
    if (layer.kind === 'texte') {
      const wrap = document.createElement('div');
      wrap.className = 'inspector-full';
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = layer.dj ? 'TEXTE DJ (PROTÉGÉ · PLEIN 1.8)' : 'TEXTE (PLEIN · ÉTIREMENT 1.8)';
      const input = document.createElement('input');
      input.type = 'text';
      input.id = 'layer-content';
      input.className = 'text-input';
      input.maxLength = 120;
      input.value = layer.content;
      input.placeholder = 'TAPER UN TEXTE…';
      input.addEventListener('input', () => C.updateSelectedTextContent(input.value));
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') input.blur();
      });
      wrap.appendChild(label);
      wrap.appendChild(input);
      grid.appendChild(wrap);
    }

    // 3. CYBER & GRAFF : PLAN (DERRIÈRE / DEVANT) avec icônes SVG
    if (layer.kind === 'cyber-graff') {
      const wrap = document.createElement('div');
      wrap.className = 'inspector-full';
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = 'PLAN (DERRIÈRE / DEVANT)';
      const row = document.createElement('div');
      row.className = 'row tight';
      row.id = 'layer-plane-row';
      for (const pl of GVJ.PLANES) {
        const btn = makeIconBtn(PLANE_SVGS[pl], GVJ.PLANE_LABELS[pl], GVJ.PLANE_LABELS[pl], true);
        btn.dataset.plane = pl;
        btn.classList.toggle('active', (layer.plane || 'back') === pl);
        btn.addEventListener('click', () => C.patchSelected({ plane: pl }));
        row.appendChild(btn);
      }
      wrap.appendChild(label);
      wrap.appendChild(row);
      grid.appendChild(wrap);
    }

    // 4. SYMBOLES & TEXTE : DISPOSITION (5 icônes SVG 1 / 4 / 6 / 8 / 9)
    if (layer.kind === 'symbole' || layer.kind === 'texte') {
      const wrap = document.createElement('div');
      wrap.className = 'inspector-full';
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = 'DISPOSITION (GRILLE)';
      const row = document.createElement('div');
      row.className = 'row tight';
      row.id = 'layer-layout-row';
      for (const lid of GVJ.LAYOUTS) {
        const btn = makeIconBtn(LAYOUT_SVGS[lid], GVJ.LAYOUT_LABELS[lid], 'GRILLE ' + GVJ.LAYOUT_LABELS[lid], false);
        btn.dataset.layout = lid;
        btn.classList.toggle('active', layer.layout === lid);
        btn.addEventListener('click', () => C.patchSelected({ layout: lid }));
        row.appendChild(btn);
      }
      wrap.appendChild(label);
      wrap.appendChild(row);
      grid.appendChild(wrap);
    }

    // 5. ALIGNEMENT façon Illustrator (SYMBOLES en vue 1 uniquement ; TEXTE toujours locké centré)
    if (layer.kind === 'symbole') {
      const wrap = document.createElement('div');
      wrap.className = 'inspector-full';
      wrap.id = 'layer-align-wrap';
      if (layer.layout !== 'un') wrap.classList.add('hidden');
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = 'ALIGNEMENT';
      const row = document.createElement('div');
      row.className = 'row tight';
      row.id = 'layer-pos-row';
      const alignTitles = {
        tl: 'HAUT-GAUCHE',
        center: 'CENTRE',
        tr: 'HAUT-DROITE',
        bl: 'BAS-GAUCHE',
        bottom: 'BAS-CENTRE',
        br: 'BAS-DROITE',
      };
      for (const pos of GVJ.POSITIONS) {
        const btn = makeIconBtn(ALIGN_SVGS[pos], '', alignTitles[pos], false);
        btn.dataset.pos = pos;
        btn.classList.toggle('active', layer.pos === pos);
        btn.addEventListener('click', () => C.patchSelected({ pos: pos }));
        row.appendChild(btn);
      }
      wrap.appendChild(label);
      wrap.appendChild(row);
      grid.appendChild(wrap);
    }

    // 6. COULEUR (symboles, cyber-graff, texte)
    if (layer.kind !== 'filtre') {
      const wrap = document.createElement('div');
      wrap.className = 'inspector-full';
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = 'COULEUR';
      const row = document.createElement('div');
      row.className = 'row tight';
      row.id = 'layer-color-row';
      for (const col of GVJ.COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.color = col;
        btn.textContent = GVJ.COLOR_LABELS[col];
        btn.style.padding = '4px 8px';
        btn.style.fontSize = '9px';
        btn.classList.toggle('active', (layer.color || 'auto') === col);
        btn.addEventListener('click', () => C.patchSelected({ color: col }));
        row.appendChild(btn);
      }
      wrap.appendChild(label);
      wrap.appendChild(row);
      grid.appendChild(wrap);
    }

    // 7. SLIDERS propres selon le type (ZÉRO Offset X/Y sur SYMBOLE et CYBER & GRAFF)
    grid.appendChild(
      makeSlider('layer-opacity', 'OPACITÉ (BASE)', layer.opacity, 0, 1, 0.01, (v) => C.patchSelected({ opacity: v })),
    );
    if (layer.kind === 'cyber-graff') {
      grid.appendChild(
        makeSlider('layer-scale', 'ÉCHELLE (1.10 → 3.00)', Math.max(1.1, layer.scale), 1.1, 3.0, 0.05, (v) =>
          C.patchSelected({ scale: v }),
        ),
      );
      grid.appendChild(
        makeSlider('layer-rotation', 'ROTATION (°)', layer.rotation, -45, 45, 1, (v) =>
          C.patchSelected({ rotation: v }),
        ),
      );
    } else if (layer.kind === 'symbole') {
      grid.appendChild(
        makeSlider('layer-scale', 'ÉCHELLE (BASE)', layer.scale, 0.05, 2.0, 0.01, (v) =>
          C.patchSelected({ scale: v }),
        ),
      );
      grid.appendChild(
        makeSlider('layer-rotation', 'ROTATION (°)', layer.rotation, -45, 45, 1, (v) =>
          C.patchSelected({ rotation: v }),
        ),
      );
    } else if (layer.kind === 'texte') {
      grid.appendChild(
        makeSlider('layer-scale', 'ÉCHELLE (0.20 → 2.50)', layer.scale, 0.2, 2.5, 0.02, (v) =>
          C.patchSelected({ scale: v }),
        ),
      );
      grid.appendChild(
        makeSlider('layer-rotation', 'ROTATION (°)', layer.rotation, -45, 45, 1, (v) =>
          C.patchSelected({ rotation: v }),
        ),
      );
    }

    // 8. MODE DE FUSION (grille directe de boutons plats, zéro <select>)
    const blendWrap = document.createElement('div');
    blendWrap.className = 'inspector-full';
    const blendLbl = document.createElement('span');
    blendLbl.className = 'field-label';
    blendLbl.textContent = 'MODE DE FUSION [G]';
    const blendGrid = document.createElement('div');
    blendGrid.className = 'btn-grid-4';
    blendGrid.id = 'layer-blend-row';
    const blendList = isOverlayTex ? GVJ.OVERLAY_BLENDS : GVJ.BLENDS;
    for (const b of blendList) {
      if (b.id === 'mask' && layer.kind !== 'cyber-graff') continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.blend = b.id;
      btn.textContent = b.label;
      btn.classList.toggle('active', layer.blend === b.id);
      btn.addEventListener('click', () => C.patchSelected({ blend: b.id }));
      blendGrid.appendChild(btn);
    }
    blendWrap.appendChild(blendLbl);
    blendWrap.appendChild(blendGrid);
    grid.appendChild(blendWrap);

    // 9. ANIMATION (icône SVG + mot court, adapté à SYMBOLE, TEXTE, CYBER & GRAFF, OVERLAY GRUNGE)
    if (layer.kind === 'symbole' || layer.kind === 'texte' || layer.kind === 'cyber-graff' || isOverlayTex) {
      const animList = isOverlayTex
        ? GVJ.OVERLAY_ANIMS
        : layer.kind === 'cyber-graff'
          ? GVJ.CG_ANIMS
          : GVJ.SYMBOLE_ANIMS;
      const animWrap = document.createElement('div');
      animWrap.className = 'inspector-full';
      const animLbl = document.createElement('span');
      animLbl.className = 'field-label';
      animLbl.textContent = isOverlayTex ? 'ANIMATION OVERLAY' : 'ANIMATION';
      const animRow = document.createElement('div');
      animRow.className = 'row tight';
      animRow.id = 'layer-anim-row';
      for (const aid of animList) {
        const btn = makeIconBtn(ANIM_SVGS[aid] || '', GVJ.ANIM_LABELS[aid], GVJ.ANIM_LABELS[aid], true);
        btn.dataset.anim = aid;
        btn.classList.toggle('active', layer.anim === aid);
        btn.addEventListener('click', () => C.patchSelected({ anim: aid }));
        animRow.appendChild(btn);
      }
      animWrap.appendChild(animLbl);
      animWrap.appendChild(animRow);
      grid.appendChild(animWrap);
    }

    // 10. RÉACTION BEAT (5 boutons plats directs)
    const beatWrap = document.createElement('div');
    beatWrap.className = 'inspector-full';
    const beatLbl = document.createElement('span');
    beatLbl.className = 'field-label';
    beatLbl.textContent = 'RÉACTION BEAT';
    const beatGrid = document.createElement('div');
    beatGrid.className = 'btn-grid-5';
    beatGrid.id = 'layer-beat-row';
    for (const bid of GVJ.BEATS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.beat = bid;
      btn.textContent = GVJ.BEAT_LABELS[bid];
      btn.classList.toggle('active', layer.beat === bid);
      btn.addEventListener('click', () => C.patchSelected({ beat: bid }));
      beatGrid.appendChild(btn);
    }
    beatWrap.appendChild(beatLbl);
    beatWrap.appendChild(beatGrid);
    grid.appendChild(beatWrap);

    panel.appendChild(grid);
  }

  function syncPanelValues(layer) {
    const sliders = [
      ['layer-x', layer.posX, 1],
      ['layer-y', layer.posY, 1],
      ['layer-scale', layer.scale, layer.kind === 'cyber-graff' ? 0.05 : 0.01],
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

    const content = $('layer-content');
    if (content && document.activeElement !== content) content.value = layer.content || '';

    const alignWrap = $('layer-align-wrap');
    if (alignWrap && layer.kind === 'symbole') {
      alignWrap.classList.toggle('hidden', layer.layout !== 'un');
    }

    const syncRow = (rowId, attr, activeVal) => {
      const row = $(rowId);
      if (!row) return;
      for (const btn of row.querySelectorAll('button[' + attr + ']')) {
        btn.classList.toggle('active', btn.getAttribute(attr) === activeVal);
      }
    };

    syncRow('layer-color-row', 'data-color', layer.color || 'auto');
    syncRow('layer-pos-row', 'data-pos', layer.pos);
    syncRow('layer-layout-row', 'data-layout', layer.layout);
    syncRow('layer-plane-row', 'data-plane', layer.plane || 'back');
    syncRow('layer-blend-row', 'data-blend', layer.blend);
    syncRow('layer-anim-row', 'data-anim', layer.anim);
    syncRow('layer-beat-row', 'data-beat', layer.beat);
    syncRow('layer-filter-row', 'data-filter', layer.filter || '');
  }

  function syncAddButtons() {
    const full = C.state.layers.length >= GVJ.MAX_LAYERS;
    const filters = C.state.layers.filter((layer) => layer.kind === 'filtre').length;
    for (const button of document.querySelectorAll('#add-row button[data-add]')) {
      const kind = button.getAttribute('data-add');
      button.disabled = full || (kind === 'filtre' && filters >= GVJ.MAX_FILTERS);
    }
  }

  C.Icons = {
    LAYOUT_SVGS: LAYOUT_SVGS,
    ALIGN_SVGS: ALIGN_SVGS,
    PLANE_SVGS: PLANE_SVGS,
    ANIM_SVGS: ANIM_SVGS,
    makeIconBtn: makeIconBtn,
  };
  C.renderLayerList = renderLayerList;
  C.renderLayerPanel = renderLayerPanel;
  C.syncAddButtons = syncAddButtons;
})(window.GVJ = window.GVJ || {});
