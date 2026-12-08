/**
 * GOTHAM VJ — page live : rendu plein écran (schéma v2, pile de couches).
 *
 * Une seule page dessine les scènes. Elle applique l'état reçu du contrôleur,
 * lisse les frames audio (attaque 50 ms / relâchement 400 ms) et bascule en
 * mode autonome (LFO lentes) dès que le contrôleur se tait.
 *
 * Ordre de rendu : scène → couches (bas → haut, ordre du tableau) → grain +
 * vignette → blackout. Les couches `filtre` se dessinent après les autres,
 * donc au-dessus, et sous le grain.
 *
 * Réactions au beat par couche : pulse / drift / glitch / strobe. Le strobe
 * partage le budget photosensibilité global (4 flashs/s, 120 ms de noir).
 */
(function (GVJ) {
  'use strict';

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { alpha: false });
  const SMOOTH_MS = 600;
  const PUNCH = 0.015;
  const PUNCH_MS = 200;

  let state = GVJ.loadPersisted() || GVJ.defaultState();
  let lastVersion = state.v;
  let dirty = true;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let pendingBeat = false;
  let failureAt = 0;
  let punchValue = 0;
  let punchAt = -1e9;

  const assets = new GVJ.Assets();
  const grain = new GVJ.Grain();
  const budget = new GVJ.Scenes.StrobeBudget();
  const flash = new GVJ.Scenes.FlashGuard(budget);
  const manager = new GVJ.Scenes.manager(canvas, assets);
  /** @type {Map<string, {pulseAt:number, glitchAt:number, strobeUntil:number, phase:number, revealAt:number, lastContent:string}>} */
  const layerBeat = new Map();
  /** @type {Map<string, HTMLCanvasElement>} */
  const tintCache = new Map();
  /** Textures de filtre réduites à la taille écran, une fois pour toutes. */
  const textureCache = new Map();

  /**
   * Dispositions : [x, y, facteur] en fractions du cadre, centre de l'instance.
   * « un » garde le placement libre choisi par l'opérateur.
   */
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

  /** Buffers réutilisés : aucune allocation dans la boucle. */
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

  const received = { level: 0, bass: 0, mid: 0, high: 0, beatE: 0, t: 0, at: -1e9 };
  const smoothed = { level: 0, bass: 0, mid: 0, high: 0, beat: false, beatE: 0, t: 0 };
  const smooths = {
    level: new GVJ.Audio.Smoother(50, 400),
    bass: new GVJ.Audio.Smoother(50, 400),
    mid: new GVJ.Audio.Smoother(50, 400),
    high: new GVJ.Audio.Smoother(50, 400),
  };

  const bus = new GVJ.SyncBus('live', { onMessage: handleMessage });

  // --- Audio ---------------------------------------------------------------

  /**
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
    if (msg.type === 'probe' || msg.type === 'hello') {
      bus.send({ type: 'hello' });
      return;
    }
    if (msg.type === 'patch') {
      const version = typeof msg.v === 'number' ? msg.v : 0;
      if (version <= lastVersion) return;
      lastVersion = version;
      state.v = version;
      GVJ.applyPatch(state, msg.patch);
      if (msg.patch && Array.isArray(msg.patch.layers)) state = GVJ.sanitize(state);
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

  // --- Couches -------------------------------------------------------------

  /** @param {string} id */
  function beatStateOf(id) {
    let entry = layerBeat.get(id);
    if (!entry) {
      entry = {
        pulseAt: -1e9,
        glitchAt: -1e9,
        strobeUntil: 0,
        phase: Math.random() * Math.PI * 2,
        revealAt: -1e9,
        lastContent: '',
      };
      layerBeat.set(id, entry);
    }
    return entry;
  }

  /** @param {any} layer */
  function placement(layer) {
    const margin = Math.min(width, height) * 0.05;
    let x = (width - layer.w) / 2;
    let y = (height - layer.h) / 2;
    if (layer.pos === 'tl') {
      x = margin;
      y = margin;
    } else if (layer.pos === 'tr') {
      x = width - layer.w - margin;
      y = margin;
    } else if (layer.pos === 'bl') {
      x = margin;
      y = height - layer.h - margin;
    } else if (layer.pos === 'br') {
      x = width - layer.w - margin;
      y = height - layer.h - margin;
    } else if (layer.pos === 'bottom') {
      y = height * 0.88 - layer.h;
    }
    layer.x = x + (layer.posX / 100) * width;
    layer.y = y + (layer.posY / 100) * height;
    return layer;
  }

  /**
   * Applique l'échelle, la rotation, le blend et la réaction au beat, puis
   * laisse le callback dessiner dans le repère local.
   * @param {any} layer
   * @param {number} now
   * @param {number} dimFactor
   * @param {(ctx: CanvasRenderingContext2D, layer: any, now: number) => void} paint
   */
  function withLayerCanvas(layer, now, dimFactor, paint, index, total) {
    const beat = beatStateOf(layer.id);
    const i = index || 0;
    const n = total || 1;
    let scale = 1;
    let alpha = layer.opacity * dimFactor;
    let dx = 0;
    let dy = 0;
    let spin = 0;

    // Animation choisie dans le contrôleur (disposition animée).
    if (layer.anim === 'pulse') {
      const env = Math.max(0, 1 - (now - beat.pulseAt) / 420);
      scale *= 1 + 0.08 * env * env;
    } else if (layer.anim === 'flash') {
      const slot = Math.floor(now / 120) % Math.max(1, n);
      alpha *= slot === i ? 1 : 0.12;
      if (beat.pulseAt > 0 && now - beat.pulseAt < 55) alpha = Math.min(1, alpha * 1.4);
    } else if (layer.anim === 'derive') {
      const phase = beat.phase + (i / Math.max(1, n)) * Math.PI * 2;
      dx += Math.sin(now * 0.00034 + phase) * width * 0.018;
      dy += Math.cos(now * 0.00027 + phase) * height * 0.014;
      spin += Math.sin(now * 0.0002 + phase) * 6;
    } else if (layer.anim === 'glitch') {
      const strong = Math.max(0, 1 - (now - beat.glitchAt) / 180);
      dx += Math.sin(now * 0.04 + i * 1.7) * (2 + 14 * strong);
      alpha *= 0.75 + 0.25 * Math.sin(now * 0.02 + i);
    } else if (layer.anim === 'defile') {
      const active = Math.floor(now / 220) % Math.max(1, n);
      alpha *= active === i ? 1 : 0.14;
    } else if (layer.anim === 'tourne') {
      spin += now * 0.012 + (i / Math.max(1, n)) * 30;
    }

    // Réactions au beat, cumulables avec l'animation.
    if (layer.beat === 'pulse') {
      const p = (now - beat.pulseAt) / 400;
      if (p >= 0 && p < 1) scale *= 1 + 0.03 * Math.sin(Math.PI * p);
    } else if (layer.beat === 'drift') {
      dx += Math.sin(now * 0.00025 + beat.phase) * width * 0.02;
      scale *= 1 + 0.01 * Math.sin(now * 0.0004 + beat.phase);
    } else if (layer.beat === 'strobe' && now < beat.strobeUntil) {
      alpha *= 0.15;
    }

    const cx = layer.x + layer.w / 2;
    const cy = layer.y + layer.h / 2;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.globalCompositeOperation = layer.blend;
    ctx.translate(cx + dx, cy + dy);
    ctx.rotate(((layer.rotation + spin) * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);

    if (layer.anim === 'glitch' || (layer.beat === 'glitch' && now - beat.glitchAt < 150)) {
      // Glitch : 4 bandes horizontales décalées, la couche est redessinée.
      const bands = 4;
      const bandH = layer.h / bands;
      const decay = layer.beat === 'glitch' ? Math.max(0, 1 - (now - beat.glitchAt) / 150) : 1;
      for (let band = 0; band < bands; band += 1) {
        const offset = Math.sin(now * 0.05 + band * 2.1) * 12 * decay;
        ctx.save();
        ctx.beginPath();
        ctx.rect(layer.x, layer.y + band * bandH, layer.w, bandH + 1);
        ctx.clip();
        ctx.translate(offset, 0);
        paint(ctx, layer, now);
        ctx.restore();
      }
    } else {
      paint(ctx, layer, now);
    }
    ctx.restore();
  }

  const maskCache = new Map();

  /**
   * Silhouette rose construite depuis le masque de luminance (64×64) : les
   * symboles ont un fond opaque qui laisserait un carré sur les fonds clairs.
   * @param {string} id
   * @returns {HTMLCanvasElement|null}
   */
  function maskSprite(id) {
    const cached = maskCache.get(id);
    if (cached) return cached;
    const mask = assets.mask(id);
    if (!mask) return null;
    const canvas3 = document.createElement('canvas');
    canvas3.width = 64;
    canvas3.height = 64;
    const c = canvas3.getContext('2d');
    const image = c.createImageData(64, 64);
    for (let i = 0; i < 64 * 64; i += 1) {
      const alpha = mask[i];
      image.data[i * 4] = 255;
      image.data[i * 4 + 1] = 26;
      image.data[i * 4 + 2] = 172;
      image.data[i * 4 + 3] = alpha;
    }
    c.putImageData(image, 0, 0);
    if (maskCache.size > 40) maskCache.clear();
    maskCache.set(id, canvas3);
    return canvas3;
  }

  /** @param {string} id @param {HTMLImageElement} img @param {number} dw @param {number} dh */
  function silhouette(img, id, dw, dh) {
    const key = id + '|' + Math.round(dw) + 'x' + Math.round(dh);
    const cached = tintCache.get(key);
    if (cached) return cached;
    const tinted = document.createElement('canvas');
    tinted.width = Math.max(1, Math.round(dw));
    tinted.height = Math.max(1, Math.round(dh));
    const c = tinted.getContext('2d');
    c.drawImage(img, 0, 0, tinted.width, tinted.height);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = GVJ.PALETTE.white;
    c.fillRect(0, 0, tinted.width, tinted.height);
    if (tintCache.size > 16) tintCache.clear();
    tintCache.set(key, tinted);
    return tinted;
  }

  /**
   * Dessine une image de couche (logo, symbole, titre PNG).
   * @param {any} layer
   * @param {number} now
   * @param {number} dimFactor
   */
  function drawImageLayer(layer, now, dimFactor) {
    const img = assets.image(layer.asset);
    if (!img) return;
    const info = assets.info(layer.asset);
    const ratio = img.width / img.height;

    let baseW = 0;
    let baseH = 0;
    if (layer.kind === 'titre') {
      // Auto-fit : 80 % du cadre, proportions conservées.
      const fit = Math.min((width * 0.8) / img.width, (height * 0.8) / img.height);
      baseW = img.width * fit * layer.scale;
      baseH = img.height * fit * layer.scale;
    } else {
      baseH = height * layer.scale;
      baseW = baseH * ratio;
    }

    const cells = LAYOUT_CELLS[layer.layout] || LAYOUT_CELLS.un;
    const single = cells.length === 1;

    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i];
      layer.w = baseW * cell[2];
      layer.h = baseH * cell[2];
      if (single) {
        placement(layer);
      } else {
        layer.x = cell[0] * width - layer.w / 2;
        layer.y = cell[1] * height - layer.h / 2;
      }

      withLayerCanvas(
        layer,
        now,
        dimFactor,
        (c) => {
          const sprite = info.alpha ? null : maskSprite(layer.asset);
          if (sprite) {
            c.drawImage(sprite, layer.x, layer.y, layer.w, layer.h);
            return;
          }
          if (!info.alpha && info.dark) {
            c.globalCompositeOperation = 'lighten';
          } else if (info.alpha && info.dark) {
            c.shadowColor = GVJ.PALETTE.pink;
            c.shadowBlur = layer.h * 0.06;
          }
          const source = info.alpha && info.dark ? silhouette(img, layer.asset, layer.w, layer.h) : img;
          c.drawImage(source, layer.x, layer.y, layer.w, layer.h);
        },
        i,
        cells.length,
      );
    }
  }

  /**
   * Texte GOTHAM (titre tapé ou texte live), 4 styles.
   * @param {any} layer
   * @param {number} now
   * @param {number} dimFactor
   */
  function drawTextLayer(layer, now, dimFactor) {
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
    ctx.font = '500 ' + size + 'px ' + GVJ.FONT_STACK;
    if ('letterSpacing' in ctx) ctx.letterSpacing = size * 0.16 + 'px';
    const measured = ctx.measureText(content).width;
    const maxWidth = width * (isTitre ? 0.8 : 0.9);
    if (measured > maxWidth && measured > 0) {
      size *= maxWidth / measured;
      ctx.font = '500 ' + size + 'px ' + GVJ.FONT_STACK;
      if ('letterSpacing' in ctx) ctx.letterSpacing = size * 0.16 + 'px';
    }
    const textWidth = ctx.measureText(content).width;
    const textHeader = size * 1.15;
    ctx.restore();

    layer.w = Math.max(1, textWidth);
    layer.h = Math.max(1, size * 1.25);
    if (isTitre) {
      layer.pos = layer.pos === 'bottom' ? 'center' : layer.pos;
    }
    placement(layer);

    const reveal = Math.min(1, (now - beat.revealAt) / 600);
    const eased = reveal * reveal * (3 - 2 * reveal);
    const style = layer.style || 'plein';

    withLayerCanvas(layer, now, dimFactor, (c) => {
      c.save();
      c.translate(layer.x + layer.w / 2, layer.y + textHeader / 2);
      c.scale(1, 1.15);
      c.font = '500 ' + size + 'px ' + GVJ.FONT_STACK;
      if ('letterSpacing' in c) c.letterSpacing = size * 0.16 + 'px';
      c.textAlign = 'center';
      c.textBaseline = 'middle';

      // Révélation « encre » : masque progressif + léger flou.
      c.beginPath();
      c.rect(-textWidth, -textHeader, textWidth * 2 * eased, textHeader * 2);
      c.clip();
      if (reveal < 1) c.filter = 'blur(' + (1 - reveal) * 6 + 'px)';

      if (style === 'inverse') {
        c.fillStyle = GVJ.PALETTE.pink;
        const padX = size * 0.18;
        const padY = size * 0.12;
        c.fillRect(-textWidth / 2 - padX, -textHeader / 2 - padY, textWidth + padX * 2, textHeader + padY * 2);
        c.filter = 'none';
        c.fillStyle = GVJ.PALETTE.black;
        c.fillText(content, 0, 0);
      } else {
        if (style === 'contour' || style === 'mixte') {
          c.strokeStyle = GVJ.PALETTE.pink;
          c.lineWidth = Math.max(2, size * 0.035);
          c.strokeText(content, 0, 0);
        }
        if (style === 'plein' || style === 'mixte') {
          c.shadowColor = GVJ.PALETTE.pink;
          c.shadowBlur = size * 0.35;
          c.fillStyle = GVJ.PALETTE.white;
          c.fillText(content, 0, 0);
        }
      }
      c.restore();
    });
  }

  /**
   * Filtre de couche : asset (texture) ou effet généré en code.
   * @param {any} layer
   * @param {number} now
   * @param {number} dimFactor
   */
  /**
   * Réduit une texture 8000×4500 à la taille de l'écran une seule fois :
   * la dessiner à chaque frame coûtait 6 fps.
   * @param {HTMLImageElement} img
   * @param {string} id
   */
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

  function drawFilterLayer(layer, now, dimFactor) {
    const beat = beatStateOf(layer.id);
    let alpha = layer.opacity * dimFactor;
    if (layer.beat === 'strobe' && now < beat.strobeUntil) alpha *= 0.15;

    const img = layer.asset ? assets.image(layer.asset) : null;
    if (img) {
      const texture = screenTexture(img, layer.asset);
      layer.h = height;
      layer.w = width;
      placement(layer);
      withLayerCanvas(layer, now, dimFactor, (c) => {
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
      // Flou au quart de la résolution : un blur plein cadre coûtait 500 ms
      // par frame en rendu logiciel.
      grabFrame();
      const bc = fx.blurCtx;
      bc.setTransform(1, 0, 0, 1, 0, 0);
      bc.globalCompositeOperation = 'source-over';
      bc.clearRect(0, 0, fx.blur.width, fx.blur.height);
      bc.filter = 'blur(' + (layer.filter === 'bloom' ? 6 : 3) + 'px)';
      bc.drawImage(fx.canvas, 0, 0, fx.blur.width, fx.blur.height);
      bc.filter = 'none';
      // Teinte par produit : le noir reste noir, seules les zones lumineuses
      // prennent le rose. Un aplat `source-in` voilait tout l'écran de lavande.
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
      // Grain fort : tuile de bruit 128×128 répétée, décalée à chaque frame.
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
      ctx.globalCompositeOperation = 'overlay';
      ctx.translate(-Math.random() * 128, -Math.random() * 128);
      ctx.fillStyle = fx.noisePattern;
      ctx.fillRect(0, 0, width + 128, height + 128);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
      // Désaturation : le gris moyen en mode saturation retire la couleur.
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, width, height);
    } else if (layer.filter === 'teinte-rose' || layer.filter === 'teinte-noir' || layer.filter === 'teinte-blanc') {
      // Aplat uni, mode de fusion choisi par l'opérateur (façon Photoshop).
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

  /**
   * Copie teintée de l'image courante, décalée : aberration chromatique.
   * La teinte passe par `multiply` pour que le noir reste noir ; un aplat
   * `source-in` transformait le cadre en plein rose uniforme.
   * @param {string} color
   * @param {number} offset
   * @param {number} alpha
   */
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

  /** @param {any} audioFrame */
  function applyBeatReactions(audioFrame, now) {
    if (!audioFrame || !audioFrame.beat) return;
    for (const layer of state.layers) {
      if (!layer.visible) continue;
      const beat = beatStateOf(layer.id);
      if (layer.beat === 'pulse') beat.pulseAt = now;
      else if (layer.beat === 'glitch') beat.glitchAt = now;
      else if (layer.beat === 'strobe' && budget.allow(now)) beat.strobeUntil = now + 55;
    }
  }

  /**
   * @param {number} now
   * @param {number} dt
   * @param {any} audioFrame
   */
  function draw(now, dt, audioFrame) {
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
    flash.draw(ctx, width, height);

    // Atténuation du fond sous un titre centré visible.
    let dimFrom = -1;
    for (let i = 0; i < state.layers.length; i += 1) {
      const layer = state.layers[i];
      if (layer.kind === 'titre' && layer.visible && layer.dim && (layer.pos === 'center' || layer.pos === 'bottom')) {
        dimFrom = i;
      }
    }

    for (let i = 0; i < state.layers.length; i += 1) {
      const layer = state.layers[i];
      if (!layer.visible || layer.kind === 'filtre') continue;
      const dimFactor = dimFrom >= 0 && i < dimFrom ? 0.7 : 1;
      if (layer.kind === 'texte' || (layer.kind === 'titre' && !layer.asset)) drawTextLayer(layer, now, dimFactor);
      else drawImageLayer(layer, now, dimFactor);
    }

    for (const layer of state.layers) {
      if (!layer.visible || layer.kind !== 'filtre') continue;
      drawFilterLayer(layer, now, 1);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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

        // Punch maître : zoom 1 → 1,015 sur le beat, retour en 200 ms.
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
      if (dirty) {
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
