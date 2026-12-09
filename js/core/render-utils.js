/**
 * GOTHAM VJ — moteur de rendu partagé v0.6.0 (`live.html` et mini-aperçu du contrôleur).
 *
 * Pipeline de rendu :
 *   1. Fond (`GRUNGE` noir + couleur en `overlay`, ou `CAMÉRA`)
 *   2. Calques `cyber-graff` avec `plane === 'back'` (cover débordant, mode `mask` inclus)
 *   3. Calques `symbole` (grilles 1/4/6/8/9, zéro offset X/Y) et `texte` (PLEIN, scaleY = 1.8)
 *   4. Calques `cyber-graff` avec `plane === 'front'`
 *   5. Calques `filtre` → Grain → 9 FX Pads (flashs Rose/Blanc/Noir en `overlay` Photoshop)
 *
 * Cache `tintedSprite` indexé par `id|color` uniquement (taille max 1024 px, zéro allocation
 * pendant les zooms). Modulation temps réel Autopilote autour des réglages manuels de base.
 */
(function (GVJ) {
  'use strict';

  const MAX_TINT_DIM = 1024;
  const TEXT_SCALE_Y = GVJ.TEXT_SCALE_Y || 1.8;

  /** Dispositions [x, y, facteur] pour les calques SYMBOLES uniquement. */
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

  function resolveImageColor(layer, info) {
    const choice = layer.color || 'auto';
    if (choice === 'white') return GVJ.PALETTE.white;
    if (choice === 'pink') return GVJ.PALETTE.pink;
    if (choice === 'black') return GVJ.PALETTE.black;

    // Mode AUTO : sur fond grunge/caméra sombre, garantit un contraste net.
    if (!info.alpha) return GVJ.PALETTE.pink;
    if (info.dark) return GVJ.PALETTE.white;
    return null;
  }

  function resolveTextColor(layer) {
    const choice = layer.color || 'auto';
    if (choice === 'pink') return GVJ.PALETTE.pink;
    if (choice === 'black') return GVJ.PALETTE.black;
    return GVJ.PALETTE.white;
  }

  /**
   * Calcule [x, y, w, h] dans `out` sans muter `layer`.
   * Les `symbole` et `cyber-graff` n'appliquent aucun offset posX/posY.
   */
  function computePlacement(layer, width, height, out) {
    const pos = layer.pos || 'center';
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
    out.x = x;
    out.y = y;
    return out;
  }

  function createRenderer(assets, budget, flashGuard) {
    const layerBeat = new Map();
    /** Cache sprites teintés par `id|color` uniquement (taille native plafonnée 1024 px). */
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
          flipStep: 0,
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

    /**
     * Sprite teinté `source-in` mis en cache par `id|color` uniquement (taille max 1024 px).
     * Aucune allocation de canvas lors des animations de zoom/échelle.
     */
    function tintedSprite(img, id, colorHex) {
      const key = id + '|' + colorHex;
      const cached = tintCache.get(key);
      if (cached) return cached;
      const maxSide = Math.max(img.width || 1, img.height || 1);
      const scale = Math.min(1, MAX_TINT_DIM / maxSide);
      const rw = Math.max(1, Math.round(img.width * scale));
      const rh = Math.max(1, Math.round(img.height * scale));
      const tinted = document.createElement('canvas');
      tinted.width = rw;
      tinted.height = rh;
      const c = tinted.getContext('2d');
      c.drawImage(img, 0, 0, rw, rh);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = colorHex;
      c.fillRect(0, 0, rw, rh);
      if (tintCache.size > 96) tintCache.clear();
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

    function updateReactions(state, audioFrame, dt, now) {
      // Auto-FX : accepte tout seq !== lastAutoFxSeq (survit à un F5 du contrôleur).
      const afx = state.master && state.master.autoFx;
      if (afx && afx.key && afx.seq !== lastAutoFxSeq && afx.durationMs > 0) {
        lastAutoFxSeq = afx.seq;
        autoFxKey = afx.key;
        autoFxUntil = now + afx.durationMs;
        if (flashGuard) {
          if (afx.key === 'flash') {
            flashGuard.request(now, GVJ.PALETTE.pink, { mode: 'overlay', durationMs: afx.durationMs, alpha: 0.95, secondAlpha: 0.55 });
          } else if (afx.key === 'flashWhite') {
            flashGuard.request(now, GVJ.PALETTE.white, { mode: 'overlay', durationMs: afx.durationMs, alpha: 0.95, secondAlpha: 0.55 });
          } else if (afx.key === 'blackCut') {
            flashGuard.request(now, '#000000', { mode: 'overlay', durationMs: afx.durationMs, alpha: 1.0, secondAlpha: 0.7 });
          }
        }
      } else if (afx && !afx.key && now >= autoFxUntil) {
        autoFxKey = null;
      }
      if (autoFxKey && now >= autoFxUntil) {
        autoFxKey = null;
      }

      // Pulse rythmique autonome si aucun audio ne joue.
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
        if (flashGuard.request(now, col, { mode: 'overlay', durationMs: GVJ.Scenes.FLASH_MS, alpha: 1.0, secondAlpha: 0.65 })) {
          strobeAlternate = !strobeAlternate;
        }
      }

      for (let i = 0; i < state.layers.length; i += 1) {
        const layer = state.layers[i];
        if (!layer.visible) continue;
        const beat = beatStateOf(layer.id);

        if (layer.anim === 'tourne') {
          const speed = layer.kind === 'cyber-graff' ? 12 + bass * 14 : 42 + bass * 40;
          beat.spinAngle = (beat.spinAngle + dt * speed) % 360;
        }
        if (layer.anim === 'defile' && (layer.kind === 'symbole' || layer.kind === 'texte')) {
          if (hasBeat || now - beat.defileAt >= 220) {
            beat.defileStep += 1;
            beat.defileAt = now;
          }
        }
        if (layer.kind === 'filtre' && layer.anim === 'beat-flip' && hasBeat) {
          beat.flipStep = (beat.flipStep + 1) % 4;
        }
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
      return {
        zoom: zoomSlamVal,
        angleDeg: zoomSlamVal > 0.005 ? zoomSlamDir * 2.5 * (zoomSlamVal / 0.18) : 0,
      };
    }

    /**
     * Calcule les modulations temps réel Autopilote autour de la BASE manuelle du calque
     * (ne modifie jamais `layer.*` dans `state.layers`, et ne touche jamais `texte` / `dj`).
     */
    function computeAutopilotMod(layer, state, now, audioFrame, width, height, beat) {
      const ap = state.master && state.master.autopilot;
      if (!ap || !ap.on || layer.kind === 'texte' || layer.kind === 'filtre' || layer.dj) {
        return { opacityMult: 1, scaleMult: 1, dx: 0, dy: 0, rotDelta: 0 };
      }
      const bass = audioFrame ? audioFrame.bass || 0 : 0.28 + 0.18 * Math.sin(now * 0.003);
      const energy = audioFrame && typeof audioFrame.energy === 'number' ? Math.min(2, Math.max(0.6, audioFrame.energy)) : 1;
      const t = now * 0.001;
      const ph = beat.phase;

      // Adaptation temps réel CHILL / GROOVE / KICKS
      let vibeMult = 1;
      if (ap.adaptVibe && audioFrame && audioFrame.vibe) {
        if (audioFrame.vibe === 'chill') vibeMult = 0.35;
        else if (audioFrame.vibe === 'peak') vibeMult = 1.25;
      }

      // 1. Jeu opacité (± modOpacity %)
      const opAmt = ((ap.modOpacity || 0) / 100) * vibeMult;
      const opWave = Math.sin(t * 1.4 + ph) * 0.65 + (bass - 0.35) * 0.7;
      const opacityMult = Math.max(0.25, Math.min(1.5, 1 + opAmt * opWave));

      // 2. Jeu échelle (± modScale %)
      const scAmt = ((ap.modScale || 0) / 100) * vibeMult;
      const scWave =
        layer.kind === 'cyber-graff'
          ? 0.5 + 0.5 * Math.sin(t * 0.55 + ph) * 0.7 + bass * 0.35
          : Math.sin(t * 1.1 + ph) * 0.55 + (bass * energy - 0.3) * 0.65;
      const scaleMult =
        layer.kind === 'cyber-graff'
          ? Math.max(1.0, 1 + scAmt * 0.55 * scWave)
          : Math.max(0.55, Math.min(1.65, 1 + scAmt * scWave));

      // 3. Jeu mouvement / rotation (modMotion 0..100 %)
      const motAmt = ((ap.modMotion || 0) / 100) * vibeMult;
      let dx = 0;
      let dy = 0;
      let rotDelta = 0;
      if (motAmt > 0.01) {
        if (layer.kind === 'cyber-graff') {
          const driftBoost = ap.cgContinuousDrift ? 1 : 0.45;
          dx = Math.sin(t * 0.32 + ph) * width * 0.065 * motAmt * driftBoost;
          dy = Math.cos(t * 0.25 + ph * 1.3) * height * 0.055 * motAmt * driftBoost;
          rotDelta = Math.sin(t * 0.22 + ph) * 6 * motAmt;
        } else {
          dx = Math.sin(t * 0.75 + ph) * width * 0.03 * motAmt;
          dy = Math.cos(t * 0.62 + ph) * height * 0.025 * motAmt;
          rotDelta = Math.sin(t * 0.5 + ph) * 14 * motAmt;
        }
      }

      return { opacityMult, scaleMult, dx, dy, rotDelta };
    }

    function withLayerCanvas(ctx, layer, state, geom, width, height, now, audioFrame, energyFactor, paint, index, total, forceSourceOver) {
      const beat = beatStateOf(layer.id);
      const i = index || 0;
      const n = total || 1;
      const isCG = layer.kind === 'cyber-graff';

      const mod = computeAutopilotMod(layer, state, now, audioFrame, width, height, beat);
      let scale = mod.scaleMult;
      let alpha = layer.opacity * mod.opacityMult;
      let dx = mod.dx;
      let dy = mod.dy;
      let spin = mod.rotDelta;

      if (layer.anim === 'pulse') {
        const env = Math.max(0, 1 - (now - beat.pulseAt) / 340);
        scale *= 1 + (isCG ? 0.12 : 0.18) * energyFactor * env * env;
      } else if (layer.anim === 'zoom') {
        // Zoom lent respirant dédié CYBER & GRAFF (toujours >= 1.0 pour rester débordant)
        scale *= 1.04 + 0.14 * (0.5 + 0.5 * Math.sin(now * 0.0007 + beat.phase));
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
        if (isCG) {
          // Dérive ample dans la marge débordante (sans jamais montrer les bords)
          dx += Math.sin(now * 0.00038 + phase) * width * 0.07;
          dy += Math.cos(now * 0.00031 + phase) * height * 0.055;
          spin += Math.sin(now * 0.00024 + phase) * 4.5;
        } else {
          dx += Math.sin(now * 0.00085 + phase) * width * 0.04;
          dy += Math.cos(now * 0.00068 + phase) * height * 0.03;
          spin += Math.sin(now * 0.0005 + phase) * 10;
        }
      } else if (layer.anim === 'glitch') {
        const strong = Math.max(0, 1 - (now - beat.glitchAt) / 220);
        dx += Math.sin(now * 0.055 + i * 1.9) * (3 + 20 * strong * energyFactor);
        alpha *= 0.72 + 0.28 * Math.sin(now * 0.03 + i);
      } else if (layer.anim === 'defile' && !isCG) {
        if (n > 1) {
          const active = beat.defileStep % n;
          const isOn = active === i;
          alpha *= isOn ? 1 : 0.12;
          if (isOn) scale *= 1.07;
        } else {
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
      ctx.globalCompositeOperation = forceSourceOver ? 'source-over' : layer.blend === 'mask' ? 'source-over' : layer.blend || 'source-over';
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

    /** Dessine un calque `symbole` (grilles 1/4/6/8/9, sans offset X/Y) ou `cyber-graff` (cover débordant + mode MASQUE). */
    function drawImageLayer(ctx, sourceCanvas, layer, state, width, height, now, audioFrame, energyFactor) {
      const img = assets.image(layer.asset);
      if (!img) return;
      const info = assets.info(layer.asset);
      const isCG = layer.kind === 'cyber-graff';

      // Mode MASQUE dédié à CYBER & GRAFF : découpe la composition existante à travers la silhouette alpha
      if (isCG && layer.blend === 'mask') {
        ensureFx(width, height);
        grabFrame(sourceCanvas);

        const cover = Math.max(width / img.width, height / img.height);
        const effScale = Math.max(1.1, layer.scale || 1.45);
        tempGeom.w = img.width * cover * effScale;
        tempGeom.h = img.height * cover * effScale;
        tempGeom.x = (width - tempGeom.w) / 2;
        tempGeom.y = (height - tempGeom.h) / 2;

        const tc = fx.tintCtx;
        tc.setTransform(1, 0, 0, 1, 0, 0);
        tc.globalCompositeOperation = 'source-over';
        tc.globalAlpha = 1;
        tc.clearRect(0, 0, fx.tint.width, fx.tint.height);

        // Dessine la silhouette animée dans fx.tint
        withLayerCanvas(
          tc,
          layer,
          state,
          tempGeom,
          width,
          height,
          now,
          audioFrame,
          energyFactor,
          (c, g) => {
            c.globalAlpha = 1;
            const src = info.alpha ? img : maskSprite(layer.asset, GVJ.PALETTE.white) || img;
            c.drawImage(src, g.x, g.y, g.w, g.h);
          },
          0,
          1,
          true,
        );

        // Découpe la composition capturée dans la silhouette (source-in)
        tc.setTransform(1, 0, 0, 1, 0, 0);
        tc.globalAlpha = 1;
        tc.globalCompositeOperation = 'source-in';
        tc.drawImage(fx.canvas, 0, 0, fx.tint.width, fx.tint.height);
        tc.globalCompositeOperation = 'source-over';

        // Pose un fond noir #141414 à l'opacité du calque, puis la découpe masquée par-dessus
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(fx.tint, 0, 0, width, height);
        ctx.restore();
        return;
      }

      const targetColor = resolveImageColor(layer, info);

      if (isCG) {
        // CYBER & GRAFF : toujours vue unique débordante en mode cover * scale (>= 1.15)
        const cover = Math.max(width / img.width, height / img.height);
        const effScale = Math.max(1.1, layer.scale || 1.45);
        tempGeom.w = img.width * cover * effScale;
        tempGeom.h = img.height * cover * effScale;
        tempGeom.x = (width - tempGeom.w) / 2;
        tempGeom.y = (height - tempGeom.h) / 2;

        withLayerCanvas(
          ctx,
          layer,
          state,
          tempGeom,
          width,
          height,
          now,
          audioFrame,
          energyFactor,
          (c, g) => {
            if (!info.alpha) {
              const sprite = maskSprite(layer.asset, targetColor || GVJ.PALETTE.pink);
              if (sprite) {
                c.drawImage(sprite, g.x, g.y, g.w, g.h);
                return;
              }
            }
            const source = targetColor ? tintedSprite(img, layer.asset, targetColor) : img;
            c.drawImage(source, g.x, g.y, g.w, g.h);
          },
          0,
          1,
          false,
        );
        return;
      }

      // SYMBOLES : grilles 1 / 4 / 6 / 8 / 9, zéro offset X/Y
      const ratio = img.width / img.height;
      const baseH = height * (layer.scale || 0.45);
      const baseW = baseH * ratio;
      const cells = LAYOUT_CELLS[layer.layout] || LAYOUT_CELLS.un;
      const single = cells.length === 1;

      for (let i = 0; i < cells.length; i += 1) {
        const cell = cells[i];
        tempGeom.w = baseW * cell[2];
        tempGeom.h = baseH * cell[2];
        if (single) {
          computePlacement(layer, width, height, tempGeom);
        } else {
          tempGeom.x = cell[0] * width - tempGeom.w / 2;
          tempGeom.y = cell[1] * height - tempGeom.h / 2;
        }

        withLayerCanvas(
          ctx,
          layer,
          state,
          tempGeom,
          width,
          height,
          now,
          audioFrame,
          energyFactor,
          (c, g) => {
            if (!info.alpha) {
              const sprite = maskSprite(layer.asset, targetColor || GVJ.PALETTE.pink);
              if (sprite) {
                c.drawImage(sprite, g.x, g.y, g.w, g.h);
                return;
              }
            }
            const source = targetColor ? tintedSprite(img, layer.asset, targetColor) : img;
            c.drawImage(source, g.x, g.y, g.w, g.h);
          },
          i,
          cells.length,
          false,
        );
      }
    }

    /**
     * Texte GOTHAM v1.0.0 :
     *  - Style PLEIN uniquement, étirement vertical fixe à 1.8× (`TEXT_SCALE_Y`).
     *  - Position de base LOCKÉE CENTRÉE en vue `1`, et multi-grilles (`1/4/6/8/9`) via `LAYOUT_CELLS`.
     *  - Animations BPM complètes (`fixe / pulse / flash / derive / glitch / defile / tourne`).
     */
    function drawTextLayer(ctx, layer, state, width, height, now, audioFrame, energyFactor) {
      const content = layer.content;
      if (!content) return;
      const beat = beatStateOf(layer.id);
      if (content !== beat.lastContent) {
        beat.lastContent = content;
        beat.revealAt = now;
      }

      const cells = LAYOUT_CELLS[layer.layout] || LAYOUT_CELLS.un;
      const single = cells.length === 1;
      const baseSize = height * 0.085 * (layer.scale || 1);
      const reveal = Math.min(1, (now - beat.revealAt) / 340);
      const eased = reveal * reveal * (3 - 2 * reveal);
      const fill = resolveTextColor(layer);

      for (let i = 0; i < cells.length; i += 1) {
        const cell = cells[i];
        let size = baseSize * cell[2];
        ctx.save();
        ctx.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
        if ('letterSpacing' in ctx) ctx.letterSpacing = size * 0.14 + 'px';
        const measured = ctx.measureText(content).width;
        const maxWidth = single ? width * 0.9 : width * Math.min(0.46, cell[2] * 0.72);
        if (measured > maxWidth && measured > 0) {
          size *= maxWidth / measured;
          ctx.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
          if ('letterSpacing' in ctx) ctx.letterSpacing = size * 0.14 + 'px';
        }
        const textWidth = ctx.measureText(content).width;
        ctx.restore();

        tempGeom.w = Math.max(1, textWidth);
        tempGeom.h = Math.max(1, size * TEXT_SCALE_Y * 1.1);
        if (single) {
          // Position de base LOCKÉE CENTRÉE (zéro offset X/Y)
          tempGeom.x = (width - tempGeom.w) / 2;
          tempGeom.y = (height - tempGeom.h) / 2;
        } else {
          tempGeom.x = cell[0] * width - tempGeom.w / 2;
          tempGeom.y = cell[1] * height - tempGeom.h / 2;
        }

        withLayerCanvas(
          ctx,
          layer,
          state,
          tempGeom,
          width,
          height,
          now,
          audioFrame,
          energyFactor,
          (c, g) => {
            c.save();
            c.translate(g.x + g.w / 2, g.y + g.h / 2);
            c.scale(1, TEXT_SCALE_Y);
            c.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
            if ('letterSpacing' in c) c.letterSpacing = size * 0.14 + 'px';
            c.textAlign = 'center';
            c.textBaseline = 'middle';

            const boxH = size * 1.25;
            if (reveal < 1) {
              c.beginPath();
              c.rect(-textWidth, -boxH, textWidth * 2 * eased, boxH * 2);
              c.clip();
            }

            c.fillStyle = fill;
            c.fillText(content, 0, 0);
            c.restore();
          },
          i,
          cells.length,
          false,
        );
      }
    }

    /**
     * Rendu plein écran animé d'une texture overlay grunge (`assets/overlay/` ou `assets/textures/`).
     * Surdimensionné à `1.12×` en mode `cover` pour que les mouvements (`derive`, `pulse`,
     * `beat-flip`, `glitch`) ne découvrent jamais les bords de l'écran.
     */
    function drawOverlayTextureLayer(ctx, layer, width, height, now, energyFactor) {
      const img = layer.asset ? assets.image(layer.asset) : null;
      if (!img) return;
      const beat = beatStateOf(layer.id);
      const texture = screenTexture(img, layer.asset, width, height);

      let alpha = layer.opacity;
      if (layer.beat === 'strobe' && now < beat.strobeUntil) alpha *= 0.15;

      let scale = 1.12;
      let dx = 0;
      let dy = 0;
      let flipX = 1;
      let flipY = 1;

      if (layer.anim === 'derive') {
        dx = Math.sin(now * 0.00055 + beat.phase) * width * 0.045;
        dy = Math.cos(now * 0.00042 + beat.phase) * height * 0.04;
      } else if (layer.anim === 'pulse') {
        const env = Math.max(0, 1 - (now - beat.pulseAt) / 300);
        scale = 1.12 + 0.09 * energyFactor * env * env;
      } else if (layer.anim === 'beat-flip') {
        flipX = beat.flipStep === 1 || beat.flipStep === 2 ? -1 : 1;
        flipY = beat.flipStep === 2 || beat.flipStep === 3 ? -1 : 1;
      } else if (layer.anim === 'glitch') {
        const strong = Math.max(0, 1 - (now - beat.glitchAt) / 220);
        dx = Math.sin(now * 0.06 + beat.phase) * (4 + 22 * strong * energyFactor);
        scale = 1.14;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.globalCompositeOperation = layer.blend === 'mask' ? 'screen' : layer.blend || 'screen';
      ctx.translate(width / 2 + dx, height / 2 + dy);
      ctx.scale(scale * flipX, scale * flipY);
      ctx.drawImage(texture, -width / 2, -height / 2, width, height);
      ctx.restore();
    }

    function drawFilterLayer(ctx, sourceCanvas, layer, state, width, height, now, audioFrame, energyFactor) {
      ensureFx(width, height);
      const beat = beatStateOf(layer.id);
      let alpha = layer.opacity;
      if (layer.beat === 'strobe' && now < beat.strobeUntil) alpha *= 0.15;

      if (layer.asset) {
        drawOverlayTextureLayer(ctx, layer, width, height, now, energyFactor);
        return;
      }
      if (!layer.filter || layer.filter === 'overlay-tex') return;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.globalCompositeOperation = layer.blend === 'mask' ? 'source-over' : layer.blend || 'source-over';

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
     * Applique les 9 FX Pads (Hold manuel + Auto-FX) à 60 FPS.
     * FLASH ROSE, FLASH BLANC et FLASH NOIR s'appliquent STRICTEMENT en `overlay` Photoshop.
     */
    function drawFxPads(ctx, sourceCanvas, state, width, height, now, audioFrame) {
      ensureFx(width, height);
      const hold = (state.master && state.master.hold) || {};
      const isActive = (id) => Boolean(hold[id] || autoFxKey === id);

      // 7. MIROIR
      if (isActive('miroir')) {
        grabFrame(sourceCanvas);
        const halfW = width / 2;
        const halfH = height / 2;
        const fourQuad = Boolean(audioFrame && (audioFrame.bass > 0.62 || audioFrame.beat));
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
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

      // 5. GLITCH CUT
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
          ctx.drawImage(fx.canvas, 0, s * srcSliceH, fx.canvas.width, srcSliceH, offset, s * dstSliceH, width, dstSliceH + 1);
        }
        drawTintedCopy(ctx, GVJ.PALETTE.pink, -10, 0.55, width, height);
        drawTintedCopy(ctx, GVJ.PALETTE.white, 10, 0.35, width, height);
        ctx.restore();
      }

      // 8. DUOTONE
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

      // 2. INVERT
      if (isActive('invert')) {
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = GVJ.PALETTE.white;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // 1. FLASH ROSE (calque OVERLAY Photoshop — 2 passes 0.95 + 0.55)
      if (hold.flash) {
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = GVJ.PALETTE.pink;
        ctx.globalAlpha = 0.95;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 0.55;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // 4. FLASH BLANC (calque OVERLAY Photoshop — 2 passes 0.95 + 0.55)
      if (hold.flashWhite) {
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = GVJ.PALETTE.white;
        ctx.globalAlpha = 0.95;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 0.55;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // 9. FLASH NOIR (calque OVERLAY Photoshop — 2 passes 1.0 + 0.7)
      if (hold.blackCut) {
        ctx.save();
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = '#000000';
        ctx.globalAlpha = 1.0;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 0.7;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }

      // 3. STROBE & bursts auto flash / flashWhite / blackCut (mode OVERLAY + StrobeBudget)
      if (flashGuard) flashGuard.draw(ctx, width, height);
    }

    /**
     * Pipeline de contenu v0.6.0 :
     *   2. CYBER & GRAFF (`plane === 'back'`)
     *   3. SYMBOLES & TEXTES (+ DJ de secours)
     *   4. CYBER & GRAFF (`plane === 'front'`)
     */
    function drawContentLayers(ctx, sourceCanvas, state, width, height, now, audioFrame, energyFactor) {
      // Passe 2 : CYBER & GRAFF DERRIÈRE
      for (let i = 0; i < state.layers.length; i += 1) {
        const layer = state.layers[i];
        if (!layer.visible || layer.kind !== 'cyber-graff' || layer.plane === 'front') continue;
        drawImageLayer(ctx, sourceCanvas, layer, state, width, height, now, audioFrame, energyFactor);
      }

      // Passe 3 : SYMBOLES & TEXTES
      let hasVisibleDjLayer = false;
      for (let i = 0; i < state.layers.length; i += 1) {
        const layer = state.layers[i];
        if (!layer.visible || layer.kind === 'filtre' || layer.kind === 'cyber-graff') continue;
        if (layer.dj && layer.content) hasVisibleDjLayer = true;
        if (layer.kind === 'texte') {
          drawTextLayer(ctx, layer, state, width, height, now, audioFrame, energyFactor);
        } else {
          drawImageLayer(ctx, sourceCanvas, layer, state, width, height, now, audioFrame, energyFactor);
        }
      }

      // Texte DJ EN COURS de secours (PLEIN, étiré 1.8) si les 6 calques sont occupés
      if (!hasVisibleDjLayer && state.dj && state.dj.visible && state.dj.name) {
        drawTextLayer(
          ctx,
          {
            id: '__dj_fallback__',
            kind: 'texte',
            content: state.dj.name,
            pos: 'center',
            posX: 0,
            posY: 0,
            scale: 0.95,
            rotation: 0,
            opacity: 1,
            blend: 'source-over',
            beat: 'none',
            layout: 'un',
            anim: 'fixe',
            color: 'auto',
            style: 'plein',
            dj: true,
          },
          state,
          width,
          height,
          now,
          audioFrame,
          1,
        );
      }

      // Passe 4 : CYBER & GRAFF DEVANT (surcouche)
      for (let i = 0; i < state.layers.length; i += 1) {
        const layer = state.layers[i];
        if (!layer.visible || layer.kind !== 'cyber-graff' || layer.plane !== 'front') continue;
        drawImageLayer(ctx, sourceCanvas, layer, state, width, height, now, audioFrame, energyFactor);
      }
    }

    function drawFilterLayers(ctx, sourceCanvas, state, width, height, now, audioFrame, energyFactor) {
      // 1. Filtres de traitement (scanlines, halation, vhs, etc.)
      for (let i = 0; i < state.layers.length; i += 1) {
        const layer = state.layers[i];
        if (!layer.visible || layer.kind !== 'filtre' || layer.asset) continue;
        drawFilterLayer(ctx, sourceCanvas, layer, state, width, height, now, audioFrame, energyFactor);
      }
      // 2. Overlays grunge (`assets/overlay/` et textures) tout au-dessus avant Grain & 9 FX Pads
      for (let i = 0; i < state.layers.length; i += 1) {
        const layer = state.layers[i];
        if (!layer.visible || layer.kind !== 'filtre' || !layer.asset) continue;
        drawOverlayTextureLayer(ctx, layer, width, height, now, energyFactor);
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
    TEXT_SCALE_Y: TEXT_SCALE_Y,
    resolveImageColor: resolveImageColor,
    resolveTextColor: resolveTextColor,
    computePlacement: computePlacement,
    createRenderer: createRenderer,
  };
})(window.GVJ = window.GVJ || {});
