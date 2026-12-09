/**
 * GOTHAM VJ — contrôleur : point d'entrée v0.6.0 (AUTOPILOT-FIRST, sans Maîtres,
 * 2 fonds GRUNGE/CAMÉRA + palette 8 couleurs, raccourcis AZERTY + Numpad 1–9).
 */
(function (GVJ) {
  'use strict';

  const C = GVJ.Ctrl;
  const $ = C.$;
  const SNAPSHOT_MS = 2000;
  const METER_MS = 45;
  const AZERTY_LAYER_KEYS = ['a', 'z', 'e', 'r', 't', 'y'];

  const NUMPAD_TO_FX = {
    Numpad1: 'flash',
    Numpad2: 'invert',
    Numpad3: 'strobe',
    Numpad4: 'flashWhite',
    Numpad5: 'glitchCut',
    Numpad6: 'zoomSlam',
    Numpad7: 'miroir',
    Numpad8: 'duotone',
    Numpad9: 'blackCut',
  };

  // Digit3..Digit8 : accès rapide à 6 couleurs de la palette GRUNGE (rose, rouge, violet, bleu, cyan, vert)
  const DIGIT_COLOR_MAP = {
    Digit3: 'rose',
    Digit4: 'rouge',
    Digit5: 'violet',
    Digit6: 'bleu',
    Digit7: 'cyan',
    Digit8: 'vert',
  };

  const bpmEngine = new GVJ.Audio.BpmEngine();
  bpmEngine.configure(C.state.audio.bpmMode, C.state.audio.manualBpm);

  const fileAudio = new GVJ.Audio.FileModule({ host: $('audio-host'), bpmEngine: bpmEngine });
  const micAudio = new GVJ.Audio.MicModule({ bpmEngine: bpmEngine });

  let lastMeter = 0;
  let audioSyncLock = false;
  let beatLedUntil = 0;

  function activeAudio() {
    return C.state.audio.mode === 'mic' ? micAudio : fileAudio;
  }

  // --- Audio (Fichier / Micro / AGC / BPM) ---------------------------------

  function refreshMics() {
    const select = $('mic-select');
    if (!select) return;
    const current = C.state.audio.micDeviceId || '';
    select.textContent = '';
    const def = document.createElement('option');
    def.value = '';
    def.textContent = 'MICRO / LIGNE PAR DÉFAUT';
    select.appendChild(def);
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      select.value = current;
      return;
    }
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        let index = 0;
        for (const device of devices) {
          if (device.kind !== 'audioinput') continue;
          index += 1;
          const opt = document.createElement('option');
          opt.value = device.deviceId;
          opt.textContent = (device.label || 'ENTRÉE AUDIO ' + index).toUpperCase();
          select.appendChild(opt);
        }
        select.value = current;
      })
      .catch(() => {
        select.value = current;
      });
  }

  function switchAudioMode(mode) {
    if (mode !== 'file' && mode !== 'mic') return;
    if (mode === 'mic') {
      fileAudio.pause();
      micAudio.setAgc(true);
      C.commit({ audio: { mode: 'mic', playing: false, agc: true } });
      refreshMics();
    } else {
      micAudio.stop();
      fileAudio.setAgc(Boolean(C.state.audio.agc));
      C.commit({ audio: { mode: 'file', playing: fileAudio.playing } });
    }
    syncAudioControls();
  }

  function toggleMic() {
    if (micAudio.playing) {
      micAudio.stop();
      C.commit({ audio: { playing: false } });
      syncAudioControls();
      return;
    }
    micAudio.setAgc(Boolean(C.state.audio.agc));
    micAudio
      .start(C.state.audio.micDeviceId)
      .then(() => {
        refreshMics();
        C.commit({ audio: { mode: 'mic', playing: true } });
        syncAudioControls();
      })
      .catch(() => syncAudioControls());
  }

  function togglePlay() {
    if (C.state.audio.mode !== 'file') return;
    if (!fileAudio.audio || !fileAudio.audio.src) {
      $('file-input').click();
      return;
    }
    if (fileAudio.playing) {
      fileAudio.pause();
      C.commit({ audio: { playing: false } });
    } else {
      fileAudio.setAgc(Boolean(C.state.audio.agc));
      fileAudio.play().then(() => C.commit({ audio: { playing: true } }));
    }
  }

  function doTapTempo() {
    const bpm = bpmEngine.tap(performance.now());
    beatLedUntil = performance.now() + 110;
    C.commit({ audio: { bpmMode: 'tap', manualBpm: bpm } });
    syncBpmUI(bpm, 'tap', bpmEngine.confidence);
  }

  function setAutoBpm() {
    bpmEngine.setAutoMode();
    C.commit({ audio: { bpmMode: 'auto' } });
    syncBpmUI(Math.round(bpmEngine.bpm), 'auto', bpmEngine.confidence);
  }

  function scaleBpm(factor) {
    const bpm = bpmEngine.scaleBpm(factor);
    C.commit({ audio: { bpmMode: bpmEngine.mode, manualBpm: bpm } });
    syncBpmUI(bpm, bpmEngine.mode, bpmEngine.confidence);
  }

  // --- Actions -------------------------------------------------------------

  function toggleAutopilot() {
    const next = !C.state.master.autopilot.on;
    C.resetAutopilotCounters();
    C.commit({ master: { autopilot: { on: next } } });
  }

  function cycleBlend() {
    const layer = C.selectedLayer();
    if (!layer) return;
    const pool = layer.kind === 'cyber-graff' ? GVJ.BLEND_IDS : GVJ.BLEND_IDS.filter((id) => id !== 'mask');
    const index = pool.indexOf(layer.blend);
    const next = pool[(index + 1) % pool.length];
    C.patchSelected({ blend: next });
    C.render(true);
  }

  function toggleAllLayers() {
    const anyVisible = C.state.layers.some((layer) => layer.visible);
    C.updateLayers((layers) => {
      for (const layer of layers) layer.visible = !anyVisible;
    });
  }

  // --- Synchronisation UI --------------------------------------------------

  function syncHeaderUI() {
    const djInput = $('dj-name-input');
    if (djInput && document.activeElement !== djInput) {
      djInput.value = (C.state.dj && C.state.dj.name) || '';
    }
    const djBtn = $('dj-toggle-btn');
    if (djBtn) {
      const shown = Boolean(C.state.dj && C.state.dj.visible);
      djBtn.textContent = shown ? 'MASQUER' : 'AFFICHER';
      djBtn.classList.toggle('active', shown);
    }
  }

  function syncAudioControls() {
    const isMic = C.state.audio.mode === 'mic';
    $('audio-mode-file').classList.toggle('active', !isMic);
    $('audio-mode-mic').classList.toggle('active', isMic);
    $('audio-file-controls').classList.toggle('hidden', isMic);
    $('audio-mic-controls').classList.toggle('hidden', !isMic);

    const play = $('play');
    play.textContent = fileAudio.playing ? 'PAUSE' : 'PLAY';
    play.classList.toggle('active', fileAudio.playing);

    const loop = $('loop');
    loop.classList.toggle('active', C.state.audio.loop);
    loop.setAttribute('aria-pressed', String(C.state.audio.loop));

    const micBtn = $('mic-toggle');
    if (micBtn) {
      micBtn.textContent = micAudio.playing ? 'COUPER' : 'ACTIVER';
      micBtn.classList.toggle('active', micAudio.playing);
    }

    const agcBtn = $('audio-agc');
    if (agcBtn) agcBtn.classList.toggle('active', Boolean(C.state.audio.agc));

    const reactivity = $('reactivity');
    if (document.activeElement !== reactivity) reactivity.value = String(C.state.reactivity);
    $('reactivity-out').textContent = String(C.state.reactivity);
    $('audio-name').textContent = (activeAudio().sourceLabel || 'AUCUN FICHIER').toUpperCase();
    syncBpmUI(Math.round(bpmEngine.bpm), bpmEngine.mode, bpmEngine.confidence);
  }

  function syncBpmUI(bpm, mode, confidence) {
    const val = $('bpm-value');
    if (val) val.textContent = String(bpm || 125);
    const lbl = $('bpm-mode-label');
    if (lbl) lbl.textContent = mode === 'tap' ? 'TAP' : 'AUTO';
    const tapBtn = $('bpm-tap');
    const autoBtn = $('bpm-auto');
    if (tapBtn) tapBtn.classList.toggle('active', mode === 'tap');
    if (autoBtn) autoBtn.classList.toggle('active', mode !== 'tap');

    const conf = typeof confidence === 'number' ? confidence : 0;
    const dots = document.querySelectorAll('#bpm-conf i');
    if (dots.length === 3) {
      dots[0].classList.toggle('on', conf >= 0.25);
      dots[1].classList.toggle('on', conf >= 0.55);
      dots[2].classList.toggle('on', conf >= 0.8);
    }
  }

  function openLiveWindow() {
    const win = window.open('live.html', 'gotham-vj-live', 'popup=1,width=1280,height=720');
    if (win && typeof win.focus === 'function') {
      try {
        win.focus();
      } catch (err) {}
    }
  }

  function updateStatus() {
    const channel = C.bus.mode === 'channel';
    const peer = C.bus.hasPeer();
    const syncEl = $('sync-status');
    if (syncEl) {
      syncEl.textContent = channel ? 'SYNC : CANAL' : 'SYNC : STORAGE';
      syncEl.classList.toggle('ok', channel);
      syncEl.classList.toggle('warn', !channel);
    }

    const peerEl = $('peer-status');
    if (peerEl) {
      peerEl.textContent = peer ? 'LIVE ON' : 'LIVE OFF';
      peerEl.classList.toggle('ok', peer);
      peerEl.classList.toggle('warn', !peer);
    }

    const popBtn = $('open-live-btn');
    if (popBtn) {
      popBtn.classList.toggle('live-on', peer);
      const lbl = popBtn.querySelector('.live-pop-label');
      if (lbl) lbl.textContent = peer ? 'LIVE ON' : 'LIVE OFF';
    }
  }

  function updateBanner() {
    const message = C.assets.missingLabel();
    const banner = $('banner');
    banner.textContent = message ? message.toUpperCase() : '';
    banner.classList.toggle('visible', Boolean(message));
  }

  function updateMeters(frame, now) {
    $('level-bar').style.transform = 'scaleX(' + Math.min(1, frame.level || 0).toFixed(3) + ')';
    $('gauge-bass').style.transform = 'scaleY(' + Math.min(1, frame.bass || 0).toFixed(3) + ')';
    $('gauge-mid').style.transform = 'scaleY(' + Math.min(1, frame.mid || 0).toFixed(3) + ')';
    $('gauge-high').style.transform = 'scaleY(' + Math.min(1, frame.high || 0).toFixed(3) + ')';
    syncBpmUI(frame.bpm, frame.bpmMode, frame.bpmConfidence);
    const led = $('bpm-led');
    if (led) led.classList.toggle('beat', now < beatLedUntil);

    const p = C.autopilotProgress().toFixed(3);
    const p1 = $('ap-progress-fill');
    if (p1) p1.style.transform = 'scaleX(' + p + ')';
    const p2 = $('ap-studio-progress');
    if (p2) p2.style.transform = 'scaleX(' + p + ')';

    if (typeof C.syncVibeUI === 'function') {
      C.syncVibeUI(C.currentVibe, C.currentDrumScore);
    }
  }

  function render(force) {
    C.syncPanelsUI();
    C.syncAddButtons();
    C.renderLayerList();
    C.renderLayerPanel(Boolean(force));
    syncHeaderUI();
    syncAudioControls();
  }

  C.render = render;
  C.updateStatus = updateStatus;

  // --- Câblage UI & Raccourcis AZERTY + Numpad (sans Maîtres) --------------

  function wire() {
    const openBtn = $('open-live-btn');
    if (openBtn) openBtn.addEventListener('click', openLiveWindow);

    const djInput = $('dj-name-input');
    djInput.addEventListener('input', () => C.setDjName(djInput.value));
    djInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        C.setDjName(djInput.value.trim(), true);
        djInput.blur();
      }
    });
    $('dj-toggle-btn').addEventListener('click', () => C.toggleDjVisible(djInput.value));

    $('tabs').addEventListener('click', (event) => {
      const tab = event.target.closest('.tab');
      if (tab) C.showTab(tab.getAttribute('data-tab'));
    });

    $('preview-toggle').addEventListener('click', () => C.preview.toggle());

    // Raccourci compact Autopilote (colonne droite)
    $('auto-master').addEventListener('click', toggleAutopilot);
    $('auto-skip-quick').addEventListener('click', () => C.skipNow());
    $('auto-quick-fonds').addEventListener('click', () => {
      const next = !C.state.master.autopilot.fonds;
      C.commit({ master: { autopilot: { fonds: next, on: next || C.state.master.autopilot.on } } });
    });
    $('auto-quick-sym').addEventListener('click', () => {
      const next = !C.state.master.autopilot.symboles;
      C.commit({ master: { autopilot: { symboles: next, on: next || C.state.master.autopilot.on } } });
    });
    $('auto-quick-cg').addEventListener('click', () => {
      const next = !C.state.master.autopilot.cyberGraff;
      C.commit({ master: { autopilot: { cyberGraff: next, on: next || C.state.master.autopilot.on } } });
    });
    $('auto-quick-fx').addEventListener('click', () => {
      const next = !C.state.master.autopilot.fx;
      C.commit({ master: { autopilot: { fx: next, on: next || C.state.master.autopilot.on } } });
    });

    // Audio Fichier / Micro
    $('audio-mode-file').addEventListener('click', () => switchAudioMode('file'));
    $('audio-mode-mic').addEventListener('click', () => switchAudioMode('mic'));
    $('mic-toggle').addEventListener('click', toggleMic);
    $('mic-select').addEventListener('change', () => {
      const devId = $('mic-select').value || null;
      C.commit({ audio: { micDeviceId: devId } });
      if (micAudio.playing) micAudio.start(devId).catch(() => syncAudioControls());
    });

    $('file-input').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      fileAudio.setLoop(C.state.audio.loop);
      fileAudio.setAgc(Boolean(C.state.audio.agc));
      fileAudio.onEnded = () => C.commit({ audio: { playing: false } });
      fileAudio.load(file).then(() => C.commit({ audio: { mode: 'file', playing: fileAudio.playing } }));
      event.target.value = '';
    });

    $('load-audio').addEventListener('click', () => $('file-input').click());
    $('play').addEventListener('click', togglePlay);
    $('loop').addEventListener('click', () => {
      const next = !C.state.audio.loop;
      fileAudio.setLoop(next);
      C.commit({ audio: { loop: next } });
    });

    $('audio-agc').addEventListener('click', () => {
      const next = !C.state.audio.agc;
      fileAudio.setAgc(next);
      micAudio.setAgc(next);
      C.commit({ audio: { agc: next } });
    });

    $('reactivity').addEventListener('input', (event) => {
      const value = Number(event.target.value);
      $('reactivity-out').textContent = String(value);
      C.commit({ reactivity: value });
    });

    $('bpm-half').addEventListener('click', () => scaleBpm(0.5));
    $('bpm-double').addEventListener('click', () => scaleBpm(2));
    $('bpm-tap').addEventListener('click', doTapTempo);
    $('bpm-auto').addEventListener('click', setAutoBpm);

    window.addEventListener('blur', C.releaseAllHolds);

    const cameraSelect = $('camera-select');
    if (cameraSelect) {
      cameraSelect.addEventListener('change', () => {
        const opt = cameraSelect.options[cameraSelect.selectedIndex];
        const label = opt && opt.dataset ? opt.dataset.label || '' : '';
        C.commit({ camera: { deviceId: cameraSelect.value || null, deviceLabel: label } });
      });
    }
    const cameraAllow = $('camera-allow');
    if (cameraAllow) cameraAllow.addEventListener('click', C.allowCamera);

    $('add-row').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-add]');
      if (button && !button.disabled) C.addLayer(button.getAttribute('data-add'));
    });

    $('set-save').addEventListener('click', C.saveSet);
    $('set-export').addEventListener('click', C.exportSet);
    $('set-import').addEventListener('click', C.importSet);
    $('set-name').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') C.saveSet();
    });

    $('reload-assets').addEventListener('click', () => {
      loadAssets(true);
      C.bus.send({ type: 'reload-assets' });
    });

    $('text-apply').addEventListener('click', () => C.applyText());
    $('text-clear').addEventListener('click', () => {
      const target = C.activeTextLayer();
      if (!target) return;
      C.updateLayers((layers) => {
        for (const layer of layers) if (layer.id === target.id) layer.content = '';
      });
      $('text-input').value = '';
    });
    $('text-input').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        C.applyText();
        event.target.blur();
      }
    });

    // Raccourcis AZERTY + Pavé Numérique (sans B / F / P / X / NumpadDecimal)
    document.addEventListener('keydown', (event) => {
      const target = event.target;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (typing) {
        if (event.key === 'Escape') target.blur();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const code = event.code || '';

      // Numpad 1..9 : 9 FX Pads Hold (flashs en OVERLAY)
      if (NUMPAD_TO_FX[code]) {
        event.preventDefault();
        if (!event.repeat) C.setHold(NUMPAD_TO_FX[code], true);
        return;
      }

      if (code === 'Numpad0') {
        event.preventDefault();
        if (!event.repeat) toggleAutopilot();
        return;
      }
      if (code === 'NumpadAdd') {
        event.preventDefault();
        if (!event.repeat) C.triggerAutoFx('flash', 120);
        return;
      }

      // Maj + Digit1..Digit9 : charger Sets 1..9
      if (event.shiftKey && /^Digit[1-9]$/.test(code)) {
        const setIdx = Number(code.charAt(5)) - 1;
        C.loadSet(setIdx);
        event.preventDefault();
        return;
      }

      // Digit1 = GRUNGE, Digit2 = CAMÉRA, Digit3..Digit8 = couleurs palette GRUNGE
      if (!event.shiftKey && code === 'Digit1') {
        C.selectScene('grunge');
        event.preventDefault();
        return;
      }
      if (!event.shiftKey && code === 'Digit2') {
        C.selectScene('camera');
        event.preventDefault();
        return;
      }
      if (!event.shiftKey && DIGIT_COLOR_MAP[code]) {
        C.selectGrungeColor(DIGIT_COLOR_MAP[code]);
        event.preventDefault();
        return;
      }

      if (code === 'Digit0') {
        toggleAllLayers();
        event.preventDefault();
        return;
      }

      if (event.shiftKey) return;

      const key = (event.key || '').toLowerCase();

      const layerVisualIdx = AZERTY_LAYER_KEYS.indexOf(key);
      if (layerVisualIdx >= 0) {
        const total = C.state.layers.length;
        const realIdx = total - 1 - layerVisualIdx;
        if (realIdx >= 0 && C.state.layers[realIdx]) {
          C.toggleVisible(C.state.layers[realIdx].id);
          event.preventDefault();
        }
        return;
      }

      if (code === 'Space' || key === ' ') {
        if (C.state.audio.mode === 'file') togglePlay();
        event.preventDefault();
      } else if (key === 'l') {
        openLiveWindow();
        event.preventDefault();
      } else if (key === 'm') {
        doTapTempo();
        event.preventDefault();
      } else if (key === 'g') {
        cycleBlend();
        event.preventDefault();
      } else if (event.key === 'Delete') {
        const sel = C.selectedLayer();
        if (sel) {
          C.removeLayer(sel.id);
          event.preventDefault();
        }
      }
    });

    document.addEventListener('keyup', (event) => {
      const fxId = NUMPAD_TO_FX[event.code || ''];
      if (fxId) C.setHold(fxId, false);
    });
  }

  // --- Boucle principale ---------------------------------------------------

  let lastPumpAt = 0;

  function tickCore(now, fromRaf) {
    if (now - C.lastSnapshot > SNAPSHOT_MS) C.sendSnapshot();

    const mod = activeAudio();
    const frame = mod.getFrame();

    if (C.state.audio.mode === 'file' && !fileAudio.playing && C.state.audio.playing && !audioSyncLock) {
      audioSyncLock = true;
      C.commit({ audio: { playing: false } });
      audioSyncLock = false;
    }

    if (frame.beat || frame.clockBeat) {
      beatLedUntil = now + 110;
    }

    const isAudioActive = Boolean(mod.playing || frame.level > 0.002 || frame.bass > 0.002 || frame.bpmMode === 'tap');
    if (isAudioActive) {
      C.bus.send({ type: 'audio', f: frame });
    }

    C.tickAutopilot(frame, isAudioActive);

    if (fromRaf) {
      if (now - lastMeter >= METER_MS) {
        lastMeter = now;
        updateMeters(frame, now);
      }
      C.preview.tick(now, isAudioActive ? frame : null);
    }
  }

  function pump(now) {
    window.requestAnimationFrame(pump);
    lastPumpAt = performance.now();
    tickCore(now, true);
  }

  // --- Démarrage -----------------------------------------------------------

  function loadAssets(reload) {
    const loader = reload ? C.assets.reload() : C.assets.load();
    return loader.then(() => {
      C.preview.clearCaches();
      C.buildAllAssetGrids();
      if (reload) {
        for (const card of C.sceneCards) {
          const canvas = card.node.querySelector('.scene-thumb');
          if (canvas) C.renderThumb(canvas, card.id);
        }
      }
      updateBanner();
      render(true);
    });
  }

  C.assets.read();
  C.ensureDemoSets();
  C.buildAutopilotStudio();
  C.buildScenes();
  C.buildGrungePalette();

  (function fixUnknownFond() {
    const ids = GVJ.Scenes.ids();
    if (ids.length && ids.indexOf(C.state.scene.id) === -1) C.state.scene.id = ids[0];
  })();

  C.buildTransitionRow();
  C.buildFilterPresets();
  C.buildAssetControls();
  C.buildFilterGrid();
  C.buildFxRack();
  C.buildTextControls();
  C.refreshCameras();
  refreshMics();
  C.refreshSets();
  C.preview.syncButton();
  fileAudio.setAgc(Boolean(C.state.audio.agc));
  micAudio.setAgc(Boolean(C.state.audio.agc));

  wire();
  // Onglet AUTOPILOT ouvert par défaut au lancement
  C.showTab('autopilot');
  render(true);
  updateBanner();
  C.bus.start();
  C.sendSnapshot();

  loadAssets(false);
  window.requestAnimationFrame(pump);
  window.setInterval(updateStatus, 500);
  // Maintient l'Autopilot actif même si l'onglet contrôleur passe en arrière-plan
  window.setInterval(() => {
    const now = performance.now();
    if (now - lastPumpAt > 250) {
      tickCore(now, false);
    }
  }, 200);
  window.addEventListener('beforeunload', () => {
    C.releaseAllHolds();
    micAudio.stop();
    GVJ.saveState(C.state);
  });

  window.GVJ_CONTROLLER = {
    get state() {
      return C.state;
    },
    get selectedLayerId() {
      return C.selectedLayerId;
    },
    bus: C.bus,
    audio: fileAudio,
    micAudio: micAudio,
    bpmEngine: bpmEngine,
    assets: C.assets,
    commit: C.commit,
    selectScene: C.selectScene,
    selectGrungeColor: C.selectGrungeColor,
    addLayer: C.addLayer,
    applyFilterPreset: C.applyFilterPreset,
    loadSet: C.loadSet,
    saveSet: C.saveSet,
    tickAutopilot: C.tickAutopilot,
    applyAutopilotPreset: C.applyAutopilotPreset,
    skipNow: C.skipNow,
    triggerAutoFx: C.triggerAutoFx,
    targetAssetLayer: C.targetAssetLayer,
    tap: doTapTempo,
    scaleBpm: scaleBpm,
  };
})(window.GVJ = window.GVJ || {});
