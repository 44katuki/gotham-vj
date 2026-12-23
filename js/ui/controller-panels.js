/**
 * GOTHAM VJ — V2.0 center column (Autopilot & Presets + 6 Layer Views)
 * and always-on 16:9 live preview (Windows dual-cam safe).
 * Minimalist pro VJ English, 100% uppercase, zero <select> in controls.
 */
(function (GVJ) {
  'use strict';

  const C = GVJ.Ctrl;
  const $ = C.$;

  let renderedViewKey = '__INIT__';
  let autopilotBuilt = false;
  let flashedPresetId = null;
  let flashedPresetTimer = 0;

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
    const left = document.createElement('div');
    left.className = 'row tight';
    const title = document.createElement('h2');
    title.textContent = GVJ.LAYER_LABELS[layerId];
    left.appendChild(title);

    const manBadge = document.createElement('span');
    manBadge.className = 'manual-badge';
    manBadge.id = 'col2-manual-badge';
    manBadge.textContent = 'MANUAL';
    manBadge.classList.toggle('hidden', C.state.autopilotEnabled !== false);
    left.appendChild(manBadge);
    head.appendChild(left);

    return head;
  }

  function makeAutoBox(title) {
    const box = document.createElement('div');
    box.className = 'auto-box';
    const h = document.createElement('div');
    h.className = 'auto-box-title';
    h.textContent = title || 'AUTO';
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

  // --- Minimalist Photoshop-style HSV Color Picker Popover -----------------

  let activeColorPopover = null;

  function hsvToHex(h, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 60) {
      r = c;
      g = x;
    } else if (h < 120) {
      r = x;
      g = c;
    } else if (h < 180) {
      g = c;
      b = x;
    } else if (h < 240) {
      g = x;
      b = c;
    } else if (h < 300) {
      r = x;
      b = c;
    } else {
      r = c;
      b = x;
    }
    const toHex = (n) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
    return ('#' + toHex(r) + toHex(g) + toHex(b)).toUpperCase();
  }

  function hexToHsv(hex) {
    const norm = GVJ.normalizeHex(hex) || '#FF1AAC';
    const r = parseInt(norm.slice(1, 3), 16) / 255;
    const g = parseInt(norm.slice(3, 5), 16) / 255;
    const b = parseInt(norm.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    const s = max === 0 ? 0 : d / max;
    return { h: h, s: s, v: max };
  }

  function closeColorPicker() {
    if (!activeColorPopover) return;
    if (activeColorPopover.cleanup) activeColorPopover.cleanup();
    if (activeColorPopover.el && activeColorPopover.el.parentNode) {
      activeColorPopover.el.parentNode.removeChild(activeColorPopover.el);
    }
    activeColorPopover = null;
  }

  function openColorPicker(anchorBtn, onSelectHex) {
    if (activeColorPopover && activeColorPopover.anchor === anchorBtn) {
      closeColorPicker();
      return;
    }
    closeColorPicker();

    const state = { h: 322, s: 0.9, v: 1.0 };

    const pop = document.createElement('div');
    pop.className = 'cp-popover';
    pop.id = 'custom-color-popover';

    // 1. 2D Saturation / Value square
    const svWrap = document.createElement('div');
    svWrap.className = 'cp-sv-wrap';
    const svCanvas = document.createElement('canvas');
    svCanvas.className = 'cp-sv-canvas';
    svCanvas.width = 204;
    svCanvas.height = 128;
    const svCursor = document.createElement('span');
    svCursor.className = 'cp-sv-cursor';
    svWrap.appendChild(svCanvas);
    svWrap.appendChild(svCursor);
    pop.appendChild(svWrap);

    // 2. Horizontal Hue bar (0..360)
    const hueWrap = document.createElement('div');
    hueWrap.className = 'cp-hue-wrap';
    const hueCanvas = document.createElement('canvas');
    hueCanvas.className = 'cp-hue-canvas';
    hueCanvas.width = 204;
    hueCanvas.height = 16;
    const hueCursor = document.createElement('span');
    hueCursor.className = 'cp-hue-cursor';
    hueWrap.appendChild(hueCanvas);
    hueWrap.appendChild(hueCursor);
    pop.appendChild(hueWrap);

    // 3. Compact validation row: preview swatch + #HEX input + ADD + X
    const foot = document.createElement('div');
    foot.className = 'cp-foot';
    const previewBox = document.createElement('span');
    previewBox.className = 'cp-preview';
    const hexInput = document.createElement('input');
    hexInput.type = 'text';
    hexInput.className = 'cp-hex';
    hexInput.id = 'cp-hex-input';
    hexInput.maxLength = 7;
    hexInput.autocomplete = 'off';
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.id = 'cp-add-confirm';
    addBtn.className = 'btn-pink';
    addBtn.textContent = 'ADD';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'cp-close';
    closeBtn.title = 'CLOSE';
    closeBtn.textContent = '×';
    foot.appendChild(previewBox);
    foot.appendChild(hexInput);
    foot.appendChild(addBtn);
    foot.appendChild(closeBtn);
    pop.appendChild(foot);

    // Render Hue spectrum once
    const hCtx = hueCanvas.getContext('2d');
    const hGrad = hCtx.createLinearGradient(0, 0, hueCanvas.width, 0);
    hGrad.addColorStop(0, '#FF0000');
    hGrad.addColorStop(1 / 6, '#FFFF00');
    hGrad.addColorStop(2 / 6, '#00FF00');
    hGrad.addColorStop(3 / 6, '#00FFFF');
    hGrad.addColorStop(4 / 6, '#0000FF');
    hGrad.addColorStop(5 / 6, '#FF00FF');
    hGrad.addColorStop(1, '#FF0000');
    hCtx.fillStyle = hGrad;
    hCtx.fillRect(0, 0, hueCanvas.width, hueCanvas.height);

    const svCtx = svCanvas.getContext('2d');

    function drawSv() {
      const w = svCanvas.width;
      const h = svCanvas.height;
      svCtx.fillStyle = hsvToHex(state.h, 1, 1);
      svCtx.fillRect(0, 0, w, h);
      const whiteGrad = svCtx.createLinearGradient(0, 0, w, 0);
      whiteGrad.addColorStop(0, '#FFFFFF');
      whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
      svCtx.fillStyle = whiteGrad;
      svCtx.fillRect(0, 0, w, h);
      const blackGrad = svCtx.createLinearGradient(0, 0, 0, h);
      blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
      blackGrad.addColorStop(1, '#000000');
      svCtx.fillStyle = blackGrad;
      svCtx.fillRect(0, 0, w, h);
    }

    function syncPickerUI(updateInput) {
      drawSv();
      const hex = hsvToHex(state.h, state.s, state.v);
      svCursor.style.left = Math.round(state.s * svCanvas.width) + 'px';
      svCursor.style.top = Math.round((1 - state.v) * svCanvas.height) + 'px';
      hueCursor.style.left = Math.round((state.h / 360) * hueCanvas.width) + 'px';
      previewBox.style.background = hex;
      if (updateInput !== false) hexInput.value = hex;
    }

    function updateSvFromEvent(ev) {
      const rect = svWrap.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, ev.clientY - rect.top));
      state.s = rect.width ? x / rect.width : 0;
      state.v = rect.height ? 1 - y / rect.height : 1;
      syncPickerUI(true);
    }

    function updateHueFromEvent(ev) {
      const rect = hueWrap.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
      state.h = rect.width ? (x / rect.width) * 359.99 : 0;
      syncPickerUI(true);
    }

    let dragMode = null;
    svWrap.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      dragMode = 'sv';
      if (svWrap.setPointerCapture) {
        try {
          svWrap.setPointerCapture(ev.pointerId);
        } catch (e) {}
      }
      updateSvFromEvent(ev);
    });
    svWrap.addEventListener('pointermove', (ev) => {
      if (dragMode === 'sv') updateSvFromEvent(ev);
    });
    svWrap.addEventListener('pointerup', () => {
      dragMode = null;
    });

    hueWrap.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      dragMode = 'hue';
      if (hueWrap.setPointerCapture) {
        try {
          hueWrap.setPointerCapture(ev.pointerId);
        } catch (e) {}
      }
      updateHueFromEvent(ev);
    });
    hueWrap.addEventListener('pointermove', (ev) => {
      if (dragMode === 'hue') updateHueFromEvent(ev);
    });
    hueWrap.addEventListener('pointerup', () => {
      dragMode = null;
    });

    hexInput.addEventListener('input', () => {
      const norm = GVJ.normalizeHex(hexInput.value);
      if (norm) {
        const hsv = hexToHsv(norm);
        state.h = hsv.h;
        state.s = hsv.s;
        state.v = hsv.v;
        syncPickerUI(false);
      }
    });

    const commitColor = () => {
      const norm = GVJ.normalizeHex(hexInput.value) || hsvToHex(state.h, state.s, state.v);
      if (typeof onSelectHex === 'function') onSelectHex(norm);
      closeColorPicker();
    };

    addBtn.addEventListener('click', commitColor);
    closeBtn.addEventListener('click', closeColorPicker);
    hexInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commitColor();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        closeColorPicker();
      }
    });

    document.body.appendChild(pop);
    syncPickerUI(true);

    // Position near anchor button, clamped inside viewport
    const rect = anchorBtn.getBoundingClientRect();
    const popW = pop.offsetWidth || 222;
    const popH = pop.offsetHeight || 198;
    let left = rect.left;
    let top = rect.bottom + 6;
    if (left + popW > window.innerWidth - 8) left = Math.max(8, window.innerWidth - popW - 8);
    if (top + popH > window.innerHeight - 8) top = Math.max(8, rect.top - popH - 6);
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';

    const onDocDown = (ev) => {
      if (!pop.contains(ev.target) && ev.target !== anchorBtn && !anchorBtn.contains(ev.target)) {
        closeColorPicker();
      }
    };
    const onDocKey = (ev) => {
      if (ev.key === 'Escape') closeColorPicker();
    };
    window.setTimeout(() => {
      document.addEventListener('pointerdown', onDocDown, true);
      document.addEventListener('keydown', onDocKey, true);
    }, 0);

    activeColorPopover = {
      el: pop,
      anchor: anchorBtn,
      cleanup: () => {
        document.removeEventListener('pointerdown', onDocDown, true);
        document.removeEventListener('keydown', onDocKey, true);
      },
    };
  }

  /** Color pool row with base colors + deletable custom colors + `+` HSV picker button. */
  function makeColorPoolRow(id, layerId, activeColor) {
    const row = document.createElement('div');
    row.className = 'color-pool-grid';
    row.id = id;

    for (const cid of GVJ.COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.choice = cid;
      btn.textContent = GVJ.COLOR_LABELS[cid];
      btn.classList.toggle('active', cid === activeColor);
      btn.addEventListener('click', () =>
        C.handleAttrClick(layerId, 'color', 'colorPool', GVJ.allColorsOf(C.state), 'auto', cid),
      );
      row.appendChild(btn);
    }

    const custom = Array.isArray(C.state.customColors) ? C.state.customColors : [];
    for (const hex of custom) {
      const wrap = document.createElement('div');
      wrap.className = 'color-chip-wrap';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-custom-btn';
      btn.dataset.choice = hex;
      btn.title = hex;
      btn.classList.toggle('active', hex === activeColor);

      const sw = document.createElement('span');
      sw.className = 'color-swatch-box';
      sw.style.background = hex;
      const lbl = document.createElement('span');
      lbl.textContent = hex.slice(1);
      btn.appendChild(sw);
      btn.appendChild(lbl);
      btn.addEventListener('click', () =>
        C.handleAttrClick(layerId, 'color', 'colorPool', GVJ.allColorsOf(C.state), 'auto', hex),
      );

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'color-del-btn';
      del.textContent = '×';
      del.title = 'DELETE COLOR';
      del.setAttribute('aria-label', 'DELETE COLOR ' + hex);
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        C.removeCustomColor(hex);
      });

      wrap.appendChild(btn);
      wrap.appendChild(del);
      row.appendChild(wrap);
    }

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'color-add-btn';
    addBtn.dataset.addColor = layerId;
    addBtn.textContent = '+';
    addBtn.title = 'ADD COLOR';
    addBtn.addEventListener('click', () => openColorPicker(addBtn, (hex) => C.addCustomColor(hex, layerId)));
    row.appendChild(addBtn);

    return row;
  }

  function makeLayoutRow(id, activeLayout, onPick) {
    const row = document.createElement('div');
    row.className = 'row tight';
    row.id = id;
    for (const lid of GVJ.LAYOUTS) {
      const btn = C.Icons.makeIconBtn(C.Icons.LAYOUT_SVGS[lid], GVJ.LAYOUT_LABELS[lid], GVJ.LAYOUT_LABELS[lid], false);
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
      empty.textContent = 'NO ASSETS';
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
      chip.title = entry.name.toUpperCase();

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

      chip.addEventListener('click', () => C.handleAssetClick(layerId, assetType, entry.id));

      const nowBtn = document.createElement('button');
      nowBtn.type = 'button';
      nowBtn.className = 'chip-now';
      nowBtn.textContent = '▶';
      nowBtn.title = 'TRIGGER';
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

  // --- COLUMN 3 : PERMANENT AUTOPILOT & PRESETS ----------------------------

  function buildAutopilotView(container) {
    // SECTION 1 — PRESETS
    const sec1 = document.createElement('div');
    sec1.className = 'panel-card highlight-top';

    const saveRow = document.createElement('div');
    saveRow.className = 'row nowrap';
    saveRow.style.marginBottom = '6px';
    const nameIn = document.createElement('input');
    nameIn.type = 'text';
    nameIn.id = 'preset-name-input';
    nameIn.className = 'text-input';
    nameIn.maxLength = 40;
    nameIn.placeholder = 'PRESET NAME…';
    nameIn.autocomplete = 'off';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.id = 'preset-save-btn';
    saveBtn.className = 'btn-pink';
    saveBtn.style.flex = '0 0 auto';
    saveBtn.textContent = 'SAVE';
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
    presets.forEach((preset, idx) => {
      const card = document.createElement('div');
      card.className = 'preset-card';
      card.dataset.presetId = preset.id;
      card.classList.toggle('active', C.state.activePreset === preset.name);

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'preset-load';
      loadBtn.dataset.presetId = preset.id;
      const leftWrap = document.createElement('span');
      leftWrap.className = 'preset-name-wrap';
      if (idx < 9) {
        const num = document.createElement('em');
        num.className = 'preset-num';
        num.textContent = String(idx + 1);
        leftWrap.appendChild(num);
      }
      const pName = document.createElement('strong');
      pName.textContent = preset.name;
      leftWrap.appendChild(pName);
      const pMeta = document.createElement('span');
      const eVal = typeof preset.state.energy === 'number' ? preset.state.energy : 55;
      const mVal = typeof preset.state.autoEnergyMult === 'number' ? preset.state.autoEnergyMult : 1.0;
      pMeta.textContent = eVal + '% · ' + mVal.toFixed(2) + 'X';
      loadBtn.appendChild(leftWrap);
      loadBtn.appendChild(pMeta);
      loadBtn.addEventListener('click', () => C.loadPreset(preset.id));

      const updBtn = document.createElement('button');
      updBtn.type = 'button';
      updBtn.className = 'preset-upd';
      updBtn.dataset.presetId = preset.id;
      updBtn.title = 'UPDATE PRESET';
      updBtn.setAttribute('aria-label', 'UPDATE PRESET');
      updBtn.innerHTML = C.Icons.FLOPPY_SVG;
      if (flashedPresetId === preset.id) updBtn.classList.add('saved-flash');
      updBtn.addEventListener('click', () => {
        flashedPresetId = preset.id;
        if (flashedPresetTimer) window.clearTimeout(flashedPresetTimer);
        C.updatePreset(preset.id);
        C.render(true);
        flashedPresetTimer = window.setTimeout(() => {
          flashedPresetId = null;
          flashedPresetTimer = 0;
          const b = document.querySelector('.preset-upd[data-preset-id="' + preset.id + '"]');
          if (b) b.classList.remove('saved-flash');
        }, 420);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'preset-del';
      delBtn.title = 'DELETE';
      delBtn.setAttribute('aria-label', 'DELETE PRESET');
      delBtn.innerHTML = C.Icons.TRASH_SVG;
      delBtn.addEventListener('click', () => C.deletePreset(preset.id));

      card.appendChild(loadBtn);
      card.appendChild(updBtn);
      card.appendChild(delBtn);
      presetGrid.appendChild(card);
    });
    sec1.appendChild(presetGrid);
    container.appendChild(sec1);

    // SECTION 2 — AUTOPILOT MASTER CONTROLS
    const sec2 = document.createElement('div');
    sec2.className = 'panel-card';
    const skipRow = document.createElement('div');
    skipRow.className = 'row nowrap';
    skipRow.style.marginBottom = '6px';
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.id = 'gen-skip-btn';
    skipBtn.className = 'btn-wide-pink';
    skipBtn.title = 'SKIP NOW [SPACE]';
    skipBtn.innerHTML = '<span>SKIP NOW</span><span class="skip-kbd">SPACE</span>';
    skipBtn.addEventListener('click', () => C.skipNow());
    const idleBtn = makeToggle('gen-silent-clock', 'IDLE CLOCK', C.state.general.silentClock, () =>
      C.commit({ general: { silentClock: !C.state.general.silentClock } }),
    );
    idleBtn.style.flex = '0 0 auto';
    skipRow.appendChild(skipBtn);
    skipRow.appendChild(idleBtn);
    sec2.appendChild(skipRow);

    const slGrid = document.createElement('div');
    slGrid.className = 'two-col';
    slGrid.appendChild(
      makeSlider(
        'gen-amplitude',
        'MOTION',
        C.state.general.amplitude,
        0,
        150,
        5,
        (v) => v + '%',
        (v) => C.commit({ general: { amplitude: v } }),
      ),
    );
    slGrid.appendChild(
      makeSlider(
        'gen-drop-sens',
        'DROPS',
        C.state.general.dropSens,
        0,
        100,
        1,
        (v) => v + '%',
        (v) => C.commit({ general: { dropSens: v } }),
      ),
    );
    sec2.appendChild(slGrid);
    container.appendChild(sec2);
  }

  // --- VIEW 1 : FILTERS ----------------------------------------------------

  function buildFiltresView(container) {
    const fl = C.state.layers.filtres;
    container.appendChild(makeLayerHeader('filtres'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTO');
    const row1 = document.createElement('div');
    row1.className = 'auto-inline';
    row1.appendChild(
      makeToggle('fl-auto-on', 'FILTERS', fl.auto.on, () =>
        C.commit({ layers: { filtres: { auto: { on: !C.state.layers.filtres.auto.on } } } }),
      ),
    );
    row1.appendChild(
      makeBeatStrip('fl-auto-beats', GVJ.BEATS_4_64, fl.auto.everyBeats, (n) =>
        C.commit({ layers: { filtres: { auto: { everyBeats: n } } } }),
      ),
    );
    autoBox.appendChild(row1);

    const fxRow = document.createElement('div');
    fxRow.className = 'auto-inline';
    fxRow.style.marginTop = '5px';
    fxRow.style.paddingTop = '5px';
    fxRow.style.borderTop = '1px solid #2E2E2E';
    fxRow.appendChild(
      makeToggle('fx-auto-on', 'FX', fl.fx.on, () =>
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
    fxRow.appendChild(
      makeBeatStrip('fx-auto-density', GVJ.FX_DENSITIES, fl.fx.density, (d) =>
        C.commit({ layers: { filtres: { fx: { density: d } } } }),
      ),
    );
    for (const btn of fxRow.querySelectorAll('#fx-auto-density button')) {
      btn.textContent = btn.dataset.val + '%';
    }
    autoBox.appendChild(fxRow);
    body.appendChild(autoBox);

    // FX Pads
    const fxCard = document.createElement('div');
    fxCard.className = 'panel-card';
    fxCard.appendChild(makeSectionTitle('FX PADS'));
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
      const lbl = document.createElement('span');
      lbl.className = 'fx-pad-lbl';
      lbl.textContent = pad.label;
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
      autoBtn.title = 'AUTO';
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

    // Filter pool
    const poolCard = document.createElement('div');
    poolCard.className = 'panel-card';
    const bAll = makeToggle('fl-all', 'ALL', false, () => C.setFixedPoolAll('filtres', GVJ.FILTER_IDS, true));
    const bNone = makeToggle('fl-none', 'NONE', false, () => C.setFixedPoolAll('filtres', GVJ.FILTER_IDS, false));
    const bOff = makeToggle('fl-clear', 'CLEAR', !fl.active, () =>
      C.commit({ layers: { filtres: { active: null } } }),
    );
    poolCard.appendChild(makeSectionTitle('POOL', [bAll, bNone, bOff]));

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
      chk.addEventListener('click', () => C.handleFixedPoolClick('filtres', GVJ.FILTER_IDS, item.id));

      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'pool-now';
      play.textContent = '▶';
      play.title = 'TRIGGER';
      play.addEventListener('click', () => {
        const next = C.state.layers.filtres.active === item.id ? null : item.id;
        const flPatch = { active: next, enabled: true };
        if (next === 'mosaic') flPatch.mosaicTarget = C.pickRandomMosaicTarget();
        C.commit({ layers: { filtres: flPatch } });
      });

      wrap.appendChild(chk);
      wrap.appendChild(play);
      fgrid.appendChild(wrap);
    }
    poolCard.appendChild(fgrid);

    const filterBlendIds = GVJ.FILTER_BLENDS.map((b) => b.id);
    const optLabel1 = document.createElement('div');
    optLabel1.className = 'field-label';
    optLabel1.textContent = 'BLEND';
    poolCard.appendChild(optLabel1);
    poolCard.appendChild(
      makeChoiceRow(
        'fl-blend-row',
        GVJ.FILTER_BLENDS,
        fl.blend,
        (b) => C.handleAttrClick('filtres', 'blend', 'blendPool', filterBlendIds, 'source-over', b),
        'btn-grid-6',
      ),
    );

    const optLabel2 = document.createElement('div');
    optLabel2.className = 'field-label';
    optLabel2.textContent = 'BEAT';
    poolCard.appendChild(optLabel2);
    poolCard.appendChild(
      makeChoiceRow(
        'fl-beat-row',
        GVJ.FULL_BEATS.map((id) => ({ id: id, label: GVJ.BEAT_LABELS[id] })),
        fl.beat,
        (b) => C.handleAttrClick('filtres', 'beat', 'beatPool', GVJ.FULL_BEATS, 'none', b),
        'btn-grid-5',
      ),
    );

    body.appendChild(poolCard);
    container.appendChild(body);
  }

  // --- VIEW 2 : TEXTURES ---------------------------------------------------

  function buildTexturesView(container) {
    const tx = C.state.layers.textures;
    container.appendChild(makeLayerHeader('textures'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTO');
    const autoRow = document.createElement('div');
    autoRow.className = 'auto-inline';
    autoRow.appendChild(
      makeBeatStrip('tx-auto-beats', GVJ.BEATS_4_64, tx.auto.everyBeats, (n) =>
        C.commit({ layers: { textures: { auto: { everyBeats: n } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('tx-auto-on', 'SWITCH', tx.auto.on, () =>
        C.commit({ layers: { textures: { auto: { on: !C.state.layers.textures.auto.on } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('tx-auto-anim', 'ANIM', tx.auto.varyAnim, () =>
        C.commit({ layers: { textures: { auto: { varyAnim: !C.state.layers.textures.auto.varyAnim } } } }),
      ),
    );
    autoBox.appendChild(autoRow);
    body.appendChild(autoBox);

    const poolCard = document.createElement('div');
    poolCard.className = 'panel-card';
    const bAll = makeToggle('tx-all', 'ALL', false, () => C.setDynamicPoolAll('textures', 'overlay', true));
    const bNone = makeToggle('tx-none', 'NONE', false, () => C.setDynamicPoolAll('textures', 'overlay', false));
    const bReload = makeToggle('tx-reload', 'RELOAD', false, () => {
      if (typeof C.reloadAllAssets === 'function') C.reloadAllAssets();
    });
    poolCard.appendChild(makeSectionTitle('POOL', [bAll, bNone, bReload]));
    poolCard.appendChild(makeAssetPoolGrid('textures', 'overlay', true));
    body.appendChild(poolCard);

    const optCard = document.createElement('div');
    optCard.className = 'panel-card';
    optCard.appendChild(
      makeSlider(
        'tx-opacity',
        'OPACITY',
        Math.round(tx.opacity * 10) * 10,
        0,
        100,
        10,
        (v) => v + '%',
        (v) => C.commit({ layers: { textures: { opacity: Math.round(v / 10) / 10 } } }),
      ),
    );

    const texBlendIds = GVJ.TEXTURE_BLENDS.map((b) => b.id);
    const lbl1 = document.createElement('div');
    lbl1.className = 'field-label';
    lbl1.textContent = 'BLEND';
    optCard.appendChild(lbl1);
    optCard.appendChild(
      makeChoiceRow(
        'tx-blend-row',
        GVJ.TEXTURE_BLENDS,
        tx.blend,
        (b) => C.handleAttrClick('textures', 'blend', 'blendPool', texBlendIds, 'screen', b),
        'btn-grid-4',
      ),
    );

    const lbl2 = document.createElement('div');
    lbl2.className = 'field-label';
    lbl2.textContent = 'ANIM';
    optCard.appendChild(lbl2);
    optCard.appendChild(
      makeAnimRow('tx-anim-row', GVJ.TEXTURE_ANIMS, tx.anim, (a) =>
        C.handleAttrClick('textures', 'anim', 'animPool', GVJ.TEXTURE_ANIMS, 'fixe', a),
      ),
    );
    body.appendChild(optCard);
    container.appendChild(body);
  }

  // --- VIEW 3 : TEXT -------------------------------------------------------

  function buildTexteView(container) {
    const t = C.state.layers.texte;
    container.appendChild(makeLayerHeader('texte'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTO');
    const autoRow = document.createElement('div');
    autoRow.className = 'auto-inline';
    autoRow.appendChild(
      makeBeatStrip('txt-auto-beats', GVJ.BEATS_4_32, t.auto.everyBeats, (n) =>
        C.commit({ layers: { texte: { auto: { everyBeats: n } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('txt-auto-scale', 'SCALE', Boolean(t.auto.varyScale), () =>
        C.commit({ layers: { texte: { auto: { varyScale: !C.state.layers.texte.auto.varyScale } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('txt-auto-layout', 'GRID', t.auto.varyLayout, () =>
        C.commit({ layers: { texte: { auto: { varyLayout: !C.state.layers.texte.auto.varyLayout } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('txt-auto-anim', 'ANIM', t.auto.varyAnim, () =>
        C.commit({ layers: { texte: { auto: { varyAnim: !C.state.layers.texte.auto.varyAnim } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('txt-auto-color', 'COLOR', t.auto.varyColor, () =>
        C.commit({ layers: { texte: { auto: { varyColor: !C.state.layers.texte.auto.varyColor } } } }),
      ),
    );
    autoBox.appendChild(autoRow);
    body.appendChild(autoBox);

    const listCard = document.createElement('div');
    listCard.className = 'panel-card';
    listCard.appendChild(makeSectionTitle('LIST'));

    const inputRow = document.createElement('div');
    inputRow.className = 'row nowrap';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.id = 'texte-input';
    inp.className = 'text-input';
    inp.maxLength = 120;
    inp.value = t.content;
    inp.placeholder = 'TEXT…';
    inp.autocomplete = 'off';
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.id = 'texte-add-btn';
    addBtn.className = 'icon-square-btn';
    addBtn.title = 'ADD';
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
    for (const savedText of t.savedTexts) {
      const row = document.createElement('div');
      row.className = 'saved-text-row';
      const isCurrent = t.enabled && t.content.toUpperCase() === savedText.toUpperCase();
      row.classList.toggle('active', isCurrent);

      const selBtn = document.createElement('button');
      selBtn.type = 'button';
      selBtn.className = 'saved-text-pick';
      const strongEl = document.createElement('strong');
      strongEl.textContent = savedText;
      selBtn.appendChild(strongEl);
      selBtn.addEventListener('click', () => {
        C.selectSavedText(savedText);
        inp.value = savedText;
        C.render(true);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'preset-del';
      delBtn.title = 'DELETE';
      delBtn.innerHTML = C.Icons.TRASH_SVG;
      delBtn.addEventListener('click', () => {
        C.deleteSavedText(savedText);
        C.render(true);
      });

      row.appendChild(selBtn);
      row.appendChild(delBtn);
      savedWrap.appendChild(row);
    }
    listCard.appendChild(savedWrap);
    body.appendChild(listCard);

    const optCard = document.createElement('div');
    optCard.className = 'panel-card';
    const textBlendIds = GVJ.TEXT_BLENDS.map((b) => b.id);

    const wgRow = document.createElement('div');
    wgRow.className = 'two-col';

    const wCol = document.createElement('div');
    const lw = document.createElement('div');
    lw.className = 'field-label';
    lw.style.marginTop = '0';
    lw.textContent = 'WEIGHT';
    wCol.appendChild(lw);
    wCol.appendChild(
      makeChoiceRow(
        'txt-weight-row',
        GVJ.TEXT_WEIGHTS,
        t.weight,
        (w) => C.handleAttrClick('texte', 'weight', 'weightPool', GVJ.TEXT_WEIGHT_IDS, 'bold', w),
        'btn-grid-4',
      ),
    );

    const gCol = document.createElement('div');
    const l1 = document.createElement('div');
    l1.className = 'field-label';
    l1.style.marginTop = '0';
    l1.textContent = 'GRID';
    gCol.appendChild(l1);
    gCol.appendChild(
      makeLayoutRow('txt-layout-row', t.layout, (lid) =>
        C.handleAttrClick('texte', 'layout', 'layoutPool', GVJ.LAYOUTS, 'un', lid),
      ),
    );

    wgRow.appendChild(wCol);
    wgRow.appendChild(gCol);
    optCard.appendChild(wgRow);

    const srRow = document.createElement('div');
    srRow.className = 'two-col';
    srRow.style.marginTop = '4px';

    const scaleCol = document.createElement('div');
    const ls = document.createElement('div');
    ls.className = 'field-label';
    ls.style.marginTop = '0';
    ls.textContent = 'SCALE';
    scaleCol.appendChild(ls);
    const scaleStepVal = typeof t.scaleStep === 'number' ? t.scaleStep : 0;
    scaleCol.appendChild(
      makeChoiceRow(
        'txt-scale-row',
        GVJ.TEXT_SCALE_STEPS.map((st) => ({ id: String(st.step), label: st.label })),
        String(scaleStepVal),
        (cid) => C.handleTextScaleClick(Number(cid)),
        'btn-grid-3',
      ),
    );
    srRow.appendChild(scaleCol);

    const ratioSl = makeSlider(
      'txt-ratio-xy',
      'X/Y RATIO',
      typeof t.ratioXY === 'number' ? t.ratioXY : 1.0,
      0.4,
      2.2,
      0.05,
      (v) => Number(v).toFixed(2) + 'X',
      (v) => C.commit({ layers: { texte: { ratioXY: Math.round(v * 100) / 100 } } }),
    );
    ratioSl.title = 'DOUBLE-CLICK TO RESET 1.00X';
    ratioSl.addEventListener('dblclick', () => C.commit({ layers: { texte: { ratioXY: 1.0 } } }));
    srRow.appendChild(ratioSl);
    optCard.appendChild(srRow);

    const l2 = document.createElement('div');
    l2.className = 'field-label';
    l2.textContent = 'COLOR';
    optCard.appendChild(l2);
    optCard.appendChild(makeColorPoolRow('txt-color-row', 'texte', t.color));

    const bmRow = document.createElement('div');
    bmRow.className = 'two-col';
    const bCol = document.createElement('div');
    const l3 = document.createElement('div');
    l3.className = 'field-label';
    l3.textContent = 'BLEND';
    bCol.appendChild(l3);
    bCol.appendChild(
      makeChoiceRow(
        'txt-blend-row',
        GVJ.TEXT_BLENDS,
        t.blend,
        (b) => C.handleAttrClick('texte', 'blend', 'blendPool', textBlendIds, 'source-over', b),
        'btn-grid-2',
      ),
    );
    const mCol = document.createElement('div');
    const lm = document.createElement('div');
    lm.className = 'field-label';
    lm.textContent = 'MOSAIC';
    mCol.appendChild(lm);
    const mBtns = document.createElement('div');
    mBtns.className = 'btn-grid-2';
    mBtns.appendChild(
      makeToggle('txt-mosaic-btn', 'MOSAIC', Boolean(t.mosaic), () =>
        C.commit({ layers: { texte: { mosaic: !C.state.layers.texte.mosaic } } }),
      ),
    );
    mBtns.appendChild(
      makeToggle('txt-auto-mosaic', 'AUTO', Boolean(t.auto.varyMosaic), () =>
        C.commit({ layers: { texte: { auto: { varyMosaic: !C.state.layers.texte.auto.varyMosaic } } } }),
      ),
    );
    mCol.appendChild(mBtns);
    bmRow.appendChild(bCol);
    bmRow.appendChild(mCol);
    optCard.appendChild(bmRow);

    const l4 = document.createElement('div');
    l4.className = 'field-label';
    l4.textContent = 'ANIM';
    optCard.appendChild(l4);
    optCard.appendChild(
      makeAnimRow('txt-anim-row', GVJ.TEXT_ANIMS, t.anim, (a) =>
        C.handleAttrClick('texte', 'anim', 'animPool', GVJ.TEXT_ANIMS, 'fixe', a),
      ),
    );

    const l5 = document.createElement('div');
    l5.className = 'field-label';
    l5.textContent = 'BEAT';
    optCard.appendChild(l5);
    optCard.appendChild(
      makeChoiceRow(
        'txt-beat-row',
        GVJ.TEXT_BEATS.map((id) => ({ id: id, label: GVJ.BEAT_LABELS[id] })),
        t.beat,
        (b) => C.handleAttrClick('texte', 'beat', 'beatPool', GVJ.TEXT_BEATS, 'none', b),
        'btn-grid-4',
      ),
    );

    body.appendChild(optCard);
    container.appendChild(body);
  }

  // --- VIEW 4 : SYMBOLS ----------------------------------------------------

  function buildSymbolesView(container) {
    const s = C.state.layers.symboles;
    container.appendChild(makeLayerHeader('symboles'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTO');
    const autoRow = document.createElement('div');
    autoRow.className = 'auto-inline';
    autoRow.appendChild(
      makeBeatStrip('sym-auto-beats', GVJ.BEATS_2_32, s.auto.everyBeats, (n) =>
        C.commit({ layers: { symboles: { auto: { everyBeats: n } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('sym-auto-switch', 'SWITCH', s.auto.switchAsset, () =>
        C.commit({ layers: { symboles: { auto: { switchAsset: !C.state.layers.symboles.auto.switchAsset } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('sym-auto-layout', 'GRID', s.auto.varyLayout, () =>
        C.commit({ layers: { symboles: { auto: { varyLayout: !C.state.layers.symboles.auto.varyLayout } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('sym-auto-color', 'COLOR', s.auto.varyColor, () =>
        C.commit({ layers: { symboles: { auto: { varyColor: !C.state.layers.symboles.auto.varyColor } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('sym-auto-anim', 'ANIM', s.auto.varyAnim, () =>
        C.commit({ layers: { symboles: { auto: { varyAnim: !C.state.layers.symboles.auto.varyAnim } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('sym-auto-rot', 'SPIN', s.auto.animRotation, () =>
        C.commit({ layers: { symboles: { auto: { animRotation: !C.state.layers.symboles.auto.animRotation } } } }),
      ),
    );
    autoBox.appendChild(autoRow);
    body.appendChild(autoBox);

    const poolCard = document.createElement('div');
    poolCard.className = 'panel-card';
    const bAll = makeToggle('sym-all', 'ALL', false, () => C.setDynamicPoolAll('symboles', 'symbole', true));
    const bNone = makeToggle('sym-none', 'NONE', false, () => C.setDynamicPoolAll('symboles', 'symbole', false));
    poolCard.appendChild(makeSectionTitle('POOL', [bAll, bNone]));
    poolCard.appendChild(makeAssetPoolGrid('symboles', 'symbole', false));
    body.appendChild(poolCard);

    const optCard = document.createElement('div');
    optCard.className = 'panel-card';

    const symBlendIds = GVJ.SYMBOLE_BLENDS.map((b) => b.id);
    const l1 = document.createElement('div');
    l1.className = 'field-label';
    l1.style.marginTop = '0';
    l1.textContent = 'GRID';
    optCard.appendChild(l1);
    optCard.appendChild(
      makeLayoutRow('sym-layout-row', s.layout, (lid) =>
        C.handleAttrClick('symboles', 'layout', 'layoutPool', GVJ.LAYOUTS, 'un', lid),
      ),
    );

    const slRow = document.createElement('div');
    slRow.className = 'two-col';
    slRow.style.marginTop = '8px';
    slRow.appendChild(
      makeSlider(
        'sym-scale',
        'SCALE',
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
        'ROTATION',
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
    l2.textContent = 'COLOR';
    optCard.appendChild(l2);
    optCard.appendChild(makeColorPoolRow('sym-color-row', 'symboles', s.color));

    const l3 = document.createElement('div');
    l3.className = 'field-label';
    l3.textContent = 'BLEND';
    optCard.appendChild(l3);
    optCard.appendChild(
      makeChoiceRow(
        'sym-blend-row',
        GVJ.SYMBOLE_BLENDS,
        s.blend,
        (b) => C.handleAttrClick('symboles', 'blend', 'blendPool', symBlendIds, 'source-over', b),
        'btn-grid-4',
      ),
    );

    const l4 = document.createElement('div');
    l4.className = 'field-label';
    l4.textContent = 'ANIM';
    optCard.appendChild(l4);
    optCard.appendChild(
      makeAnimRow('sym-anim-row', GVJ.SYMBOLE_ANIMS, s.anim, (a) =>
        C.handleAttrClick('symboles', 'anim', 'animPool', GVJ.SYMBOLE_ANIMS, 'fixe', a),
      ),
    );

    const l5 = document.createElement('div');
    l5.className = 'field-label';
    l5.textContent = 'BEAT';
    optCard.appendChild(l5);
    optCard.appendChild(
      makeChoiceRow(
        'sym-beat-row',
        GVJ.FULL_BEATS.map((id) => ({ id: id, label: GVJ.BEAT_LABELS[id] })),
        s.beat,
        (b) => C.handleAttrClick('symboles', 'beat', 'beatPool', GVJ.FULL_BEATS, 'none', b),
        'btn-grid-5',
      ),
    );

    body.appendChild(optCard);
    container.appendChild(body);
  }

  // --- VIEW 5 : CYBER ------------------------------------------------------

  function buildCyberView(container) {
    const cy = C.state.layers.cyber;
    container.appendChild(makeLayerHeader('cyber'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTO');
    const autoRow = document.createElement('div');
    autoRow.className = 'auto-inline';
    autoRow.appendChild(
      makeBeatStrip('cy-auto-beats', GVJ.BEATS_4_64, cy.auto.everyBeats, (n) =>
        C.commit({ layers: { cyber: { auto: { everyBeats: n } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('cy-auto-switch', 'SWITCH', cy.auto.switchAsset, () =>
        C.commit({ layers: { cyber: { auto: { switchAsset: !C.state.layers.cyber.auto.switchAsset } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('cy-auto-color', 'COLOR', cy.auto.varyColor, () =>
        C.commit({ layers: { cyber: { auto: { varyColor: !C.state.layers.cyber.auto.varyColor } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('cy-auto-anim', 'ANIM', cy.auto.varyAnim, () =>
        C.commit({ layers: { cyber: { auto: { varyAnim: !C.state.layers.cyber.auto.varyAnim } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('cy-auto-blend', 'BLEND', cy.auto.varyBlend, () =>
        C.commit({ layers: { cyber: { auto: { varyBlend: !C.state.layers.cyber.auto.varyBlend } } } }),
      ),
    );
    autoBox.appendChild(autoRow);
    body.appendChild(autoBox);

    const poolCard = document.createElement('div');
    poolCard.className = 'panel-card';
    const bAll = makeToggle('cy-all', 'ALL', false, () => C.setDynamicPoolAll('cyber', 'cyber-graff', true));
    const bNone = makeToggle('cy-none', 'NONE', false, () => C.setDynamicPoolAll('cyber', 'cyber-graff', false));
    poolCard.appendChild(makeSectionTitle('POOL', [bAll, bNone]));
    poolCard.appendChild(makeAssetPoolGrid('cyber', 'cyber-graff', false));
    body.appendChild(poolCard);

    const optCard = document.createElement('div');
    optCard.className = 'panel-card';

    const slRow = document.createElement('div');
    slRow.className = 'two-col';
    slRow.appendChild(
      makeSlider(
        'cy-scale',
        'SCALE',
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
        'ROTATION',
        cy.rotation,
        -45,
        45,
        1,
        (v) => Math.round(v) + '°',
        (v) => C.commit({ layers: { cyber: { rotation: Math.round(v) } } }),
      ),
    );
    optCard.appendChild(slRow);

    const cyberBlendIds = GVJ.CYBER_BLENDS.map((b) => b.id);
    const l1 = document.createElement('div');
    l1.className = 'field-label';
    l1.textContent = 'COLOR';
    optCard.appendChild(l1);
    optCard.appendChild(makeColorPoolRow('cy-color-row', 'cyber', cy.color));

    const l2 = document.createElement('div');
    l2.className = 'field-label';
    l2.textContent = 'BLEND';
    optCard.appendChild(l2);
    optCard.appendChild(
      makeChoiceRow(
        'cy-blend-row',
        GVJ.CYBER_BLENDS,
        cy.blend,
        (b) => C.handleAttrClick('cyber', 'blend', 'blendPool', cyberBlendIds, 'source-over', b),
        'btn-grid-3',
      ),
    );

    const l3 = document.createElement('div');
    l3.className = 'field-label';
    l3.textContent = 'ANIM';
    optCard.appendChild(l3);
    optCard.appendChild(
      makeAnimRow('cy-anim-row', GVJ.CYBER_ANIMS, cy.anim, (a) =>
        C.handleAttrClick('cyber', 'anim', 'animPool', GVJ.CYBER_ANIMS, 'fixe', a),
      ),
    );

    const l4 = document.createElement('div');
    l4.className = 'field-label';
    l4.textContent = 'BEAT';
    optCard.appendChild(l4);
    optCard.appendChild(
      makeChoiceRow(
        'cy-beat-row',
        GVJ.FULL_BEATS.map((id) => ({ id: id, label: GVJ.BEAT_LABELS[id] })),
        cy.beat,
        (b) => C.handleAttrClick('cyber', 'beat', 'beatPool', GVJ.FULL_BEATS, 'none', b),
        'btn-grid-5',
      ),
    );

    body.appendChild(optCard);
    container.appendChild(body);
  }

  // --- VIEW 6 : BG ---------------------------------------------------------

  function buildFondView(container) {
    const fo = C.state.layers.fond;
    container.appendChild(makeLayerHeader('fond'));
    const body = document.createElement('div');
    body.className = 'center-scroll';

    const autoBox = makeAutoBox('AUTO');
    const autoRow = document.createElement('div');
    autoRow.className = 'auto-inline';
    autoRow.appendChild(
      makeBeatStrip('fo-auto-beats', GVJ.BEATS_4_64, fo.auto.everyBeats, (n) =>
        C.commit({ layers: { fond: { auto: { everyBeats: n } } } }),
      ),
    );
    autoRow.appendChild(
      makeToggle('fo-cut-drop', 'DROP CUT', fo.auto.cutOnDrop, () =>
        C.commit({ layers: { fond: { auto: { cutOnDrop: !C.state.layers.fond.auto.cutOnDrop } } } }),
      ),
    );
    autoBox.appendChild(autoRow);
    body.appendChild(autoBox);

    const poolCard = document.createElement('div');
    poolCard.className = 'panel-card';
    const bAll = makeToggle('fo-all', 'ALL', false, () => C.setFixedPoolAll('fond', GVJ.fondIdsOf(C.state), true));
    const bGrunge = makeToggle('fo-grunge-only', 'GRUNGE', false, () => {
      const pool = {};
      for (const item of GVJ.fondItemsOf(C.state)) pool[item.id] = item.kind === 'grunge';
      C.commit({ layers: { fond: { pool: pool } } }, { snapshot: true });
    });
    poolCard.appendChild(makeSectionTitle('POOL', [bAll, bGrunge]));

    const grid = document.createElement('div');
    grid.className = 'fond-grid';
    grid.id = 'fond-pool-grid';

    const allFondItems = GVJ.fondItemsOf(C.state);
    for (const item of allFondItems) {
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

      mainBtn.addEventListener('click', () => C.handleFixedPoolClick('fond', GVJ.fondIdsOf(C.state), item.id));

      const nowBtn = document.createElement('button');
      nowBtn.type = 'button';
      nowBtn.className = 'pool-now';
      nowBtn.textContent = '▶';
      nowBtn.title = 'TRIGGER';
      nowBtn.addEventListener('click', () => {
        C.commit({ layers: { fond: { active: item.id } } }, { snapshot: true });
      });

      wrap.appendChild(mainBtn);
      wrap.appendChild(nowBtn);
      if (item.custom) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'fond-del';
        delBtn.textContent = '×';
        delBtn.title = 'DELETE COLOR';
        delBtn.setAttribute('aria-label', 'DELETE COLOR ' + item.label);
        delBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          C.removeCustomBgColor(item.hex);
        });
        wrap.appendChild(delBtn);
      }
      grid.appendChild(wrap);
    }

    const addBgBtn = document.createElement('button');
    addBgBtn.type = 'button';
    addBgBtn.id = 'bg-add-color-btn';
    addBgBtn.className = 'fond-add-btn';
    addBgBtn.title = 'ADD COLOR';
    addBgBtn.textContent = '+ ADD COLOR';
    addBgBtn.addEventListener('click', () => openColorPicker(addBgBtn, (hex) => C.addCustomBgColor(hex)));
    grid.appendChild(addBgBtn);

    poolCard.appendChild(grid);
    body.appendChild(poolCard);

    // Camera hardware selector
    const camCard = document.createElement('div');
    camCard.className = 'panel-card';
    const camStatus = document.createElement('span');
    camStatus.id = 'camera-status';
    camStatus.style.fontSize = '8px';
    camStatus.style.fontWeight = '800';
    camStatus.style.letterSpacing = '0.12em';
    camStatus.style.padding = '2px 6px';
    camStatus.style.border = '1px solid #2E2E2E';
    camStatus.style.background = '#242424';
    camStatus.style.color = '#9A9A9A';
    camStatus.textContent = 'IDLE';
    camCard.appendChild(makeSectionTitle('CAMERA', [camStatus]));
    const camRow = document.createElement('div');
    camRow.className = 'row nowrap';
    const sel = document.createElement('select');
    sel.id = 'camera-select';
    sel.addEventListener('change', () => {
      const opt = sel.options[sel.selectedIndex];
      const label = opt && opt.dataset ? opt.dataset.label || '' : '';
      const cam = C.state.layers.fond.camera || {};
      const nextToken = (cam.retryToken || 0) + 1;
      if (C.state.layers.fond.active !== 'camera' && GVJ.CameraPool && GVJ.CameraPool.hasActiveStream()) {
        GVJ.CameraPool.release();
      }
      C.commit({
        layers: {
          fond: {
            camera: {
              deviceId: sel.value || null,
              deviceLabel: label,
              retryToken: nextToken,
            },
          },
        },
      });
    });
    const allowBtn = document.createElement('button');
    allowBtn.type = 'button';
    allowBtn.id = 'camera-allow';
    allowBtn.style.flex = '0 0 auto';
    allowBtn.textContent = 'ALLOW';
    allowBtn.addEventListener('click', () => allowCamera());
    camRow.appendChild(sel);
    camRow.appendChild(allowBtn);
    camCard.appendChild(camRow);
    body.appendChild(camCard);

    container.appendChild(body);
    refreshCameras();
    syncCameraStatus();
  }

  // --- Camera listing & Windows-safe authorization -------------------------

  function syncCameraStatus() {
    const badge = $('camera-status');
    const allowBtn = $('camera-allow');
    const pool = GVJ.CameraPool;
    const status = GVJ.CAM_PAUSED_FOR_LIVE
      ? 'CAM ON LIVE'
      : pool
        ? pool.status || 'IDLE'
        : 'IDLE';
    if (badge) {
      badge.textContent = status;
      const isLive = status === 'LIVE';
      const isErr = Boolean(!GVJ.CAM_PAUSED_FOR_LIVE && pool && pool.failed);
      badge.style.background = isLive ? '#FF1AAC' : isErr ? '#D92626' : '#242424';
      badge.style.color = isLive ? '#141414' : isErr ? '#FFFFFF' : '#9A9A9A';
      badge.style.borderColor = isLive ? '#FF1AAC' : isErr ? '#D92626' : '#2E2E2E';
    }
    if (allowBtn) {
      allowBtn.textContent = pool && pool.failed && !GVJ.CAM_PAUSED_FOR_LIVE ? 'RETRY' : 'ALLOW';
    }
  }

  if (GVJ.CameraPool && typeof GVJ.CameraPool.onChange === 'function') {
    GVJ.CameraPool.onChange((eventType) => {
      if (eventType === 'live') refreshCameras();
      syncCameraStatus();
    });
  }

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
    auto.textContent = 'DEFAULT CAM';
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
          opt.textContent = (d.label || 'CAM ' + idx).toUpperCase();
          select.appendChild(opt);
        }
        finish();
      })
      .catch(finish);
  }

  function allowCamera() {
    const cam = C.state.layers.fond.camera || {};
    // If live.html owns the webcam, signal live.html to retry instead of opening a conflicting local stream
    if (GVJ.CAM_PAUSED_FOR_LIVE) {
      C.commit({ layers: { fond: { camera: { retryToken: (cam.retryToken || 0) + 1 } } } });
      syncCameraStatus();
      return;
    }
    const pool = GVJ.CameraPool;
    if (!pool) return;
    // Never kill an already-working camera stream (zero re-prompt on file://)
    if (pool.hasActiveStream()) {
      refreshCameras();
      syncCameraStatus();
      return;
    }
    // Single direct getUserMedia request inside the user click gesture (zero probe stream)
    pool.syncRetryToken(typeof cam.retryToken === 'number' ? cam.retryToken : 0);
    pool.request(cam.deviceId || '', cam.deviceLabel || '', { forceRestart: true });
    syncCameraStatus();
  }

  // --- Column 2 (Layer) & Column 3 (Autopilot) render & sync ---------------

  function renderAutopilot(force) {
    const pane = $('autopilot-pane');
    if (!pane) return;
    if (force || !autopilotBuilt) {
      autopilotBuilt = true;
      pane.textContent = '';
      buildAutopilotView(pane);
    }
    syncAutopilotValues();
  }

  function syncAutopilotValues() {
    const apOn = C.state.autopilotEnabled !== false;
    const apBtn = $('autopilot-master-btn');
    if (apBtn) {
      apBtn.textContent = apOn ? 'AUTOPILOT ON' : 'AUTOPILOT OFF';
      apBtn.classList.toggle('active', apOn);
    }
    const pill = $('active-preset-pill');
    if (pill) pill.textContent = C.state.activePreset || 'CUSTOM';
    syncToggle('auto-preset-btn', C.state.autoPreset);
    syncSliderVal('gen-amplitude', C.state.general.amplitude, (v) => v + '%');
    syncSliderVal('gen-drop-sens', C.state.general.dropSens, (v) => v + '%');
    syncToggle('gen-silent-clock', C.state.general.silentClock);
    for (const card of document.querySelectorAll('#preset-grid .preset-card')) {
      const nameEl = card.querySelector('.preset-load strong');
      const isAct = Boolean(nameEl && nameEl.textContent === C.state.activePreset);
      card.classList.toggle('active', isAct);
    }
  }

  function renderCenter(force) {
    const pane = $('center-pane');
    if (!pane) return;
    const key = C.openLayer && GVJ.ALL_LAYERS.indexOf(C.openLayer) !== -1 ? C.openLayer : 'filtres';
    C.openLayer = key;
    if (force || key !== renderedViewKey) {
      renderedViewKey = key;
      pane.textContent = '';
      if (key === 'filtres') buildFiltresView(pane);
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

  function syncAttrRow(id, poolMap, activeVal, isManual) {
    const el = $(id);
    if (!el) return;
    for (const btn of el.querySelectorAll('button[data-choice]')) {
      const val = btn.dataset.choice;
      if (isManual) {
        btn.classList.remove('pool-opt', 'checked', 'current');
        btn.classList.add('manual-opt');
        btn.classList.toggle('active', val === activeVal);
      } else {
        btn.classList.remove('manual-opt', 'active');
        btn.classList.add('pool-opt');
        btn.classList.toggle('checked', Boolean(poolMap && poolMap[val]));
        btn.classList.toggle('current', val === activeVal);
      }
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
    const key = C.openLayer || 'filtres';
    const L = C.state.layers;
    const isManual = C.state.autopilotEnabled === false;

    const manBadge = $('col2-manual-badge');
    if (manBadge) manBadge.classList.toggle('hidden', !isManual);
    const pane = $('center-pane');
    if (pane) pane.classList.toggle('manual-mode', isManual);

    if (key === 'filtres') {
      const fl = L.filtres;
      syncToggle('fl-auto-on', fl.auto.on);
      syncStrip('fl-auto-beats', fl.auto.everyBeats);
      syncToggle('fx-auto-on', fl.fx.on);
      for (const m of GVJ.FX_MODES) syncToggle('fx-mode-' + m, fl.fx.mode === m);
      syncStrip('fx-auto-density', fl.fx.density);
      syncToggle('fl-clear', !fl.active);
      syncAttrRow('fl-blend-row', fl.blendPool, fl.blend, isManual);
      syncAttrRow('fl-beat-row', fl.beatPool, fl.beat, isManual);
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
      syncSliderVal('tx-opacity', Math.round(tx.opacity * 10) * 10, (v) => v + '%');
      syncAttrRow('tx-blend-row', tx.blendPool, tx.blend, isManual);
      syncAttrRow('tx-anim-row', tx.animPool, tx.anim, isManual);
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
      syncToggle('txt-auto-scale', Boolean(t.auto.varyScale));
      syncToggle('txt-auto-layout', t.auto.varyLayout);
      syncToggle('txt-auto-anim', t.auto.varyAnim);
      syncToggle('txt-auto-color', t.auto.varyColor);
      syncAttrRow('txt-weight-row', t.weightPool, t.weight, isManual);
      syncAttrRow('txt-layout-row', t.layoutPool, t.layout, isManual);
      syncAttrRow('txt-scale-row', t.scalePool, String(typeof t.scaleStep === 'number' ? t.scaleStep : 0), isManual);
      syncSliderVal('txt-ratio-xy', typeof t.ratioXY === 'number' ? t.ratioXY : 1.0, (v) => Number(v).toFixed(2) + 'X');
      syncToggle('txt-mosaic-btn', Boolean(t.mosaic));
      syncToggle('txt-auto-mosaic', Boolean(t.auto.varyMosaic));
      syncAttrRow('txt-color-row', t.colorPool, t.color, isManual);
      syncAttrRow('txt-blend-row', t.blendPool, t.blend, isManual);
      syncAttrRow('txt-anim-row', t.animPool, t.anim, isManual);
      syncAttrRow('txt-beat-row', t.beatPool, t.beat, isManual);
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
      syncAttrRow('sym-layout-row', s.layoutPool, s.layout, isManual);
      syncSliderVal('sym-scale', s.scale, (v) => Number(v).toFixed(2));
      syncSliderVal('sym-rotation', s.rotation, (v) => Math.round(v) + '°');
      syncAttrRow('sym-color-row', s.colorPool, s.color, isManual);
      syncAttrRow('sym-blend-row', s.blendPool, s.blend, isManual);
      syncAttrRow('sym-anim-row', s.animPool, s.anim, isManual);
      syncAttrRow('sym-beat-row', s.beatPool, s.beat, isManual);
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
      syncAttrRow('cy-color-row', cy.colorPool, cy.color, isManual);
      syncAttrRow('cy-blend-row', cy.blendPool, cy.blend, isManual);
      syncAttrRow('cy-anim-row', cy.animPool, cy.anim, isManual);
      syncAttrRow('cy-beat-row', cy.beatPool, cy.beat, isManual);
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
      syncCameraStatus();
    }
  }

  // --- Always-on 16:9 live preview -----------------------------------------

  const LIVE_UNPAUSE_DEBOUNCE_MS = 2500;

  const preview = (function () {
    const previewBudget = new GVJ.Scenes.StrobeBudget();
    const previewFlash = new GVJ.Scenes.FlashGuard(previewBudget);
    const renderer = GVJ.Render.createRenderer(C.assets, previewBudget, previewFlash);

    let scene = null;
    let sceneId = '';
    let lastDrawMs = 0;
    let livePauseHoldUntil = 0;
    let peerLostSince = 0;

    function clearCaches() {
      renderer.clearCaches();
    }

    function pauseCameraForLive(holdMs) {
      livePauseHoldUntil = performance.now() + (typeof holdMs === 'number' ? holdMs : 4500);
      peerLostSince = 0;
      GVJ.CAM_PAUSED_FOR_LIVE = true;
      if (GVJ.CameraPool) GVJ.CameraPool.release('live');
      syncCameraStatus();
    }

    function updateLiveCameraHandoff(nowMs) {
      const dualCam = Boolean(C.state.general && C.state.general.dualCamPreview);
      const peerActive = !dualCam && (C.bus.hasPeer() || nowMs < livePauseHoldUntil);
      if (peerActive) {
        peerLostSince = 0;
        if (!GVJ.CAM_PAUSED_FOR_LIVE) {
          GVJ.CAM_PAUSED_FOR_LIVE = true;
          if (GVJ.CameraPool) GVJ.CameraPool.release('live');
          syncCameraStatus();
        } else if (GVJ.CameraPool && (GVJ.CameraPool.hasActiveStream() || GVJ.CameraPool.inFlight)) {
          GVJ.CameraPool.release('live');
        }
        return;
      }
      if (GVJ.CAM_PAUSED_FOR_LIVE) {
        if (!peerLostSince) peerLostSince = nowMs;
        if (nowMs - peerLostSince >= LIVE_UNPAUSE_DEBOUNCE_MS) {
          GVJ.CAM_PAUSED_FOR_LIVE = false;
          peerLostSince = 0;
          if (GVJ.CameraPool) GVJ.CameraPool.clearLivePause();
          syncCameraStatus();
        }
      }
    }

    function tick(nowMs, audioFrame) {
      if (nowMs - lastDrawMs < 50) return false;
      const dt = lastDrawMs ? Math.min(0.1, (nowMs - lastDrawMs) / 1000) : 0.05;
      lastDrawMs = nowMs;

      updateLiveCameraHandoff(nowMs);

      const canvas = $('preview-canvas');
      if (!canvas) return false;
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;

      const wantedFond = C.state.layers.fond.active;
      if (wantedFond) {
        const wantedScene = GVJ.Scenes.sceneIdForFond(wantedFond);
        if (wantedScene !== sceneId || !scene) {
          if (scene && typeof scene.destroy === 'function') scene.destroy();
          scene = GVJ.Scenes.create(wantedScene, ctx, canvas, C.assets, 2);
          scene.resize(w, h);
          sceneId = wantedScene;
        }
        scene.update(dt, audioFrame, C.state, nowMs / 1000);
      }
      renderer.updateReactions(C.state, audioFrame, dt, nowMs);
      previewFlash.update(nowMs);

      const energy = audioFrame && typeof audioFrame.energy === 'number' ? audioFrame.energy : 1;
      const energyFactor = Math.min(2.0, Math.max(0.75, 0.78 + 0.35 * energy));
      const slam = renderer.getZoomSlamTransform();
      const zoom = 1 + slam.zoom;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.fillStyle = GVJ.PALETTE.black;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      if (zoom !== 1) {
        ctx.translate(w / 2, h / 2);
        ctx.scale(zoom, zoom);
        ctx.translate(-w / 2, -h / 2);
      }
      GVJ.IS_CONTROLLER_PREVIEW = true;
      if (wantedFond && scene) {
        renderer.drawBackground(ctx, C.state, w, h, (bgCtx) => scene.draw(bgCtx, C.state));
      }
      GVJ.IS_CONTROLLER_PREVIEW = false;
      renderer.drawOrderedLayers(ctx, canvas, C.state, w, h, nowMs, energyFactor);
      ctx.restore();

      renderer.drawFxPads(ctx, canvas, C.state, w, h, nowMs, audioFrame);
      return true;
    }

    return { tick: tick, clearCaches: clearCaches, pauseCameraForLive: pauseCameraForLive };
  })();

  C.renderCenter = renderCenter;
  C.renderAutopilot = renderAutopilot;
  C.refreshCameras = refreshCameras;
  C.allowCamera = allowCamera;
  C.syncCameraStatus = syncCameraStatus;
  C.pausePreviewCameraForLive = preview.pauseCameraForLive;
  C.preview = preview;
})(window.GVJ = window.GVJ || {});
