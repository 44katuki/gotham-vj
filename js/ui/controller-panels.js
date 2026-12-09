/**
 * GOTHAM VJ — V2.0 : colonne du milieu (Vue Générale Autopilot & Presets + 6 Vues Calques
 * avec bouton `×` et encadré `AUTOPILOT DU CALQUE`) + aperçu 16:9 anti-conflit caméra Windows.
 *
 * Zéro `<select>` dans les réglages des calques et dans la vue générale
 * (seule exception matérielle : `#camera-select` dans l'onglet FOND).
 */
(function (GVJ) {
  'use strict';

  const C = GVJ.Ctrl;
  const $ = C.$;

  let renderedViewKey = '__INIT__';

  // --- Helpers de construction UI plats (100 % MAJUSCULES, zéro glow) ------

  function makeBeatStrip(id, values, activeVal, onClick) {
    const strip = document.createElement('div');
    strip.className = 'beat-strip';
    strip.id = id;
    for (const n of values) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.val = String(n);
      btn.textContent = n + 'B';
      btn.classList.toggle('active', n === activeVal);
      btn.addEventListener('click', () => onClick(n));
      strip.appendChild(btn);
    }
    return strip;
  }

  function makeSlider(id, label, value, min, max, step, format, onInput) {
    const wrap = document.createElement('label');
    wrap.className = 'slider';
    const head = document.createElement('span');
    head.className = 'slider-head';
    const name = document.createElement('span');
    name.textContent = label;
    const out = document.createElement('output');
    out.id = id + '-out';
    out.textContent = format(value);
    head.appendChild(name);
    head.appendChild(out);

    const input = document.createElement('input');
    input.type = 'range';
    input.id = id;
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out.textContent = format(v);
      onInput(v);
    });
    wrap.appendChild(head);
    wrap.appendChild(input);
    return wrap;
  }

  function makeToggle(id, label, active, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = id;
    btn.className = 'toggle-btn';
    btn.textContent = label;
    btn.classList.toggle('active', Boolean(active));
    btn.addEventListener('click', onClick);
    return btn;
  }

  function makeSectionTitle(text, rightNodes) {
    const head = document.createElement('div');
    head.className = 'sec-head';
    const h = document.createElement('h3');
    h.textContent = text;
    head.appendChild(h);
    if (rightNodes && rightNodes.length) {
      const actions = document.createElement('div');
      actions.className = 'row tight';
      for (const n of rightNodes) actions.appendChild(n);
      head.appendChild(actions);
    }
    return head;
  }

  function makeLayerHeader(layerId) {
    const head = document.createElement('div');
    head.className = 'center-head';
    const title = document.createElement('h2');
    title.textContent = GVJ.LAYER_LABELS[layerId];
    head.appendChild(title);

    const right = document.createElement('div');
    right.className = 'row tight';

    if (layerId !== 'fond') {
      const en = Boolean(C.state.layers[layerId].enabled);
      const tgl = document.createElement('button');
      tgl.type = 'button';
      tgl.id = 'view-layer-enabled';
      tgl.textContent = en ? 'CALQUE ON' : 'CALQUE OFF';
      tgl.classList.toggle('active', en);
      tgl.addEventListener('click', () => C.toggleLayerEnabled(layerId));
      right.appendChild(tgl);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'close-layer-btn';
    closeBtn.className = 'close-btn';
    closeBtn.title = 'REVENIR À LA VUE GÉNÉRALE AUTOPILOT & PRESETS [ÉCHAP]';
    closeBtn.innerHTML = C.Icons.CLOSE_SVG;
    closeBtn.addEventListener('click', () => C.closeLayerView());
    right.appendChild(closeBtn);

    head.appendChild(right);
    return head;
  }

  function makeAutoBox(title) {
    const box = document.createElement('div');
    box.className = 'auto-box';
    const h = document.createElement('div');
    h.className = 'auto-box-title';
    h.textContent = title || 'AUTOPILOT DU CALQUE';
    box.appendChild(h);
    return box;
  }

  function makeChoiceRow(id, items, activeId, onPick, gridClass) {
    const row = document.createElement('div');
    row.className = gridClass || 'row tight';
    row.id = id;
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.choice = item.id;
      btn.textContent = item.label;
      btn.classList.toggle('active', item.id === activeId);
      btn.addEventListener('click', () => onPick(item.id));
      row.appendChild(btn);
    }
    return row;
  }

  function makeLayoutRow(id, activeLayout, onPick) {
    const row = document.createElement('div');
    row.className = 'row tight';
    row.id = id;
    for (const lid of GVJ.LAYOUTS) {
      const btn = C.Icons.makeIconBtn(C.Icons.LAYOUT_SVGS[lid], GVJ.LAYOUT_LABELS[lid], 'GRILLE ' + GVJ.LAYOUT_LABELS[lid], false);
      btn.dataset.choice = lid;
      btn.classList.toggle('active', lid === activeLayout);
      btn.addEventListener('click', () => onPick(lid));
      row.appendChild(btn);
    }
    return row;
  }

  function makeAnimRow(id, animIds, activeAnim, onPick) {
    const row = document.createElement('div');
    row.className = 'row tight';
    row.id = id;
    for (const aid of animIds) {
      const btn = C.Icons.makeIconBtn(C.Icons.ANIM_SVGS[aid] || '', GVJ.ANIM_LABELS[aid], GVJ.ANIM_LABELS[aid], true);
      btn.dataset.choice = aid;
      btn.classList.toggle('active', aid === activeAnim);
      btn.addEventListener('click', () => onPick(aid));
      row.appendChild(btn);
    }
    return row;
  }

  function makeAssetPoolGrid(layerId, assetType, isOverlay) {
    const grid = document.createElement('div');
    grid.className = 'chip-grid';
    grid.id = 'pool-grid-' + layerId;
    const entries = C.assets.list(assetType);
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'AUCUN ASSET — LANCER TOOLS/FETCH-ASSETS.PS1';
      grid.appendChild(empty);
      return grid;
    }

    const activeAsset = C.state.layers[layerId].asset;
    entries.forEach((entry, idx) => {
      const checked = C.isDynamicChecked(layerId, entry.id);
      const wrap = document.createElement('div');
      wrap.className = 'chip-wrap';

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip' + (isOverlay ? ' overlay-chip' : '');
      chip.dataset.asset = entry.id;
      chip.classList.toggle('checked', checked);
      chip.classList.toggle('current', activeAsset === entry.id);
      chip.title = entry.name.toUpperCase() + ' (CLIC = COCHER/DÉCOCHER POUR AUTOPILOT)';

      const info = C.assets.info(entry.id);
      if (!isOverlay && info.alpha && info.dark) chip.classList.add('dark');

      const img = C.assets.image(entry.id);
      if (img || isOverlay) {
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

      const cap = document.createElement('span');
      cap.className = 'chip-label';
      if (isOverlay) {
        cap.textContent = 'OV ' + String(idx + 1).padStart(2, '0');
      } else {
        const base = entry.name.replace(/\.(png|jpg|jpeg|webp)$/i, '').replace(/^GTHM_/, '').replace(/_/g, ' ');
        cap.textContent =
          entry.type === 'graff' && /^\d+$/.test(base)
            ? 'G' + base.padStart(2, '0')
            : /^\d+$/.test(base)
              ? base.padStart(2, '0')
              : base;
      }
      chip.appendChild(cap);

      chip.addEventListener('click', () => C.toggleDynamicPool(layerId, entry.id));

      // Petit bouton coin supérieur droit pour forcer l'aperçu immédiat de cet asset
      const nowBtn = document.createElement('button');
      nowBtn.type = 'button';
      nowBtn.className = 'chip-now';
      nowBtn.textContent = '▶';
      nowBtn.title = 'AFFICHER MAINTENANT';
      nowBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const patch = { layers: {} };
        patch.layers[layerId] = { asset: entry.id, enabled: true };
        C.commit(patch);
      });

      wrap.appendChild(chip);
      wrap.appendChild(nowBtn);
      grid.appendChild(wrap);
    });

    return grid;
  }

  // --- VUE 0 : VUE GÉNÉRALE AUTOPILOT & PRESETS ----------------------------

  function buildGeneralView(container) {
    const head = document.createElement('div');
    head.className = 'center-head';
    const h2 = document.createElement('h2');
    h2.textContent = 'AUTOPILOT & PRESETS';
    const badge = document.createElement('span');
    badge.className = 'active-preset-pill';
    badge.id = 'active-preset-pill';
    badge.textContent = C.state.activePreset ? 'ACTIF : ' + C.state.activePreset : 'MODE PERSONNALISÉ';
    head.appendChild(h2);
    head.appendChild(badge);
    container.appendChild(head);

    const body = document.createElement('div');
    body.className = 'center-scroll';

    // SECTION 1 — PRESETS D'AUTOPILOTAGE (cœur de la vue générale)
    const sec1 = document.createElement('div');
    sec1.className = 'panel-card highlight-top';
    sec1.appendChild(makeSectionTitle("PRESETS D'AUTOPILOTAGE (ÉTAT COMPLET)"));

    const saveRow = document.createElement('div');
    saveRow.className = 'row nowrap';
    saveRow.style.marginBottom = '10px';
    const nameIn = document.createElement('input');
    nameIn.type = 'text';
    nameIn.id = 'preset-name-input';
    nameIn.className = 'text-input';
    nameIn.maxLength = 40;
    nameIn.placeholder = 'NOM DU PRESET…';
    nameIn.autocomplete = 'off';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.id = 'preset-save-btn';
    saveBtn.className = 'btn-pink';
    saveBtn.style.flex = '0 0 auto';
    saveBtn.textContent = 'ENREGISTRER PRESET';
    const doSave = () => {
      C.savePreset(nameIn.value);
      nameIn.value = '';
      C.render(true);
    };
    saveBtn.addEventListener('click', doSave);
    nameIn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        doSave();
      }
    });
    saveRow.appendChild(nameIn);
    saveRow.appendChild(saveBtn);
    sec1.appendChild(saveRow);

    const presetGrid = document.createElement('div');
    presetGrid.className = 'preset-grid';
    presetGrid.id = 'preset-grid';

    const presets = GVJ.loadPresets();
    for (const preset of presets) {
      const card = document.createElement('div');
      card.className = 'preset-card';
      card.classList.toggle('active', C.state.activePreset === preset.name);

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'preset-load';
      loadBtn.dataset.presetId = preset.id;
      const pName = document.createElement('strong');
      pName.textContent = preset.name;
      const pMeta = document.createElement('span');
      const eVal = typeof preset.state.energy === 'number' ? preset.state.energy : 50;
      pMeta.textContent = 'ÉNERGIE ' + eVal + ' % · ' + (preset.state.autoEnergy !== false ? 'AUTO' : 'MANUEL');
      loadBtn.appendChild(pName);
      loadBtn.appendChild(pMeta);
      loadBtn.addEventListener('click', () => C.loadPreset(preset.id));

      const updBtn = document.createElement('button');
      updBtn.type = 'button';
      updBtn.className = 'preset-upd';
      updBtn.textContent = 'MÀJ';
      updBtn.title = 'ÉCRASER CE PRESET AVEC LES RÉGLAGES ACTUELS';
      updBtn.addEventListener('click', () => {
        C.updatePreset(preset.id);
        C.render(true);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'preset-del';
      delBtn.title = 'SUPPRIMER CE PRESET';
      delBtn.innerHTML = C.Icons.TRASH_SVG;
      delBtn.addEventListener('click', () => C.deletePreset(preset.id));

      card.appendChild(loadBtn);
      card.appendChild(updBtn);
      card.appendChild(delBtn);
      presetGrid.appendChild(card);
    }
    sec1.appendChild(presetGrid);
    body.appendChild(sec1);

    // SECTION 2 — PARAMÈTRES TRÈS GÉNÉRAUX DE L'AUTOPILOTAGE
    const sec2 = document.createElement('div');
    sec2.className = 'panel-card';
    sec2.appendChild(makeSectionTitle("PARAMÈTRES GÉNÉRAUX DE L'AUTOPILOTAGE"));

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.id = 'gen-skip-btn';
    skipBtn.className = 'btn-wide-pink';
    skipBtn.textContent = 'SKIP MAINTENANT (FORCER UN CYCLE GLOBAL)';
    skipBtn.addEventListener('click', () => C.skipNow());
    sec2.appendChild(skipBtn);

    const slGrid = document.createElement('div');
    slGrid.className = 'two-col';
    slGrid.style.marginTop = '10px';
    slGrid.appendChild(
      makeSlider(
        'gen-amplitude',
        'AMPLITUDE ANIMATIONS',
        C.state.general.amplitude,
        0,
        150,
        5,
        (v) => v + ' %',
        (v) => C.commit({ general: { amplitude: v } }),
      ),
    );
    slGrid.appendChild(
      makeSlider(
        'gen-drop-sens',
        'SENSIBILITÉ AUX DROPS',
        C.state.general.dropSens,
        0,
        100,
        1,
        (v) => v + ' %',
        (v) => C.commit({ general: { dropSens: v } }),
      ),
    );
    sec2.appendChild(slGrid);

    const tRow = document.createElement('div');
    tRow.className = 'row tight';
    tRow.style.marginTop = '10px';
    tRow.appendChild(
      makeToggle('gen-silent-clock', 'HORLOGE AUTONOME SI SILENCE', C.state.general.silentClock, () =>
        C.commit({ general: { silentClock: !C.state.general.silentClock } }),
      ),
    );
    tRow.appendChild(
      makeToggle('gen-dual-cam', 'APERÇU CAM DOUBLE FLUX', C.state.general.dualCamPreview, () =>
        C.commit({ general: { dualCamPreview: !C.state.general.dualCamPreview } }),
      ),
    );
    sec2.appendChild(tRow);

    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent =
      'CLIQUER UN DES 6 CALQUES À GAUCHE POUR OUVRIR SES OPTIONS ET SON POOL COCHABLE · GLISSER-DÉPOSER POUR RÉORDONNER.';
    sec2.appendChild(hint);

    body.appendChild(sec2);
    container.appendChild(body);
  }

  // --- VUE 1 : FILTRES (Filtres + Mosaïque 1/2/3 + Rack 9 FX Pads) ---------

  function buildFiltresView(container) {
    const fl = C.state.layers.filtres;
    container.appendChild(makeLayerHeader('filtres'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    // Encadré AUTOPILOT DU CALQUE
    const autoBox = makeAutoBox('AUTOPILOT · FILTRES & RACK FX');
    const row1 = document.createElement('div');
    row1.className = 'row tight';
    row1.appendChild(
      makeToggle('fl-auto-on', 'AUTO FILTRES', fl.auto.on, () =>
        C.commit({ layers: { filtres: { auto: { on: !C.state.layers.filtres.auto.on } } } }),
      ),
    );
    autoBox.appendChild(row1);
    autoBox.appendChild(
      makeBeatStrip('fl-auto-beats', GVJ.BEATS_4_64, fl.auto.everyBeats, (n) =>
        C.commit({ layers: { filtres: { auto: { everyBeats: n } } } }),
      ),
    );

    const fxRow = document.createElement('div');
    fxRow.className = 'row tight';
    fxRow.style.marginTop = '8px';
    fxRow.style.paddingTop = '8px';
    fxRow.style.borderTop = '1px solid #2E2E2E';
    fxRow.appendChild(
      makeToggle('fx-auto-on', 'AUTO RACK FX', fl.fx.on, () =>
        C.commit({ layers: { filtres: { fx: { on: !C.state.layers.filtres.fx.on } } } }),
      ),
    );
    for (const m of GVJ.FX_MODES) {
      const b = makeToggle('fx-mode-' + m, GVJ.FX_MODE_LABELS[m], fl.fx.mode === m, () =>
        C.commit({ layers: { filtres: { fx: { mode: m } } } }),
      );
      b.dataset.fxMode = m;
      fxRow.appendChild(b);
    }
    autoBox.appendChild(fxRow);
    autoBox.appendChild(
      makeBeatStrip('fx-auto-beats', GVJ.BEATS_2_32, fl.fx.everyBeats, (n) =>
        C.commit({ layers: { filtres: { fx: { everyBeats: n } } } }),
      ),
    );
    autoBox.appendChild(
      makeBeatStrip('fx-auto-density', GVJ.FX_DENSITIES, fl.fx.density, (d) =>
        C.commit({ layers: { filtres: { fx: { density: d } } } }),
      ),
    );
    // Label % sur densité
    for (const btn of autoBox.querySelectorAll('#fx-auto-density button')) {
      btn.textContent = 'DENSITÉ ' + btn.dataset.val + ' %';
    }
    body.appendChild(autoBox);

    // Rack 9 FX Pads (Numpad 1–9)
    const fxCard = document.createElement('div');
    fxCard.className = 'panel-card';
    fxCard.appendChild(makeSectionTitle('RACK 9 FX PADS (MAINTENIR CLIC OU NUMPAD 1–9 · COIN [A] = AUTO)'));
    const rack = document.createElement('div');
    rack.className = 'fx-grid-3';
    rack.id = 'fx-rack';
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
          } catch (e) {}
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
      autoBtn.textContent = 'A';
      autoBtn.classList.toggle('on', Boolean(fl.fx.pool[pad.id]));
      autoBtn.title = 'AUTORISER ' + pad.label + ' EN AUTOPILOT FX';
      autoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cur = Boolean(C.state.layers.filtres.fx.pool[pad.id]);
        const p = {};
        p[pad.id] = !cur;
        C.commit({ layers: { filtres: { fx: { pool: p } } } });
      });

      wrap.appendChild(btn);
      wrap.appendChild(autoBtn);
      rack.appendChild(wrap);
    }
    fxCard.appendChild(rack);
    body.appendChild(fxCard);

    // Pool de Filtres cochables (inclut MOSAÏQUE 1 / 2 / 3)
    const poolCard = document.createElement('div');
    poolCard.className = 'panel-card';
    const bAll = makeToggle('fl-all', 'TOUT', false, () => C.setFixedPoolAll('filtres', GVJ.FILTER_IDS, true));
    const bNone = makeToggle('fl-none', 'AUCUN', false, () => C.setFixedPoolAll('filtres', GVJ.FILTER_IDS, false));
    const bOff = makeToggle('fl-clear', 'AUCUN ACTIF', !fl.active, () =>
      C.commit({ layers: { filtres: { active: null } } }),
    );
    poolCard.appendChild(makeSectionTitle('POOL FILTRES COCHABLES (INCLUT MOSAÏQUE 1 / 2 / 3)', [bAll, bNone, bOff]));

    const fgrid = document.createElement('div');
    fgrid.className = 'filter-pool-grid';
    fgrid.id = 'filter-pool-grid';
    for (const item of GVJ.FILTER_ITEMS) {
      const wrap = document.createElement('div');
      wrap.className = 'pool-pill';
      wrap.dataset.filterId = item.id;
      wrap.classList.toggle('checked', Boolean(fl.pool[item.id]));
      wrap.classList.toggle('current', fl.active === item.id);

      const chk = document.createElement('button');
      chk.type = 'button';
      chk.className = 'pool-chk';
      chk.textContent = item.label;
      chk.addEventListener('click', () => {
        const cur = Boolean(C.state.layers.filtres.pool[item.id]);
        const p = {};
        p[item.id] = !cur;
        C.commit({ layers: { filtres: { pool: p } } });
      });

      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'pool-now';
      play.textContent = '▶';
      play.title = 'ACTIVER MAINTENANT';
      play.addEventListener('click', () => {
        const next = C.state.layers.filtres.active === item.id ? null : item.id;
        C.commit({ layers: { filtres: { active: next, enabled: true } } });
      });

      wrap.appendChild(chk);
      wrap.appendChild(play);
      fgrid.appendChild(wrap);
    }
    poolCard.appendChild(fgrid);

    const optLabel1 = document.createElement('div');
    optLabel1.className = 'field-label';
    optLabel1.textContent = 'MODE DE FUSION';
    poolCard.appendChild(optLabel1);
    poolCard.appendChild(
      makeChoiceRow(
        'fl-blend-row',
        GVJ.FILTER_BLENDS,
        fl.blend,
        (b) => C.commit({ layers: { filtres: { blend: b } } }),
        'btn-grid-3',
      ),
    );

    const optLabel2 = document.createElement('div');
    optLabel2.className = 'field-label';
    optLabel2.textContent = 'RÉACTION BEAT';
    poolCard.appendChild(optLabel2);
    poolCard.appendChild(
      makeChoiceRow(
        'fl-beat-row',
        GVJ.FULL_BEATS.map((id) => ({ id: id, label: GVJ.BEAT_LABELS[id] })),
        fl.beat,
        (b) => C.commit({ layers: { filtres: { beat: b } } }),
        'btn-grid-5',
      ),
    );

    body.appendChild(poolCard);
    container.appendChild(body);
  }

  // --- VUE 2 : TEXTURES (8 overlays grunge assets/overlay/) ----------------

  function buildTexturesView(container) {
    const tx = C.state.layers.textures;
    container.appendChild(makeLayerHeader('textures'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTOPILOT · TEXTURES GRUNGE');
    autoBox.appendChild(
      makeBeatStrip('tx-auto-beats', GVJ.BEATS_4_64, tx.auto.everyBeats, (n) =>
        C.commit({ layers: { textures: { auto: { everyBeats: n } } } }),
      ),
    );
    const aRow = document.createElement('div');
    aRow.className = 'row tight';
    aRow.style.marginTop = '6px';
    aRow.appendChild(
      makeToggle('tx-auto-on', 'SWITCH TEXTURE AUTO', tx.auto.on, () =>
        C.commit({ layers: { textures: { auto: { on: !C.state.layers.textures.auto.on } } } }),
      ),
    );
    aRow.appendChild(
      makeToggle('tx-auto-anim', 'VARIER ANIMATION (BLOCS)', tx.auto.varyAnim, () =>
        C.commit({ layers: { textures: { auto: { varyAnim: !C.state.layers.textures.auto.varyAnim } } } }),
      ),
    );
    autoBox.appendChild(aRow);
    body.appendChild(autoBox);

    // Pool cochable des 8 textures assets/overlay/
    const poolCard = document.createElement('div');
    poolCard.className = 'panel-card';
    const bAll = makeToggle('tx-all', 'TOUT', false, () => C.setDynamicPoolAll('textures', 'overlay', true));
    const bNone = makeToggle('tx-none', 'AUCUN', false, () => C.setDynamicPoolAll('textures', 'overlay', false));
    const bReload = makeToggle('tx-reload', 'RECHARGER', false, () => {
      if (typeof C.reloadAllAssets === 'function') C.reloadAllAssets();
    });
    poolCard.appendChild(makeSectionTitle('POOL OVERLAYS GRUNGE (ASSETS/OVERLAY · COVER 1.18×)', [bAll, bNone, bReload]));
    poolCard.appendChild(makeAssetPoolGrid('textures', 'overlay', true));
    body.appendChild(poolCard);

    // Uniquement 3 options : OPACITÉ (défaut 20 %), FUSION (4), ANIMATION (5)
    const optCard = document.createElement('div');
    optCard.className = 'panel-card';
    optCard.appendChild(makeSectionTitle('OPTIONS TEXTURES'));
    optCard.appendChild(
      makeSlider(
        'tx-opacity',
        'OPACITÉ',
        Math.round(tx.opacity * 100),
        0,
        100,
        1,
        (v) => v + ' %',
        (v) => C.commit({ layers: { textures: { opacity: v / 100 } } }),
      ),
    );

    const lbl1 = document.createElement('div');
    lbl1.className = 'field-label';
    lbl1.textContent = 'MODE DE FUSION';
    optCard.appendChild(lbl1);
    optCard.appendChild(
      makeChoiceRow(
        'tx-blend-row',
        GVJ.TEXTURE_BLENDS,
        tx.blend,
        (b) => C.commit({ layers: { textures: { blend: b } } }),
        'btn-grid-4',
      ),
    );

    const lbl2 = document.createElement('div');
    lbl2.className = 'field-label';
    lbl2.textContent = 'ANIMATION';
    optCard.appendChild(lbl2);
    optCard.appendChild(
      makeAnimRow('tx-anim-row', GVJ.TEXTURE_ANIMS, tx.anim, (a) =>
        C.commit({ layers: { textures: { anim: a } } }),
      ),
    );
    body.appendChild(optCard);
    container.appendChild(body);
  }

  // --- VUE 3 : TEXTE (PLEIN 1.8×, centré/1-4-6-9, liste sauvegardée) -------

  function buildTexteView(container) {
    const t = C.state.layers.texte;
    container.appendChild(makeLayerHeader('texte'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTOPILOT · TEXTE (NE MODIFIE JAMAIS LE MOT AFFICHÉ)');
    autoBox.appendChild(
      makeBeatStrip('txt-auto-beats', GVJ.BEATS_4_32, t.auto.everyBeats, (n) =>
        C.commit({ layers: { texte: { auto: { everyBeats: n } } } }),
      ),
    );
    const aRow = document.createElement('div');
    aRow.className = 'row tight';
    aRow.style.marginTop = '6px';
    aRow.appendChild(
      makeToggle('txt-auto-layout', 'VARIER GRILLES (1/4/6/9)', t.auto.varyLayout, () =>
        C.commit({ layers: { texte: { auto: { varyLayout: !C.state.layers.texte.auto.varyLayout } } } }),
      ),
    );
    aRow.appendChild(
      makeToggle('txt-auto-anim', 'VARIER ANIMATIONS', t.auto.varyAnim, () =>
        C.commit({ layers: { texte: { auto: { varyAnim: !C.state.layers.texte.auto.varyAnim } } } }),
      ),
    );
    aRow.appendChild(
      makeToggle('txt-auto-color', 'VARIER COULEURS', t.auto.varyColor, () =>
        C.commit({ layers: { texte: { auto: { varyColor: !C.state.layers.texte.auto.varyColor } } } }),
      ),
    );
    autoBox.appendChild(aRow);
    body.appendChild(autoBox);

    // Saisie + Liste sauvegardée (DJs / Textes)
    const listCard = document.createElement('div');
    listCard.className = 'panel-card';
    listCard.appendChild(makeSectionTitle('DJS & TEXTES SAUVEGARDÉS (PLEIN · ÉTIREMENT 1.8×)'));

    const inputRow = document.createElement('div');
    inputRow.className = 'row nowrap';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.id = 'texte-input';
    inp.className = 'text-input';
    inp.maxLength = 120;
    inp.value = t.content;
    inp.placeholder = 'NOM DU DJ OU TEXTE PUIS ENTRÉE…';
    inp.autocomplete = 'off';
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.id = 'texte-add-btn';
    addBtn.className = 'icon-square-btn';
    addBtn.title = 'AFFICHER ET AJOUTER À LA LISTE [ENTRÉE]';
    addBtn.innerHTML = C.Icons.PLUS_SVG;
    const commitInput = () => {
      C.addAndApplyText(inp.value);
      C.render(true);
    };
    addBtn.addEventListener('click', commitInput);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitInput();
        inp.blur();
      }
    });
    inputRow.appendChild(inp);
    inputRow.appendChild(addBtn);
    listCard.appendChild(inputRow);

    const savedWrap = document.createElement('div');
    savedWrap.className = 'saved-text-list';
    savedWrap.id = 'saved-text-list';
    if (!t.savedTexts.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'AUCUN TEXTE ENREGISTRÉ — SAISIR UN NOM ET APPUYER SUR ENTRÉE.';
      savedWrap.appendChild(empty);
    } else {
      for (const item of t.savedTexts) {
        const row = document.createElement('div');
        row.className = 'saved-text-row';
        const isCurrent = t.enabled && t.content.toUpperCase() === item.toUpperCase();
        row.classList.toggle('active', isCurrent);

        const selBtn = document.createElement('button');
        selBtn.type = 'button';
        selBtn.className = 'saved-text-pick';
        selBtn.textContent = item;
        selBtn.addEventListener('click', () => {
          C.selectSavedText(item);
          C.render(true);
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'preset-del';
        delBtn.title = 'SUPPRIMER DE LA LISTE';
        delBtn.innerHTML = C.Icons.TRASH_SVG;
        delBtn.addEventListener('click', () => {
          C.deleteSavedText(item);
          C.render(true);
        });

        row.appendChild(selBtn);
        row.appendChild(delBtn);
        savedWrap.appendChild(row);
      }
    }
    listCard.appendChild(savedWrap);
    body.appendChild(listCard);

    // Options strictes TEXTE : 1/4/6/9, ÉCHELLE, COULEURS, NORMAL/INVERT, FIXE/PULSE/FLASH/GLITCH, BEAT
    const optCard = document.createElement('div');
    optCard.className = 'panel-card';
    optCard.appendChild(makeSectionTitle('OPTIONS TEXTE (CENTRÉ · ZÉRO ROTATION · ZÉRO OPACITÉ)'));

    const l1 = document.createElement('div');
    l1.className = 'field-label';
    l1.textContent = 'DISPOSITION (GRILLE)';
    optCard.appendChild(l1);
    optCard.appendChild(
      makeLayoutRow('txt-layout-row', t.layout, (lid) => C.commit({ layers: { texte: { layout: lid } } })),
    );

    optCard.appendChild(
      makeSlider(
        'txt-scale',
        'ÉCHELLE (0.25 → 2.20)',
        t.scale,
        0.25,
        2.2,
        0.05,
        (v) => Number(v).toFixed(2),
        (v) => C.commit({ layers: { texte: { scale: v } } }),
      ),
    );

    const l2 = document.createElement('div');
    l2.className = 'field-label';
    l2.textContent = 'COULEUR';
    optCard.appendChild(l2);
    optCard.appendChild(
      makeChoiceRow(
        'txt-color-row',
        GVJ.COLORS.map((id) => ({ id: id, label: GVJ.COLOR_LABELS[id] })),
        t.color,
        (c) => C.commit({ layers: { texte: { color: c } } }),
        'btn-grid-4',
      ),
    );

    const l3 = document.createElement('div');
    l3.className = 'field-label';
    l3.textContent = 'MODE DE FUSION';
    optCard.appendChild(l3);
    optCard.appendChild(
      makeChoiceRow(
        'txt-blend-row',
        GVJ.TEXT_BLENDS,
        t.blend,
        (b) => C.commit({ layers: { texte: { blend: b } } }),
        'btn-grid-2',
      ),
    );

    const l4 = document.createElement('div');
    l4.className = 'field-label';
    l4.textContent = 'ANIMATION';
    optCard.appendChild(l4);
    optCard.appendChild(
      makeAnimRow('txt-anim-row', GVJ.TEXT_ANIMS, t.anim, (a) => C.commit({ layers: { texte: { anim: a } } })),
    );

    const l5 = document.createElement('div');
    l5.className = 'field-label';
    l5.textContent = 'RÉACTION BEAT';
    optCard.appendChild(l5);
    optCard.appendChild(
      makeChoiceRow(
        'txt-beat-row',
        GVJ.TEXT_BEATS.map((id) => ({ id: id, label: GVJ.BEAT_LABELS[id] })),
        t.beat,
        (b) => C.commit({ layers: { texte: { beat: b } } }),
        'btn-grid-4',
      ),
    );

    body.appendChild(optCard);
    container.appendChild(body);
  }

  // --- VUE 4 : SYMBOLES ----------------------------------------------------

  function buildSymbolesView(container) {
    const s = C.state.layers.symboles;
    container.appendChild(makeLayerHeader('symboles'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTOPILOT · SYMBOLES');
    autoBox.appendChild(
      makeBeatStrip('sym-auto-beats', GVJ.BEATS_2_32, s.auto.everyBeats, (n) =>
        C.commit({ layers: { symboles: { auto: { everyBeats: n } } } }),
      ),
    );
    const aRow = document.createElement('div');
    aRow.className = 'row tight';
    aRow.style.marginTop = '6px';
    aRow.appendChild(
      makeToggle('sym-auto-switch', 'SWITCH SYMBOLE', s.auto.switchAsset, () =>
        C.commit({ layers: { symboles: { auto: { switchAsset: !C.state.layers.symboles.auto.switchAsset } } } }),
      ),
    );
    aRow.appendChild(
      makeToggle('sym-auto-layout', 'VARIER GRILLES', s.auto.varyLayout, () =>
        C.commit({ layers: { symboles: { auto: { varyLayout: !C.state.layers.symboles.auto.varyLayout } } } }),
      ),
    );
    aRow.appendChild(
      makeToggle('sym-auto-anim', 'VARIER ANIMATIONS', s.auto.varyAnim, () =>
        C.commit({ layers: { symboles: { auto: { varyAnim: !C.state.layers.symboles.auto.varyAnim } } } }),
      ),
    );
    aRow.appendChild(
      makeToggle('sym-auto-color', 'VARIER COULEURS', s.auto.varyColor, () =>
        C.commit({ layers: { symboles: { auto: { varyColor: !C.state.layers.symboles.auto.varyColor } } } }),
      ),
    );
    aRow.appendChild(
      makeToggle('sym-auto-rot', 'ANIMER ROTATION', s.auto.animRotation, () =>
        C.commit({ layers: { symboles: { auto: { animRotation: !C.state.layers.symboles.auto.animRotation } } } }),
      ),
    );
    autoBox.appendChild(aRow);
    body.appendChild(autoBox);

    // Pool cochable
    const poolCard = document.createElement('div');
    poolCard.className = 'panel-card';
    const bAll = makeToggle('sym-all', 'TOUT', false, () => C.setDynamicPoolAll('symboles', 'symbole', true));
    const bNone = makeToggle('sym-none', 'AUCUN', false, () => C.setDynamicPoolAll('symboles', 'symbole', false));
    poolCard.appendChild(makeSectionTitle('POOL SYMBOLES COCHABLES (1 AFFICHÉ À LA FOIS)', [bAll, bNone]));
    poolCard.appendChild(makeAssetPoolGrid('symboles', 'symbole', false));
    body.appendChild(poolCard);

    // Options strictes SYMBOLES
    const optCard = document.createElement('div');
    optCard.className = 'panel-card';
    optCard.appendChild(makeSectionTitle('OPTIONS SYMBOLES (CENTRÉ EN VUE 1 · ZÉRO OPACITÉ)'));

    const l1 = document.createElement('div');
    l1.className = 'field-label';
    l1.textContent = 'DISPOSITION (GRILLE)';
    optCard.appendChild(l1);
    optCard.appendChild(
      makeLayoutRow('sym-layout-row', s.layout, (lid) => C.commit({ layers: { symboles: { layout: lid } } })),
    );

    const slRow = document.createElement('div');
    slRow.className = 'two-col';
    slRow.style.marginTop = '8px';
    slRow.appendChild(
      makeSlider(
        'sym-scale',
        'ÉCHELLE (0.70 → 1.30)',
        s.scale,
        0.7,
        1.3,
        0.02,
        (v) => Number(v).toFixed(2),
        (v) => C.commit({ layers: { symboles: { scale: v } } }),
      ),
    );
    slRow.appendChild(
      makeSlider(
        'sym-rotation',
        'ROTATION (°)',
        s.rotation,
        -45,
        45,
        1,
        (v) => Math.round(v) + '°',
        (v) => C.commit({ layers: { symboles: { rotation: Math.round(v) } } }),
      ),
    );
    optCard.appendChild(slRow);

    const l2 = document.createElement('div');
    l2.className = 'field-label';
    l2.textContent = 'COULEUR';
    optCard.appendChild(l2);
    optCard.appendChild(
      makeChoiceRow(
        'sym-color-row',
        GVJ.COLORS.map((id) => ({ id: id, label: GVJ.COLOR_LABELS[id] })),
        s.color,
        (c) => C.commit({ layers: { symboles: { color: c } } }),
        'btn-grid-4',
      ),
    );

    const l3 = document.createElement('div');
    l3.className = 'field-label';
    l3.textContent = 'MODE DE FUSION';
    optCard.appendChild(l3);
    optCard.appendChild(
      makeChoiceRow(
        'sym-blend-row',
        GVJ.SYMBOLE_BLENDS,
        s.blend,
        (b) => C.commit({ layers: { symboles: { blend: b } } }),
        'btn-grid-4',
      ),
    );

    const l4 = document.createElement('div');
    l4.className = 'field-label';
    l4.textContent = 'ANIMATION';
    optCard.appendChild(l4);
    optCard.appendChild(
      makeAnimRow('sym-anim-row', GVJ.SYMBOLE_ANIMS, s.anim, (a) => C.commit({ layers: { symboles: { anim: a } } })),
    );

    const l5 = document.createElement('div');
    l5.className = 'field-label';
    l5.textContent = 'RÉACTION BEAT';
    optCard.appendChild(l5);
    optCard.appendChild(
      makeChoiceRow(
        'sym-beat-row',
        GVJ.FULL_BEATS.map((id) => ({ id: id, label: GVJ.BEAT_LABELS[id] })),
        s.beat,
        (b) => C.commit({ layers: { symboles: { beat: b } } }),
        'btn-grid-5',
      ),
    );

    body.appendChild(optCard);
    container.appendChild(body);
  }

  // --- VUE 5 : CYBER (Cyber + Graff réunis, plein cadre débordant) ---------

  function buildCyberView(container) {
    const cy = C.state.layers.cyber;
    container.appendChild(makeLayerHeader('cyber'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTOPILOT · CYBER & GRAFF');
    autoBox.appendChild(
      makeBeatStrip('cy-auto-beats', GVJ.BEATS_4_64, cy.auto.everyBeats, (n) =>
        C.commit({ layers: { cyber: { auto: { everyBeats: n } } } }),
      ),
    );
    const aRow = document.createElement('div');
    aRow.className = 'row tight';
    aRow.style.marginTop = '6px';
    aRow.appendChild(
      makeToggle('cy-auto-switch', 'SWITCH VISUEL', cy.auto.switchAsset, () =>
        C.commit({ layers: { cyber: { auto: { switchAsset: !C.state.layers.cyber.auto.switchAsset } } } }),
      ),
    );
    aRow.appendChild(
      makeToggle('cy-auto-anim', 'VARIER ANIMATIONS', cy.auto.varyAnim, () =>
        C.commit({ layers: { cyber: { auto: { varyAnim: !C.state.layers.cyber.auto.varyAnim } } } }),
      ),
    );
    aRow.appendChild(
      makeToggle('cy-auto-color', 'VARIER COULEURS', cy.auto.varyColor, () =>
        C.commit({ layers: { cyber: { auto: { varyColor: !C.state.layers.cyber.auto.varyColor } } } }),
      ),
    );
    aRow.appendChild(
      makeToggle('cy-auto-blend', 'VARIER FUSION', cy.auto.varyBlend, () =>
        C.commit({ layers: { cyber: { auto: { varyBlend: !C.state.layers.cyber.auto.varyBlend } } } }),
      ),
    );
    autoBox.appendChild(aRow);
    body.appendChild(autoBox);

    // Pool cochable CYBER + GRAFF unifié
    const poolCard = document.createElement('div');
    poolCard.className = 'panel-card';
    const bAll = makeToggle('cy-all', 'TOUT', false, () => C.setDynamicPoolAll('cyber', 'cyber-graff', true));
    const bNone = makeToggle('cy-none', 'AUCUN', false, () => C.setDynamicPoolAll('cyber', 'cyber-graff', false));
    poolCard.appendChild(makeSectionTitle('POOL CYBER + GRAFF (PLEIN CADRE DÉBORDANT)', [bAll, bNone]));
    poolCard.appendChild(makeAssetPoolGrid('cyber', 'cyber-graff', false));
    body.appendChild(poolCard);

    // Options strictes CYBER
    const optCard = document.createElement('div');
    optCard.className = 'panel-card';
    optCard.appendChild(makeSectionTitle('OPTIONS CYBER (TOUJOURS SEUL · ZÉRO OPACITÉ)'));

    const slRow = document.createElement('div');
    slRow.className = 'two-col';
    slRow.appendChild(
      makeSlider(
        'cy-scale',
        'ÉCHELLE (1.15 → 2.60)',
        cy.scale,
        1.15,
        2.6,
        0.05,
        (v) => Number(v).toFixed(2),
        (v) => C.commit({ layers: { cyber: { scale: v } } }),
      ),
    );
    slRow.appendChild(
      makeSlider(
        'cy-rotation',
        'ROTATION (°)',
        cy.rotation,
        -45,
        45,
        1,
        (v) => Math.round(v) + '°',
        (v) => C.commit({ layers: { cyber: { rotation: Math.round(v) } } }),
      ),
    );
    optCard.appendChild(slRow);

    const l1 = document.createElement('div');
    l1.className = 'field-label';
    l1.textContent = 'COULEUR';
    optCard.appendChild(l1);
    optCard.appendChild(
      makeChoiceRow(
        'cy-color-row',
        GVJ.COLORS.map((id) => ({ id: id, label: GVJ.COLOR_LABELS[id] })),
        cy.color,
        (c) => C.commit({ layers: { cyber: { color: c } } }),
        'btn-grid-4',
      ),
    );

    const l2 = document.createElement('div');
    l2.className = 'field-label';
    l2.textContent = 'MODE DE FUSION';
    optCard.appendChild(l2);
    optCard.appendChild(
      makeChoiceRow(
        'cy-blend-row',
        GVJ.CYBER_BLENDS,
        cy.blend,
        (b) => C.commit({ layers: { cyber: { blend: b } } }),
        'btn-grid-3',
      ),
    );

    const l3 = document.createElement('div');
    l3.className = 'field-label';
    l3.textContent = 'ANIMATION';
    optCard.appendChild(l3);
    optCard.appendChild(
      makeAnimRow('cy-anim-row', GVJ.CYBER_ANIMS, cy.anim, (a) => C.commit({ layers: { cyber: { anim: a } } })),
    );

    const l4 = document.createElement('div');
    l4.className = 'field-label';
    l4.textContent = 'RÉACTION BEAT';
    optCard.appendChild(l4);
    optCard.appendChild(
      makeChoiceRow(
        'cy-beat-row',
        GVJ.FULL_BEATS.map((id) => ({ id: id, label: GVJ.BEAT_LABELS[id] })),
        cy.beat,
        (b) => C.commit({ layers: { cyber: { beat: b } } }),
        'btn-grid-5',
      ),
    );

    body.appendChild(optCard);
    container.appendChild(body);
  }

  // --- VUE 6 : FOND (verrouillé en bas — Grunge 8 + Caméra + 2 Vidéos) -----

  function buildFondView(container) {
    const fo = C.state.layers.fond;
    container.appendChild(makeLayerHeader('fond'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTOPILOT · FOND (TOUJOURS EN CUT 0 MS)');
    autoBox.appendChild(
      makeBeatStrip('fo-auto-beats', GVJ.BEATS_4_64, fo.auto.everyBeats, (n) =>
        C.commit({ layers: { fond: { auto: { everyBeats: n } } } }),
      ),
    );
    const aRow = document.createElement('div');
    aRow.className = 'row tight';
    aRow.style.marginTop = '6px';
    aRow.appendChild(
      makeToggle('fo-cut-drop', 'CUT SUR DROP', fo.auto.cutOnDrop, () =>
        C.commit({ layers: { fond: { auto: { cutOnDrop: !C.state.layers.fond.auto.cutOnDrop } } } }),
      ),
    );
    autoBox.appendChild(aRow);
    body.appendChild(autoBox);

    // Grille cochable unifiée : 8 GRUNGE + CAMÉRA + SUBWAY + SLIME
    const poolCard = document.createElement('div');
    poolCard.className = 'panel-card';
    const bAll = makeToggle('fo-all', 'TOUT', false, () => C.setFixedPoolAll('fond', GVJ.FOND_IDS, true));
    const bGrunge = makeToggle('fo-grunge-only', 'GRUNGE SEUL', false, () => {
      const pool = {};
      for (const item of GVJ.FOND_ITEMS) pool[item.id] = item.kind === 'grunge';
      C.commit({ layers: { fond: { pool: pool } } }, { snapshot: true });
    });
    poolCard.appendChild(makeSectionTitle('FONDS AUTORISÉS (GRUNGE 8 COULEURS · CAMÉRA · VIDÉOS)', [bAll, bGrunge]));

    const grid = document.createElement('div');
    grid.className = 'fond-grid';
    grid.id = 'fond-pool-grid';

    for (const item of GVJ.FOND_ITEMS) {
      const wrap = document.createElement('div');
      wrap.className = 'fond-card';
      wrap.dataset.fondId = item.id;
      wrap.classList.toggle('checked', Boolean(fo.pool[item.id]));
      wrap.classList.toggle('current', fo.active === item.id);

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'fond-main';

      if (item.kind === 'grunge') {
        const dot = document.createElement('span');
        dot.className = 'swatch-dot';
        dot.style.background = item.hex;
        mainBtn.appendChild(dot);
      } else {
        const tag = document.createElement('span');
        tag.className = 'fond-tag';
        tag.textContent = item.kind === 'video' ? 'MP4' : 'CAM';
        mainBtn.appendChild(tag);
      }
      const lbl = document.createElement('span');
      lbl.textContent = item.label;
      mainBtn.appendChild(lbl);

      mainBtn.addEventListener('click', () => {
        const cur = Boolean(C.state.layers.fond.pool[item.id]);
        const p = {};
        p[item.id] = !cur;
        C.commit({ layers: { fond: { pool: p } } });
      });

      const nowBtn = document.createElement('button');
      nowBtn.type = 'button';
      nowBtn.className = 'pool-now';
      nowBtn.textContent = '▶';
      nowBtn.title = 'AFFICHER CE FOND MAINTENANT';
      nowBtn.addEventListener('click', () => {
        C.commit({ layers: { fond: { active: item.id } } }, { snapshot: true });
      });

      wrap.appendChild(mainBtn);
      wrap.appendChild(nowBtn);
      grid.appendChild(wrap);
    }
    poolCard.appendChild(grid);

    const vidHint = document.createElement('p');
    vidHint.className = 'hint';
    vidHint.textContent =
      'VIDÉOS : DÉPOSER SUBWAY_SURFERS.MP4 ET SLIME.MP4 DANS ASSETS/VIDEOS/. FIN DE VIDÉO = FIGÉE PUIS SWITCH AU PROCHAIN BEAT.';
    poolCard.appendChild(vidHint);
    body.appendChild(poolCard);

    // Périphérique Caméra (exception matérielle <select>)
    const camCard = document.createElement('div');
    camCard.className = 'panel-card';
    camCard.appendChild(makeSectionTitle('PÉRIPHÉRIQUE CAMÉRA'));
    const camRow = document.createElement('div');
    camRow.className = 'row nowrap';
    const sel = document.createElement('select');
    sel.id = 'camera-select';
    sel.addEventListener('change', () => {
      const opt = sel.options[sel.selectedIndex];
      const label = opt && opt.dataset ? opt.dataset.label || '' : '';
      C.commit({ layers: { fond: { camera: { deviceId: sel.value || null, deviceLabel: label } } } });
    });
    const allowBtn = document.createElement('button');
    allowBtn.type = 'button';
    allowBtn.id = 'camera-allow';
    allowBtn.style.flex = '0 0 auto';
    allowBtn.textContent = 'AUTORISER CAMÉRA';
    allowBtn.addEventListener('click', () => allowCamera());
    camRow.appendChild(sel);
    camRow.appendChild(allowBtn);
    camCard.appendChild(camRow);
    body.appendChild(camCard);

    container.appendChild(body);
    refreshCameras();
  }

  // --- Caméra : liste & autorisation sans conflit Windows ------------------

  function refreshCameras() {
    const select = $('camera-select');
    if (!select) return;
    const cam = C.state.layers.fond.camera || {};
    const currentId = cam.deviceId || '';
    const currentLabel = cam.deviceLabel || '';
    select.textContent = '';
    const auto = document.createElement('option');
    auto.value = '';
    auto.dataset.label = '';
    auto.textContent = 'CAMÉRA PAR DÉFAUT';
    select.appendChild(auto);
    const finish = () => {
      if (currentLabel) {
        const match = Array.from(select.options).find((o) => o.dataset.label === currentLabel);
        if (match) {
          select.value = match.value;
          return;
        }
      }
      select.value = currentId;
    };
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      finish();
      return;
    }
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        let idx = 0;
        for (const d of devices) {
          if (d.kind !== 'videoinput') continue;
          idx += 1;
          const opt = document.createElement('option');
          opt.value = d.deviceId;
          opt.dataset.label = d.label || '';
          opt.textContent = (d.label || 'CAMÉRA ' + idx).toUpperCase();
          select.appendChild(opt);
        }
        finish();
      })
      .catch(finish);
  }

  function allowCamera() {
    const cam = C.state.layers.fond.camera || {};
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      C.commit({ layers: { fond: { camera: { retryToken: (cam.retryToken || 0) + 1 } } } });
      return;
    }
    let activeLabel = '';
    let activeId = '';
    navigator.mediaDevices
      .getUserMedia({ video: true, audio: false })
      .then((stream) => {
        const track = stream.getVideoTracks()[0];
        if (track) {
          activeLabel = track.label || '';
          const settings = typeof track.getSettings === 'function' ? track.getSettings() : {};
          activeId = settings.deviceId || '';
        }
        for (const t of stream.getTracks()) t.stop();
        return navigator.mediaDevices.enumerateDevices ? navigator.mediaDevices.enumerateDevices() : [];
      })
      .then((devices) => {
        refreshCameras();
        if (devices && devices.length && activeLabel) {
          const matched = devices.find((d) => d.kind === 'videoinput' && d.label === activeLabel);
          if (matched && matched.deviceId) activeId = matched.deviceId;
        }
      })
      .catch(() => {})
      .finally(() => {
        window.setTimeout(() => {
          const c = C.state.layers.fond.camera || {};
          const patch = { retryToken: (c.retryToken || 0) + 1 };
          if (activeLabel && !c.deviceLabel) patch.deviceLabel = activeLabel;
          if (activeId && !c.deviceId) patch.deviceId = activeId;
          C.commit({ layers: { fond: { camera: patch } } });
        }, 150);
      });
  }

  // --- Rendu & synchronisation de la colonne du milieu ---------------------

  function renderCenter(force) {
    const pane = $('center-pane');
    if (!pane) return;
    const key = C.openLayer || 'general';
    if (force || key !== renderedViewKey) {
      renderedViewKey = key;
      pane.textContent = '';
      if (key === 'general') buildGeneralView(pane);
      else if (key === 'filtres') buildFiltresView(pane);
      else if (key === 'textures') buildTexturesView(pane);
      else if (key === 'texte') buildTexteView(pane);
      else if (key === 'symboles') buildSymbolesView(pane);
      else if (key === 'cyber') buildCyberView(pane);
      else if (key === 'fond') buildFondView(pane);
    }
    syncCenterValues();
  }

  function syncStrip(id, val) {
    const el = $(id);
    if (!el) return;
    for (const btn of el.querySelectorAll('button[data-val]')) {
      btn.classList.toggle('active', Number(btn.dataset.val) === val);
    }
  }

  function syncChoiceRow(id, val) {
    const el = $(id);
    if (!el) return;
    for (const btn of el.querySelectorAll('button[data-choice]')) {
      btn.classList.toggle('active', btn.dataset.choice === val);
    }
  }

  function syncToggle(id, active, text) {
    const el = $(id);
    if (!el) return;
    el.classList.toggle('active', Boolean(active));
    if (typeof text === 'string') el.textContent = text;
  }

  function syncSliderVal(id, val, fmt) {
    const inp = $(id);
    const out = $(id + '-out');
    if (inp && document.activeElement !== inp) inp.value = String(val);
    if (out) out.textContent = fmt(val);
  }

  function syncCenterValues() {
    const key = C.openLayer || 'general';
    const L = C.state.layers;

    if (key !== 'general' && key !== 'fond') {
      const en = Boolean(L[key].enabled);
      syncToggle('view-layer-enabled', en, en ? 'CALQUE ON' : 'CALQUE OFF');
    }

    if (key === 'general') {
      const pill = $('active-preset-pill');
      if (pill) pill.textContent = C.state.activePreset ? 'ACTIF : ' + C.state.activePreset : 'MODE PERSONNALISÉ';
      syncSliderVal('gen-amplitude', C.state.general.amplitude, (v) => v + ' %');
      syncSliderVal('gen-drop-sens', C.state.general.dropSens, (v) => v + ' %');
      syncToggle('gen-silent-clock', C.state.general.silentClock);
      syncToggle('gen-dual-cam', C.state.general.dualCamPreview);
      return;
    }

    if (key === 'filtres') {
      const fl = L.filtres;
      syncToggle('fl-auto-on', fl.auto.on);
      syncStrip('fl-auto-beats', fl.auto.everyBeats);
      syncToggle('fx-auto-on', fl.fx.on);
      for (const m of GVJ.FX_MODES) syncToggle('fx-mode-' + m, fl.fx.mode === m);
      syncStrip('fx-auto-beats', fl.fx.everyBeats);
      syncStrip('fx-auto-density', fl.fx.density);
      syncToggle('fl-clear', !fl.active);
      syncChoiceRow('fl-blend-row', fl.blend);
      syncChoiceRow('fl-beat-row', fl.beat);
      for (const pill of document.querySelectorAll('#filter-pool-grid .pool-pill')) {
        const fid = pill.dataset.filterId;
        pill.classList.toggle('checked', Boolean(fl.pool[fid]));
        pill.classList.toggle('current', fl.active === fid);
      }
      for (const pad of GVJ.FX_PADS) {
        const btn = $('fx-pad-' + pad.id);
        if (btn) {
          btn.classList.toggle('held', Boolean(C.state.hold[pad.id]));
          btn.classList.toggle('auto-active', C.state.autoFx && C.state.autoFx.key === pad.id);
        }
        const flg = $('fx-auto-' + pad.id);
        if (flg) flg.classList.toggle('on', Boolean(fl.fx.pool[pad.id]));
      }
      return;
    }

    if (key === 'textures') {
      const tx = L.textures;
      syncStrip('tx-auto-beats', tx.auto.everyBeats);
      syncToggle('tx-auto-on', tx.auto.on);
      syncToggle('tx-auto-anim', tx.auto.varyAnim);
      syncSliderVal('tx-opacity', Math.round(tx.opacity * 100), (v) => v + ' %');
      syncChoiceRow('tx-blend-row', tx.blend);
      syncChoiceRow('tx-anim-row', tx.anim);
      for (const chip of document.querySelectorAll('#pool-grid-textures .chip')) {
        const aid = chip.dataset.asset;
        chip.classList.toggle('checked', C.isDynamicChecked('textures', aid));
        chip.classList.toggle('current', tx.asset === aid);
      }
      return;
    }

    if (key === 'texte') {
      const t = L.texte;
      syncStrip('txt-auto-beats', t.auto.everyBeats);
      syncToggle('txt-auto-layout', t.auto.varyLayout);
      syncToggle('txt-auto-anim', t.auto.varyAnim);
      syncToggle('txt-auto-color', t.auto.varyColor);
      syncChoiceRow('txt-layout-row', t.layout);
      syncSliderVal('txt-scale', t.scale, (v) => Number(v).toFixed(2));
      syncChoiceRow('txt-color-row', t.color);
      syncChoiceRow('txt-blend-row', t.blend);
      syncChoiceRow('txt-anim-row', t.anim);
      syncChoiceRow('txt-beat-row', t.beat);
      return;
    }

    if (key === 'symboles') {
      const s = L.symboles;
      syncStrip('sym-auto-beats', s.auto.everyBeats);
      syncToggle('sym-auto-switch', s.auto.switchAsset);
      syncToggle('sym-auto-layout', s.auto.varyLayout);
      syncToggle('sym-auto-anim', s.auto.varyAnim);
      syncToggle('sym-auto-color', s.auto.varyColor);
      syncToggle('sym-auto-rot', s.auto.animRotation);
      syncChoiceRow('sym-layout-row', s.layout);
      syncSliderVal('sym-scale', s.scale, (v) => Number(v).toFixed(2));
      syncSliderVal('sym-rotation', s.rotation, (v) => Math.round(v) + '°');
      syncChoiceRow('sym-color-row', s.color);
      syncChoiceRow('sym-blend-row', s.blend);
      syncChoiceRow('sym-anim-row', s.anim);
      syncChoiceRow('sym-beat-row', s.beat);
      for (const chip of document.querySelectorAll('#pool-grid-symboles .chip')) {
        const aid = chip.dataset.asset;
        chip.classList.toggle('checked', C.isDynamicChecked('symboles', aid));
        chip.classList.toggle('current', s.asset === aid);
      }
      return;
    }

    if (key === 'cyber') {
      const cy = L.cyber;
      syncStrip('cy-auto-beats', cy.auto.everyBeats);
      syncToggle('cy-auto-switch', cy.auto.switchAsset);
      syncToggle('cy-auto-anim', cy.auto.varyAnim);
      syncToggle('cy-auto-color', cy.auto.varyColor);
      syncToggle('cy-auto-blend', cy.auto.varyBlend);
      syncSliderVal('cy-scale', cy.scale, (v) => Number(v).toFixed(2));
      syncSliderVal('cy-rotation', cy.rotation, (v) => Math.round(v) + '°');
      syncChoiceRow('cy-color-row', cy.color);
      syncChoiceRow('cy-blend-row', cy.blend);
      syncChoiceRow('cy-anim-row', cy.anim);
      syncChoiceRow('cy-beat-row', cy.beat);
      for (const chip of document.querySelectorAll('#pool-grid-cyber .chip')) {
        const aid = chip.dataset.asset;
        chip.classList.toggle('checked', C.isDynamicChecked('cyber', aid));
        chip.classList.toggle('current', cy.asset === aid);
      }
      return;
    }

    if (key === 'fond') {
      const fo = L.fond;
      syncStrip('fo-auto-beats', fo.auto.everyBeats);
      syncToggle('fo-cut-drop', fo.auto.cutOnDrop);
      for (const card of document.querySelectorAll('#fond-pool-grid .fond-card')) {
        const fid = card.dataset.fondId;
        card.classList.toggle('checked', Boolean(fo.pool[fid]));
        card.classList.toggle('current', fo.active === fid);
      }
    }
  }

  // --- Aperçu 16:9 fidèle à la live (anti-conflit caméra Windows) ----------

  const preview = (function () {
    let enabled = true;
    try {
      const saved = window.localStorage.getItem(GVJ.PREVIEW_KEY);
      if (saved === '0') enabled = false;
    } catch (err) {}

    const previewBudget = new GVJ.Scenes.StrobeBudget();
    const previewFlash = new GVJ.Scenes.FlashGuard(previewBudget);
    const renderer = GVJ.Render.createRenderer(C.assets, previewBudget, previewFlash);

    let scene = null;
    let sceneId = '';
    let lastDrawMs = 0;

    function syncButton() {
      const btn = $('preview-toggle');
      const stage = $('preview-stage');
      if (btn) {
        btn.textContent = enabled ? 'APERÇU ON' : 'APERÇU OFF';
        btn.classList.toggle('active', enabled);
      }
      if (stage) stage.classList.toggle('preview-off', !enabled);
    }

    function toggle() {
      enabled = !enabled;
      try {
        window.localStorage.setItem(GVJ.PREVIEW_KEY, enabled ? '1' : '0');
      } catch (err) {}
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
      if (nowMs - lastDrawMs < 50) return;
      const dt = lastDrawMs ? Math.min(0.1, (nowMs - lastDrawMs) / 1000) : 0.05;
      lastDrawMs = nowMs;

      const canvas = $('preview-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;

      const wantedFond = C.state.layers.fond.active || 'grunge:rose';
      const wantedScene = GVJ.Scenes.sceneIdForFond(wantedFond);
      if (wantedScene !== sceneId || !scene) {
        if (scene && typeof scene.destroy === 'function') scene.destroy();
        scene = GVJ.Scenes.create(wantedScene, ctx, canvas, C.assets, 2);
        scene.resize(w, h);
        sceneId = wantedScene;
      }

      // Anti-conflit Windows : si live connectée et double-flux caméra OFF, pause la webcam dans l'aperçu
      GVJ.CAM_PAUSED_FOR_LIVE = Boolean(
        wantedScene === 'camera' && C.bus.hasPeer() && !C.state.general.dualCamPreview,
      );
      scene.update(dt, audioFrame, C.state, nowMs / 1000);
      renderer.updateReactions(C.state, audioFrame, dt, nowMs);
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
      renderer.drawOrderedLayers(ctx, canvas, C.state, w, h, nowMs, energyFactor);
      ctx.restore();

      renderer.drawFxPads(ctx, canvas, C.state, w, h, nowMs, audioFrame);
      GVJ.CAM_PAUSED_FOR_LIVE = false;
    }

    return { syncButton: syncButton, toggle: toggle, tick: tick, clearCaches: clearCaches };
  })();

  C.renderCenter = renderCenter;
  C.refreshCameras = refreshCameras;
  C.allowCamera = allowCamera;
  C.preview = preview;
})(window.GVJ = window.GVJ || {});
