/**
 * GOTHAM VJ — page live : rendu plein écran (v0.5.0).
 *
 * S'appuie sur `GVJ.Render` (`js/core/render-utils.js`) pour garantir une
 * fidélité 100 % identique au mini-aperçu du contrôleur :
 *   - dispositions 1 / 4 / 6 / 8 / 9 + animations calibrées (y compris pulse autonome sans audio) ;
 *   - texte avec étirement vertical `scaleY` ;
 *   - 9 FX Pads (Numpad 1–9 + bursts Autopilote FX) sous StrobeBudget ;
 *   - aplats secs sans ombre, zéro mutation de `state.layers`, Wake Lock, heartbeat 2 s.
 */
(function (GVJ) {
  'use strict';

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { alpha: false });
  const AUDIO_TIMEOUT_MS = 650;
  const HEARTBEAT_MS = 2000;
  const PUNCH = 0.015;
  const PUNCH_MS = 200;

  let state = GVJ.loadPersisted() || GVJ.defaultState();
  let lastVersion = state.v;
  let lastControllerId = '';
  let dirty = true;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let pendingBeat = false;
  let failureAt = 0;
  let punchValue = 0;
  let punchAt = -1e9;
  let wakeLock = null;

  const assets = new GVJ.Assets();
  const grain = new GVJ.Grain();
  const budget = new GVJ.Scenes.StrobeBudget();
  const flash = new GVJ.Scenes.FlashGuard(budget);
  const manager = new GVJ.Scenes.manager(canvas, assets);
  const renderer = GVJ.Render.createRenderer(assets, budget, flash);

  const received = {
    level: 0,
    bass: 0,
    mid: 0,
    high: 0,
    energy: 1,
    beatE: 0,
    bpm: 125,
    beatPhase: 0,
    t: 0,
    at: -1e9,
  };
  const liveAudio = {
    level: 0,
    bass: 0,
    mid: 0,
    high: 0,
    energy: 1,
    beat: false,
    clockBeat: false,
    beatE: 0,
    bpm: 125,
    beatPhase: 0,
    t: 0,
  };

  const bus = new GVJ.SyncBus('live', { onMessage: handleMessage });

  // --- Wake Lock silencieux ------------------------------------------------

  function requestWakeLock() {
    try {
      if (navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
        navigator.wakeLock
          .request('screen')
          .then((sentinel) => {
            wakeLock = sentinel;
            if (wakeLock && typeof wakeLock.addEventListener === 'function') {
              wakeLock.addEventListener('release', () => {
                wakeLock = null;
              });
            }
          })
          .catch(() => {});
      }
    } catch (error) {
      /* silencieux */
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !wakeLock) {
      requestWakeLock();
    }
  });

  // --- Audio (sans double lissage) -----------------------------------------

  function nextAudio(dt, now) {
    if (now - received.at > AUDIO_TIMEOUT_MS) {
      pendingBeat = false;
      return null;
    }
    const k = Math.min(1, 1 - Math.exp((-dt * 1000) / 14));
    liveAudio.level += (received.level - liveAudio.level) * k;
    liveAudio.bass += (received.bass - liveAudio.bass) * k;
    liveAudio.mid += (received.mid - liveAudio.mid) * k;
    liveAudio.high += (received.high - liveAudio.high) * k;
    liveAudio.energy += (received.energy - liveAudio.energy) * k;
    liveAudio.beat = pendingBeat;
    liveAudio.clockBeat = pendingBeat;
    liveAudio.beatE = received.beatE;
    liveAudio.bpm = received.bpm;
    liveAudio.beatPhase = received.beatPhase;
    liveAudio.t = received.t;
    pendingBeat = false;
    return liveAudio;
  }

  function handleMessage(msg, meta) {
    const senderId = (meta && meta.instanceId) || '';
    if (msg.type === 'probe' || msg.type === 'hello') {
      bus.send({ type: 'hello' });
      return;
    }
    if (msg.type === 'reload-assets') {
      assets.reload().then(() => {
        renderer.clearCaches();
        manager.rebuild();
        dirty = true;
      });
      return;
    }
    if (msg.type === 'patch') {
      const version = typeof msg.v === 'number' ? msg.v : 0;
      const newController = Boolean(senderId && lastControllerId && senderId !== lastControllerId);
      if (!newController && version <= lastVersion) return;
      if (senderId) lastControllerId = senderId;
      lastVersion = version;
      state.v = version;
      GVJ.applyPatch(state, msg.patch);
      if (msg.patch && Array.isArray(msg.patch.layers)) {
        state = GVJ.sanitize(state);
        renderer.pruneLayerBeat(state.layers);
      }
      dirty = true;
      return;
    }
    if (msg.type === 'snapshot') {
      const snapshot = GVJ.sanitize(msg.state);
      const newController = Boolean(senderId && senderId !== lastControllerId);
      if (!newController && snapshot.v < lastVersion) return;
      if (senderId) lastControllerId = senderId;
      state = snapshot;
      lastVersion = state.v;
      renderer.pruneLayerBeat(state.layers);
      dirty = true;
      return;
    }
    if (msg.type === 'audio') {
      const frame = msg.f;
      if (!frame) return;
      received.level = frame.level || 0;
      received.bass = frame.bass || 0;
      received.mid = frame.mid || 0;
      received.high = frame.high || 0;
      received.energy = typeof frame.energy === 'number' ? frame.energy : 1;
      received.beatE = frame.beatE || 0;
      received.bpm = frame.bpm || 125;
      received.beatPhase = frame.beatPhase || 0;
      received.t = frame.t || 0;
      received.at = performance.now();
      // Prend en compte beat ET clockBeat (breaks et Tap Tempo).
      if (frame.beat || frame.clockBeat) pendingBeat = true;
      return;
    }
    if (msg.type === 'flash') {
      flash.request(performance.now(), GVJ.PALETTE.pink);
      dirty = true;
    }
  }

  // --- Dimensions ----------------------------------------------------------

  function resize() {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    GVJ.dpr = dpr;
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    manager.resize(width, height);
    grain.resize(width, height);
    renderer.ensureFx(width, height);
    dirty = true;
  }

  // --- Rendu ---------------------------------------------------------------

  function hasAnyHoldOrAutoFx() {
    const hold = (state.master && state.master.hold) || {};
    for (let i = 0; i < GVJ.FX_PAD_IDS.length; i += 1) {
      if (hold[GVJ.FX_PAD_IDS[i]]) return true;
    }
    return Boolean(renderer.getActiveAutoFx()) || flash.on;
  }

  function draw(now, dt, audioFrame) {
    const energy = audioFrame && typeof audioFrame.energy === 'number' ? audioFrame.energy : 1;
    const energyFactor = Math.min(2.0, Math.max(0.75, 0.78 + 0.35 * energy));

    const slam = renderer.getZoomSlamTransform();
    const zoom = 1 + punchValue + slam.zoom;
    const rad = (slam.angleDeg * Math.PI) / 180;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';

    ctx.fillStyle = GVJ.PALETTE.black;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    if (zoom !== 1 || rad !== 0) {
      ctx.translate(width / 2, height / 2);
      if (rad !== 0) ctx.rotate(rad);
      ctx.scale(zoom, zoom);
      ctx.translate(-width / 2, -height / 2);
    }

    manager.draw(ctx, state, dt);
    renderer.drawContentLayers(ctx, state, width, height, now, energyFactor);
    renderer.drawFilterLayers(ctx, canvas, state, width, height, now, energyFactor);
    ctx.restore();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    grain.draw(ctx);

    // 9 FX Pads (Hold manuel + Auto-FX + Strobe sous StrobeBudget)
    renderer.drawFxPads(ctx, canvas, state, width, height, now, audioFrame);

    if (state.master.blackout) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
    }
  }

  function frame(dt, now) {
    try {
      if (!state.master.freeze) {
        const audio = nextAudio(dt, now);
        manager.setScene(state.scene.id, state);
        if (state.scene.instant) state.scene.instant = false;
        manager.update(dt, audio, state, now / 1000);

        if (punchValue > 0) {
          const p = (now - punchAt) / PUNCH_MS;
          punchValue = p >= 1 ? 0 : PUNCH * (1 - p);
        }
        if (state.master.punch && audio && audio.beat && !flash.on) {
          punchValue = PUNCH;
          punchAt = now;
        }

        renderer.updateReactions(state, audio, dt, now);
        flash.update(now);
        grain.update(dt);
        draw(now, dt, audio);
        dirty = false;
        return;
      }

      // En FREEZE : les FX Pads, Strobe et Blackout restent instantanément réactifs.
      renderer.updateReactions(state, null, 0, now);
      flash.update(now);
      if (dirty || hasAnyHoldOrAutoFx()) {
        draw(now, 0, null);
        dirty = false;
      }
    } catch (error) {
      if (now - failureAt > 5000) {
        failureAt = now;
        console.warn('[gotham-vj] rendu live :', error);
      }
    }
  }

  const loop = new GVJ.Loop({
    onFrame: frame,
    onQuality: (quality) => manager.setQuality(quality),
  });

  // --- Démarrage -----------------------------------------------------------

  window.addEventListener('resize', resize);
  resize();

  manager.setScene(state.scene.id, state);
  loop.start();
  draw(performance.now(), 0, null);

  assets.load().then(() => {
    manager.rebuild();
    dirty = true;
  });

  bus.start();
  bus.send({ type: 'hello' });
  window.setInterval(() => {
    bus.send({ type: 'ping' });
  }, HEARTBEAT_MS);
  requestWakeLock();

  // Point d'entrée de diagnostic (console, tests).
  window.GVJ_LIVE = {
    get state() {
      return state;
    },
    get sceneId() {
      return manager.currentId;
    },
    get audioFrame() {
      return liveAudio;
    },
    get audioLive() {
      return performance.now() - received.at < AUDIO_TIMEOUT_MS;
    },
    get punch() {
      return punchValue;
    },
    bus: bus,
    assets: assets,
    manager: manager,
    renderer: renderer,
    loop: loop,
    flash: flash,
    budget: budget,
    grain: grain,
  };
})(window.GVJ = window.GVJ || {});
