/**
 * GOTHAM VJ — contrôleur : 6 onglets (AUTOPILOT, FONDS, ASSETS, TEXTE, FILTRES, SETS),
 * Rack 9 FX Pads (flashs OVERLAY), palette 8 couleurs GRUNGE et mini-aperçu fidèle.
 * Zéro `<select>` dans l'onglet AUTOPILOT.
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

  // --- Onglet 1 : AUTOPILOT (zéro <select>, 4 presets + modulation + 4 piliers) ---

  function makeBeatStrip(id, values, onClick) {
    const strip = document.createElement('div');
    strip.className = 'beat-strip';
    strip.id = id;
    for (const n of values) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.val = String(n);
      btn.textContent = n + 'B';
      btn.addEventListener('click', () => onClick(n));
      strip.appendChild(btn);
    }
    return strip;
  }

  function makeApSlider(id, label, min, max, step, unit, onInput) {
    const wrap = document.createElement('label');
    wrap.className = 'slider';
    const head = document.createElement('span');
    head.className = 'slider-head';
    const name = document.createElement('span');
    name.textContent = label;
    const out = document.createElement('output');
    out.id = id + '-out';
    head.appendChild(name);
    head.appendChild(out);

    const input = document.createElement('input');
    input.type = 'range';
    input.id = id;
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out.textContent = (unit === '±%' ? '±' + v + ' %' : v + ' %');
      onInput(v);
    });

    wrap.appendChild(head);
    wrap.appendChild(input);
    return wrap;
  }

  function makeToggleBtn(id, label, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = id;
    btn.textContent = label;
    btn.style.fontSize = '9px';
    btn.style.padding = '5px 7px';
    btn.addEventListener('click', onClick);
    return btn;
  }

  function buildAutopilotStudio() {
    const root = $('autopilot-studio');
    if (!root) return;
    root.textContent = '';

    // A. Bandeau Maître & 4 Presets
    const banner = document.createElement('div');
    banner.className = 'ap-banner';

    const topRow = document.createElement('div');
    topRow.className = 'row nowrap';
    topRow.style.marginBottom = '6px';

    const masterBtn = document.createElement('button');
    masterBtn.type = 'button';
    masterBtn.id = 'ap-studio-master';
    masterBtn.className = 'auto-master-btn';
    masterBtn.style.flex = '1';
    masterBtn.textContent = 'AUTOPILOT OFF [NUM 0]';
    masterBtn.addEventListener('click', () => {
      const next = !C.state.master.autopilot.on;
      C.resetAutopilotCounters();
      C.commit({ master: { autopilot: { on: next } } });
    });

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.id = 'ap-skip-now';
    skipBtn.style.flex = '0 0 auto';
    skipBtn.style.padding = '9px 12px';
    skipBtn.style.borderColor = '#FF1AAC';
    skipBtn.textContent = 'SKIP MAINTENANT';
    skipBtn.addEventListener('click', () => C.skipNow());

    topRow.appendChild(masterBtn);
    topRow.appendChild(skipBtn);
    banner.appendChild(topRow);

    const prog = document.createElement('div');
    prog.className = 'ap-progress';
    prog.style.marginBottom = '7px';
    const progFill = document.createElement('i');
    progFill.id = 'ap-studio-progress';
    prog.appendChild(progFill);
    banner.appendChild(prog);

    // Indicateur temps réel CHILL / GROOVE / KICKS + mini barre DRUMS
    const vibeRow = document.createElement('div');
    vibeRow.className = 'vibe-bar';
    const vibeLbl = document.createElement('span');
    vibeLbl.className = 'vibe-badge';
    vibeLbl.id = 'ap-vibe-badge';
    vibeLbl.textContent = 'AMBIANCE : CHILL';
    const drumMeter = document.createElement('div');
    drumMeter.className = 'drum-meter';
    const drumFill = document.createElement('i');
    drumFill.id = 'ap-drum-fill';
    drumMeter.appendChild(drumFill);
    const drumTxt = document.createElement('span');
    drumTxt.className = 'drum-label';
    drumTxt.id = 'ap-drum-pct';
    drumTxt.textContent = 'DRUMS 0 %';
    vibeRow.appendChild(vibeLbl);
    vibeRow.appendChild(drumMeter);
    vibeRow.appendChild(drumTxt);
    banner.appendChild(vibeRow);

    const presetRow = document.createElement('div');
    presetRow.className = 'row tight';
    presetRow.id = 'ap-preset-row';
    for (const key of ['calme', 'club', 'energie', 'chaos']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.preset = key;
      btn.textContent = GVJ.AUTOPILOT_PRESETS[key].label;
      btn.style.flex = '1 1 auto';
      btn.addEventListener('click', () => C.applyAutopilotPreset(key));
      presetRow.appendChild(btn);
    }
    banner.appendChild(presetRow);

    const modeRow = document.createElement('div');
    modeRow.className = 'row tight';
    modeRow.style.marginTop = '6px';
    const adaptBtn = makeToggleBtn('ap-adapt-vibe', 'ADAPTATION CHILL / KICKS', () => {
      C.commit({ master: { autopilot: { adaptVibe: !C.state.master.autopilot.adaptVibe } } });
    });
    adaptBtn.style.flex = '1 1 auto';
    const silentBtn = makeToggleBtn('ap-silent-clock', 'HORLOGE AUTONOME SI SILENCE', () => {
      C.commit({ master: { autopilot: { silentClock: !C.state.master.autopilot.silentClock } } });
    });
    silentBtn.style.flex = '1 1 auto';
    modeRow.appendChild(adaptBtn);
    modeRow.appendChild(silentBtn);
    banner.appendChild(modeRow);
    root.appendChild(banner);

    const grid = document.createElement('div');
    grid.className = 'ap-grid';

    // B. Modulation temps réel autour des réglages manuels de base
    const modCard = document.createElement('div');
    modCard.className = 'ap-card full';
    const modHead = document.createElement('div');
    modHead.className = 'ap-card-head';
    const modTitle = document.createElement('h3');
    modTitle.textContent = 'MODULATION SUR TES RÉGLAGES DE BASE (SANS ÉCRASER TES SLIDERS)';
    modHead.appendChild(modTitle);
    modCard.appendChild(modHead);

    const modGrid = document.createElement('div');
    modGrid.className = 'inspector-grid';
    modGrid.appendChild(
      makeApSlider('ap-mod-opacity', 'JEU OPACITÉ (± %)', 0, 50, 1, '±%', (v) =>
        C.commit({ master: { autopilot: { modOpacity: v } } }),
      ),
    );
    modGrid.appendChild(
      makeApSlider('ap-mod-scale', 'JEU ÉCHELLE (± %)', 0, 60, 1, '±%', (v) =>
        C.commit({ master: { autopilot: { modScale: v } } }),
      ),
    );
    modGrid.appendChild(
      makeApSlider('ap-mod-motion', 'JEU MOUVEMENT / ROTATION', 0, 100, 1, '%', (v) =>
        C.commit({ master: { autopilot: { modMotion: v } } }),
      ),
    );
    modGrid.appendChild(
      makeApSlider('ap-drop-sens', 'SENSIBILITÉ AUX DROPS', 0, 100, 1, '%', (v) =>
        C.commit({ master: { autopilot: { dropSens: v } } }),
      ),
    );
    modCard.appendChild(modGrid);
    grid.appendChild(modCard);

    // C. Pilier 1 — FOND & PALETTE COULEURS
    const cFonds = document.createElement('div');
    cFonds.className = 'ap-card';
    const hFonds = document.createElement('div');
    hFonds.className = 'ap-card-head';
    const tFonds = document.createElement('h3');
    tFonds.textContent = '1 · FOND & PALETTE COULEURS';
    hFonds.appendChild(tFonds);
    hFonds.appendChild(
      makeToggleBtn('ap-p-fonds', 'AUTO COULEURS', () => {
        const next = !C.state.master.autopilot.fonds;
        C.commit({ master: { autopilot: { fonds: next } } });
      }),
    );
    cFonds.appendChild(hFonds);
    cFonds.appendChild(
      makeBeatStrip('ap-fonds-beats', GVJ.FONDS_BEATS, (n) =>
        C.commit({ master: { autopilot: { fondsEveryBeats: n } } }),
      ),
    );
    const fOpts = document.createElement('div');
    fOpts.className = 'row tight';
    fOpts.appendChild(
      makeToggleBtn('ap-drop-color', 'COUPURE SUR DROP', () =>
        C.commit({ master: { autopilot: { dropColorCut: !C.state.master.autopilot.dropColorCut } } }),
      ),
    );
    fOpts.appendChild(
      makeToggleBtn('ap-inc-cam', 'INCLURE CAMÉRA', () =>
        C.commit({ master: { autopilot: { includeCamera: !C.state.master.autopilot.includeCamera } } }),
      ),
    );
    cFonds.appendChild(fOpts);

    const poolWrap = document.createElement('div');
    poolWrap.className = 'ap-color-pool';
    poolWrap.id = 'ap-color-pool';
    for (const col of GVJ.GRUNGE_COLORS) {
      const sq = document.createElement('button');
      sq.type = 'button';
      sq.className = 'ap-color-sq';
      sq.dataset.colorId = col.id;
      sq.style.background = col.hex;
      sq.title = col.label;
      sq.addEventListener('click', () => {
        const cur = Boolean(C.state.master.autopilot.colorPool[col.id]);
        const patch = {};
        patch[col.id] = !cur;
        C.commit({ master: { autopilot: { colorPool: patch } } });
      });
      poolWrap.appendChild(sq);
    }
    cFonds.appendChild(poolWrap);
    grid.appendChild(cFonds);

    // D. Pilier 2 — SYMBOLES & PRESETS D'ANIMATION AUTO PAR BLOCS
    const cSym = document.createElement('div');
    cSym.className = 'ap-card';
    const hSym = document.createElement('div');
    hSym.className = 'ap-card-head';
    const tSym = document.createElement('h3');
    tSym.textContent = '2 · SYMBOLES & ANIMATIONS';
    hSym.appendChild(tSym);
    hSym.appendChild(
      makeToggleBtn('ap-p-sym', 'SWITCH SYMBOLES', () =>
        C.commit({ master: { autopilot: { symboles: !C.state.master.autopilot.symboles } } }),
      ),
    );
    cSym.appendChild(hSym);
    cSym.appendChild(
      makeBeatStrip('ap-sym-beats', GVJ.SYM_BEATS, (n) =>
        C.commit({ master: { autopilot: { symbolesEveryBeats: n } } }),
      ),
    );
    const sOpts = document.createElement('div');
    sOpts.className = 'row tight';
    sOpts.appendChild(
      makeToggleBtn('ap-sym-switch', 'SWITCH VISUEL', () =>
        C.commit({ master: { autopilot: { symSwitch: !C.state.master.autopilot.symSwitch } } }),
      ),
    );
    sOpts.appendChild(
      makeToggleBtn('ap-sym-layout', 'VARIER GRILLES', () =>
        C.commit({ master: { autopilot: { symVaryLayout: !C.state.master.autopilot.symVaryLayout } } }),
      ),
    );
    sOpts.appendChild(
      makeToggleBtn('ap-sym-color', 'VARIER COULEURS', () =>
        C.commit({ master: { autopilot: { symVaryColor: !C.state.master.autopilot.symVaryColor } } }),
      ),
    );
    cSym.appendChild(sOpts);

    // Sous-bloc explicite PRESETS D'ANIMATION AUTO (par blocs de 4 / 8 / 16 / 32 beats)
    const animHead = document.createElement('div');
    animHead.className = 'row tight';
    animHead.style.borderTop = '1px solid #2E2E2E';
    animHead.style.paddingTop = '6px';
    animHead.appendChild(
      makeToggleBtn('ap-anim-auto', 'AUTO ANIMATIONS (BLOCS)', () =>
        C.commit({ master: { autopilot: { animAuto: !C.state.master.autopilot.animAuto } } }),
      ),
    );
    animHead.appendChild(
      makeToggleBtn('ap-anim-text', 'ANIMER LE TEXTE', () =>
        C.commit({ master: { autopilot: { animText: !C.state.master.autopilot.animText } } }),
      ),
    );
    cSym.appendChild(animHead);
    cSym.appendChild(
      makeBeatStrip('ap-anim-beats', GVJ.ANIM_BEATS, (n) =>
        C.commit({ master: { autopilot: { animEveryBeats: n } } }),
      ),
    );
    grid.appendChild(cSym);

    // E. Pilier 3 — CYBER & GRAFF
    const cCg = document.createElement('div');
    cCg.className = 'ap-card';
    const hCg = document.createElement('div');
    hCg.className = 'ap-card-head';
    const tCg = document.createElement('h3');
    tCg.textContent = '3 · CYBER & GRAFF (FOND / DEVANT)';
    hCg.appendChild(tCg);
    hCg.appendChild(
      makeToggleBtn('ap-p-cg', 'AUTO CYBER/GRAFF', () =>
        C.commit({ master: { autopilot: { cyberGraff: !C.state.master.autopilot.cyberGraff } } }),
      ),
    );
    cCg.appendChild(hCg);
    cCg.appendChild(
      makeBeatStrip('ap-cg-beats', GVJ.CG_BEATS, (n) =>
        C.commit({ master: { autopilot: { cyberGraffEveryBeats: n } } }),
      ),
    );
    const cgOpts = document.createElement('div');
    cgOpts.className = 'row tight';
    cgOpts.appendChild(
      makeToggleBtn('ap-cg-switch', 'SWITCH VISUEL', () =>
        C.commit({ master: { autopilot: { cgSwitch: !C.state.master.autopilot.cgSwitch } } }),
      ),
    );
    cgOpts.appendChild(
      makeToggleBtn('ap-cg-plane', 'DERRIÈRE / DEVANT', () =>
        C.commit({ master: { autopilot: { cgFlipPlane: !C.state.master.autopilot.cgFlipPlane } } }),
      ),
    );
    cgOpts.appendChild(
      makeToggleBtn('ap-cg-blend', 'VARIER FUSION', () =>
        C.commit({ master: { autopilot: { cgVaryBlend: !C.state.master.autopilot.cgVaryBlend } } }),
      ),
    );
    cgOpts.appendChild(
      makeToggleBtn('ap-cg-drift', 'DÉRIVE & ZOOM', () =>
        C.commit({ master: { autopilot: { cgContinuousDrift: !C.state.master.autopilot.cgContinuousDrift } } }),
      ),
    );
    cCg.appendChild(cgOpts);
    grid.appendChild(cCg);

    // F. Pilier 4 — OVERLAYS GRUNGE, FILTRES & RACK FX
    const cFx = document.createElement('div');
    cFx.className = 'ap-card';
    const hFx = document.createElement('div');
    hFx.className = 'ap-card-head';
    const tFx = document.createElement('h3');
    tFx.textContent = '4 · OVERLAYS, FILTRES & RACK FX';
    hFx.appendChild(tFx);
    cFx.appendChild(hFx);

    // Sous-bloc Overlays Grunge (8 textures assets/overlay/)
    const ovRow = document.createElement('div');
    ovRow.className = 'row tight';
    ovRow.appendChild(
      makeToggleBtn('ap-p-overlays', 'AUTO OVERLAYS GRUNGE', () =>
        C.commit({ master: { autopilot: { overlays: !C.state.master.autopilot.overlays } } }),
      ),
    );
    cFx.appendChild(ovRow);
    cFx.appendChild(
      makeBeatStrip('ap-overlays-beats', GVJ.OVERLAY_BEATS, (n) =>
        C.commit({ master: { autopilot: { overlaysEveryBeats: n } } }),
      ),
    );

    // Sous-bloc Filtres
    const fRow = document.createElement('div');
    fRow.className = 'row tight';
    fRow.style.borderTop = '1px solid #2E2E2E';
    fRow.style.paddingTop = '6px';
    fRow.appendChild(
      makeToggleBtn('ap-p-filtres', 'AUTO FILTRES', () =>
        C.commit({ master: { autopilot: { filtres: !C.state.master.autopilot.filtres } } }),
      ),
    );
    fRow.appendChild(
      makeToggleBtn('ap-filtres-max-1', '1 MAX', () =>
        C.commit({ master: { autopilot: { filtresMax: 1 } } }),
      ),
    );
    fRow.appendChild(
      makeToggleBtn('ap-filtres-max-2', '2 MAX', () =>
        C.commit({ master: { autopilot: { filtresMax: 2 } } }),
      ),
    );
    cFx.appendChild(fRow);
    cFx.appendChild(
      makeBeatStrip('ap-filtres-beats', GVJ.FILTRES_BEATS, (n) =>
        C.commit({ master: { autopilot: { filtresEveryBeats: n } } }),
      ),
    );

    // Sous-bloc Rack FX
    const fxRow = document.createElement('div');
    fxRow.className = 'row tight';
    fxRow.style.borderTop = '1px solid #2E2E2E';
    fxRow.style.paddingTop = '6px';
    fxRow.appendChild(
      makeToggleBtn('ap-p-fx', 'AUTO RACK FX', () =>
        C.commit({ master: { autopilot: { fx: !C.state.master.autopilot.fx } } }),
      ),
    );
    for (const m of GVJ.FX_MODES) {
      const mBtn = makeToggleBtn('ap-fx-mode-' + m, GVJ.FX_MODE_LABELS[m], () =>
        C.commit({ master: { autopilot: { fxMode: m } } }),
      );
      mBtn.dataset.fxMode = m;
      fxRow.appendChild(mBtn);
    }
    cFx.appendChild(fxRow);
    cFx.appendChild(
      makeBeatStrip('ap-fx-beats', GVJ.FX_BEATS, (n) =>
        C.commit({ master: { autopilot: { fxEveryBeats: n } } }),
      ),
    );

    const densRow = document.createElement('div');
    densRow.className = 'beat-strip';
    densRow.id = 'ap-fx-density';
    for (const d of GVJ.FX_DENSITIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.val = String(d);
      btn.textContent = 'DENSITÉ ' + d + ' %';
      btn.addEventListener('click', () => C.commit({ master: { autopilot: { fxDensity: d } } }));
      densRow.appendChild(btn);
    }
    cFx.appendChild(densRow);
    grid.appendChild(cFx);

    root.appendChild(grid);
  }

  function syncAutopilotUI() {
    const ap = C.state.master.autopilot;

    const setBtn = (id, active, text) => {
      const el = $(id);
      if (!el) return;
      el.classList.toggle('active', Boolean(active));
      if (typeof text === 'string') el.textContent = text;
    };

    const masterTxt = ap.on ? 'AUTOPILOT ON [NUM 0]' : 'AUTOPILOT OFF [NUM 0]';
    setBtn('auto-master', ap.on, masterTxt);
    setBtn('ap-studio-master', ap.on, masterTxt);

    setBtn('auto-quick-fonds', ap.on && ap.fonds);
    setBtn('auto-quick-sym', ap.on && ap.symboles);
    setBtn('auto-quick-cg', ap.on && ap.cyberGraff);
    setBtn('auto-quick-fx', ap.on && ap.fx);

    setBtn('ap-adapt-vibe', ap.adaptVibe);
    setBtn('ap-silent-clock', ap.silentClock);
    setBtn('ap-p-fonds', ap.fonds);
    setBtn('ap-drop-color', ap.dropColorCut);
    setBtn('ap-inc-cam', ap.includeCamera);
    setBtn('ap-p-sym', ap.symboles);
    setBtn('ap-sym-switch', ap.symSwitch);
    setBtn('ap-sym-layout', ap.symVaryLayout);
    setBtn('ap-sym-color', ap.symVaryColor);
    setBtn('ap-anim-auto', ap.animAuto);
    setBtn('ap-anim-text', ap.animText);
    setBtn('ap-p-cg', ap.cyberGraff);
    setBtn('ap-cg-switch', ap.cgSwitch);
    setBtn('ap-cg-plane', ap.cgFlipPlane);
    setBtn('ap-cg-blend', ap.cgVaryBlend);
    setBtn('ap-cg-drift', ap.cgContinuousDrift);
    setBtn('ap-p-overlays', ap.overlays);
    setBtn('ap-p-filtres', ap.filtres);
    setBtn('ap-filtres-max-1', ap.filtresMax === 1);
    setBtn('ap-filtres-max-2', ap.filtresMax === 2);
    setBtn('ap-p-fx', ap.fx);

    for (const m of GVJ.FX_MODES) setBtn('ap-fx-mode-' + m, ap.fxMode === m);

    for (const btn of document.querySelectorAll('#ap-preset-row button[data-preset]')) {
      btn.classList.toggle('active', btn.getAttribute('data-preset') === ap.preset);
    }

    const syncStrip = (id, val) => {
      const strip = $(id);
      if (!strip) return;
      for (const btn of strip.querySelectorAll('button[data-val]')) {
        btn.classList.toggle('active', Number(btn.getAttribute('data-val')) === val);
      }
    };
    syncStrip('ap-fonds-beats', ap.fondsEveryBeats);
    syncStrip('ap-sym-beats', ap.symbolesEveryBeats);
    syncStrip('ap-anim-beats', ap.animEveryBeats);
    syncStrip('ap-cg-beats', ap.cyberGraffEveryBeats);
    syncStrip('ap-overlays-beats', ap.overlaysEveryBeats);
    syncStrip('ap-filtres-beats', ap.filtresEveryBeats);
    syncStrip('ap-fx-beats', ap.fxEveryBeats);
    syncStrip('ap-fx-density', ap.fxDensity);

    for (const sq of document.querySelectorAll('#ap-color-pool .ap-color-sq')) {
      const cid = sq.getAttribute('data-color-id');
      sq.classList.toggle('on', Boolean(ap.colorPool && ap.colorPool[cid]));
    }

    const syncSlider = (id, val, unit) => {
      const input = $(id);
      const out = $(id + '-out');
      if (input && document.activeElement !== input) input.value = String(val);
      if (out) out.textContent = unit === '±%' ? '±' + val + ' %' : val + ' %';
    };
    syncSlider('ap-mod-opacity', ap.modOpacity, '±%');
    syncSlider('ap-mod-scale', ap.modScale, '±%');
    syncSlider('ap-mod-motion', ap.modMotion, '%');
    syncSlider('ap-drop-sens', ap.dropSens, '%');
  }

  function syncVibeUI(vibe, drumScore) {
    const score = typeof drumScore === 'number' ? Math.max(0, Math.min(1, drumScore)) : 0;
    const label = vibe === 'peak' ? 'KICKS' : vibe === 'groove' ? 'GROOVE' : 'CHILL';
    const badge = $('ap-vibe-badge');
    if (badge) {
      badge.textContent = 'AMBIANCE : ' + label;
      badge.classList.toggle('peak', vibe === 'peak');
      badge.classList.toggle('groove', vibe === 'groove');
    }
    const fill = $('ap-drum-fill');
    if (fill) fill.style.transform = 'scaleX(' + score.toFixed(3) + ')';
    const pct = $('ap-drum-pct');
    if (pct) pct.textContent = 'DRUMS ' + Math.round(score * 100) + ' %';
  }

  // --- Onglet 2 : FONDS (GRUNGE 8 couleurs OVERLAY + CAMÉRA) ---------------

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
      GVJ.STATIC_THUMB = true;
      const ctx = canvas.getContext('2d');
      const scene = GVJ.Scenes.create(id, ctx, canvas, C.assets, 2);
      scene.resize(canvas.width, canvas.height);
      scene.update(0.016, null, C.state, 1.2);
      scene.draw(ctx, C.state);
      scene.destroy();
    } catch (error) {
      /* silencieux */
    } finally {
      GVJ.STATIC_THUMB = false;
    }
  }

  function buildGrungePalette() {
    const grid = $('grunge-palette');
    if (!grid) return;
    grid.textContent = '';
    for (const col of GVJ.GRUNGE_COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch-btn';
      btn.dataset.grungeColor = col.id;
      const dot = document.createElement('span');
      dot.className = 'swatch-dot';
      dot.style.background = col.hex;
      const lbl = document.createElement('span');
      lbl.textContent = col.label;
      btn.appendChild(dot);
      btn.appendChild(lbl);
      btn.addEventListener('click', () => C.selectGrungeColor(col.id));
      grid.appendChild(btn);
    }

    const opSlider = $('grunge-color-opacity');
    const opOut = $('grunge-color-opacity-out');
    if (opSlider) {
      opSlider.addEventListener('input', () => {
        const pct = Number(opSlider.value);
        if (opOut) opOut.textContent = pct + ' %';
        C.commit({ scene: { colorOpacity: pct / 100 } });
      });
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

  function refreshCameras() {
    const select = $('camera-select');
    if (!select) return;
    const currentId = C.state.camera.deviceId || '';
    const currentLabel = C.state.camera.deviceLabel || '';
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
        let index = 0;
        for (const device of devices) {
          if (device.kind !== 'videoinput') continue;
          index += 1;
          const option = document.createElement('option');
          option.value = device.deviceId;
          option.dataset.label = device.label || '';
          option.textContent = (device.label || 'CAMÉRA ' + index).toUpperCase();
          select.appendChild(option);
        }
        finish();
      })
      .catch(finish);
  }

  /**
   * Autorise la caméra sans conflit de verrouillage Windows :
   * 1. Probe `getUserMedia({ video: true })` pour débloquer les labels `enumerateDevices()`;
   * 2. Enregistre `deviceLabel` + `deviceId`;
   * 3. Libère immédiatement la piste probe;
   * 4. Attend 150 ms puis incrémente `retryToken` pour lancer le vrai flux dans l'aperçu & la live.
   */
  function allowCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const nextToken = ((C.state.camera && C.state.camera.retryToken) || 0) + 1;
      C.commit({ camera: { retryToken: nextToken } });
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
        // Libérer la piste probe AVANT de déclencher le vrai flux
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
          const nextToken = ((C.state.camera && C.state.camera.retryToken) || 0) + 1;
          const patch = { retryToken: nextToken };
          if (activeLabel && !C.state.camera.deviceLabel) patch.deviceLabel = activeLabel;
          if (activeId && !C.state.camera.deviceId) patch.deviceId = activeId;
          C.commit({ camera: patch });
        }, 150);
      });
  }

  // --- Onglet 3 : ASSETS (SYMBOLES vs CYBER & GRAFF) -----------------------

  function assignAsset(kind, id) {
    const selected = C.selectedLayer();
    let target = selected && selected.kind === kind ? selected : null;
    if (!target) target = C.state.layers.find((layer) => layer.kind === kind) || null;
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
      empty.textContent = 'AUCUN ASSET — EXÉCUTER TOOLS/FETCH-ASSETS.PS1';
      container.appendChild(empty);
      return;
    }
    for (const entry of entries) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.asset = entry.id;
      chip.title = entry.name.toUpperCase();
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
      const base = entry.name.replace(/\.(png|jpg|jpeg|webp|otf)$/i, '').replace(/^GTHM_/, '').replace(/_/g, ' ');
      caption.textContent =
        entry.type === 'graff' && /^\d+$/.test(base)
          ? 'G' + base.padStart(2, '0')
          : /^\d+$/.test(base)
            ? base.padStart(2, '0')
            : base;
      chip.appendChild(caption);
      chip.addEventListener('click', () => assignAsset(kind, entry.id));
      container.appendChild(chip);
    }
  }

  function buildAllAssetGrids() {
    buildAssetGrid('symbole', $('symbol-grid'), 'symbole');
    buildAssetGrid('cyber-graff', $('cg-grid'), 'cyber-graff');
    buildOverlayGrid();
  }

  function buildOverlayGrid() {
    const container = $('overlay-grid');
    if (!container) return;
    container.textContent = '';
    const entries = C.assets.list('overlay');
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'AUCUN OVERLAY — AJOUTER DES IMAGES DANS ASSETS/OVERLAY/ PUIS LANCER TOOLS/FETCH-ASSETS.PS1';
      container.appendChild(empty);
      return;
    }
    entries.forEach((entry, idx) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip overlay-chip';
      chip.dataset.overlayAsset = entry.id;
      chip.title = entry.name.toUpperCase();
      const thumb = document.createElement('img');
      thumb.src = encodeURI(entry.file);
      thumb.alt = entry.name;
      chip.appendChild(thumb);
      const caption = document.createElement('span');
      caption.className = 'chip-label';
      caption.textContent = 'OV ' + String(idx + 1).padStart(2, '0');
      chip.appendChild(caption);
      chip.addEventListener('click', () => C.toggleOverlayTexture(entry.id));
      container.appendChild(chip);
    });

    const animRow = $('overlay-anim-row');
    if (animRow) {
      animRow.textContent = '';
      const Icons = C.Icons;
      for (const aid of GVJ.OVERLAY_ANIMS) {
        const btn = Icons.makeIconBtn(Icons.ANIM_SVGS[aid] || '', GVJ.ANIM_LABELS[aid], GVJ.ANIM_LABELS[aid], true);
        btn.dataset.ovAnim = aid;
        btn.addEventListener('click', () => C.setOverlayAnim(aid));
        animRow.appendChild(btn);
      }
    }
  }

  function refreshChips() {
    const active = new Set(C.state.layers.filter((layer) => layer.asset).map((layer) => layer.asset));
    for (const id of ['symbol-grid', 'cg-grid']) {
      const container = $(id);
      if (!container) continue;
      for (const chip of container.querySelectorAll('.chip')) {
        chip.classList.toggle('active', active.has(chip.getAttribute('data-asset')));
      }
    }
  }

  function buildAssetControls() {
    const Icons = C.Icons;

    // Contrôles SYMBOLES
    const symCol = $('sym-color-row');
    if (symCol) {
      symCol.textContent = '';
      for (const col of GVJ.COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.symColor = col;
        btn.textContent = GVJ.COLOR_LABELS[col];
        btn.addEventListener('click', () => C.patchAssetTarget({ color: col }, 'symbole'));
        symCol.appendChild(btn);
      }
    }

    const symLay = $('sym-layout-row');
    if (symLay) {
      symLay.textContent = '';
      for (const lid of GVJ.LAYOUTS) {
        const btn = Icons.makeIconBtn(Icons.LAYOUT_SVGS[lid], GVJ.LAYOUT_LABELS[lid], 'GRILLE ' + GVJ.LAYOUT_LABELS[lid], false);
        btn.dataset.symLayout = lid;
        btn.addEventListener('click', () => C.patchAssetTarget({ layout: lid }, 'symbole'));
        symLay.appendChild(btn);
      }
    }

    const symAnim = $('sym-anim-row');
    if (symAnim) {
      symAnim.textContent = '';
      for (const aid of GVJ.SYMBOLE_ANIMS) {
        const btn = Icons.makeIconBtn(Icons.ANIM_SVGS[aid] || '', GVJ.ANIM_LABELS[aid], GVJ.ANIM_LABELS[aid], true);
        btn.dataset.symAnim = aid;
        btn.addEventListener('click', () => C.patchAssetTarget({ anim: aid }, 'symbole'));
        symAnim.appendChild(btn);
      }
    }

    // Contrôles CYBER & GRAFF (jamais de disposition en grille)
    const cgPlane = $('cg-plane-row');
    if (cgPlane) {
      cgPlane.textContent = '';
      for (const pl of GVJ.PLANES) {
        const btn = Icons.makeIconBtn(Icons.PLANE_SVGS[pl], GVJ.PLANE_LABELS[pl], GVJ.PLANE_LABELS[pl], true);
        btn.dataset.cgPlane = pl;
        btn.addEventListener('click', () => C.patchAssetTarget({ plane: pl }, 'cyber-graff'));
        cgPlane.appendChild(btn);
      }
    }

    const cgCol = $('cg-color-row');
    if (cgCol) {
      cgCol.textContent = '';
      for (const col of GVJ.COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.cgColor = col;
        btn.textContent = GVJ.COLOR_LABELS[col];
        btn.addEventListener('click', () => C.patchAssetTarget({ color: col }, 'cyber-graff'));
        cgCol.appendChild(btn);
      }
    }

    const cgBlend = $('cg-blend-row');
    if (cgBlend) {
      cgBlend.textContent = '';
      for (const b of GVJ.BLENDS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.cgBlend = b.id;
        btn.textContent = b.label;
        btn.style.fontSize = '9px';
        btn.addEventListener('click', () => C.patchAssetTarget({ blend: b.id }, 'cyber-graff'));
        cgBlend.appendChild(btn);
      }
    }

    const cgAnim = $('cg-anim-row');
    if (cgAnim) {
      cgAnim.textContent = '';
      for (const aid of GVJ.CG_ANIMS) {
        const btn = Icons.makeIconBtn(Icons.ANIM_SVGS[aid] || '', GVJ.ANIM_LABELS[aid], GVJ.ANIM_LABELS[aid], true);
        btn.dataset.cgAnim = aid;
        btn.addEventListener('click', () => C.patchAssetTarget({ anim: aid }, 'cyber-graff'));
        cgAnim.appendChild(btn);
      }
    }
  }

  // --- Onglet 4 : TEXTE ULTRA ÉPURÉ (PLEIN · 1.8 FIXE) ---------------------

  function activeTextLayer() {
    const selected = C.selectedLayer();
    if (selected && selected.kind === 'texte') return selected;
    return (
      C.state.layers.find((layer) => layer.kind === 'texte' && !layer.dj) ||
      C.state.layers.find((layer) => layer.kind === 'texte') ||
      null
    );
  }

  function applyText() {
    const input = $('text-input');
    const content = input ? input.value : '';
    const target = activeTextLayer();
    if (!target) {
      C.addLayer('texte', { content: content, style: 'plein' });
      return;
    }
    C.updateLayers((layers) => {
      for (const layer of layers) {
        if (layer.id === target.id) {
          layer.content = content;
          layer.style = 'plein';
          layer.visible = true;
        }
      }
    });
    C.selectedLayerId = target.id;
    C.panelLayerId = '';
    C.render(true);
  }

  function patchTextTarget(patch) {
    let target = activeTextLayer();
    if (!target) {
      C.addLayer('texte', Object.assign({ content: ($('text-input') && $('text-input').value) || '', style: 'plein' }, patch));
      return;
    }
    C.updateLayers((layers) => {
      for (const layer of layers) {
        if (layer.id === target.id) Object.assign(layer, patch);
      }
    });
    C.selectedLayerId = target.id;
    C.panelLayerId = '';
    C.render(true);
  }

  function buildTextControls() {
    const Icons = C.Icons;
    const row = $('text-color-row');
    if (row) {
      row.textContent = '';
      for (const col of GVJ.COLORS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.textColor = col;
        btn.textContent = GVJ.COLOR_LABELS[col];
        btn.addEventListener('click', () => patchTextTarget({ color: col }));
        row.appendChild(btn);
      }
    }

    const layRow = $('text-layout-row');
    if (layRow) {
      layRow.textContent = '';
      for (const lid of GVJ.LAYOUTS) {
        const btn = Icons.makeIconBtn(Icons.LAYOUT_SVGS[lid], GVJ.LAYOUT_LABELS[lid], 'GRILLE ' + GVJ.LAYOUT_LABELS[lid], false);
        btn.dataset.textLayout = lid;
        btn.addEventListener('click', () => patchTextTarget({ layout: lid }));
        layRow.appendChild(btn);
      }
    }

    const animRow = $('text-anim-row');
    if (animRow) {
      animRow.textContent = '';
      for (const aid of GVJ.SYMBOLE_ANIMS) {
        const btn = Icons.makeIconBtn(Icons.ANIM_SVGS[aid] || '', GVJ.ANIM_LABELS[aid], GVJ.ANIM_LABELS[aid], true);
        btn.dataset.textAnim = aid;
        btn.addEventListener('click', () => patchTextTarget({ anim: aid }));
        animRow.appendChild(btn);
      }
    }
  }

  // --- Onglet 5 : FILTRES --------------------------------------------------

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
      if (id === 'overlay-tex') continue;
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
      empty.textContent = 'AUCUN FILTRE ACTIF.';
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
      edit.textContent = 'RÉGLAGES';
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

  // --- Onglet 6 : SETS -----------------------------------------------------

  function refreshSets() {
    const sets = GVJ.loadSets();
    const container = $('set-list');
    if (!container) return sets;
    container.textContent = '';
    if (!sets.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'AUCUN SET SAUVEGARDÉ.';
      container.appendChild(empty);
      return sets;
    }
    sets.forEach((set, index) => {
      const row = document.createElement('div');
      row.className = 'set-row';
      if (index < 9) {
        const key = document.createElement('span');
        key.className = 'set-key';
        key.textContent = 'MAJ+' + (index + 1);
        row.appendChild(key);
      }
      const name = document.createElement('span');
      name.className = 'set-name';
      name.textContent = set.name;
      const load = document.createElement('button');
      load.type = 'button';
      load.textContent = 'CHARGER';
      load.classList.toggle('active', C.state.set === set.name);
      load.addEventListener('click', () => C.loadSet(index));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'danger';
      del.textContent = 'SUPPR';
      del.addEventListener('click', () => C.deleteSet(index));
      row.appendChild(name);
      row.appendChild(load);
      row.appendChild(del);
      container.appendChild(row);
    });
    return sets;
  }

  // --- Rack 9 FX Pads (Numpad 1–9 + coin [A]) ------------------------------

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
          } catch (err) {}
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
      autoBtn.title = 'AUTORISER ' + pad.label + ' EN AUTOPILOT FX';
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
  }

  function syncPanelsUI() {
    for (const card of C.sceneCards) {
      card.node.classList.toggle('active', card.id === C.state.scene.id);
    }
    for (const btn of document.querySelectorAll('#grunge-palette button[data-grunge-color]')) {
      btn.classList.toggle('active', btn.getAttribute('data-grunge-color') === C.state.scene.color);
    }
    const opPct = Math.round((typeof C.state.scene.colorOpacity === 'number' ? C.state.scene.colorOpacity : 0.85) * 100);
    const opEl = $('grunge-color-opacity');
    const opOut = $('grunge-color-opacity-out');
    if (opEl && document.activeElement !== opEl) opEl.value = String(opPct);
    if (opOut) opOut.textContent = opPct + ' %';

    for (const btn of document.querySelectorAll('#transition-row button')) {
      btn.classList.toggle('active', Number(btn.getAttribute('data-transition')) === C.state.scene.transitionMs);
    }

    // Cible SYMBOLES
    const symTarget = C.targetAssetLayer(false, 'symbole');
    const symLbl = $('sym-target-label');
    if (symLbl) {
      symLbl.textContent = symTarget
        ? 'CIBLE SYMBOLE : ' + C.layerLabel(symTarget)
        : 'CIBLE SYMBOLE : AUCUN CALQUE (CLIQUER UN SYMBOLE)';
    }
    for (const btn of document.querySelectorAll('#sym-color-row button')) {
      btn.classList.toggle('active', Boolean(symTarget) && (symTarget.color || 'auto') === btn.getAttribute('data-sym-color'));
    }
    for (const btn of document.querySelectorAll('#sym-layout-row button')) {
      btn.classList.toggle('active', Boolean(symTarget) && symTarget.layout === btn.getAttribute('data-sym-layout'));
    }
    for (const btn of document.querySelectorAll('#sym-anim-row button')) {
      btn.classList.toggle('active', Boolean(symTarget) && symTarget.anim === btn.getAttribute('data-sym-anim'));
    }

    // Cible CYBER & GRAFF
    const cgTarget = C.targetAssetLayer(false, 'cyber-graff');
    const cgLbl = $('cg-target-label');
    if (cgLbl) {
      cgLbl.textContent = cgTarget
        ? 'CIBLE CYBER & GRAFF : ' + C.layerLabel(cgTarget) + ' (' + (cgTarget.plane === 'front' ? 'DEVANT' : 'DERRIÈRE') + ')'
        : 'CIBLE CYBER & GRAFF : AUCUN CALQUE (CLIQUER UN VISUEL)';
    }
    for (const btn of document.querySelectorAll('#cg-plane-row button')) {
      btn.classList.toggle('active', Boolean(cgTarget) && (cgTarget.plane || 'back') === btn.getAttribute('data-cg-plane'));
    }
    for (const btn of document.querySelectorAll('#cg-color-row button')) {
      btn.classList.toggle('active', Boolean(cgTarget) && (cgTarget.color || 'auto') === btn.getAttribute('data-cg-color'));
    }
    for (const btn of document.querySelectorAll('#cg-blend-row button')) {
      btn.classList.toggle('active', Boolean(cgTarget) && cgTarget.blend === btn.getAttribute('data-cg-blend'));
    }
    for (const btn of document.querySelectorAll('#cg-anim-row button')) {
      btn.classList.toggle('active', Boolean(cgTarget) && cgTarget.anim === btn.getAttribute('data-cg-anim'));
    }

    // Texte couleur, disposition & animation
    const txtLayer = activeTextLayer();
    for (const btn of document.querySelectorAll('#text-color-row button')) {
      btn.classList.toggle('active', Boolean(txtLayer) && (txtLayer.color || 'auto') === btn.getAttribute('data-text-color'));
    }
    for (const btn of document.querySelectorAll('#text-layout-row button')) {
      btn.classList.toggle('active', Boolean(txtLayer) && (txtLayer.layout || 'un') === btn.getAttribute('data-text-layout'));
    }
    for (const btn of document.querySelectorAll('#text-anim-row button')) {
      btn.classList.toggle('active', Boolean(txtLayer) && (txtLayer.anim || 'fixe') === btn.getAttribute('data-text-anim'));
    }

    // Overlays grunge (assets/overlay/)
    const ovLayer = C.activeOverlayLayer();
    for (const chip of document.querySelectorAll('#overlay-grid .chip')) {
      chip.classList.toggle('active', Boolean(ovLayer) && ovLayer.asset === chip.getAttribute('data-overlay-asset'));
    }
    for (const btn of document.querySelectorAll('#overlay-anim-row button')) {
      btn.classList.toggle('active', Boolean(ovLayer) && ovLayer.anim === btn.getAttribute('data-ov-anim'));
    }

    // Filtres
    for (const btn of document.querySelectorAll('#filter-grid button')) {
      const id = btn.getAttribute('data-filter');
      btn.classList.toggle('active', C.state.layers.some((layer) => layer.kind === 'filtre' && layer.filter === id));
    }
    for (const btn of document.querySelectorAll('#filter-presets button')) {
      const name = btn.getAttribute('data-preset');
      const preset = C.FILTER_PRESETS.find((p) => p.name === name);
      btn.classList.toggle(
        'active',
        Boolean(preset) &&
          C.state.layers.some((l) => l.kind === 'filtre' && l.filter === preset.filter && l.asset === preset.asset),
      );
    }

    refreshChips();
    renderFilterList();
    syncAutopilotUI();
    syncFxRack();
  }

  // --- Mini-aperçu fidèle à la live (~20 fps, basé sur GVJ.Render) ---------

  const preview = (function () {
    let enabled = true;
    try {
      const saved = window.localStorage.getItem(GVJ.PREVIEW_KEY);
      if (saved === '0') enabled = false;
    } catch (error) {}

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
      } catch (error) {}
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

      const wanted = C.state.scene.id;
      if (wanted !== sceneId || !scene) {
        if (scene && typeof scene.destroy === 'function') scene.destroy();
        scene = GVJ.Scenes.create(wanted, ctx, canvas, C.assets, 2);
        scene.resize(w, h);
        sceneId = wanted;
      }

      // Ne JAMAIS poser GVJ.STATIC_THUMB ici : la caméra doit tourner en direct dans la prévisualisation !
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

      renderer.drawContentLayers(ctx, canvas, C.state, w, h, nowMs, audioFrame, energyFactor);
      renderer.drawFilterLayers(ctx, canvas, C.state, w, h, nowMs, audioFrame, energyFactor);
      ctx.restore();

      renderer.drawFxPads(ctx, canvas, C.state, w, h, nowMs, audioFrame);
    }

    return { syncButton: syncButton, toggle: toggle, tick: tick, clearCaches: clearCaches, isEnabled: () => enabled };
  })();

  C.showTab = showTab;
  C.buildAutopilotStudio = buildAutopilotStudio;
  C.syncVibeUI = syncVibeUI;
  C.buildScenes = buildScenes;
  C.renderThumb = renderThumb;
  C.buildGrungePalette = buildGrungePalette;
  C.buildTransitionRow = buildTransitionRow;
  C.refreshCameras = refreshCameras;
  C.allowCamera = allowCamera;
  C.buildAllAssetGrids = buildAllAssetGrids;
  C.buildOverlayGrid = buildOverlayGrid;
  C.buildAssetControls = buildAssetControls;
  C.buildTextControls = buildTextControls;
  C.applyText = applyText;
  C.activeTextLayer = activeTextLayer;
  C.buildFilterPresets = buildFilterPresets;
  C.buildFilterGrid = buildFilterGrid;
  C.refreshSets = refreshSets;
  C.buildFxRack = buildFxRack;
  C.syncPanelsUI = syncPanelsUI;
  C.preview = preview;
})(window.GVJ = window.GVJ || {});
