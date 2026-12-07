/**
 * GOTHAM VJ — page live : rendu plein écran.
 *
 * Seule page qui dessine les scènes. Elle applique l'état reçu du contrôleur,
 * lisse les frames audio (attaque 50 ms / relâchement 400 ms) et bascule en
 * mode autonome (LFO lentes) dès que le contrôleur se tait.
 *
 * Ordre des couches, du bas vers le haut :
 *   1. scène active      2. logo        3. symbole       4. texte
 *   5. grain + vignette  6. blackout
 */
(function (GVJ) {
  'use strict';

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { alpha: false });
  const SMOOTH_MS = 600;

  let state = GVJ.loadPersisted() || GVJ.defaultState();
  let lastVersion = state.v;
  let dirty = true;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let textValue = '';
  let textRevealAt = -1e9;
  let pendingBeat = false;
  let failureAt = 0;

  const assets = new GVJ.Assets();
  const grain = new GVJ.Grain();
  /** Silhouettes teintées, recalculées seulement si l'échelle change. */
  const tintCache = new Map();
  const flash = new GVJ.Scenes.FlashGuard();
  const manager = new GVJ.Scenes.manager(canvas, assets);

  const received = { level: 0, bass: 0, mid: 0, high: 0, beatE: 0, t: 0, at: -1e9 };
  const smoothed = { level: 0, bass: 0, mid: 0, high: 0, beat: false, beatE: 0, t: 0 };
  const smooths = {
    level: new GVJ.Audio.Smoother(50, 400),
    bass: new GVJ.Audio.Smoother(50, 400),
    mid: new GVJ.Audio.Smoother(50, 400),
    high: new GVJ.Audio.Smoother(50, 400),
  };

  const bus = new GVJ.SyncBus('live', {
    onMessage: handleMessage,
  });

  // --- Audio ---------------------------------------------------------------

  /**
   * Frame lissée à passer aux scènes, ou null si le contrôleur ne parle plus.
   * @param {number} dt
   * @param {number} now
   */
  function nextAudio(dt, now) {
    if (now - received.at > SMOOTH_MS) {
      pendingBeat = false;
      return null;
    }
    smoothed.level = smooths.level.push(received.level, dt);
    smoothed.bass = smooths.bass.push(received.bass, dt);
    smoothed.mid = smooths.mid.push(received.mid, dt);
    smoothed.high = smooths.high.push(received.high, dt);
    smoothed.beat = pendingBeat;
    smoothed.beatE = received.beatE;
    smoothed.t = received.t;
    pendingBeat = false;
    return smoothed;
  }

  /** @param {any} msg */
  function handleMessage(msg) {
    if (msg.type === 'probe') {
      bus.send({ type: 'hello' });
      return;
    }
    if (msg.type === 'patch') {
      const version = typeof msg.v === 'number' ? msg.v : 0;
      if (version <= lastVersion) return;
      lastVersion = version;
      state.v = version;
      GVJ.applyPatch(state, msg.patch);
      dirty = true;
      return;
    }
    if (msg.type === 'snapshot') {
      const snapshot = GVJ.sanitize(msg.state);
      if (snapshot.v < lastVersion) return;
      state = snapshot;
      lastVersion = state.v;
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
      received.beatE = frame.beatE || 0;
      received.t = frame.t || 0;
      received.at = performance.now();
      if (frame.beat) pendingBeat = true;
      return;
    }
    if (msg.type === 'flash') {
      flash.request(performance.now(), GVJ.PALETTE.pink);
      dirty = true;
    }
  }

  // --- Rendu ---------------------------------------------------------------

  function resize() {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    GVJ.dpr = dpr;
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    manager.resize(width, height);
    grain.resize(width, height);
    dirty = true;
  }

  /**
   * Les logos GOTHAM sont noirs sur fond transparent : sur du noir ils
   * disparaîtraient. On garde la forme (alpha) et on la remplit de blanc.
   * @param {HTMLImageElement} img
   * @param {string} id
   * @param {number} dw
   * @param {number} dh
   */
  function silhouette(img, id, dw, dh) {
    const key = id + '|' + Math.round(dw) + 'x' + Math.round(dh);
    const cached = tintCache.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(dw));
    canvas.height = Math.max(1, Math.round(dh));
    const ctx2 = canvas.getContext('2d');
    ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx2.globalCompositeOperation = 'source-in';
    ctx2.fillStyle = GVJ.PALETTE.white;
    ctx2.fillRect(0, 0, canvas.width, canvas.height);
    if (tintCache.size > 16) tintCache.clear();
    tintCache.set(key, canvas);
    return canvas;
  }

  function drawLayer(layer) {
    if (!layer.asset) return;
    const img = assets.image(layer.asset);
    if (!img) return;
    const info = assets.info(layer.asset);
    const dh = height * layer.scale;
    const dw = dh * (img.width / img.height);
    const margin = Math.min(width, height) * 0.05;
    let x = (width - dw) / 2;
    let y = (height - dh) / 2;
    if (layer.pos === 'tl') {
      x = margin;
      y = margin;
    } else if (layer.pos === 'tr') {
      x = width - dw - margin;
      y = margin;
    } else if (layer.pos === 'bl') {
      x = margin;
      y = height - dh - margin;
    } else if (layer.pos === 'br') {
      x = width - dw - margin;
      y = height - dh - margin;
    }
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    if (!info.alpha && info.dark) {
      // Image sur fond noir opaque : `lighten` efface le carré noir.
      ctx.globalCompositeOperation = 'lighten';
      ctx.drawImage(img, x, y, dw, dh);
    } else if (info.alpha && info.dark) {
      // Encre noire sur fond transparent : silhouette blanche, halo rose.
      const shape = silhouette(img, layer.asset, dw, dh);
      ctx.shadowColor = GVJ.PALETTE.pink;
      ctx.shadowBlur = dh * 0.08;
      ctx.drawImage(shape, x, y, dw, dh);
    } else {
      ctx.drawImage(img, x, y, dw, dh);
    }
    ctx.restore();
  }

  function drawText(now) {
    const content = state.text.content;
    if (!content) {
      textValue = '';
      return;
    }
    if (content !== textValue) {
      textValue = content;
      textRevealAt = now;
    }

    let size = height * 0.085 * state.text.size;
    ctx.save();
    ctx.font = '500 ' + size + 'px ' + GVJ.FONT_STACK;
    if ('letterSpacing' in ctx) ctx.letterSpacing = size * 0.16 + 'px';
    const measured = ctx.measureText(content).width;
    const maxWidth = width * 0.9;
    if (measured > maxWidth) {
      size = size * (maxWidth / measured);
      ctx.font = '500 ' + size + 'px ' + GVJ.FONT_STACK;
      if ('letterSpacing' in ctx) ctx.letterSpacing = size * 0.16 + 'px';
    }

    const reveal = Math.min(1, (now - textRevealAt) / 520);
    const eased = reveal * reveal * (3 - 2 * reveal);
    const baselineY = height * 0.88;

    ctx.translate(width / 2, baselineY);
    ctx.scale(1, 1.15);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = GVJ.PALETTE.white;
    ctx.shadowColor = GVJ.PALETTE.pink;
    ctx.shadowBlur = size * 0.42;

    const textWidth = ctx.measureText(content).width;
    ctx.beginPath();
    ctx.rect(-textWidth, -size * 1.9, textWidth * 2 * eased, size * 3.4);
    ctx.clip();
    if (reveal < 1) ctx.filter = 'blur(' + (1 - reveal) * 6 + 'px)';
    ctx.fillText(content, 0, 0);
    ctx.restore();
  }

  /**
   * @param {number} now
   * @param {number} dt
   */
  function draw(now, dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';

    ctx.fillStyle = GVJ.PALETTE.black;
    ctx.fillRect(0, 0, width, height);

    manager.draw(ctx, state, dt);
    flash.draw(ctx, width, height);
    drawLayer(state.logo);
    drawLayer(state.symbol);
    drawText(now);
    grain.draw(ctx);

    if (state.master.blackout) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
    }
  }

  /**
   * @param {number} dt
   * @param {number} now
   */
  function frame(dt, now) {
    try {
      if (!state.master.freeze) {
        const audio = nextAudio(dt, now);
        manager.setScene(state.scene.id, state);
        manager.update(dt, audio, state, now / 1000);
        flash.update(now);
        if (audio && audio.beat && state.scene.id === 'strobe') {
          const probability = 0.15 + (state.reactivity / 100) * 0.85;
          if (Math.random() < probability) {
            flash.request(now, Math.random() < 0.5 ? GVJ.PALETTE.white : GVJ.PALETTE.pink);
          }
        }
        grain.update(dt);
        draw(now, dt);
        dirty = false;
        return;
      }
      // Freeze : l'image reste, le grain est figé aussi. On ne redessine que
      // si un changement (blackout) doit apparaître.
      if (dirty) {
        draw(now, 0);
        dirty = false;
      }
    } catch (error) {
      // Jamais d'écran blanc : on garde le dernier rendu valide, on prévient
      // la console au plus toutes les 5 secondes.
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

  // Affichage immédiat du dernier état persisté, avant même les assets.
  manager.setScene(state.scene.id, state);
  loop.start();
  draw(performance.now(), 0);

  assets.load().then(() => {
    manager.rebuild();
    dirty = true;
    document.body.classList.toggle('no-assets', !assets.hasManifest || assets.missing.length > 0);
  });

  bus.start();
  bus.send({ type: 'hello' });

  // Point d'entrée de diagnostic (console, tests). Aucun impact sur le rendu.
  window.GVJ_LIVE = {
    get state() {
      return state;
    },
    get sceneId() {
      return manager.currentId;
    },
    get audioFrame() {
      return smoothed;
    },
    get audioLive() {
      return performance.now() - received.at < SMOOTH_MS;
    },
    bus: bus,
    assets: assets,
    manager: manager,
    loop: loop,
    flash: flash,
    grain: grain,
  };
})(window.GVJ = window.GVJ || {});
