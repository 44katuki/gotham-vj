/**
 * GOTHAM VJ — page live : rendu plein écran (v0.4.0).
 *
 * Ordre de rendu : fond → couches non-filtres (bas → haut) → couches filtres
 * (sauf si `master.bypassFx`) → grain 12 fps + vignette → hold (invert / flash)
 * → strobe (sous StrobeBudget) → blackout.
 *
 * Aplats secs en projection : zéro `shadowBlur` / `shadowColor` sur les textes
 * et logos (les filtres `halation` et `bloom` restent optionnels dans la pile).
 * Aucune mutation de `state.layers` pendant le rendu.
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

  /** @type {Map<string, {pulseAt:number, glitchAt:number, strobeUntil:number, flashUntil:number, flashSlot:number, phase:number, revealAt:number, lastContent:string}>} */
  const layerBeat = new Map();
  /** Cache sprites teintés : clé `id|color|w|h` (aucune allocation par frame). */
  const tintCache = new Map();
  /** Cache masques teintés : clé `id|color`. */
  const maskSpriteCache = new Map();
  /** Textures de filtre réduites à la taille écran. */
  const textureCache = new Map();

  /** Géométrie temporaire réutilisée : aucune mutation de `state.layers`. */
  const tempGeom = { x: 0, y: 0, w: 0, h: 0 };

  const LAYOUT_CELLS = {
    un: [[0.5, 0.5, 1]],
    coins: [
      [0.15, 0.17, 0.42],
      [0.85, 0.17, 0.42],
      [0.15, 0.83, 0.42],
      [0.85, 0.83, 0.42],
    ],
    six: [
      [0.18, 0.25, 0.34],
      [0.5, 0.25, 0.34],
      [0.82, 0.25, 0.34],
      [0.18, 0.75, 0.34],
      [0.5, 0.75, 0.34],
      [0.82, 0.75, 0.34],
    ],
    huit: [
      [0.12, 0.24, 0.28],
      [0.37, 0.24, 0.28],
      [0.63, 0.24, 0.28],
      [0.88, 0.24, 0.28],
      [0.12, 0.76, 0.28],
      [0.37, 0.76, 0.28],
      [0.63, 0.76, 0.28],
      [0.88, 0.76, 0.28],
    ],
    neuf: [
      [0.16, 0.2, 0.24],
      [0.5, 0.2, 0.24],
      [0.84, 0.2, 0.24],
      [0.16, 0.5, 0.24],
      [0.5, 0.5, 0.24],
      [0.84, 0.5, 0.24],
      [0.16, 0.8, 0.24],
      [0.5, 0.8, 0.24],
      [0.84, 0.8, 0.24],
    ],
  };

  /** Buffers réutilisés pour les filtres. */
  const fx = {
    canvas: null,
    ctx: null,
    tint: null,
    tintCtx: null,
    blur: null,
    blurCtx: null,
    scanlines: null,
    vhsLines: null,
    noise: null,
    noisePattern: null,
    vlines: null,
  };

  // Pas de double lissage : lecture directe (ou micro-lissage <= 16 ms) pour préserver le punch.
  const received = {
    level: 0,
    bass: 0,
    mid: 0,
    high: 0,
    energy: 1,
    beatE: 0,
    bpm: 120,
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
    beatE: 0,
    bpm: 120,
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

  /**
   * @param {number} dt
   * @param {number} now
   */
  function nextAudio(dt, now) {
    if (now - received.at > AUDIO_TIMEOUT_MS) {
      pendingBeat = false;
      return null;
    }
    // Micro-lissage <= 15 ms pour absorber le jitter IPC sans perdre les transitoires.
    const k = Math.min(1, 1 - Math.exp((-dt * 1000) / 14));
    liveAudio.level += (received.level - liveAudio.level) * k;
    liveAudio.bass += (received.bass - liveAudio.bass) * k;
    liveAudio.mid += (received.mid - liveAudio.mid) * k;
    liveAudio.high += (received.high - liveAudio.high) * k;
    liveAudio.energy += (received.energy - liveAudio.energy) * k;
    liveAudio.beat = pendingBeat;
    liveAudio.beatE = received.beatE;
    liveAudio.bpm = received.bpm;
    liveAudio.beatPhase = received.beatPhase;
    liveAudio.t = received.t;
    pendingBeat = false;
    return liveAudio;
  }

  function pruneLayerBeat() {
    const validIds = new Set();
    for (let i = 0; i < state.layers.length; i += 1) {
      validIds.add(state.layers[i].id);
    }
    for (const key of layerBeat.keys()) {
      if (!validIds.has(key)) layerBeat.delete(key);
    }
  }

  /** @param {any} msg @param {{instanceId?:string, from?:string}} [meta] */
  function handleMessage(msg, meta) {
    const senderId = (meta && meta.instanceId) || '';
    if (msg.type === 'probe' || msg.type === 'hello') {
      bus.send({ type: 'hello' });
      return;
    }
    if (msg.type === 'reload-assets') {
      assets.reload().then(() => {
        tintCache.clear();
        maskSpriteCache.clear();
        textureCache.clear();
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
        pruneLayerBeat();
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
      pruneLayerBeat();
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
      received.bpm = frame.bpm || 120;
      received.beatPhase = frame.beatPhase || 0;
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
    buildFx();
    dirty = true;
  }

  function buildFx() {
    fx.canvas = document.createElement('canvas');
    fx.canvas.width = Math.max(1, Math.round(width));
    fx.canvas.height = Math.max(1, Math.round(height));
    fx.ctx = fx.canvas.getContext('2d');
    fx.tint = document.createElement('canvas');
    fx.tint.width = fx.canvas.width;
    fx.tint.height = fx.canvas.height;
    fx.tintCtx = fx.tint.getContext('2d');
    fx.blur = document.createElement('canvas');
    fx.blur.width = Math.max(1, Math.round(width / 4));
    fx.blur.height = Math.max(1, Math.round(height / 4));
    fx.blurCtx = fx.blur.getContext('2d');
    fx.scanlines = null;
  }

  // --- Couleurs & caches de sprites ----------------------------------------

  function isRoseBackground() {
    return state.scene && state.scene.id === 'rose';
  }

  function hexToRgb(hex) {
    if (hex === GVJ.PALETTE.pink) return [255, 26, 172];
    if (hex === GVJ.PALETTE.black) return [20, 20, 20];
    return [255, 255, 255];
  }

  /**
   * Résout la couleur hex finale d'une couche image (ou null pour conserver l'image brute).
   * @param {any} layer
   * @param {{alpha:boolean, dark:boolean}} info
   * @returns {string|null}
   */
  function resolveImageColor(layer, info) {
    const choice = layer.color || 'auto';
    if (choice === 'white') return GVJ.PALETTE.white;
    if (choice === 'pink') return GVJ.PALETTE.pink;
    if (choice === 'black') return GVJ.PALETTE.black;

    // Mode 'auto' : lisibilité garantie selon le fond actif.
    const onRose = isRoseBackground();
    if (!info.alpha) {
      return onRose ? GVJ.PALETTE.black : GVJ.PALETTE.pink;
    }
    if (info.dark) {
      return onRose ? GVJ.PALETTE.black : GVJ.PALETTE.white;
    }
    // Asset déjà clair avec alpha : intact sur fond sombre, noir sur fond rose pour le contraste.
    return onRose ? GVJ.PALETTE.black : null;
  }

  /**
   * Résout les couleurs d'un texte selon `layer.color` et le fond actif.
   * @param {any} layer
   */
  function resolveTextColors(layer) {
    const choice = layer.color || 'auto';
    const onRose = isRoseBackground();

    if (choice === 'white') {
      return {
        fill: GVJ.PALETTE.white,
        stroke: onRose ? GVJ.PALETTE.black : GVJ.PALETTE.pink,
        invBg: GVJ.PALETTE.white,
        invText: GVJ.PALETTE.black,
      };
    }
    if (choice === 'pink') {
      return {
        fill: GVJ.PALETTE.pink,
        stroke: GVJ.PALETTE.white,
        invBg: GVJ.PALETTE.pink,
        invText: GVJ.PALETTE.black,
      };
    }
    if (choice === 'black') {
      return {
        fill: GVJ.PALETTE.black,
        stroke: GVJ.PALETTE.white,
        invBg: GVJ.PALETTE.black,
        invText: GVJ.PALETTE.white,
      };
    }
    // Mode 'auto'
    if (onRose) {
      return {
        fill: GVJ.PALETTE.black,
        stroke: GVJ.PALETTE.white,
        invBg: GVJ.PALETTE.black,
        invText: GVJ.PALETTE.white,
      };
    }
    return {
      fill: GVJ.PALETTE.white,
      stroke: GVJ.PALETTE.pink,
      invBg: GVJ.PALETTE.pink,
      invText: GVJ.PALETTE.black,
    };
  }

  /**
   * Silhouette 64×64 construite depuis le masque de luminance, mise en cache par `id|color`.
   */
  function maskSprite(id, colorHex) {
    const key = id + '|' + colorHex;
    const cached = maskSpriteCache.get(key);
    if (cached) return cached;
    const mask = assets.mask(id);
    if (!mask) return null;
    const rgb = hexToRgb(colorHex);
    const sprite = document.createElement('canvas');
    sprite.width = 64;
    sprite.height = 64;
    const c = sprite.getContext('2d');
    const image = c.createImageData(64, 64);
    for (let i = 0; i < 64 * 64; i += 1) {
      image.data[i * 4] = rgb[0];
      image.data[i * 4 + 1] = rgb[1];
      image.data[i * 4 + 2] = rgb[2];
      image.data[i * 4 + 3] = mask[i];
    }
    c.putImageData(image, 0, 0);
    if (maskSpriteCache.size > 64) maskSpriteCache.clear();
    maskSpriteCache.set(key, sprite);
    return sprite;
  }

  /**
   * Sprite teinté par `source-in`, mis en cache par `id|color|w|h`.
   */
  function tintedSprite(img, id, colorHex, dw, dh) {
    const rw = Math.max(1, Math.round(dw));
    const rh = Math.max(1, Math.round(dh));
    const key = id + '|' + colorHex + '|' + rw + 'x' + rh;
    const cached = tintCache.get(key);
    if (cached) return cached;
    const tinted = document.createElement('canvas');
    tinted.width = rw;
    tinted.height = rh;
    const c = tinted.getContext('2d');
    c.drawImage(img, 0, 0, rw, rh);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = colorHex;
    c.fillRect(0, 0, rw, rh);
    if (tintCache.size > 48) tintCache.clear();
    tintCache.set(key, tinted);
    return tinted;
  }

  // --- Couches -------------------------------------------------------------

  /** @param {string} id */
  function beatStateOf(id) {
    let entry = layerBeat.get(id);
    if (!entry) {
      entry = {
        pulseAt: -1e9,
        glitchAt: -1e9,
        strobeUntil: 0,
        flashUntil: 0,
        flashSlot: 0,
        phase: Math.random() * Math.PI * 2,
        revealAt: -1e9,
        lastContent: '',
      };
      layerBeat.set(id, entry);
    }
    return entry;
  }

  /**
   * Calcule la géométrie dans `out` sans jamais muter `layer`.
   * @param {any} layer
   * @param {{x:number,y:number,w:number,h:number}} out
   * @param {string} [posOverride]
   */
  function computePlacement(layer, out, posOverride) {
    const pos = posOverride || layer.pos;
    const margin = Math.min(width, height) * 0.05;
    let x = (width - out.w) / 2;
    let y = (height - out.h) / 2;
    if (pos === 'tl') {
      x = margin;
      y = margin;
    } else if (pos === 'tr') {
      x = width - out.w - margin;
      y = margin;
    } else if (pos === 'bl') {
      x = margin;
      y = height - out.h - margin;
    } else if (pos === 'br') {
      x = width - out.w - margin;
      y = height - out.h - margin;
    } else if (pos === 'bottom') {
      y = height * 0.88 - out.h;
    }
    out.x = x + ((layer.posX || 0) / 100) * width;
    out.y = y + ((layer.posY || 0) / 100) * height;
    return out;
  }

  /**
   * Applique échelle, rotation, blend, animation et réaction beat sans muter `layer`.
   */
  function withLayerCanvas(layer, geom, now, dimFactor, energyFactor, paint, index, total) {
    const beat = beatStateOf(layer.id);
    const i = index || 0;
    const n = total || 1;
    let scale = 1;
    let alpha = layer.opacity * dimFactor;
    let dx = 0;
    let dy = 0;
    let spin = 0;

    if (layer.anim === 'pulse') {
      const env = Math.max(0, 1 - (now - beat.pulseAt) / 420);
      scale *= 1 + 0.09 * energyFactor * env * env;
    } else if (layer.anim === 'flash') {
      // Plafonné par StrobeBudget : l'allumage flash ne se déclenche que si budget.allow(now).
      const activeFlash = now < beat.flashUntil;
      if (n > 1) {
        const slot = beat.flashSlot % n;
        alpha *= slot === i ? (activeFlash ? 1 : 0.65) : 0.12;
      } else {
        alpha *= activeFlash ? 1 : 0.18;
      }
    } else if (layer.anim === 'derive') {
      const phase = beat.phase + (i / Math.max(1, n)) * Math.PI * 2;
      dx += Math.sin(now * 0.00034 + phase) * width * 0.018;
      dy += Math.cos(now * 0.00027 + phase) * height * 0.014;
      spin += Math.sin(now * 0.0002 + phase) * 6;
    } else if (layer.anim === 'glitch') {
      const strong = Math.max(0, 1 - (now - beat.glitchAt) / 200);
      dx += Math.sin(now * 0.04 + i * 1.7) * (2 + 16 * strong * energyFactor);
      alpha *= 0.78 + 0.22 * Math.sin(now * 0.02 + i);
    } else if (layer.anim === 'defile') {
      const active = Math.floor(now / 260) % Math.max(1, n);
      alpha *= active === i ? 1 : 0.14;
    } else if (layer.anim === 'tourne') {
      spin += now * 0.012 + (i / Math.max(1, n)) * 30;
    }

    if (layer.beat === 'pulse') {
      const p = (now - beat.pulseAt) / 400;
      if (p >= 0 && p < 1) scale *= 1 + 0.04 * energyFactor * Math.sin(Math.PI * p);
    } else if (layer.beat === 'drift') {
      dx += Math.sin(now * 0.00025 + beat.phase) * width * 0.02;
      scale *= 1 + 0.012 * Math.sin(now * 0.0004 + beat.phase);
    } else if (layer.beat === 'strobe' && now < beat.strobeUntil) {
      alpha *= 0.15;
    }

    const cx = geom.x + geom.w / 2;
    const cy = geom.y + geom.h / 2;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.globalCompositeOperation = layer.blend;
    ctx.translate(cx + dx, cy + dy);
    ctx.rotate(((layer.rotation + spin) * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);

    const glitchActive =
      (layer.anim === 'glitch' && now - beat.glitchAt < 220) ||
      (layer.beat === 'glitch' && now - beat.glitchAt < 180) ||
      layer.anim === 'glitch';
    if (glitchActive) {
      const bands = 4;
      const bandH = geom.h / bands;
      const decay =
        now - beat.glitchAt < 200
          ? Math.max(0.35, 1 - (now - beat.glitchAt) / 200)
          : layer.anim === 'glitch'
            ? 0.28
            : 0;
      if (decay > 0) {
        for (let band = 0; band < bands; band += 1) {
          const offset = Math.sin(now * 0.05 + band * 2.1) * 13 * decay * energyFactor;
          ctx.save();
          ctx.beginPath();
          ctx.rect(geom.x, geom.y + band * bandH, geom.w, bandH + 1);
          ctx.clip();
          ctx.translate(offset, 0);
          paint(ctx, geom, now);
          ctx.restore();
        }
      } else {
        paint(ctx, geom, now);
      }
    } else {
      paint(ctx, geom, now);
    }
    ctx.restore();
  }

  /**
   * Dessine une image de couche (logo, symbole, cyber, graff, titre PNG).
   */
  function drawImageLayer(layer, now, dimFactor, energyFactor) {
    const img = assets.image(layer.asset);
    if (!img) return;
    const info = assets.info(layer.asset);
    const ratio = img.width / img.height;
    const targetColor = resolveImageColor(layer, info);

    let baseW = 0;
    let baseH = 0;
    if (layer.kind === 'titre') {
      const fit = Math.min((width * 0.8) / img.width, (height * 0.8) / img.height);
      baseW = img.width * fit * layer.scale;
      baseH = img.height * fit * layer.scale;
    } else {
      baseH = height * layer.scale;
      baseW = baseH * ratio;
    }

    const cells = LAYOUT_CELLS[layer.layout] || LAYOUT_CELLS.un;
    const single = cells.length === 1;
    const offX = ((layer.posX || 0) / 100) * width;
    const offY = ((layer.posY || 0) / 100) * height;

    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i];
      tempGeom.w = baseW * cell[2];
      tempGeom.h = baseH * cell[2];
      if (single) {
        computePlacement(layer, tempGeom);
      } else {
        // Applique posX / posY aussi quand layout !== 'un'.
        tempGeom.x = cell[0] * width - tempGeom.w / 2 + offX;
        tempGeom.y = cell[1] * height - tempGeom.h / 2 + offY;
      }

      withLayerCanvas(
        layer,
        tempGeom,
        now,
        dimFactor,
        energyFactor,
        (c, g) => {
          if (!info.alpha) {
            const spriteColor = targetColor || GVJ.PALETTE.pink;
            const sprite = maskSprite(layer.asset, spriteColor);
            if (sprite) {
              c.drawImage(sprite, g.x, g.y, g.w, g.h);
              return;
            }
            if (info.dark) {
              c.globalCompositeOperation = 'lighten';
            }
          }
          // Aplats secs : aucun shadowBlur / shadowColor.
          const source = targetColor
            ? tintedSprite(img, layer.asset, targetColor, g.w, g.h)
            : img;
          c.drawImage(source, g.x, g.y, g.w, g.h);
        },
        i,
        cells.length,
      );
    }
  }

  /**
   * Texte GOTHAM (titre tapé, texte live ou nom du DJ), 4 styles, aplats secs (zéro shadowBlur).
   */
  function drawTextLayer(layer, now, dimFactor, energyFactor) {
    const content = layer.content;
    if (!content) return;
    const beat = beatStateOf(layer.id);
    if (content !== beat.lastContent) {
      beat.lastContent = content;
      beat.revealAt = now;
    }

    const isTitre = layer.kind === 'titre';
    let size = isTitre ? height * 0.2 : height * 0.085;
    size *= layer.scale;
    ctx.save();
    ctx.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
    if ('letterSpacing' in ctx) ctx.letterSpacing = size * 0.14 + 'px';
    const measured = ctx.measureText(content).width;
    const maxWidth = width * (isTitre ? 0.8 : 0.9);
    if (measured > maxWidth && measured > 0) {
      size *= maxWidth / measured;
      ctx.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
      if ('letterSpacing' in ctx) ctx.letterSpacing = size * 0.14 + 'px';
    }
    const textWidth = ctx.measureText(content).width;
    const textHeader = size * 1.15;
    ctx.restore();

    tempGeom.w = Math.max(1, textWidth);
    tempGeom.h = Math.max(1, size * 1.25);
    const effectivePos = isTitre && layer.pos === 'bottom' ? 'center' : layer.pos;
    computePlacement(layer, tempGeom, effectivePos);

    const reveal = Math.min(1, (now - beat.revealAt) / 380);
    const eased = reveal * reveal * (3 - 2 * reveal);
    const style = layer.style || 'plein';
    const colors = resolveTextColors(layer);

    withLayerCanvas(layer, tempGeom, now, dimFactor, energyFactor, (c, g) => {
      c.save();
      c.translate(g.x + g.w / 2, g.y + textHeader / 2);
      c.scale(1, 1.15);
      c.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
      if ('letterSpacing' in c) c.letterSpacing = size * 0.14 + 'px';
      c.textAlign = 'center';
      c.textBaseline = 'middle';

      // Révélation nette par découpe (zéro blur, zéro shadow).
      if (reveal < 1) {
        c.beginPath();
        c.rect(-textWidth, -textHeader, textWidth * 2 * eased, textHeader * 2);
        c.clip();
      }

      if (style === 'inverse') {
        c.fillStyle = colors.invBg;
        const padX = size * 0.22;
        const padY = size * 0.14;
        c.fillRect(-textWidth / 2 - padX, -textHeader / 2 - padY, textWidth + padX * 2, textHeader + padY * 2);
        c.fillStyle = colors.invText;
        c.fillText(content, 0, 0);
      } else {
        if (style === 'contour' || style === 'mixte') {
          c.strokeStyle = colors.stroke;
          c.lineWidth = Math.max(2, size * 0.04);
          c.strokeText(content, 0, 0);
        }
        if (style === 'plein' || style === 'mixte') {
          c.fillStyle = colors.fill;
          c.fillText(content, 0, 0);
        }
      }
      c.restore();
    });
  }

  /** Réduit une texture haute résolution à la taille écran une seule fois. */
  function screenTexture(img, id) {
    const key = id + '|' + width + 'x' + height;
    const cached = textureCache.get(key);
    if (cached) return cached;
    const canvas2 = document.createElement('canvas');
    canvas2.width = Math.max(1, Math.round(width));
    canvas2.height = Math.max(1, Math.round(height));
    const c = canvas2.getContext('2d');
    const ratio = Math.max(canvas2.width / img.width, canvas2.height / img.height);
    const dw = img.width * ratio;
    const dh = img.height * ratio;
    c.drawImage(img, (canvas2.width - dw) / 2, (canvas2.height - dh) / 2, dw, dh);
    if (textureCache.size > 6) textureCache.clear();
    textureCache.set(key, canvas2);
    return canvas2;
  }

  function drawFilterLayer(layer, now, dimFactor, energyFactor) {
    const beat = beatStateOf(layer.id);
    let alpha = layer.opacity * dimFactor;
    if (layer.beat === 'strobe' && now < beat.strobeUntil) alpha *= 0.15;

    const img = layer.asset ? assets.image(layer.asset) : null;
    if (img) {
      const texture = screenTexture(img, layer.asset);
      tempGeom.w = width;
      tempGeom.h = height;
      computePlacement(layer, tempGeom);
      withLayerCanvas(layer, tempGeom, now, dimFactor, energyFactor, (c) => {
        c.drawImage(texture, 0, 0, width, height);
      });
      return;
    }
    if (!layer.filter) return;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.globalCompositeOperation = layer.blend;

    if (layer.filter === 'scanlines') {
      if (!fx.scanlines) {
        const tile = document.createElement('canvas');
        tile.width = 1;
        tile.height = 3;
        const tc = tile.getContext('2d');
        tc.fillStyle = 'rgba(0,0,0,0.55)';
        tc.fillRect(0, 0, 1, 1);
        fx.scanlines = ctx.createPattern(tile, 'repeat');
      }
      ctx.fillStyle = fx.scanlines;
      ctx.fillRect(0, 0, width, height);
    } else if (layer.filter === 'halation' || layer.filter === 'bloom') {
      grabFrame();
      const bc = fx.blurCtx;
      bc.setTransform(1, 0, 0, 1, 0, 0);
      bc.globalCompositeOperation = 'source-over';
      bc.clearRect(0, 0, fx.blur.width, fx.blur.height);
      bc.filter = 'blur(' + (layer.filter === 'bloom' ? 6 : 3) + 'px)';
      bc.drawImage(fx.canvas, 0, 0, fx.blur.width, fx.blur.height);
      bc.filter = 'none';
      bc.globalCompositeOperation = 'multiply';
      bc.fillStyle = GVJ.PALETTE.pink;
      bc.fillRect(0, 0, fx.blur.width, fx.blur.height);
      bc.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(fx.blur, 0, 0, width, height);
      ctx.restore();
    } else if (layer.filter === 'vhs') {
      grabFrame();
      drawTintedCopy(GVJ.PALETTE.pink, -4, 0.5);
      drawTintedCopy('#FF7AD9', 4, 0.35);
      if (!fx.vhsLines) {
        const tile = document.createElement('canvas');
        tile.width = 1;
        tile.height = 4;
        tile.getContext('2d').fillStyle = 'rgba(0,0,0,0.18)';
        tile.getContext('2d').fillRect(0, 0, 1, 1);
        fx.vhsLines = ctx.createPattern(tile, 'repeat');
      }
      ctx.fillStyle = fx.vhsLines;
      ctx.fillRect(0, 0, width, height);
    } else if (layer.filter === 'encloue') {
      grabFrame();
      fx.blurCtx.clearRect(0, 0, fx.blur.width, fx.blur.height);
      fx.blurCtx.filter = 'blur(8px)';
      fx.blurCtx.drawImage(fx.canvas, 0, 0, fx.blur.width, fx.blur.height);
      fx.blurCtx.filter = 'none';
      ctx.drawImage(fx.blur, -6, 4, width, height);
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = 'rgba(20,20,20,0.5)';
      ctx.fillRect(0, 0, width, height);
    } else if (layer.filter === 'grain') {
      if (!fx.noise) {
        fx.noise = document.createElement('canvas');
        fx.noise.width = 128;
        fx.noise.height = 128;
        const nc = fx.noise.getContext('2d');
        const data = nc.createImageData(128, 128);
        for (let i = 0; i < data.data.length; i += 4) {
          const v = 120 + Math.random() * 135;
          data.data[i] = v;
          data.data[i + 1] = v;
          data.data[i + 2] = v;
          data.data[i + 3] = 255;
        }
        nc.putImageData(data, 0, 0);
        fx.noisePattern = ctx.createPattern(fx.noise, 'repeat');
      }
      // save/restore au lieu de setTransform(dpr, ...) pour préserver le zoom punch.
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.translate(-Math.random() * 128, -Math.random() * 128);
      ctx.fillStyle = fx.noisePattern;
      ctx.fillRect(0, 0, width + 128, height + 128);
      ctx.restore();
    } else if (layer.filter === 'lignes') {
      if (!fx.vlines) {
        const tile = document.createElement('canvas');
        tile.width = 5;
        tile.height = 1;
        const tc = tile.getContext('2d');
        tc.fillStyle = 'rgba(0,0,0,0.4)';
        tc.fillRect(0, 0, 1, 1);
        fx.vlines = ctx.createPattern(tile, 'repeat');
      }
      ctx.fillStyle = fx.vlines;
      ctx.fillRect(0, 0, width, height);
    } else if (layer.filter === 'bandes') {
      const spacing = 46;
      const offset = (now * 0.06) % spacing;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      for (let y = -spacing; y < height + spacing; y += spacing) {
        ctx.fillRect(0, y + offset, width, spacing * 0.42);
      }
    } else if (layer.filter === 'aberration') {
      grabFrame();
      drawTintedCopy(GVJ.PALETTE.pink, -7, 0.55);
      drawTintedCopy(GVJ.PALETTE.white, 7, 0.3);
    } else if (layer.filter === 'noir') {
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, width, height);
    } else if (layer.filter === 'teinte-rose' || layer.filter === 'teinte-noir' || layer.filter === 'teinte-blanc') {
      ctx.globalCompositeOperation = layer.blend;
      ctx.fillStyle =
        layer.filter === 'teinte-rose'
          ? GVJ.PALETTE.pink
          : layer.filter === 'teinte-noir'
            ? GVJ.PALETTE.black
            : GVJ.PALETTE.white;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  function grabFrame() {
    fx.ctx.setTransform(1, 0, 0, 1, 0, 0);
    fx.ctx.clearRect(0, 0, fx.canvas.width, fx.canvas.height);
    fx.ctx.drawImage(canvas, 0, 0, fx.canvas.width, fx.canvas.height);
  }

  function drawTintedCopy(color, offset, alpha) {
    const c = fx.tintCtx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, fx.tint.width, fx.tint.height);
    c.drawImage(fx.canvas, 0, 0, fx.tint.width, fx.tint.height);
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = color;
    c.fillRect(0, 0, fx.tint.width, fx.tint.height);
    c.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.globalAlpha = ctx.globalAlpha * alpha;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(fx.tint, offset, 0, width, height);
    ctx.restore();
  }

  // --- Rendu ---------------------------------------------------------------

  /** @param {any} audioFrame @param {number} now */
  function applyBeatReactions(audioFrame, now) {
    const hasBeat = Boolean(audioFrame && audioFrame.beat);

    for (let i = 0; i < state.layers.length; i += 1) {
      const layer = state.layers[i];
      if (!layer.visible) continue;
      const beat = beatStateOf(layer.id);

      // Animation 'flash' : obligatoirement bridée par StrobeBudget (max 4 flashs/s, 120 ms noir).
      if (layer.anim === 'flash' && (hasBeat || now >= beat.flashUntil + 130)) {
        if (budget.allow(now)) {
          beat.flashUntil = now + GVJ.Scenes.FLASH_MS;
          beat.flashSlot += 1;
          beat.pulseAt = now;
        }
      }

      if (!hasBeat) continue;

      if (layer.beat === 'pulse' || layer.anim === 'pulse' || layer.anim === 'flash') {
        beat.pulseAt = now;
      }
      if (layer.beat === 'glitch' || layer.anim === 'glitch') {
        beat.glitchAt = now;
      }
      if (layer.beat === 'strobe' && budget.allow(now)) {
        beat.strobeUntil = now + GVJ.Scenes.FLASH_MS;
      }
    }
  }

  function draw(now, dt, audioFrame) {
    const energy = audioFrame && typeof audioFrame.energy === 'number' ? audioFrame.energy : 1;
    const energyFactor = Math.min(2.0, Math.max(0.7, 0.75 + 0.35 * energy));

    const zoom = 1 + punchValue;
    ctx.setTransform(
      dpr * zoom,
      0,
      0,
      dpr * zoom,
      dpr * (width / 2) * (1 - zoom),
      dpr * (height / 2) * (1 - zoom),
    );
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';

    ctx.fillStyle = GVJ.PALETTE.black;
    ctx.fillRect(0, 0, width, height);

    manager.draw(ctx, state, dt);

    // Atténuation du fond sous un titre centré visible.
    let dimFrom = -1;
    for (let i = 0; i < state.layers.length; i += 1) {
      const layer = state.layers[i];
      if (layer.kind === 'titre' && layer.visible && layer.dim && (layer.pos === 'center' || layer.pos === 'bottom')) {
        dimFrom = i;
      }
    }

    let hasVisibleDjLayer = false;
    for (let i = 0; i < state.layers.length; i += 1) {
      const layer = state.layers[i];
      if (!layer.visible || layer.kind === 'filtre') continue;
      if (layer.dj && layer.content) hasVisibleDjLayer = true;
      const dimFactor = dimFrom >= 0 && i < dimFrom ? 0.7 : 1;
      if (layer.kind === 'texte' || (layer.kind === 'titre' && !layer.asset)) {
        drawTextLayer(layer, now, dimFactor, energyFactor);
      } else {
        drawImageLayer(layer, now, dimFactor, energyFactor);
      }
    }

    // Repli DJ EN COURS si les 6 couches sont occupées par d'autres visuels.
    if (!hasVisibleDjLayer && state.dj && state.dj.visible && state.dj.name) {
      drawTextLayer(
        {
          id: '__dj_fallback__',
          kind: 'texte',
          content: state.dj.name,
          pos: 'bottom',
          posX: 0,
          posY: 0,
          scale: 0.95,
          rotation: 0,
          opacity: 1,
          blend: 'source-over',
          beat: 'none',
          anim: 'fixe',
          color: 'auto',
          style: 'inverse',
        },
        now,
        1,
        1,
      );
    }

    // Filtres (ignorés si master.bypassFx est actif, sans supprimer les couches).
    if (!state.master.bypassFx) {
      for (let i = 0; i < state.layers.length; i += 1) {
        const layer = state.layers[i];
        if (!layer.visible || layer.kind !== 'filtre') continue;
        drawFilterLayer(layer, now, 1, energyFactor);
      }
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    grain.draw(ctx);

    // Modes momentanés Hold (Flash Rose / Invert / Strobe bridé).
    const hold = state.master.hold || {};
    if (hold.invert) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'difference';
      ctx.fillStyle = GVJ.PALETTE.white;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
    if (hold.flash) {
      ctx.save();
      ctx.globalAlpha = 0.95;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = GVJ.PALETTE.pink;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    flash.draw(ctx, width, height);

    if (state.master.blackout) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
    }
  }

  function frame(dt, now) {
    try {
      const hold = state.master.hold || {};
      if (hold.strobe) {
        flash.request(now, GVJ.PALETTE.white);
      }

      if (!state.master.freeze) {
        const audio = nextAudio(dt, now);
        manager.setScene(state.scene.id, state);
        if (state.scene.instant) state.scene.instant = false;
        manager.update(dt, audio, state, now / 1000);
        flash.update(now);

        if (punchValue > 0) {
          const p = (now - punchAt) / PUNCH_MS;
          punchValue = p >= 1 ? 0 : PUNCH * (1 - p);
        }
        if (state.master.punch && audio && audio.beat && !flash.on) {
          punchValue = PUNCH;
          punchAt = now;
        }

        applyBeatReactions(audio, now);
        grain.update(dt);
        draw(now, dt, audio);
        dirty = false;
        return;
      }

      // Même en FREEZE, les hold momentanés / blackout restent réactifs.
      flash.update(now);
      if (dirty || hold.strobe || hold.flash || hold.invert || flash.on) {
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
    loop: loop,
    flash: flash,
    budget: budget,
    grain: grain,
  };
})(window.GVJ = window.GVJ || {});
