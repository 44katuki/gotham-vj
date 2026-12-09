/**
 * GOTHAM VJ — point d'entrée contrôleur V2.0 (100 % AUTOPILOT · 3 colonnes fixes).
 *
 * Colonne droite :
 *   1. Aperçu live 16:9 + icône pop-out fenêtre live [L]
 *   2. Slider maître Énergie (CALME 0 % ↔ ÉNERGIQUE 100 %) + AUTO ÉNERGIE + CHILL/GROOVE/KICKS
 *   3. Audio (CARTE SON / TABLE PCM 48 kHz FFT 1024 par défaut + FICHIER) & BPM
 *
 * Raccourcis clavier (AZERTY + Numpad) :
 *   L          : ouvrir / ramener la fenêtre live
 *   NUM 1–9    : 9 FX Pads (maintenir)
 *   A Z E R T  : ON / OFF des 5 calques mobiles (de haut en bas)
 *   ESPACE     : Play / Pause (mode fichier)
 *   M          : Tap Tempo
 *   ÉCHAP      : quitter un champ ou fermer l'onglet central (×)
 */
(function (GVJ) {
  'use strict';

  const C = GVJ.Ctrl;
  const $ = C.$;

  const SNAPSHOT_MS = 1200;
  const METER_MS = 50;
  const AZERTY_KEYS = ['a', 'z', 'e', 'r', 't'];
  // 4 FX LIVE 100 % manuels mappés sur les 4 flèches directionnelles (plus de Numpad pour ces 4 effets)
  const ARROW_TO_FX = {
    ArrowUp: 'flash',
    ArrowRight: 'flashWhite',
    ArrowDown: 'glitchCut',
    ArrowLeft: 'invert',
  };
  const NUMPAD_TO_FX = {
    Numpad3: 'strobe',
    Numpad6: 'zoomSlam',
    Numpad7: 'miroir',
    Numpad8: 'duotone',
    Numpad9: 'blackCut',
  };

  const bpmEngine = new GVJ.Audio.BpmEngine();
  bpmEngine.configure(C.state.audio.bpmMode, C.state.audio.manualBpm);

  const fileAudio = new GVJ.Audio.FileModule({ host: $('audio-host'), bpmEngine: bpmEngine });
  const micAudio = new GVJ.Audio.MicModule({ bpmEngine: bpmEngine });
  const systemAudio = new GVJ.Audio.SystemModule({
    bpmEngine: bpmEngine,
    onEnded: () => {
      C.commit({ audio: { mode: 'system', playing: false } });
    },
  });

  let audioSyncLock = false;
  let lastMeter = 0;
  let beatLedUntil = 0;
  let lastPumpAt = 0;

  function activeAudio() {
    if (C.state.audio.mode === 'file') return fileAudio;
    if (C.state.audio.mode === 'system') return systemAudio;
    return micAudio;
  }

  function openLiveWindow() {
    const win = window.open('live.html', 'gotham-vj-live', 'popup=1,width=1280,height=720');
    if (win && typeof win.focus === 'function') {
      try {
        win.focus();
      } catch (err) {}
    }
  }

  // --- Audio (CARTE SON / TABLE par défaut + FICHIER) ----------------------

  function refreshAudioInputs() {
    const select = $('audio-device-select');
    if (!select) return;
    const curId = C.state.audio.deviceId || '';
    const curLabel = C.state.audio.deviceLabel || '';
    select.textContent = '';

    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.dataset.label = '';
    defOpt.textContent = 'AUTO (USB / TABLE)';
    select.appendChild(defOpt);

    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        const inputs = devices.filter((d) => d.kind === 'audioinput');
        // Trier : interfaces USB / Line In en premier avant les micros intégrés
        inputs.sort((a, b) => {
          const ae = GVJ.Audio.isExternalAudioLabel(a.label) ? 0 : 1;
          const be = GVJ.Audio.isExternalAudioLabel(b.label) ? 0 : 1;
          return ae - be;
        });
        let idx = 0;
        let preferredUsb = null;
        for (const d of inputs) {
          idx += 1;
          const opt = document.createElement('option');
          opt.value = d.deviceId;
          opt.dataset.label = d.label || '';
          opt.textContent = (d.label || 'ENTRÉE AUDIO ' + idx).toUpperCase();
          select.appendChild(opt);
          if (!preferredUsb && GVJ.Audio.isExternalAudioLabel(d.label)) {
            preferredUsb = opt;
          }
        }
        if (curLabel) {
          const match = Array.from(select.options).find((o) => o.dataset.label === curLabel);
          if (match) {
            select.value = match.value;
            return;
          }
        }
        if (curId) {
          select.value = curId;
        } else if (preferredUsb) {
          select.value = preferredUsb.value;
        }
      })
      .catch(() => {});
  }

  function switchAudioMode(mode) {
    if (mode === C.state.audio.mode) return;
    // Couper systématiquement les autres sources audio avant de basculer
    if (mode !== 'file') fileAudio.pause();
    if (mode !== 'mic') micAudio.stop();
    if (mode !== 'system') systemAudio.stop();

    if (mode === 'mic') {
      micAudio.setAgc(Boolean(C.state.audio.agc));
      C.commit({ audio: { mode: 'mic', playing: false } });
      refreshAudioInputs();
    } else if (mode === 'system') {
      systemAudio.setAgc(Boolean(C.state.audio.agc));
      C.commit({ audio: { mode: 'system', playing: false } });
    } else {
      fileAudio.setAgc(Boolean(C.state.audio.agc));
      C.commit({ audio: { mode: 'file', playing: fileAudio.playing } });
    }
  }

  function toggleSoundcard() {
    if (micAudio.playing) {
      micAudio.stop();
      C.commit({ audio: { mode: 'mic', playing: false } });
      return;
    }
    fileAudio.pause();
    systemAudio.stop();
    micAudio.setAgc(Boolean(C.state.audio.agc));
    const sel = $('audio-device-select');
    const opt = sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
    const devId = (sel && sel.value) || C.state.audio.deviceId || null;
    const devLabel = (opt && opt.dataset && opt.dataset.label) || C.state.audio.deviceLabel || '';

    micAudio
      .start(devId, devLabel)
      .then(() => {
        refreshAudioInputs();
        C.commit({
          audio: {
            mode: 'mic',
            playing: true,
            deviceId: devId,
            deviceLabel: micAudio.deviceLabel || devLabel,
          },
        });
      })
      .catch(() => {
        syncRightUI();
      });
  }

  function toggleSystemAudio() {
    if (systemAudio.playing) {
      systemAudio.stop();
      C.commit({ audio: { mode: 'system', playing: false } });
      return;
    }
    fileAudio.pause();
    micAudio.stop();
    systemAudio.setAgc(Boolean(C.state.audio.agc));
    systemAudio
      .start()
      .then(() => {
        C.commit({ audio: { mode: 'system', playing: true } });
      })
      .catch(() => {
        syncRightUI();
      });
  }

  function togglePlay() {
    if (C.state.audio.mode !== 'file') return;
    fileAudio.toggle().then(() => {
      C.commit({ audio: { playing: fileAudio.playing } });
    });
  }

  function doTapTempo() {
    const bpm = bpmEngine.tap(performance.now());
    beatLedUntil = performance.now() + 120;
    C.commit({ audio: { bpmMode: 'tap', manualBpm: bpm } });
  }

  function setAutoBpm() {
    bpmEngine.setAutoMode();
    C.commit({ audio: { bpmMode: 'auto', manualBpm: Math.round(bpmEngine.bpm) } });
  }

  function scaleBpm(factor) {
    const bpm = bpmEngine.scaleBpm(factor);
    C.commit({ audio: { bpmMode: bpmEngine.mode, manualBpm: bpm } });
  }

  // --- Synchronisation UI colonne droite & statuts -------------------------

  function updateStatus() {
    const channel = C.bus.mode === 'channel';
    const peer = C.bus.hasPeer();

    const popBtn = $('open-live-btn');
    if (popBtn) {
      popBtn.classList.toggle('live-on', peer);
      const lbl = popBtn.querySelector('.live-pop-label');
      if (lbl) lbl.textContent = peer ? 'LIVE ON' : 'LIVE OFF';
    }
    const syncDot = $('sync-pill');
    if (syncDot) {
      syncDot.textContent = channel ? 'SYNC CANAL' : 'SYNC LOCAL';
      syncDot.classList.toggle('ok', channel);
    }
  }

  function syncRightUI() {
    // 4 FX LIVE manuels (HOLD strict, jamais touchés par l'autopilote)
    for (const btn of document.querySelectorAll('#fx-live-grid [data-manual-fx]')) {
      const fxKey = btn.getAttribute('data-manual-fx');
      btn.classList.toggle('held', Boolean(C.state.hold && C.state.hold[fxKey]));
    }

    // Slider maître Énergie + AUTO ÉNERGIE
    const eVal = typeof C.state.energy === 'number' ? C.state.energy : 50;
    const eSlider = $('energy-slider');
    const eOut = $('energy-out');
    if (eSlider && document.activeElement !== eSlider) eSlider.value = String(eVal);
    if (eOut) {
      const tag = eVal < 30 ? 'CALME' : eVal >= 70 ? 'ÉNERGIQUE' : 'CROISIÈRE';
      eOut.textContent = eVal + ' % · ' + tag;
    }
    const autoBtn = $('auto-energy-btn');
    if (autoBtn) {
      autoBtn.textContent = C.state.autoEnergy ? 'AUTO ÉNERGIE : ON' : 'AUTO ÉNERGIE : OFF';
      autoBtn.classList.toggle('active', Boolean(C.state.autoEnergy));
    }

    // Audio 3 sources : MP3 / CARTE SON / AUDIO PC
    const mode = C.state.audio.mode;
    $('audio-mode-file').classList.toggle('active', mode === 'file');
    $('audio-mode-mic').classList.toggle('active', mode === 'mic');
    $('audio-mode-system').classList.toggle('active', mode === 'system');
    $('audio-file-controls').classList.toggle('hidden', mode !== 'file');
    $('audio-mic-controls').classList.toggle('hidden', mode !== 'mic');
    $('audio-system-controls').classList.toggle('hidden', mode !== 'system');

    const micBtn = $('mic-toggle');
    if (micBtn) {
      micBtn.textContent = micAudio.playing ? 'COUPER' : 'ACTIVER';
      micBtn.classList.toggle('active', micAudio.playing);
    }

    const sysBtn = $('system-toggle');
    if (sysBtn) {
      sysBtn.textContent = systemAudio.playing ? 'COUPER AUDIO PC' : 'ACTIVER AUDIO PC';
      sysBtn.classList.toggle('active', systemAudio.playing);
    }

    const playBtn = $('play');
    if (playBtn) {
      playBtn.textContent = fileAudio.playing ? 'PAUSE' : 'PLAY';
      playBtn.classList.toggle('active', fileAudio.playing);
    }
    const loopBtn = $('loop');
    if (loopBtn) loopBtn.classList.toggle('active', C.state.audio.loop);

    const agcBtn = $('audio-agc');
    if (agcBtn) agcBtn.classList.toggle('active', Boolean(C.state.audio.agc));

    const nameEl = $('audio-name');
    if (nameEl) nameEl.textContent = (activeAudio().sourceLabel || 'AUCUNE SOURCE').toUpperCase();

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

  function updateMeters(frame, now) {
    $('level-bar').style.transform = 'scaleX(' + Math.min(1, frame.level || 0).toFixed(3) + ')';
    $('gauge-bass').style.transform = 'scaleY(' + Math.min(1, frame.bass || 0).toFixed(3) + ')';
    $('gauge-mid').style.transform = 'scaleY(' + Math.min(1, frame.mid || 0).toFixed(3) + ')';
    $('gauge-high').style.transform = 'scaleY(' + Math.min(1, frame.high || 0).toFixed(3) + ')';

    syncBpmUI(frame.bpm, frame.bpmMode, frame.bpmConfidence);
    const led = $('bpm-led');
    if (led) led.classList.toggle('beat', now < beatLedUntil);

    // Indicateur CHILL / GROOVE / KICKS + barre DRUMS
    const vibe = C.currentVibe;
    const score = Math.max(0, Math.min(1, C.currentDrumScore || 0));
    const vBadge = $('vibe-badge');
    if (vBadge) {
      vBadge.textContent = vibe === 'peak' ? 'KICKS' : vibe === 'groove' ? 'GROOVE' : 'CHILL';
      vBadge.classList.toggle('peak', vibe === 'peak');
      vBadge.classList.toggle('groove', vibe === 'groove');
    }
    const dFill = $('drum-fill');
    if (dFill) dFill.style.transform = 'scaleX(' + score.toFixed(3) + ')';
    const dPct = $('drum-pct');
    if (dPct) dPct.textContent = 'DRUMS ' + Math.round(score * 100) + ' %';
  }

  function render(force) {
    C.renderLeftRail();
    C.renderCenter(Boolean(force));
    syncRightUI();
  }

  C.render = render;
  C.updateStatus = updateStatus;
  C.reloadAllAssets = function () {
    loadAssets(true);
    C.bus.send({ type: 'reload-assets' });
  };

  // --- Câblage UI & Raccourcis AZERTY + Numpad -----------------------------

  function wire() {
    $('open-live-btn').addEventListener('click', openLiveWindow);
    $('preview-toggle').addEventListener('click', () => C.preview.toggle());

    // 4 pads FX LIVE (MANUEL · HOLD strict)
    for (const btn of document.querySelectorAll('#fx-live-grid [data-manual-fx]')) {
      const fxKey = btn.getAttribute('data-manual-fx');
      btn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        if (btn.setPointerCapture) {
          try {
            btn.setPointerCapture(event.pointerId);
          } catch (err) {}
        }
        C.setHold(fxKey, true);
      });
      const release = () => C.setHold(fxKey, false);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
    }

    // Slider maître Énergie + AUTO ÉNERGIE
    $('energy-slider').addEventListener('input', (event) => {
      const val = Number(event.target.value);
      // Si l'opérateur bouge le slider à la main, désactive AUTO ÉNERGIE pour qu'il garde le contrôle
      C.commit({ energy: val, autoEnergy: false });
    });
    $('auto-energy-btn').addEventListener('click', () => {
      C.commit({ autoEnergy: !C.state.autoEnergy });
    });

    // Audio 3 sources : MP3 / CARTE SON / AUDIO PC
    $('audio-mode-file').addEventListener('click', () => switchAudioMode('file'));
    $('audio-mode-mic').addEventListener('click', () => switchAudioMode('mic'));
    $('audio-mode-system').addEventListener('click', () => switchAudioMode('system'));
    $('mic-toggle').addEventListener('click', toggleSoundcard);
    $('system-toggle').addEventListener('click', toggleSystemAudio);
    $('audio-device-select').addEventListener('change', () => {
      const sel = $('audio-device-select');
      const opt = sel.options[sel.selectedIndex];
      const devId = sel.value || null;
      const devLabel = (opt && opt.dataset && opt.dataset.label) || '';
      C.commit({ audio: { deviceId: devId, deviceLabel: devLabel } });
      if (micAudio.playing) micAudio.start(devId, devLabel).catch(() => syncRightUI());
    });

    $('file-input').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      micAudio.stop();
      systemAudio.stop();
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
      systemAudio.setAgc(next);
      C.commit({ audio: { agc: next } });
    });

    $('bpm-half').addEventListener('click', () => scaleBpm(0.5));
    $('bpm-double').addEventListener('click', () => scaleBpm(2));
    $('bpm-tap').addEventListener('click', doTapTempo);
    $('bpm-auto').addEventListener('click', setAutoBpm);

    window.addEventListener('blur', C.releaseAllHolds);

    // Raccourcis clavier (Flèches FX LIVE + AZERTY + Numpad)
    document.addEventListener('keydown', (event) => {
      const target = event.target;
      const typing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (typing) {
        if (event.key === 'Escape') target.blur();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const code = event.code || '';
      const key = (event.key || '').toLowerCase();

      if (event.key === 'Escape') {
        C.closeLayerView();
        return;
      }

      // 4 flèches directionnelles : FX LIVE (MANUEL · HOLD strict, empêche le scroll)
      if (ARROW_TO_FX[code]) {
        event.preventDefault();
        if (!event.repeat) C.setHold(ARROW_TO_FX[code], true);
        return;
      }

      // Numpad restants : FX Pads Hold (hors les 4 déplacés sur les flèches)
      if (NUMPAD_TO_FX[code]) {
        if (!event.repeat) C.setHold(NUMPAD_TO_FX[code], true);
        event.preventDefault();
        return;
      }

      if (event.shiftKey) return;

      // A Z E R T : activer / couper les 5 calques mobiles (du haut vers le bas)
      const idx = AZERTY_KEYS.indexOf(key);
      if (idx >= 0) {
        C.toggleLayerByVisualIndex(idx);
        event.preventDefault();
        return;
      }

      if (key === 'l') {
        openLiveWindow();
        event.preventDefault();
      } else if (code === 'Space' || key === ' ') {
        if (C.state.audio.mode === 'file') togglePlay();
        event.preventDefault();
      } else if (key === 'm') {
        doTapTempo();
        event.preventDefault();
      }
    });

    document.addEventListener('keyup', (event) => {
      const code = event.code || '';
      if (ARROW_TO_FX[code]) C.setHold(ARROW_TO_FX[code], false);
      if (NUMPAD_TO_FX[code]) C.setHold(NUMPAD_TO_FX[code], false);
    });
  }

  // --- Boucle principale (avec maintien en arrière-plan) -------------------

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

    // Distinction stricte entre signal audio réel et Tap Tempo silencieux
    const hasRealAudio = Boolean(mod.playing || frame.level > 0.002 || frame.bass > 0.002);
    const hasBeatClock = Boolean(hasRealAudio || frame.bpmMode === 'tap');

    if (hasBeatClock) {
      C.bus.send({ type: 'audio', f: frame });
    }

    C.tickAutopilot(frame, hasRealAudio, hasBeatClock);

    if (fromRaf) {
      if (now - lastMeter >= METER_MS) {
        lastMeter = now;
        updateMeters(frame, now);
      }
      C.preview.tick(now, hasBeatClock ? frame : null);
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
      C.ensureDefaultAssets();
      render(true);
    });
  }

  C.assets.read();
  refreshAudioInputs();
  C.preview.syncButton();
  fileAudio.setAgc(Boolean(C.state.audio.agc));
  micAudio.setAgc(Boolean(C.state.audio.agc));
  systemAudio.setAgc(Boolean(C.state.audio.agc));

  wire();
  render(true);
  C.bus.start();
  C.sendSnapshot();

  loadAssets(false);
  window.requestAnimationFrame(pump);
  window.setInterval(updateStatus, 500);
  window.setInterval(() => {
    const now = performance.now();
    if (now - lastPumpAt > 250) {
      tickCore(now, false);
    }
  }, 200);
  window.addEventListener('beforeunload', () => {
    C.releaseAllHolds();
    micAudio.stop();
    systemAudio.stop();
    GVJ.saveState(C.state);
  });

  window.GVJ_CONTROLLER = {
    get state() {
      return C.state;
    },
    get openLayer() {
      return C.openLayer;
    },
    bus: C.bus,
    assets: C.assets,
    bpmEngine: bpmEngine,
    fileAudio: fileAudio,
    micAudio: micAudio,
    systemAudio: systemAudio,
  };
})(window.GVJ = window.GVJ || {});
