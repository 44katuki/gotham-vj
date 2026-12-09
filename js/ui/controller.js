/**
 * GOTHAM VJ — contrôleur : point d'entrée, audio (Fichier/Micro + AGC + BPM 12 s),
 * raccourcis clavier 100 % AZERTY + Pavé Numérique (9 FX Pads Hold), boucle principale.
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
    def.textContent = 'Micro / Ligne par défaut';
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
          opt.textContent = device.label || 'Entrée audio ' + index;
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
      .catch(() => {
        syncAudioControls();
      });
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

  // --- Actions Maîtres -----------------------------------------------------

  function toggleAutopilot() {
    const next = !C.state.master.autopilot.on;
    C.resetAutopilotCounters();
    C.commit({ master: { autopilot: { on: next } } });
  }

  function toggleBlackout() {
    C.commit({ master: { blackout: !C.state.master.blackout } });
  }

  function toggleFreeze() {
    C.commit({ master: { freeze: !C.state.master.freeze } });
  }

  function togglePunch() {
    C.commit({ master: { punch: !C.state.master.punch } });
  }

  function toggleBypassFx() {
    C.commit({ master: { bypassFx: !C.state.master.bypassFx } });
  }

  function cycleBlend() {
    const layer = C.selectedLayer();
    if (!layer) return;
    const index = GVJ.BLEND_IDS.indexOf(layer.blend);
    const next = GVJ.BLEND_IDS[(index + 1) % GVJ.BLEND_IDS.length];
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
    const hdrBypass = $('hdr-bypass-fx');
    if (hdrBypass) hdrBypass.classList.toggle('active', C.state.master.bypassFx);
    const hdrBlackout = $('hdr-blackout');
    if (hdrBlackout) hdrBlackout.classList.toggle('active', C.state.master.blackout);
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
    $('audio-name').textContent = activeAudio().sourceLabel;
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

    // 3 carrés plats de confiance BPM
    const conf = typeof confidence === 'number' ? confidence : 0;
    const dots = document.querySelectorAll('#bpm-conf i');
    if (dots.length === 3) {
      dots[0].classList.toggle('on', conf >= 0.25);
      dots[1].classList.toggle('on', conf >= 0.55);
      dots[2].classList.toggle('on', conf >= 0.8);
    }
  }

  function syncMasterControls() {
    const blackout = $('blackout');
    blackout.classList.toggle('active', C.state.master.blackout);
    blackout.setAttribute('aria-pressed', String(C.state.master.blackout));

    const freeze = $('freeze');
    freeze.classList.toggle('active', C.state.master.freeze);
    freeze.setAttribute('aria-pressed', String(C.state.master.freeze));

    const punch = $('punch');
    punch.classList.toggle('active', C.state.master.punch);
    punch.setAttribute('aria-pressed', String(C.state.master.punch));

    const bypass = $('bypass-fx');
    bypass.classList.toggle('active', C.state.master.bypassFx);
    bypass.setAttribute('aria-pressed', String(C.state.master.bypassFx));
  }

  function updateStatus() {
    const channel = C.bus.mode === 'channel';
    const peer = C.bus.hasPeer();
    const syncEl = $('sync-status');
    syncEl.textContent = channel ? 'SYNC : CANAL' : 'SYNC : STORAGE';
    syncEl.classList.toggle('ok', channel);
    syncEl.classList.toggle('warn', !channel);

    const peerEl = $('peer-status');
    peerEl.textContent = peer ? 'LIVE CONNECTÉE' : 'LIVE ABSENTE';
    peerEl.classList.toggle('ok', peer);
    peerEl.classList.toggle('warn', !peer);
  }

  function updateBanner() {
    const message = C.assets.missingLabel();
    const banner = $('banner');
    banner.textContent = message;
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
    const prog = $('ap-progress-fill');
    if (prog) prog.style.transform = 'scaleX(' + C.autopilotProgress().toFixed(3) + ')';
  }

  function render(force) {
    C.syncPanelsUI();
    C.syncAddButtons();
    C.renderLayerList();
    C.renderLayerPanel(Boolean(force));
    syncHeaderUI();
    syncAudioControls();
    syncMasterControls();
  }

  C.render = render;
  C.updateStatus = updateStatus;

  // --- Câblage UI & Raccourcis AZERTY + Numpad -----------------------------

  function wire() {
    $('open-live-btn').addEventListener('click', () => {
      window.open('live.html', 'gotham-vj-live', 'popup=1,width=1280,height=720');
    });

    // Champ rapide DJ EN COURS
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

    $('hdr-bypass-fx').addEventListener('click', toggleBypassFx);
    $('hdr-blackout').addEventListener('click', toggleBlackout);

    // Onglets
    $('tabs').addEventListener('click', (event) => {
      const tab = event.target.closest('.tab');
      if (tab) C.showTab(tab.getAttribute('data-tab'));
    });

    // Aperçu live
    $('preview-toggle').addEventListener('click', () => C.preview.toggle());

    // Autopilote maître + 3 profils + 4 piliers
    $('auto-master').addEventListener('click', toggleAutopilot);
    $('auto-profile-row').addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-profile]');
      if (btn) C.applyAutopilotProfile(btn.getAttribute('data-profile'));
    });
    $('auto-quick-fonds').addEventListener('click', () => {
      const next = !C.state.master.autopilot.fonds;
      C.commit({ master: { autopilot: { fonds: next, on: next || C.state.master.autopilot.on } } });
    });
    $('auto-quick-assets').addEventListener('click', () => {
      const next = !C.state.master.autopilot.assets;
      C.commit({ master: { autopilot: { assets: next, on: next || C.state.master.autopilot.on } } });
    });
    $('auto-quick-filtres').addEventListener('click', () => {
      const next = !C.state.master.autopilot.filtres;
      C.commit({ master: { autopilot: { filtres: next, on: next || C.state.master.autopilot.on } } });
    });
    $('auto-quick-fx').addEventListener('click', () => {
      const next = !C.state.master.autopilot.fx;
      C.commit({ master: { autopilot: { fx: next, on: next || C.state.master.autopilot.on } } });
    });

    // Rack FX automatisation
    $('auto-fx-mode').addEventListener('change', (event) => {
      C.commit({ master: { autopilot: { fxMode: event.target.value } } });
    });
    $('auto-fx-every').addEventListener('change', (event) => {
      C.commit({ master: { autopilot: { fxEveryBeats: Number(event.target.value) } } });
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

    // BPM : ÷2, ×2, TAP, AUTO
    $('bpm-half').addEventListener('click', () => scaleBpm(0.5));
    $('bpm-double').addEventListener('click', () => scaleBpm(2));
    $('bpm-tap').addEventListener('click', doTapTempo);
    $('bpm-auto').addEventListener('click', setAutoBpm);

    // Maîtres
    $('blackout').addEventListener('click', toggleBlackout);
    $('freeze').addEventListener('click', toggleFreeze);
    $('punch').addEventListener('click', togglePunch);
    $('bypass-fx').addEventListener('click', toggleBypassFx);
    window.addEventListener('blur', C.releaseAllHolds);

    // Caméra
    const cameraSelect = $('camera-select');
    if (cameraSelect) {
      cameraSelect.addEventListener('change', () => {
        C.commit({ camera: { deviceId: cameraSelect.value || null } });
      });
    }
    const cameraAllow = $('camera-allow');
    if (cameraAllow) cameraAllow.addEventListener('click', C.allowCamera);

    // Ajout de calques
    $('add-row').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-add]');
      if (button && !button.disabled) C.addLayer(button.getAttribute('data-add'));
    });

    // Sets
    $('set-save').addEventListener('click', C.saveSet);
    $('set-export').addEventListener('click', C.exportSet);
    $('set-import').addEventListener('click', C.importSet);
    $('set-name').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') C.saveSet();
    });

    // Recharger les assets dynamiquement
    $('reload-assets').addEventListener('click', () => {
      loadAssets(true);
      C.bus.send({ type: 'reload-assets' });
    });

    // Texte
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

    // Raccourcis clavier 100 % AZERTY + Pavé Numérique (9 FX Pads Hold)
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

      // Numpad 1..9 : 9 FX Pads en mode Hold (ignorer event.repeat)
      if (NUMPAD_TO_FX[code]) {
        event.preventDefault();
        if (!event.repeat) C.setHold(NUMPAD_TO_FX[code], true);
        return;
      }

      // Bonus Numpad : 0 = Autopilote, . = Blackout, + = Flash Rose court
      if (code === 'Numpad0') {
        event.preventDefault();
        if (!event.repeat) toggleAutopilot();
        return;
      }
      if (code === 'NumpadDecimal') {
        event.preventDefault();
        if (!event.repeat) toggleBlackout();
        return;
      }
      if (code === 'NumpadAdd') {
        event.preventDefault();
        if (!event.repeat) C.triggerAutoFx('flash', 110);
        return;
      }

      // Maj + Digit1..Digit9 : charger Sets 1..9
      if (event.shiftKey && /^Digit[1-9]$/.test(code)) {
        const setIdx = Number(code.charAt(5)) - 1;
        C.loadSet(setIdx);
        event.preventDefault();
        return;
      }

      // Digit1..Digit6 uniquement (sans Maj) : 6 fonds (& é " ' ( - en AZERTY)
      if (!event.shiftKey && /^Digit[1-6]$/.test(code)) {
        const idx = Number(code.charAt(5)) - 1;
        const ids = GVJ.Scenes.ids();
        if (ids[idx]) C.selectScene(ids[idx]);
        event.preventDefault();
        return;
      }

      // Digit0 : masquer / réafficher tous les calques
      if (code === 'Digit0') {
        toggleAllLayers();
        event.preventDefault();
        return;
      }

      if (event.shiftKey) return;

      const key = (event.key || '').toLowerCase();

      // A Z E R T Y : afficher / masquer calques 1 à 6 (haut → bas)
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
      } else if (key === 'm') {
        doTapTempo();
        event.preventDefault();
      } else if (key === 'g') {
        cycleBlend();
        event.preventDefault();
      } else if (key === 'b') {
        toggleBlackout();
        event.preventDefault();
      } else if (key === 'f') {
        toggleFreeze();
        event.preventDefault();
      } else if (key === 'p') {
        togglePunch();
        event.preventDefault();
      } else if (key === 'x') {
        toggleBypassFx();
        event.preventDefault();
      } else if (event.key === 'Delete') {
        const sel = C.selectedLayer();
        if (sel) {
          C.removeLayer(sel.id);
          event.preventDefault();
        }
      }
    });

    // Relâchement Numpad 1..9 : désactive le Hold correspondant
    document.addEventListener('keyup', (event) => {
      const fxId = NUMPAD_TO_FX[event.code || ''];
      if (fxId) C.setHold(fxId, false);
    });
  }

  // --- Boucle principale ---------------------------------------------------

  function pump(now) {
    window.requestAnimationFrame(pump);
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

    const hasMotion = mod.playing || frame.level > 0.002 || frame.bass > 0.002 || frame.bpmMode === 'tap';
    if (hasMotion) {
      C.bus.send({ type: 'audio', f: frame });
    }

    C.tickAutopilot(frame);

    if (now - lastMeter >= METER_MS) {
      lastMeter = now;
      updateMeters(frame, now);
    }

    C.preview.tick(now, hasMotion ? frame : null);
  }

  // --- Chargement des assets & démarrage -----------------------------------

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
  C.buildScenes();

  (function fixUnknownFond() {
    const ids = GVJ.Scenes.ids();
    if (ids.length && ids.indexOf(C.state.scene.id) === -1) C.state.scene.id = ids[0];
  })();

  C.buildTransitionRow();
  C.buildAsciiSizeRow();
  C.buildFilterPresets();
  C.buildLayoutRows();
  C.buildFilterGrid();
  C.buildFxRack();
  C.buildAutopilotBlocks();
  C.buildTextControls();
  C.refreshCameras();
  refreshMics();
  C.refreshSets();
  C.preview.syncButton();
  fileAudio.setAgc(Boolean(C.state.audio.agc));
  micAudio.setAgc(Boolean(C.state.audio.agc));

  wire();
  C.showTab('scenes');
  render(true);
  updateBanner();
  C.bus.start();
  C.sendSnapshot();

  loadAssets(false);
  window.requestAnimationFrame(pump);
  window.setInterval(updateStatus, 500);
  window.addEventListener('beforeunload', () => {
    C.releaseAllHolds();
    micAudio.stop();
    GVJ.saveState(C.state);
  });

  // Point d'entrée de diagnostic (console, tests).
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
    addLayer: C.addLayer,
    applyFilterPreset: C.applyFilterPreset,
    loadSet: C.loadSet,
    saveSet: C.saveSet,
    tickAutopilot: C.tickAutopilot,
    applyAutopilotProfile: C.applyAutopilotProfile,
    triggerAutoFx: C.triggerAutoFx,
    targetAssetLayer: C.targetAssetLayer,
    tap: doTapTempo,
    scaleBpm: scaleBpm,
  };
})(window.GVJ = window.GVJ || {});
