/**
 * GOTHAM VJ — page live V2.0 (rendu plein écran 60 FPS).
 *
 * Pipeline :
 *   1. FOND (Grunge 8 couleurs overlay / Caméra / Vidéos préchargées SUBWAY & SLIME)
 *   2. Les 5 calques mobiles selon `state.layerOrder` (`cyber`, `symboles`, `texte`, `textures`, `filtres`)
 *   3. Grain pur
 *   4. Rack 9 FX Pads (flashs Rose / Blanc / Noir en `overlay` Photoshop)
 */
(function (GVJ) {
  'use strict';

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { alpha: false });
  const camBtn = document.getElementById('live-cam-btn');
  const AUDIO_TIMEOUT_MS = 650;
  const HEARTBEAT_MS = 2000;

  let state = GVJ.loadPersisted() || GVJ.defaultState();
  let lastVersion = state.v;
  let lastControllerId = '';
  let width = 0;
  let height = 0;
  let dpr = 1;
  let pendingBeat = false;
  let failureAt = 0;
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
    drumScore: 0.4,
    vibe: 'groove',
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
    drumScore: 0.4,
    vibe: 'groove',
    beat: false,
    clockBeat: false,
    beatE: 0,
    bpm: 125,
    beatPhase: 0,
    t: 0,
  };

  const bus = new GVJ.SyncBus('live', { onMessage: handleMessage });

  if (GVJ.VideoFond) {
    GVJ.VideoFond.onEnded((fondId) => {
      bus.send({ type: 'video-ended', id: fondId });
    });
  }

  if (camBtn) {
    camBtn.addEventListener('click', () => {
      if (manager.current && typeof manager.current.retryNow === 'function') {
        manager.current.retryNow();
      }
    });
  }

  function syncCameraPermissionButton() {
    if (!camBtn) return;
    const isCam =
      state.layers &&
      state.layers.fond &&
      state.layers.fond.active === 'camera' &&
      manager.current &&
      manager.current.id === 'camera';
    const show = Boolean(isCam && manager.current.hasFailed && !manager.current.isLive);
    camBtn.classList.toggle('visible', show);
  }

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
    if (document.visibilityState === 'visible' && !wakeLock) requestWakeLock();
  });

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
    liveAudio.drumScore += (received.drumScore - liveAudio.drumScore) * k;
    liveAudio.vibe = received.vibe;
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
      return;
    }
    if (msg.type === 'snapshot') {
      const snapshot = GVJ.sanitize(msg.state);
      const newController = Boolean(senderId && lastControllerId && senderId !== lastControllerId);
      if (!newController && snapshot.v < lastVersion) return;
      if (senderId) lastControllerId = senderId;
      state = snapshot;
      lastVersion = state.v;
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
      received.drumScore = typeof frame.drumScore === 'number' ? frame.drumScore : 0.4;
      received.vibe = frame.vibe || 'groove';
      received.beatE = frame.beatE || 0;
      received.bpm = frame.bpm || 125;
      received.beatPhase = frame.beatPhase || 0;
      received.t = frame.t || 0;
      received.at = performance.now();
      if (frame.beat || frame.clockBeat) pendingBeat = true;
    }
  }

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
  }

  function draw(now, dt, audioFrame) {
    const energy = audioFrame && typeof audioFrame.energy === 'number' ? audioFrame.energy : 1;
    const energyFactor = Math.min(2.0, Math.max(0.75, 0.78 + 0.35 * energy));

    const slam = renderer.getZoomSlamTransform();
    const zoom = 1 + slam.zoom;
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

    manager.draw(ctx, state);
    renderer.drawOrderedLayers(ctx, canvas, state, width, height, now, energyFactor);
    ctx.restore();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    grain.draw(ctx);
    renderer.drawFxPads(ctx, canvas, state, width, height, now, audioFrame);
  }

  function frame(dt, now) {
    try {
      const audio = nextAudio(dt, now);
      const activeFond = (state.layers && state.layers.fond && state.layers.fond.active) || 'grunge:rose';
      manager.setScene(activeFond);
      manager.update(dt, audio, state, now / 1000);
      syncCameraPermissionButton();
      renderer.updateReactions(state, audio, dt, now);
      flash.update(now);
      grain.update(dt);
      draw(now, dt, audio);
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

  window.addEventListener('resize', resize);
  resize();

  manager.setScene((state.layers && state.layers.fond && state.layers.fond.active) || 'grunge:rose');
  loop.start();
  draw(performance.now(), 0, null);

  assets.load().then(() => {
    manager.rebuild();
  });

  bus.start();
  bus.send({ type: 'hello' });
  window.setInterval(() => {
    bus.send({ type: 'ping' });
  }, HEARTBEAT_MS);
  requestWakeLock();

  window.GVJ_LIVE = {
    get state() {
      return state;
    },
    get sceneId() {
      return manager.currentId;
    },
    bus: bus,
    assets: assets,
    manager: manager,
    renderer: renderer,
    loop: loop,
    flash: flash,
    budget: budget,
  };
})(window.GVJ = window.GVJ || {});
