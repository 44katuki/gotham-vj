/**
 * GOTHAM VJ — moteur de rendu partagé (`live.html` et mini-aperçu du contrôleur).
 *
 * Centralise :
 *   - `LAYOUT_CELLS` rééquilibrés (1, 4, 6, 8, 9 exemplaires lisibles sur scène) ;
 *   - résolution des couleurs (`auto`, `pink`, `white`, `black`) + caches de sprites
 *     pleine résolution (`source-in`) pour les PNG transparents et masques 64×64 en repli ;
 *   - animations calibrées (`pulse`, `tourne`, `derive`, `defile`, `glitch`, `flash` sous
 *     `StrobeBudget`) + pulse rythmique autonome même sans audio ;
 *   - rendu texte avec étirement vertical réglable (`layer.scaleY`) et boîte `inverse` ajustée ;
 *   - rendu des 9 FX Pads (Numpad 1–9 + bursts Autopilote FX) à 60 FPS en Canvas 2D.
 *
 * Aucune mutation de `state.layers` : toute la géométrie transite par un objet temporaire.
 */
(function (GVJ) {
  'use strict';

  /** Dispositions [x, y, facteur] rééquilibrées pour une lisibilité immédiate sur scène. */
  const LAYOUT_CELLS = {
    un: [[0.5, 0.5, 1.0]],
    coins: [
      [0.17, 0.19, 0.62],
      [0.83, 0.19, 0.62],
      [0.17, 0.81, 0.62],
      [0.83, 0.81, 0.62],
    ],
    six: [
      [0.18, 0.27, 0.52],
      [0.5, 0.27, 0.52],
      [0.82, 0.27, 0.52],
      [0.18, 0.73, 0.52],
      [0.5, 0.73, 0.52],
      [0.82, 0.73, 0.52],
    ],
    huit: [
      [0.13, 0.27, 0.44],
      [0.377, 0.27, 0.44],
      [0.623, 0.27, 0.44],
      [0.87, 0.27, 0.44],
      [0.13, 0.73, 0.44],
      [0.377, 0.73, 0.44],
      [0.623, 0.73, 0.44],
      [0.87, 0.73, 0.44],
    ],
    neuf: [
      [0.18, 0.2, 0.4],
      [0.5, 0.2, 0.4],
      [0.82, 0.2, 0.4],
      [0.18, 0.5, 0.4],
      [0.5, 0.5, 0.4],
      [0.82, 0.5, 0.4],
      [0.18, 0.8, 0.4],
      [0.5, 0.8, 0.4],
      [0.82, 0.8, 0.4],
    ],
  };

  function hexToRgb(hex) {
    if (hex === GVJ.PALETTE.pink) return [255, 26, 172];
    if (hex === GVJ.PALETTE.black) return [20, 20, 20];
    return [255, 255, 255];
  }

  /**
   * Résout la couleur hex finale d'un calque image (ou null pour garder l'image d'origine).
   * @param {any} layer
   * @param {{alpha:boolean, dark:boolean}} info
   * @param {string} sceneId
   */
  function resolveImageColor(layer, info, sceneId) {
    const choice = layer.color || 'auto';
    if (choice === 'white') return GVJ.PALETTE.white;
    if (choice === 'pink') return GVJ.PALETTE.pink;
    if (choice === 'black') return GVJ.PALETTE.black;

    const onRose = sceneId === 'rose';
    if (!info.alpha) {
      return onRose ? GVJ.PALETTE.black : GVJ.PALETTE.pink;
    }
    if (info.dark) {
      return onRose ? GVJ.PALETTE.black : GVJ.PALETTE.white;
    }
    return onRose ? GVJ.PALETTE.black : null;
  }

  /**
   * Résout les couleurs d'un texte selon `layer.color` et le fond actif.
   * @param {any} layer
   * @param {string} sceneId
   */
  function resolveTextColors(layer, sceneId) {
    const choice = layer.color || 'auto';
    const onRose = sceneId === 'rose';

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
   * Calcule le rectangle [x, y, w, h] d'un calque dans `out` sans muter `layer`.
   */
  function computePlacement(layer, width, height, out, posOverride) {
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
   * Instancie un moteur de rendu de calques + 9 FX pads réutilisable
   * (une instance dans `live.js`, une instance dans l'aperçu du contrôleur).
   * @param {any} assets
   * @param {any} budget StrobeBudget
   * @param {any} flashGuard FlashGuard
   */
  function createRenderer(assets, budget, flashGuard) {
    const layerBeat = new Map();
    const tintCache = new Map();
    const maskSpriteCache = new Map();
    const textureCache = new Map();
    const tempGeom = { x: 0, y: 0, w: 0, h: 0 };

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

    let lastAutoBeatMs = -1e9;
    let lastAutoFxSeq = 0;
    let autoFxKey = null;
    let autoFxUntil = 0;
    let strobeAlternate = false;
    let zoomSlamVal = 0;
    let zoomSlamDir = 1;

    function clearCaches() {
      tintCache.clear();
      maskSpriteCache.clear();
      textureCache.clear();
    }

    function ensureFx(width, height) {
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      if (fx.canvas && fx.canvas.width === w && fx.canvas.height === h) return;
      fx.canvas = document.createElement('canvas');
      fx.canvas.width = w;
      fx.canvas.height = h;
      fx.ctx = fx.canvas.getContext('2d');
      fx.tint = document.createElement('canvas');
      fx.tint.width = w;
      fx.tint.height = h;
      fx.tintCtx = fx.tint.getContext('2d');
      fx.blur = document.createElement('canvas');
      fx.blur.width = Math.max(1, Math.round(w / 4));
      fx.blur.height = Math.max(1, Math.round(h / 4));
      fx.blurCtx = fx.blur.getContext('2d');
      fx.scanlines = null;
    }

    function grabFrame(sourceCanvas) {
      fx.ctx.setTransform(1, 0, 0, 1, 0, 0);
      fx.ctx.clearRect(0, 0, fx.canvas.width, fx.canvas.height);
      fx.ctx.drawImage(sourceCanvas, 0, 0, fx.canvas.width, fx.canvas.height);
    }

    function drawTintedCopy(ctx, color, offset, alpha, width, height) {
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

    function beatStateOf(id) {
      let entry = layerBeat.get(id);
      if (!entry) {
        entry = {
          pulseAt: -1e9,
          glitchAt: -1e9,
          strobeUntil: 0,
          flashUntil: 0,
          flashSlot: 0,
          defileStep: 0,
          defileAt: 0,
          spinAngle: 0,
          phase: Math.random() * Math.PI * 2,
          revealAt: -1e9,
          lastContent: '',
        };
        layerBeat.set(id, entry);
      }
      return entry;
    }

    function pruneLayerBeat(layers) {
      const validIds = new Set();
      for (let i = 0; i < layers.length; i += 1) validIds.add(layers[i].id);
      for (const key of layerBeat.keys()) {
        if (!validIds.has(key)) layerBeat.delete(key);
      }
    }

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

    /** Sprite pleine résolution teinté par `source-in`, mis en cache par `id|color|w|h`. */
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
      if (tintCache.size > 64) tintCache.clear();
      tintCache.set(key, tinted);
      return tinted;
    }

    function screenTexture(img, id, width, height) {
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      const key = id + '|' + w + 'x' + h;
      const cached = textureCache.get(key);
      if (cached) return cached;
      const c2 = document.createElement('canvas');
      c2.width = w;
      c2.height = h;
      const c = c2.getContext('2d');
      const ratio = Math.max(w / img.width, h / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      c.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      if (textureCache.size > 6) textureCache.clear();
      textureCache.set(key, c2);
      return c2;
    }

    /**
     * Met à jour les réactions au beat et le pulse rythmique autonome (si aucun audio ne joue).
     * Calibre aussi l'état des bursts Auto-FX et de Zoom Slam.
     */
    function updateReactions(state, audioFrame, dt, now) {
      // Synchronise le burst Auto-FX reçu dans state.master.autoFx
      const afx = state.master && state.master.autoFx;
      if (afx && afx.key && afx.seq > lastAutoFxSeq && afx.durationMs > 0) {
        lastAutoFxSeq = afx.seq;
        autoFxKey = afx.key;
        autoFxUntil = now + afx.durationMs;
      } else if (afx && !afx.key && now >= autoFxUntil) {
        autoFxKey = null;
      }
      if (autoFxKey && now >= autoFxUntil) {
        autoFxKey = null;
      }

      // Pulse rythmique autonome si aucun audio ne joue : animations vivantes immédiatement !
      const bpm = (audioFrame && audioFrame.bpm) || (state.audio && state.audio.manualBpm) || 125;
      const autoPeriodMs = 60000 / Math.max(60, Math.min(200, bpm));
      let hasBeat = Boolean(audioFrame && (audioFrame.beat || audioFrame.clockBeat));
      if (!audioFrame) {
        if (now - lastAutoBeatMs >= autoPeriodMs) {
          lastAutoBeatMs = now;
          hasBeat = true;
        }
      } else if (hasBeat) {
        lastAutoBeatMs = now;
      }

      const bass = audioFrame ? audioFrame.bass || 0 : 0.25;

      // Zoom Slam (Hold manuel ou Auto-FX)
      const hold = (state.master && state.master.hold) || {};
      const zoomActive = Boolean(hold.zoomSlam || autoFxKey === 'zoomSlam');
      if (zoomActive) {
        if (zoomSlamVal < 0.08 || hasBeat) {
          zoomSlamVal = 0.18;
          zoomSlamDir = -zoomSlamDir;
        } else {
          zoomSlamVal += (0.14 - zoomSlamVal) * Math.min(1, dt * 10);
        }
      } else if (zoomSlamVal > 0.001) {
        zoomSlamVal *= Math.exp(-dt * 14);
        if (zoomSlamVal < 0.002) zoomSlamVal = 0;
      }

      // Strobe Hold ou Auto-FX : toujours bridé par StrobeBudget (4 flashs/s max, 120 ms noir).
      if ((hold.strobe || autoFxKey === 'strobe') && flashGuard) {
        const col = strobeAlternate ? GVJ.PALETTE.pink : GVJ.PALETTE.white;
        if (flashGuard.request(now, col)) strobeAlternate = !strobeAlternate;
      }

      // Auto-FX flash / flashWhite : passe aussi par StrobeBudget !
      if (autoFxKey === 'flash' && flashGuard) {
        flashGuard.request(now, GVJ.PALETTE.pink);
      } else if (autoFxKey === 'flashWhite' && flashGuard) {
        flashGuard.request(now, GVJ.PALETTE.white);
      }

      // Met à jour chaque calque visible
      for (let i = 0; i < state.layers.length; i += 1) {
        const layer = state.layers[i];
        if (!layer.visible) continue;
        const beat = beatStateOf(layer.id);

        // Rotation continue (~42°/s, modulée par les basses)
        if (layer.anim === 'tourne') {
          beat.spinAngle = (beat.spinAngle + dt * (42 + bass * 40)) % 360;
        }

        // Défilé : avance sur le beat (ou toutes les 220 ms)
        if (layer.anim === 'defile') {
          if (hasBeat || now - beat.defileAt >= 220) {
            beat.defileStep += 1;
            beat.defileAt = now;
          }
        }

        // Animation 'flash' : obligatoirement bridée par StrobeBudget
        if (layer.anim === 'flash' && (hasBeat || now >= beat.flashUntil + 135)) {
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

    function getZoomSlamTransform() {
      return { zoom: zoomSlamVal, angleDeg: zoomSlamVal > 0.005 ? zoomSlamDir * 2.5 * (zoomSlamVal / 0.18) : 0 };
    }

    function withLayerCanvas(ctx, layer, geom, width, height, now, dimFactor, energyFactor, paint, index, total) {
      const beat = beatStateOf(layer.id);
      const i = index || 0;
      const n = total || 1;
      let scale = 1;
      let alpha = layer.opacity * dimFactor;
      let dx = 0;
      let dy = 0;
      let spin = 0;

      if (layer.anim === 'pulse') {
        // Rebond net 1.0 → 1.18 (modulé par l'énergie)
        const env = Math.max(0, 1 - (now - beat.pulseAt) / 340);
        scale *= 1 + 0.18 * energyFactor * env * env;
      } else if (layer.anim === 'flash') {
        const activeFlash = now < beat.flashUntil;
        if (n > 1) {
          const slot = beat.flashSlot % n;
          alpha *= slot === i ? (activeFlash ? 1 : 0.65) : 0.12;
        } else {
          alpha *= activeFlash ? 1 : 0.14;
        }
      } else if (layer.anim === 'derive') {
        const phase = beat.phase + (i / Math.max(1, n)) * Math.PI * 2;
        dx += Math.sin(now * 0.00085 + phase) * width * 0.04;
        dy += Math.cos(now * 0.00068 + phase) * height * 0.03;
        spin += Math.sin(now * 0.0005 + phase) * 10;
      } else if (layer.anim === 'glitch') {
        const strong = Math.max(0, 1 - (now - beat.glitchAt) / 220);
        dx += Math.sin(now * 0.055 + i * 1.9) * (3 + 20 * strong * energyFactor);
        alpha *= 0.72 + 0.28 * Math.sin(now * 0.03 + i);
      } else if (layer.anim === 'defile') {
        if (n > 1) {
          const active = beat.defileStep % n;
          const isOn = active === i;
          alpha *= isOn ? 1 : 0.12;
          if (isOn) scale *= 1.07;
        } else {
          // Même sur 1 exemplaire : balayage rythmique horizontal
          dx += Math.sin(now * 0.0032) * width * 0.12;
        }
      } else if (layer.anim === 'tourne') {
        spin += beat.spinAngle + (i / Math.max(1, n)) * 30;
      }

      if (layer.beat === 'pulse') {
        const p = (now - beat.pulseAt) / 340;
        if (p >= 0 && p < 1) scale *= 1 + 0.08 * energyFactor * Math.sin(Math.PI * p);
      } else if (layer.beat === 'drift') {
        dx += Math.sin(now * 0.0006 + beat.phase) * width * 0.03;
        scale *= 1 + 0.02 * Math.sin(now * 0.0009 + beat.phase);
      } else if (layer.beat === 'strobe' && now < beat.strobeUntil) {
        alpha *= 0.15;
      }

      const cx = geom.x + geom.w / 2;
      const cy = geom.y + geom.h / 2;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.globalCompositeOperation = layer.blend || 'source-over';
      ctx.translate(cx + dx, cy + dy);
      ctx.rotate((((layer.rotation || 0) + spin) * Math.PI) / 180);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);

      const glitchActive =
        layer.anim === 'glitch' || (layer.beat === 'glitch' && now - beat.glitchAt < 200);
      if (glitchActive) {
        const bands = 4;
        const bandH = geom.h / bands;
        const decay =
          now - beat.glitchAt < 220
            ? Math.max(0.4, 1 - (now - beat.glitchAt) / 220)
            : layer.anim === 'glitch'
              ? 0.35
              : 0;
        if (decay > 0) {
          for (let band = 0; band < bands; band += 1) {
            const offset = Math.sin(now * 0.06 + band * 2.1) * 18 * decay * energyFactor;
            ctx.save();
            ctx.beginPath();
            ctx.rect(geom.x - 40, geom.y + band * bandH, geom.w + 80, bandH + 1);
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

    /** Dessine un calque d'image (logo, symbole, cyber, graff). */
    function drawImageLayer(ctx, layer, state, width, height, now, dimFactor, energyFactor) {
      const img = assets.image(layer.asset);
      if (!img) return;
      const info = assets.info(layer.asset);
      const ratio = img.width / img.height;
      const sceneId = (state.scene && state.scene.id) || 'particles';
      const targetColor = resolveImageColor(layer, info, sceneId);

      const baseH = height * (layer.scale || 0.45);
      const baseW = baseH * ratio;

      const cells = LAYOUT_CELLS[layer.layout] || LAYOUT_CELLS.un;
      const single = cells.length === 1;
      const offX = ((layer.posX || 0) / 100) * width;
      const offY = ((layer.posY || 0) / 100) * height;

      for (let i = 0; i < cells.length; i += 1) {
        const cell = cells[i];
        tempGeom.w = baseW * cell[2];
        tempGeom.h = baseH * cell[2];
        if (single) {
          computePlacement(layer, width, height, tempGeom);
        } else {
          tempGeom.x = cell[0] * width - tempGeom.w / 2 + offX;
          tempGeom.y = cell[1] * height - tempGeom.h / 2 + offY;
        }

        withLayerCanvas(
          ctx,
          layer,
          tempGeom,
          width,
          height,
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
            // PNG transparent (info.alpha === true) : pleine résolution nette via tintedSprite.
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

    /** Dessine un calque texte GOTHAM avec étirement vertical (`layer.scaleY`). */
    function drawTextLayer(ctx, layer, state, width, height, now, dimFactor, energyFactor) {
      const content = layer.content;
      if (!content) return;
      const beat = beatStateOf(layer.id);
      if (content !== beat.lastContent) {
        beat.lastContent = content;
        beat.revealAt = now;
      }

      const sy = typeof layer.scaleY === 'number' && isFinite(layer.scaleY) ? layer.scaleY : 1.15;
      let size = height * 0.085 * (layer.scale || 1);
      ctx.save();
      ctx.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
      if ('letterSpacing' in ctx) ctx.letterSpacing = size * 0.14 + 'px';
      const measured = ctx.measureText(content).width;
      const maxWidth = width * 0.9;
      if (measured > maxWidth && measured > 0) {
        size *= maxWidth / measured;
        ctx.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
        if ('letterSpacing' in ctx) ctx.letterSpacing = size * 0.14 + 'px';
      }
      const textWidth = ctx.measureText(content).width;
      ctx.restore();

      const stretchedH = size * sy;
      tempGeom.w = Math.max(1, textWidth);
      tempGeom.h = Math.max(1, stretchedH * 1.18);
      computePlacement(layer, width, height, tempGeom);

      const reveal = Math.min(1, (now - beat.revealAt) / 360);
      const eased = reveal * reveal * (3 - 2 * reveal);
      const style = layer.style || 'plein';
      const sceneId = (state.scene && state.scene.id) || 'particles';
      const colors = resolveTextColors(layer, sceneId);

      withLayerCanvas(ctx, layer, tempGeom, width, height, now, dimFactor, energyFactor, (c, g) => {
        c.save();
        c.translate(g.x + g.w / 2, g.y + g.h / 2);
        c.scale(1, sy);
        c.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
        if ('letterSpacing' in c) c.letterSpacing = size * 0.14 + 'px';
        c.textAlign = 'center';
        c.textBaseline = 'middle';

        const boxH = size * 1.2;
        if (reveal < 1) {
          c.beginPath();
          c.rect(-textWidth, -boxH, textWidth * 2 * eased, boxH * 2);
          c.clip();
        }

        if (style === 'inverse') {
          c.fillStyle = colors.invBg;
          const padX = size * 0.22;
          const padY = size * 0.12;
          c.fillRect(-textWidth / 2 - padX, -boxH / 2 - padY, textWidth + padX * 2, boxH + padY * 2);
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

    /** Dessine une couche filtre (texture ou effet généré). */
    function drawFilterLayer(ctx, sourceCanvas, layer, width, height, now, dimFactor, energyFactor) {
      ensureFx(width, height);
      const beat = beatStateOf(layer.id);
      let alpha = layer.opacity * dimFactor;
      if (layer.beat === 'strobe' && now < beat.strobeUntil) alpha *= 0.15;

      const img = layer.asset ? assets.image(layer.asset) : null;
      if (img) {
        const texture = screenTexture(img, layer.asset, width, height);
        tempGeom.w = width;
        tempGeom.h = height;
        computePlacement(layer, width, height, tempGeom);
        withLayerCanvas(ctx, layer, tempGeom, width, height, now, dimFactor, energyFactor, (c) => {
          c.drawImage(texture, 0, 0, width, height);
        });
        return;
      }
      if (!layer.filter) return;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.globalCompositeOperation = layer.blend || 'source-over';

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
        grabFrame(sourceCanvas);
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
        grabFrame(sourceCanvas);
        drawTintedCopy(ctx, GVJ.PALETTE.pink, -4, 0.5, width, height);
        drawTintedCopy(ctx, '#FF7AD9', 4, 0.35, width, height);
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
        grabFrame(sourceCanvas);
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
        grabFrame(sourceCanvas);
        drawTintedCopy(ctx, GVJ.PALETTE.pink, -7, 0.55, width, height);
        drawTintedCopy(ctx, GVJ.PALETTE.white, 7, 0.3, width, height);
      } else if (layer.filter === 'noir') {
        ctx.globalCompositeOperation = 'saturation';
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, width, height);
      } else if (layer.filter === 'teinte-rose' || layer.filter === 'teinte-noir' || layer.filter === 'teinte-blanc') {
        ctx.globalCompositeOperation = layer.blend || 'source-over';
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

    /**
     * Applique les 9 FX Pads actifs (Hold manuel + Auto-FX burst) en post-traitement 60 FPS.
     */
    function drawFxPads(ctx, sourceCanvas, state, width, height, now, audioFrame) {
      ensureFx(width, height);
      const hold = (state.master && state.master.hold) || {};
      const isActive = (id) => Boolean(hold[id] || autoFxKey === id);

      // 7. MIROIR : symétrie gauche/droite (ou 4 quadrants sur gros kick)
      if (isActive('miroir')) {
        grabFrame(sourceCanvas);
        const halfW = width / 2;
        const halfH = height / 2;
        const fourQuad = Boolean(audioFrame && (audioFrame.bass > 0.62 || audioFrame.beat));
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        // Moitié droite = miroir de la moitié gauche
        ctx.save();
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(fx.canvas, 0, 0, fx.canvas.width / 2, fx.canvas.height, 0, 0, halfW, height);
        ctx.restore();
        if (fourQuad) {
          grabFrame(sourceCanvas);
          ctx.save();
          ctx.translate(0, height);
          ctx.scale(1, -1);
          ctx.drawImage(fx.canvas, 0, 0, fx.canvas.width, fx.canvas.height / 2, 0, 0, width, halfH);
          ctx.restore();
        }
        ctx.restore();
      }

      // 5. GLITCH CUT : cisaillement horizontal en 8 tranches + aberration rose/blanc
      if (isActive('glitchCut')) {
        grabFrame(sourceCanvas);
        const slices = 8;
        const srcSliceH = fx.canvas.height / slices;
        const dstSliceH = height / slices;
        const amp = Math.max(12, width * 0.045);
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        for (let s = 0; s < slices; s += 1) {
          const offset = Math.sin(now * 0.08 + s * 3.17) * amp;
          ctx.drawImage(
            fx.canvas,
            0,
            s * srcSliceH,
            fx.canvas.width,
            srcSliceH,
            offset,
            s * dstSliceH,
            width,
            dstSliceH + 1,
          );
        }
        drawTintedCopy(ctx, GVJ.PALETTE.pink, -10, 0.55, width, height);
        drawTintedCopy(ctx, GVJ.PALETTE.white, 10, 0.35, width, height);
        ctx.restore();
      }

      // 8. DUOTONE : bichromie extrême GOTHAM (#141414 + #FF1AAC), 100 % GPU canvas
      if (isActive('duotone')) {
        grabFrame(sourceCanvas);
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.filter = 'grayscale(1) brightness(190%) contrast(250%)';
        ctx.drawImage(fx.canvas, 0, 0, width, height);
        ctx.filter = 'none';
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = GVJ.PALETTE.pink;
        ctx.fillRect(0, 0, width, height);
        ctx.globalCompositeOperation = 'lighten';
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // 2. INVERT : négatif instantané plein cadre
      if (isActive('invert')) {
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = GVJ.PALETTE.white;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // 1. FLASH ROSE (Hold manuel direct ; Auto-FX passe par FlashGuard/StrobeBudget)
      if (hold.flash) {
        ctx.save();
        ctx.globalAlpha = 0.96;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = GVJ.PALETTE.pink;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // 4. FLASH BLANC (Hold manuel direct ; Auto-FX passe par FlashGuard/StrobeBudget)
      if (hold.flashWhite) {
        ctx.save();
        ctx.globalAlpha = 0.96;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = GVJ.PALETTE.white;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // 3. STROBE & bursts auto flash/flashWhite (strictement bridés par StrobeBudget)
      if (flashGuard) flashGuard.draw(ctx, width, height);

      // 9. BLACK CUT : coupure noire sèche instantanée
      if (isActive('blackCut')) {
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }

    /** Dessine la pile de calques non-filtres + bandeau DJ de secours. */
    function drawContentLayers(ctx, state, width, height, now, energyFactor) {
      let hasVisibleDjLayer = false;
      for (let i = 0; i < state.layers.length; i += 1) {
        const layer = state.layers[i];
        if (!layer.visible || layer.kind === 'filtre') continue;
        if (layer.dj && layer.content) hasVisibleDjLayer = true;
        if (layer.kind === 'texte') {
          drawTextLayer(ctx, layer, state, width, height, now, 1, energyFactor);
        } else {
          drawImageLayer(ctx, layer, state, width, height, now, 1, energyFactor);
        }
      }

      // Bandeau DJ EN COURS de secours si les 6 calques sont pleins.
      if (!hasVisibleDjLayer && state.dj && state.dj.visible && state.dj.name) {
        drawTextLayer(
          ctx,
          {
            id: '__dj_fallback__',
            kind: 'texte',
            content: state.dj.name,
            pos: 'bottom',
            posX: 0,
            posY: 0,
            scale: 0.95,
            scaleY: 1.15,
            rotation: 0,
            opacity: 1,
            blend: 'source-over',
            beat: 'none',
            anim: 'fixe',
            color: 'auto',
            style: 'inverse',
          },
          state,
          width,
          height,
          now,
          1,
          1,
        );
      }
    }

    /** Dessine les couches filtres (si `master.bypassFx` est faux). */
    function drawFilterLayers(ctx, sourceCanvas, state, width, height, now, energyFactor) {
      if (state.master && state.master.bypassFx) return;
      for (let i = 0; i < state.layers.length; i += 1) {
        const layer = state.layers[i];
        if (!layer.visible || layer.kind !== 'filtre') continue;
        drawFilterLayer(ctx, sourceCanvas, layer, width, height, now, 1, energyFactor);
      }
    }

    return {
      ensureFx: ensureFx,
      clearCaches: clearCaches,
      pruneLayerBeat: pruneLayerBeat,
      updateReactions: updateReactions,
      getZoomSlamTransform: getZoomSlamTransform,
      drawContentLayers: drawContentLayers,
      drawFilterLayers: drawFilterLayers,
      drawFxPads: drawFxPads,
      getActiveAutoFx: () => autoFxKey,
    };
  }

  GVJ.Render = {
    LAYOUT_CELLS: LAYOUT_CELLS,
    resolveImageColor: resolveImageColor,
    resolveTextColors: resolveTextColors,
    computePlacement: computePlacement,
    createRenderer: createRenderer,
  };
})(window.GVJ = window.GVJ || {});
