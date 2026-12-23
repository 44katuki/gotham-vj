/**
 * GOTHAM VJ — V2.0 controller entry point (4-column 100vh console).
 *
 * Keyboard shortcuts (ignored in INPUT / TEXTAREA / SELECT except Escape & Enter):
 *   A / Z / E / R / T / Y : open FILTERS / TEXTURES / TEXT / SYMBOLS / CYBER / BG tab in Col 2
 *   1 / 2 / 3 / 4 / 5     : toggle ON/OFF of FILTERS / TEXTURES / TEXT / SYMBOLS / CYBER (via Digit1..5)
 *   6                     : instant BG cut (via Digit6)
 *   Numpad1..Numpad9      : load presets 1..9 (1=CHILL, 2=MEDIUM, 3=NRV, 4..9=user presets)
 *   Numpad0               : toggle AUTO PRESET (ON/OFF)
 *   Enter                 : toggle master AUTOPILOT (ON/OFF)
 *   Space                 : trigger SKIP NOW
 *   ArrowLeft/Right/Up/Dn : strict HOLD manual LIVE FX (PINK FLASH / WHITE FLASH / GLITCH / INVERT)
 *   Escape                : blur active input
 */
(function (GVJ) {
  'use strict';

  const C = GVJ.Ctrl;
  const $ = C.$;

  const SNAPSHOT_MS = 1200;
  const METER_MS = 50;

  const TAB_KEY_TO_LAYER = {
    a: 'filtres',
    z: 'textures',
    e: 'texte',
    r: 'symboles',
    t: 'cyber',
    y: 'fond',
  };
  const DIGIT_CODE_TO_LAYER = {
    Digit1: 'filtres',
    Digit2: 'textures',
    Digit3: 'texte',
    Digit4: 'symboles',
    Digit5: 'cyber',
  };
  const ARROW_TO_FX = {
    ArrowLeft: 'flash',
    ArrowRight: 'flashWhite',
    ArrowUp: 'glitchCut',
    ArrowDown: 'invert',
  };

  const bpmEngine = new GVJ.Audio.BpmEngine();
  bpmEngine.configure(C.state.audio.bpmMode, C.state.audio.manualBpm);

  const fileAudio = new GVJ.Audio.FileModule({ host: $('audio-host'), bpmEngine: bpmEngine });
  const micAudio = new GVJ.Audio.MicModule({ bpmEngine: bpmEngine });
  const pcMicAudio = new GVJ.Audio.MicModule({ bpmEngine: bpmEngine, preferBuiltinMic: true });
  const systemAudio = new GVJ.Audio.SystemModule({
    bpmEngine: bpmEngine,
    onEnded: () => {
      C.commit({ audio: { mode: 'system', playing: false } });
    },
  });

  let audioSyncLock = false;
  let lastMeter = 0;
  let beatLedUntil = 0;
  let kickLedUntil = 0;
  let pendingPreviewBeat = false;
  let pendingPreviewKick = false;
  let pendingPreviewKickStrength = 0;
  let lastRealKickAt = -1e9;
  const previewFrameBuf = {};
  let lastPumpAt = 0;
  let lastTapMs = 0;

  function activeAudio() {
    if (C.state.audio.mode === 'file') return fileAudio;
    if (C.state.audio.mode === 'system') return systemAudio;
    if (C.state.audio.mode === 'pcmic') return pcMicAudio;
    return micAudio;
  }

  function openLiveWindow() {
    if (C.pausePreviewCameraForLive) C.pausePreviewCameraForLive(4500);
    const win = window.open('live.html', 'gotham-vj-live', 'popup=1,width=1280,height=720');
    if (win && typeof win.focus === 'function') {
      try {
        win.focus();
      } catch (err) {}
    }
  }

  // --- Audio (MP3 / SOUND CARD / PC MIC / PC AUDIO) ------------------------

  function populateAudioSelect(select, inputs, curId, curLabel, defaultLabel, preferFn) {
    if (!select) return;
    select.textContent = '';

    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.dataset.label = '';
    defOpt.textContent = defaultLabel;
    select.appendChild(defOpt);

    const sorted = inputs.slice().sort((a, b) => {
      const ae = preferFn(a) ? 0 : 1;
      const be = preferFn(b) ? 0 : 1;
      return ae - be;
    });
    let idx = 0;
    let preferred = null;
    for (const d of sorted) {
      idx += 1;
      const opt = document.createElement('option');
      opt.value = d.deviceId;
      opt.dataset.label = d.label || '';
      opt.textContent = (d.label || 'INPUT ' + idx).toUpperCase();
      select.appendChild(opt);
      if (!preferred && preferFn(d)) preferred = opt;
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
    } else if (preferred) {
      select.value = preferred.value;
    }
  }

  function refreshAudioInputs() {
    const micSel = $('audio-device-select');
    const pcMicSel = $('pcmic-device-select');
    const curId = C.state.audio.deviceId || '';
    const curLabel = C.state.audio.deviceLabel || '';
    const curPcId = C.state.audio.pcMicDeviceId || '';
    const curPcLabel = C.state.audio.pcMicDeviceLabel || '';

    const isUsb = (d) => GVJ.Audio.isExternalAudioLabel(d.label);
    const isBuiltin = (d) =>
      (typeof GVJ.Audio.isBuiltinMicLabel === 'function' && GVJ.Audio.isBuiltinMicLabel(d.label)) ||
      (d.deviceId === 'default' && !GVJ.Audio.isExternalAudioLabel(d.label));

    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      populateAudioSelect(micSel, [], curId, curLabel, 'AUTO (USB)', isUsb);
      populateAudioSelect(pcMicSel, [], curPcId, curPcLabel, 'AUTO (PC MIC)', isBuiltin);
      return;
    }
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        const inputs = devices.filter((d) => d.kind === 'audioinput');
        populateAudioSelect(micSel, inputs, curId, curLabel, 'AUTO (USB)', isUsb);
        populateAudioSelect(pcMicSel, inputs, curPcId, curPcLabel, 'AUTO (PC MIC)', isBuiltin);
      })
      .catch(() => {
        populateAudioSelect(micSel, [], curId, curLabel, 'AUTO (USB)', isUsb);
        populateAudioSelect(pcMicSel, [], curPcId, curPcLabel, 'AUTO (PC MIC)', isBuiltin);
      });
  }

  function switchAudioMode(mode) {
    if (mode === C.state.audio.mode) return;
    if (mode !== 'file') fileAudio.pause();
    if (mode !== 'mic') micAudio.stop();
    if (mode !== 'pcmic') pcMicAudio.stop();
    if (mode !== 'system') systemAudio.stop();

    if (mode === 'mic') {
      micAudio.setAgc(Boolean(C.state.audio.agc));
      C.commit({ audio: { mode: 'mic', playing: false } });
      refreshAudioInputs();
    } else if (mode === 'pcmic') {
      pcMicAudio.setAgc(Boolean(C.state.audio.agc));
      C.commit({ audio: { mode: 'pcmic', playing: false } });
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
    pcMicAudio.stop();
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

  function togglePcMic() {
    if (pcMicAudio.playing) {
      pcMicAudio.stop();
      C.commit({ audio: { mode: 'pcmic', playing: false } });
      return;
    }
    fileAudio.pause();
    micAudio.stop();
    systemAudio.stop();
    pcMicAudio.setAgc(Boolean(C.state.audio.agc));
    const sel = $('pcmic-device-select');
    const opt = sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null;
    const devId = (sel && sel.value) || C.state.audio.pcMicDeviceId || null;
    const devLabel = (opt && opt.dataset && opt.dataset.label) || C.state.audio.pcMicDeviceLabel || '';

    pcMicAudio
      .start(devId, devLabel)
      .then(() => {
        refreshAudioInputs();
        C.commit({
          audio: {
            mode: 'pcmic',
            playing: true,
            pcMicDeviceId: devId,
            pcMicDeviceLabel: pcMicAudio.deviceLabel || devLabel,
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
    pcMicAudio.stop();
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
    const now = performance.now();
    if (now - lastTapMs > 2000) {
      C.resetBeatCount();
    }
    lastTapMs = now;
    const bpm = bpmEngine.tap(now);
    beatLedUntil = now + 120;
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

  // --- Columns 3 & 4 UI sync -----------------------------------------------

  function updateStatus() {
    const peer = C.bus.hasPeer();
    const popBtn = $('open-live-btn');
    if (popBtn) {
      popBtn.classList.toggle('live-on', peer);
      popBtn.title = peer ? 'LIVE CONNECTED' : 'OPEN LIVE';
    }
  }

  function syncBeatCounterUI(now) {
    const val = $('beat-counter-val');
    const btn = $('beat-counter-btn');
    if (val) val.textContent = String(C.beatCount || 1).padStart(2, '0');
    if (btn) btn.classList.toggle('phrase-flash', now < (C.beatPhraseFlashUntil || 0));
  }

  function syncRightUI() {
    for (const btn of document.querySelectorAll('#fx-live-grid [data-manual-fx]')) {
      const fxKey = btn.getAttribute('data-manual-fx');
      btn.classList.toggle('held', Boolean(C.state.hold && C.state.hold[fxKey]));
    }

    const eVal = typeof C.state.energy === 'number' ? C.state.energy : 55;
    const eSlider = $('energy-slider');
    const eOut = $('energy-out');
    if (eSlider && document.activeElement !== eSlider) eSlider.value = String(eVal);
    if (eOut) eOut.textContent = eVal + '%';

    const autoBtn = $('auto-energy-btn');
    if (autoBtn) {
      autoBtn.textContent = C.state.autoEnergy ? 'AUTO' : 'MANUAL';
      autoBtn.classList.toggle('active', Boolean(C.state.autoEnergy));
    }

    const mVal = typeof C.state.autoEnergyMult === 'number' ? C.state.autoEnergyMult : 1.0;
    const mSlider = $('auto-mult-slider');
    const mOut = $('auto-mult-out');
    const mWrap = $('auto-mult-wrap');
    if (mSlider && document.activeElement !== mSlider) mSlider.value = mVal.toFixed(2);
    if (mOut) mOut.textContent = mVal.toFixed(2) + 'X';
    if (mWrap) mWrap.classList.toggle('dimmed', !C.state.autoEnergy);

    const pcBtn = $('pulse-correction-btn');
    if (pcBtn) {
      pcBtn.classList.toggle('active', !(C.state.general && C.state.general.pulseCorrection === false));
    }

    const mode = C.state.audio.mode;
    $('audio-mode-file').classList.toggle('active', mode === 'file');
    $('audio-mode-mic').classList.toggle('active', mode === 'mic');
    $('audio-mode-pcmic').classList.toggle('active', mode === 'pcmic');
    $('audio-mode-system').classList.toggle('active', mode === 'system');
    $('audio-file-controls').classList.toggle('hidden', mode !== 'file');
    $('audio-mic-controls').classList.toggle('hidden', mode !== 'mic');
    $('audio-pcmic-controls').classList.toggle('hidden', mode !== 'pcmic');
    $('audio-system-controls').classList.toggle('hidden', mode !== 'system');

    const micBtn = $('mic-toggle');
    if (micBtn) {
      micBtn.textContent = micAudio.playing ? 'STOP' : 'START';
      micBtn.classList.toggle('active', micAudio.playing);
    }

    const pcMicBtn = $('pcmic-toggle');
    if (pcMicBtn) {
      pcMicBtn.textContent = pcMicAudio.playing ? 'STOP' : 'START';
      pcMicBtn.classList.toggle('active', pcMicAudio.playing);
    }

    const sysBtn = $('system-toggle');
    if (sysBtn) {
      sysBtn.textContent = systemAudio.playing ? 'STOP' : 'START';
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
    if (nameEl) nameEl.textContent = (activeAudio().sourceLabel || 'STOPPED').toUpperCase();

    syncBpmUI(Math.round(bpmEngine.bpm), bpmEngine.mode, bpmEngine.confidence);
    syncBeatCounterUI(performance.now());
  }

  function syncBpmUI(bpm, mode, confidence) {
    const val = $('bpm-value');
    if (val) val.textContent = String(bpm || 125);
    const lbl = $('bpm-mode-label');
    if (lbl) lbl.textContent = mode === 'tap' ? 'TAP' : 'BPM';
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
    syncBeatCounterUI(now);
    const led = $('bpm-led');
    if (led) led.classList.toggle('beat', now < beatLedUntil);
    const kLed = $('kick-led');
    if (kLed) kLed.classList.toggle('hit', now < kickLedUntil);

    const score = Math.max(0, Math.min(1, C.currentDrumScore || 0));
    const dFill = $('drum-fill');
    if (dFill) dFill.style.transform = 'scaleX(' + score.toFixed(3) + ')';
  }

  function render(force) {
    C.renderLeftRail();
    C.renderCenter(Boolean(force));
    C.renderAutopilot(Boolean(force));
    syncRightUI();
  }

  C.render = render;
  C.updateStatus = updateStatus;
  C.reloadAllAssets = function () {
    loadAssets(true);
    C.bus.send({ type: 'reload-assets' });
  };

  // --- Wiring & Complete Keyboard Shortcuts --------------------------------

  function wire() {
    $('open-live-btn').addEventListener('click', openLiveWindow);

    const masterApBtn = $('autopilot-master-btn');
    if (masterApBtn) {
      masterApBtn.addEventListener('click', () => C.toggleAutopilot());
    }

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

    $('energy-slider').addEventListener('input', (event) => {
      const val = Number(event.target.value);
      C.commit({ energy: val, autoEnergy: false });
    });
    $('auto-energy-btn').addEventListener('click', () => {
      C.commit({ autoEnergy: !C.state.autoEnergy });
    });
    const autoPresetBtn = $('auto-preset-btn');
    if (autoPresetBtn) {
      autoPresetBtn.addEventListener('click', () => {
        C.commit({ autoPreset: !C.state.autoPreset });
      });
    }

    const resetAutoMult = () => C.commit({ autoEnergyMult: 1.0 });
    $('auto-mult-slider').addEventListener('input', (event) => {
      const v = Math.round(Number(event.target.value) * 100) / 100;
      C.commit({ autoEnergyMult: v });
    });
    $('auto-mult-slider').addEventListener('dblclick', resetAutoMult);
    $('auto-mult-head').addEventListener('dblclick', resetAutoMult);

    const pcBtn = $('pulse-correction-btn');
    if (pcBtn) {
      pcBtn.addEventListener('click', () => {
        const cur = !(C.state.general && C.state.general.pulseCorrection === false);
        C.commit({ general: { pulseCorrection: !cur } });
      });
    }

    $('audio-mode-file').addEventListener('click', () => switchAudioMode('file'));
    $('audio-mode-mic').addEventListener('click', () => switchAudioMode('mic'));
    $('audio-mode-pcmic').addEventListener('click', () => switchAudioMode('pcmic'));
    $('audio-mode-system').addEventListener('click', () => switchAudioMode('system'));
    $('mic-toggle').addEventListener('click', toggleSoundcard);
    $('pcmic-toggle').addEventListener('click', togglePcMic);
    $('system-toggle').addEventListener('click', toggleSystemAudio);
    $('audio-device-select').addEventListener('change', () => {
      const sel = $('audio-device-select');
      const opt = sel.options[sel.selectedIndex];
      const devId = sel.value || null;
      const devLabel = (opt && opt.dataset && opt.dataset.label) || '';
      C.commit({ audio: { deviceId: devId, deviceLabel: devLabel } });
      if (micAudio.playing) micAudio.start(devId, devLabel).catch(() => syncRightUI());
    });
    $('pcmic-device-select').addEventListener('change', () => {
      const sel = $('pcmic-device-select');
      const opt = sel.options[sel.selectedIndex];
      const devId = sel.value || null;
      const devLabel = (opt && opt.dataset && opt.dataset.label) || '';
      C.commit({ audio: { pcMicDeviceId: devId, pcMicDeviceLabel: devLabel } });
      if (pcMicAudio.playing) pcMicAudio.start(devId, devLabel).catch(() => syncRightUI());
    });

    $('file-input').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      micAudio.stop();
      pcMicAudio.stop();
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
      pcMicAudio.setAgc(next);
      systemAudio.setAgc(next);
      C.commit({ audio: { agc: next } });
    });

    $('bpm-half').addEventListener('click', () => scaleBpm(0.5));
    $('bpm-double').addEventListener('click', () => scaleBpm(2));
    $('bpm-tap').addEventListener('click', doTapTempo);
    $('bpm-auto').addEventListener('click', setAutoBpm);
    $('beat-counter-btn').addEventListener('click', () => {
      C.resetBeatCount();
      syncBeatCounterUI(performance.now());
    });

    window.addEventListener('blur', C.releaseAllHolds);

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
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
        return;
      }

      // 4 Directional Arrows (strict HOLD for LIVE FX)
      if (ARROW_TO_FX[code]) {
        event.preventDefault();
        if (!event.repeat) C.setHold(ARROW_TO_FX[code], true);
        return;
      }

      // Enter -> Master AUTOPILOT ON/OFF
      if (code === 'Enter') {
        event.preventDefault();
        if (!event.repeat) C.toggleAutopilot();
        return;
      }

      // Space -> SKIP NOW
      if (code === 'Space') {
        event.preventDefault();
        if (!event.repeat) C.skipNow();
        return;
      }

      // Numpad 0 -> AUTO PRESET ON/OFF | Numpad 1..9 -> Load preset 1..9
      if (code === 'Numpad0') {
        event.preventDefault();
        if (!event.repeat) C.commit({ autoPreset: !C.state.autoPreset });
        return;
      }
      if (code.indexOf('Numpad') === 0 && code.length === 7) {
        const num = Number(code.charAt(6));
        if (num >= 1 && num <= 9) {
          event.preventDefault();
          if (!event.repeat) C.loadPresetByIndex(num - 1);
          return;
        }
      }

      // Top row Digit1..Digit6 (works on AZERTY with or without Shift!)
      if (DIGIT_CODE_TO_LAYER[code]) {
        event.preventDefault();
        if (!event.repeat) C.toggleLayerEnabled(DIGIT_CODE_TO_LAYER[code]);
        return;
      }
      if (code === 'Digit6') {
        event.preventDefault();
        if (!event.repeat) C.switchBgNow();
        return;
      }

      if (event.shiftKey) return;

      // A Z E R T Y -> Open corresponding tab in Column 2
      if (TAB_KEY_TO_LAYER[key]) {
        event.preventDefault();
        if (!event.repeat) C.setOpenLayer(TAB_KEY_TO_LAYER[key]);
      }
    });

    document.addEventListener('keyup', (event) => {
      const code = event.code || '';
      if (ARROW_TO_FX[code]) C.setHold(ARROW_TO_FX[code], false);
    });
  }

  // --- Main loop -----------------------------------------------------------

  function tickCore(now, fromRaf) {
    if (now - C.lastSnapshot > SNAPSHOT_MS) C.sendSnapshot();

    const mod = activeAudio();
    const frame = mod.getFrame();

    if (C.state.audio.mode === 'file' && !fileAudio.playing && C.state.audio.playing && !audioSyncLock) {
      audioSyncLock = true;
      C.commit({ audio: { playing: false } });
      audioSyncLock = false;
    }

    if (frame.clockBeat) {
      beatLedUntil = now + 110;
      pendingPreviewBeat = true;
    }
    if (frame.kick) {
      kickLedUntil = now + 115;
      pendingPreviewKick = true;
      pendingPreviewKickStrength = typeof frame.kickStrength === 'number' ? frame.kickStrength : 0.7;
      lastRealKickAt = now;
    }

    const hasRealAudio = Boolean(mod.playing || frame.kick || frame.level > 0.002 || frame.bass > 0.002);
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
      let pvFrame = null;
      if (hasBeatClock) {
        Object.assign(previewFrameBuf, frame);
        previewFrameBuf.beat = Boolean(frame.clockBeat || pendingPreviewBeat);
        previewFrameBuf.clockBeat = Boolean(frame.clockBeat || pendingPreviewBeat);
        previewFrameBuf.kick = Boolean(frame.kick || pendingPreviewKick);
        previewFrameBuf.kickStrength = previewFrameBuf.kick
          ? Math.max(frame.kickStrength || 0, pendingPreviewKickStrength)
          : 0;
        previewFrameBuf.lastKickAt = lastRealKickAt;
        pvFrame = previewFrameBuf;
      }
      if (C.preview.tick(now, pvFrame)) {
        pendingPreviewBeat = false;
        pendingPreviewKick = false;
        pendingPreviewKickStrength = 0;
      }
    }
  }

  function pump(now) {
    window.requestAnimationFrame(pump);
    lastPumpAt = performance.now();
    tickCore(now, true);
  }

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
  fileAudio.setAgc(Boolean(C.state.audio.agc));
  micAudio.setAgc(Boolean(C.state.audio.agc));
  pcMicAudio.setAgc(Boolean(C.state.audio.agc));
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
    pcMicAudio.stop();
    systemAudio.stop();
    if (GVJ.CameraPool) GVJ.CameraPool.release('unload');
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
    pcMicAudio: pcMicAudio,
    systemAudio: systemAudio,
  };
})(window.GVJ = window.GVJ || {});
