/**
 * GOTHAM VJ — moteur de rendu partagé V2.0 (`live.html` et aperçu contrôleur).
 *
 * Ordre de rendu dynamique piloté par `state.layerOrder` (du bas vers le haut) :
 *   1. FOND (verrouillé tout en bas : Grunge 8 couleurs / Caméra / Vidéos SUBWAY & SLIME)
 *   2. Les 5 calques mobiles (`cyber`, `symboles`, `texte`, `textures`, `filtres`) selon `state.layerOrder`
 *   3. Grain pur (côté `live.html`)
 *   4. Rack 9 FX Pads (flashs Rose / Blanc / Noir en `overlay` Photoshop + StrobeBudget)
 *
 * Spécifications strictes V2.0 :
 *  - `MOSAÏQUE 1 / 2 / 3` : pixelisation nette sans anticrénelage (`imageSmoothingEnabled = false`).
 *  - `GLITCH` ultra-bref (`95 ms` max sur les beats, puis retour strict à 0).
 *  - `textureCache` étendu à 24 entrées, `TEXTURES` en `cover * 1.18`.
 *  - `SYMBOLES` échelle `0.70–1.30` (1.0 = `height * 0.45`), grilles `1 / 4 / 6 / 9`, 100 % si ON.
 *  - `TEXTE` style `PLEIN`, étirement `1.8×`, centré en vue 1, grilles `1 / 4 / 6 / 9`, zéro rotation.
 *  - `tintedSprite` indexé par `id|color` uniquement (plafonné 1024 px).
 */
(function (GVJ) {
  'use strict';

  const MAX_TINT_DIM = 1024;
  const TEXT_SCALE_Y = GVJ.TEXT_SCALE_Y || 1.8;
  const GLITCH_MS = 95;
  const TEXTURE_CACHE_MAX = 24;

  /** 4 dispositions strictes [x, y, facteur] : 1 / 4 / 6 / 9 (zéro 8). */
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
    if (typeof hex === 'string' && /^#[0-9A-F]{6}$/i.test(hex)) {
      return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    }
    if (hex === GVJ.PALETTE.pink) return [255, 26, 172];
    if (hex === GVJ.PALETTE.black) return [20, 20, 20];
    return [255, 255, 255];
  }

  function resolveImageColor(colorChoice, info) {
    const choice = colorChoice || 'auto';
    if (choice === 'white') return GVJ.PALETTE.white;
    if (choice === 'pink') return GVJ.PALETTE.pink;
    if (choice === 'black') return GVJ.PALETTE.black;
    if (typeof choice === 'string' && /^#[0-9A-F]{6}$/i.test(choice)) return choice.toUpperCase();
    if (!info.alpha) return GVJ.PALETTE.pink;
    if (info.dark) return GVJ.PALETTE.white;
    return null;
  }

  function resolveTextColor(colorChoice) {
    const choice = colorChoice || 'auto';
    if (choice === 'pink') return GVJ.PALETTE.pink;
    if (choice === 'black') return GVJ.PALETTE.black;
    if (typeof choice === 'string' && /^#[0-9A-F]{6}$/i.test(choice)) return choice.toUpperCase();
    return GVJ.PALETTE.white;
  }

  function createRenderer(assets, budget, flashGuard) {
    const beatMap = new Map();
    const tintCache = new Map();
    const maskSpriteCache = new Map();
    const textureCache = new Map();
    const tempGeom = { x: 0, y: 0, w: 0, h: 0 };

    const BLOOM_PAD = 18;
    const fx = {
      canvas: null,
      ctx: null,
      bloom: null,
      bloomCtx: null,
      blur: null,
      blurCtx: null,
      mosaic: null,
      mosaicCtx: null,
      layerBuf: null,
      layerCtx: null,
      scanlines: null,
      noise: null,
      noisePattern: null,
      vlines: null,
    };

    let lastAutoBeatMs = -1e9;
    let lastBeatReactionMs = -1e9;
    let lastKickReactionMs = -1e9;
    let lastAutoFxSeq = 0;
    let autoFxKey = null;
    let autoFxUntil = 0;
    let strobeAlternate = false;
    let zoomSlamVal = 0;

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
      const bw = Math.max(1, Math.round(w / 4));
      const bh = Math.max(1, Math.round(h / 4));
      fx.bloom = document.createElement('canvas');
      fx.bloom.width = bw + BLOOM_PAD * 2;
      fx.bloom.height = bh + BLOOM_PAD * 2;
      fx.bloomCtx = fx.bloom.getContext('2d');
      fx.blur = document.createElement('canvas');
      fx.blur.width = bw + BLOOM_PAD * 2;
      fx.blur.height = bh + BLOOM_PAD * 2;
      fx.blurCtx = fx.blur.getContext('2d');
      if (!fx.mosaic) {
        fx.mosaic = document.createElement('canvas');
        fx.mosaicCtx = fx.mosaic.getContext('2d');
      }
      if (!fx.layerBuf || fx.layerBuf.width !== w || fx.layerBuf.height !== h) {
        fx.layerBuf = document.createElement('canvas');
        fx.layerBuf.width = w;
        fx.layerBuf.height = h;
        fx.layerCtx = fx.layerBuf.getContext('2d');
      }
      fx.scanlines = null;
    }

    function grabFrame(sourceCanvas) {
      fx.ctx.setTransform(1, 0, 0, 1, 0, 0);
      fx.ctx.clearRect(0, 0, fx.canvas.width, fx.canvas.height);
      fx.ctx.drawImage(sourceCanvas, 0, 0, fx.canvas.width, fx.canvas.height);
    }

    function beatStateOf(key) {
      let entry = beatMap.get(key);
      if (!entry) {
        entry = {
          pulseAt: -1e9,
          glitchAt: -1e9,
          strobeUntil: 0,
          flashUntil: 0,
          flashSlot: 0,
          flipStep: 0,
          spinAngle: 0,
          phase: Math.random() * Math.PI * 2,
          revealAt: -1e9,
          lastContent: '',
        };
        beatMap.set(key, entry);
      }
      return entry;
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

    /** Cache `tintedSprite` strictement indexé par `id|color` (max 1024 px). */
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
      if (textureCache.size >= TEXTURE_CACHE_MAX) {
        const firstKey = textureCache.keys().next().value;
        textureCache.delete(firstKey);
      }
      textureCache.set(key, c2);
      return c2;
    }

    function motionScaleOf(state) {
      const energyNorm = (typeof state.energy === 'number' ? state.energy : 50) / 100;
      const amp = (state.general && typeof state.general.amplitude === 'number' ? state.general.amplitude : 100) / 100;
      return (0.3 + energyNorm * 1.0) * amp;
    }

    function updateReactions(state, audioFrame, dt, now) {
      // Auto-FX : accepte tout seq !== lastAutoFxSeq (survit à F5).
      const afx = state.autoFx;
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

      const bpm = (audioFrame && audioFrame.bpm) || (state.audio && state.audio.manualBpm) || 125;
      const autoPeriodMs = 60000 / Math.max(60, Math.min(200, bpm));
      let rawBeat = Boolean(
        audioFrame && (typeof audioFrame.clockBeat === 'boolean' ? audioFrame.clockBeat : audioFrame.beat),
      );
      if (!audioFrame && state.general && state.general.silentClock !== false) {
        if (now - lastAutoBeatMs >= autoPeriodMs) {
          lastAutoBeatMs = now;
          rawBeat = true;
        }
      } else if (rawBeat) {
        lastAutoBeatMs = now;
      }
      // Strict 170 ms debounce on beat reactions (prevents burst animations on 120/144 Hz or noisy audio)
      let hasBeat = false;
      if (rawBeat && now - lastBeatReactionMs >= 170) {
        lastBeatReactionMs = now;
        hasBeat = true;
      }

      // PULSE CORRECTION: trigger PULSE directly on every detected real kick (150 ms anti-bounce)
      const pulseCorrection = !(state.general && state.general.pulseCorrection === false);
      const hasRealAudio = Boolean(
        audioFrame &&
          !audioFrame.synthetic &&
          (audioFrame.kick || audioFrame.level > 0.002 || audioFrame.bass > 0.002),
      );
      let kickHit = false;
      if (hasRealAudio && audioFrame.kick && now - lastKickReactionMs >= 150) {
        lastKickReactionMs = now;
        kickHit = true;
      }
      const recentKick = Boolean(
        hasRealAudio &&
          (kickHit || (typeof audioFrame.lastKickAt === 'number' && now - audioFrame.lastKickAt <= 140)),
      );
      const pulseTrigger = pulseCorrection ? kickHit : hasBeat;

      const bass = audioFrame ? audioFrame.bass || 0 : 0.25;
      const hold = state.hold || {};
      const zoomActive = Boolean(hold.zoomSlam || autoFxKey === 'zoomSlam');
      if (zoomActive) {
        if (zoomSlamVal < 0.08 || hasBeat) {
          zoomSlamVal = 0.2;
        } else {
          zoomSlamVal += (0.14 - zoomSlamVal) * Math.min(1, dt * 10);
        }
      } else if (zoomSlamVal > 0.001) {
        zoomSlamVal *= Math.exp(-dt * 14);
        if (zoomSlamVal < 0.002) zoomSlamVal = 0;
      }

      if ((hold.strobe || autoFxKey === 'strobe') && flashGuard) {
        const col = strobeAlternate ? GVJ.PALETTE.pink : GVJ.PALETTE.white;
        if (flashGuard.request(now, col, { mode: 'overlay', durationMs: GVJ.Scenes.FLASH_MS, alpha: 1.0, secondAlpha: 0.65 })) {
          strobeAlternate = !strobeAlternate;
        }
      }

      const L = state.layers;
      if (!L) return;

      // SYMBOLES
      if (L.symboles && L.symboles.enabled) {
        const b = beatStateOf('symboles');
        if (L.symboles.anim === 'tourne') {
          b.spinAngle = (b.spinAngle + dt * (42 + bass * 40)) % 360;
        }
        if (L.symboles.anim === 'flash' && hasBeat) {
          if (budget.allow(now, 90)) {
            b.flashUntil = now + 90;
            b.flashSlot += 1;
            if (!pulseCorrection || recentKick) b.pulseAt = now;
          }
        }
        if (pulseTrigger && (L.symboles.beat === 'pulse' || L.symboles.anim === 'pulse')) {
          b.pulseAt = now;
        }
        if (hasBeat) {
          if (L.symboles.beat === 'glitch' || L.symboles.anim === 'glitch') b.glitchAt = now;
          if (L.symboles.beat === 'strobe' && budget.allow(now)) b.strobeUntil = now + GVJ.Scenes.FLASH_MS;
        }
      }

      // CYBER
      if (L.cyber && L.cyber.enabled) {
        const b = beatStateOf('cyber');
        if (L.cyber.anim === 'tourne') {
          const cyberMotion = Math.min(1.25, Math.max(0.35, 0.55 + motionScaleOf(state) * 0.45));
          b.spinAngle = (b.spinAngle + dt * (6.5 + bass * 3.5) * cyberMotion) % 360;
        }
        if (L.cyber.anim === 'flash' && hasBeat) {
          if (budget.allow(now, 90)) {
            b.flashUntil = now + 90;
            if (!pulseCorrection || recentKick) b.pulseAt = now;
          }
        }
        if (pulseTrigger && (L.cyber.beat === 'pulse' || L.cyber.anim === 'pulse')) {
          b.pulseAt = now;
        }
        if (hasBeat) {
          if (L.cyber.beat === 'glitch' || L.cyber.anim === 'glitch') b.glitchAt = now;
          if (L.cyber.beat === 'strobe' && budget.allow(now)) b.strobeUntil = now + GVJ.Scenes.FLASH_MS;
        }
      }

      // TEXTE (jamais de rotation ni dérive)
      if (L.texte && L.texte.enabled) {
        const b = beatStateOf('texte');
        if (L.texte.anim === 'flash' && hasBeat) {
          if (budget.allow(now, 90)) {
            b.flashUntil = now + 90;
            b.flashSlot += 1;
            if (!pulseCorrection || recentKick) b.pulseAt = now;
          }
        }
        if (pulseTrigger && (L.texte.beat === 'pulse' || L.texte.anim === 'pulse')) {
          b.pulseAt = now;
        }
        if (hasBeat) {
          if (L.texte.beat === 'glitch' || L.texte.anim === 'glitch') b.glitchAt = now;
          if (L.texte.beat === 'strobe' && budget.allow(now)) b.strobeUntil = now + GVJ.Scenes.FLASH_MS;
        }
      }

      // TEXTURES
      if (L.textures && L.textures.enabled) {
        const b = beatStateOf('textures');
        if (pulseTrigger && L.textures.anim === 'pulse') {
          b.pulseAt = now;
        }
        if (hasBeat) {
          if (L.textures.anim === 'beat-flip') b.flipStep = (b.flipStep + 1) % 4;
          if (L.textures.anim === 'glitch') b.glitchAt = now;
        }
      }

      // FILTRES
      if (L.filtres && L.filtres.enabled) {
        const b = beatStateOf('filtres');
        if (pulseTrigger && L.filtres.beat === 'pulse') {
          b.pulseAt = now;
        }
        if (hasBeat) {
          if (L.filtres.beat === 'glitch') b.glitchAt = now;
          if (L.filtres.beat === 'strobe' && budget.allow(now)) b.strobeUntil = now + GVJ.Scenes.FLASH_MS;
        }
      }
    }

    function getZoomSlamTransform() {
      return {
        zoom: zoomSlamVal,
        angleDeg: 0,
      };
    }

    /**
     * Enveloppe de transformation partagée pour SYMBOLES, CYBER et TEXTE.
     * GLITCH strictement bref : actif UNIQUEMENT pendant `GLITCH_MS = 95 ms` après un beat.
     */
    function paintTransformed(ctx, key, cfg, state, geom, width, height, now, energyFactor, paint, index, total, overrideBlend) {
      const b = beatStateOf(key);
      const i = index || 0;
      const n = total || 1;
      const isCyber = key === 'cyber';
      const isTexte = key === 'texte';
      const mScale = motionScaleOf(state);

      let scale = 1;
      let alpha = 1;
      let dx = 0;
      let dy = 0;
      let spin = 0;

      // Rotation animée optionnelle sur SYMBOLES
      if (key === 'symboles' && cfg.auto && cfg.auto.animRotation) {
        spin += Math.sin(now * 0.0009 + b.phase) * 18 * mScale;
      }

      if (cfg.anim === 'pulse') {
        const env = Math.max(0, 1 - (now - b.pulseAt) / 300);
        scale *= 1 + (isCyber ? 0.12 : 0.18) * energyFactor * mScale * env * env;
      } else if (cfg.anim === 'zoom' && isCyber) {
        scale *= 1.04 + 0.14 * mScale * (0.5 + 0.5 * Math.sin(now * 0.0007 + b.phase));
      } else if (cfg.anim === 'flash') {
        const activeFlash = now < b.flashUntil;
        if (n > 1) {
          const slot = b.flashSlot % n;
          alpha *= slot === i ? (activeFlash ? 1 : 0.65) : 0.12;
        } else {
          alpha *= activeFlash ? 1 : 0.14;
        }
      } else if (cfg.anim === 'derive' && isCyber) {
        const phase = b.phase + (i / Math.max(1, n)) * Math.PI * 2;
        dx += Math.sin(now * 0.00038 + phase) * width * 0.065 * Math.min(1.2, mScale);
        dy += Math.cos(now * 0.00031 + phase) * height * 0.052 * Math.min(1.2, mScale);
        spin += Math.sin(now * 0.00024 + phase) * 4.5 * mScale;
      } else if (cfg.anim === 'tourne' && !isTexte) {
        spin += b.spinAngle + (i / Math.max(1, n)) * 30;
      }

      // Réaction beat secondaire
      if (cfg.beat === 'pulse') {
        const p = (now - b.pulseAt) / 300;
        if (p >= 0 && p < 1) scale *= 1 + 0.09 * energyFactor * mScale * Math.sin(Math.PI * p);
      } else if (cfg.beat === 'drift' && !isTexte) {
        dx += Math.sin(now * 0.0006 + b.phase) * width * 0.03 * mScale;
      } else if (cfg.beat === 'strobe' && now < b.strobeUntil) {
        alpha *= 0.15;
      }

      // GLITCH ULTRA-BREF : UNIQUEMENT 95 ms sur le beat, puis retour strict à 0
      const glitchAge = now - b.glitchAt;
      const glitchBurst =
        (cfg.anim === 'glitch' || cfg.beat === 'glitch') && glitchAge >= 0 && glitchAge < GLITCH_MS;
      const glitchEnv = glitchBurst ? 1 - glitchAge / GLITCH_MS : 0;
      if (glitchBurst) {
        dx += Math.sin(now * 0.09 + i * 2.3) * 18 * glitchEnv * Math.min(1.4, mScale);
      }

      const cx = geom.x + geom.w / 2;
      const cy = geom.y + geom.h / 2;
      const baseRot = isTexte ? 0 : cfg.rotation || 0;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.globalCompositeOperation = overrideBlend || cfg.blend || 'source-over';
      ctx.translate(cx + dx, cy + dy);
      if (!isTexte && (baseRot !== 0 || spin !== 0)) {
        ctx.rotate(((baseRot + spin) * Math.PI) / 180);
      }
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);

      if (glitchBurst) {
        const bands = 4;
        const bandH = geom.h / bands;
        for (let band = 0; band < bands; band += 1) {
          const offset = Math.sin(now * 0.11 + band * 2.7) * 20 * glitchEnv * energyFactor;
          ctx.save();
          ctx.beginPath();
          ctx.rect(geom.x - 40, geom.y + band * bandH, geom.w + 80, bandH + 1);
          ctx.clip();
          ctx.translate(offset, 0);
          paint(ctx, geom);
          ctx.restore();
        }
      } else {
        paint(ctx, geom);
      }
      ctx.restore();
    }

    /** Calque CYBER (Cyber + Graff réunis, toujours seul & débordant `cover * scale`). */
    function drawCyber(ctx, state, width, height, now, energyFactor, overrideBlend) {
      const cfg = state.layers.cyber;
      if (!cfg || !cfg.enabled || !cfg.asset) return;
      const img = assets.image(cfg.asset);
      if (!img) return;
      const info = assets.info(cfg.asset);
      const targetColor = resolveImageColor(cfg.color, info);
      const cover = Math.max(width / img.width, height / img.height);
      const effScale = Math.max(1.15, cfg.scale || 1.45);
      tempGeom.w = img.width * cover * effScale;
      tempGeom.h = img.height * cover * effScale;
      tempGeom.x = (width - tempGeom.w) / 2;
      tempGeom.y = (height - tempGeom.h) / 2;

      paintTransformed(
        ctx,
        'cyber',
        cfg,
        state,
        tempGeom,
        width,
        height,
        now,
        energyFactor,
        (c, g) => {
          if (!info.alpha) {
            const sprite = maskSprite(cfg.asset, targetColor || GVJ.PALETTE.pink);
            if (sprite) {
              c.drawImage(sprite, g.x, g.y, g.w, g.h);
              return;
            }
          }
          const source = targetColor ? tintedSprite(img, cfg.asset, targetColor) : img;
          c.drawImage(source, g.x, g.y, g.w, g.h);
        },
        0,
        1,
        overrideBlend,
      );
    }

    /** Calque SYMBOLES (grilles 1/4/6/9, centré en vue 1, échelle 0.70–1.30 où 1.0 = height * 0.45). */
    function drawSymboles(ctx, state, width, height, now, energyFactor, overrideBlend) {
      const cfg = state.layers.symboles;
      if (!cfg || !cfg.enabled || !cfg.asset) return;
      const img = assets.image(cfg.asset);
      if (!img) return;
      const info = assets.info(cfg.asset);
      const targetColor = resolveImageColor(cfg.color, info);

      const ratio = img.width / img.height;
      const scaleNorm = Math.min(1.3, Math.max(0.7, cfg.scale || 1.0));
      const baseH = height * 0.45 * scaleNorm;
      const baseW = baseH * ratio;
      const cells = LAYOUT_CELLS[cfg.layout] || LAYOUT_CELLS.un;

      for (let i = 0; i < cells.length; i += 1) {
        const cell = cells[i];
        tempGeom.w = baseW * cell[2];
        tempGeom.h = baseH * cell[2];
        tempGeom.x = cell[0] * width - tempGeom.w / 2;
        tempGeom.y = cell[1] * height - tempGeom.h / 2;

        paintTransformed(
          ctx,
          'symboles',
          cfg,
          state,
          tempGeom,
          width,
          height,
          now,
          energyFactor,
          (c, g) => {
            if (!info.alpha) {
              const sprite = maskSprite(cfg.asset, targetColor || GVJ.PALETTE.pink);
              if (sprite) {
                c.drawImage(sprite, g.x, g.y, g.w, g.h);
                return;
              }
            }
            const source = targetColor ? tintedSprite(img, cfg.asset, targetColor) : img;
            c.drawImage(source, g.x, g.y, g.w, g.h);
          },
          i,
          cells.length,
          overrideBlend,
        );
      }
    }

    /** TEXT layer: real glyph-box centering (actualBoundingBox), edge-to-edge LARGE, 4 Gotham weights & X/Y RATIO. */
    function drawTexte(ctx, state, width, height, now, energyFactor, overrideBlend) {
      const cfg = state.layers.texte;
      if (!cfg || !cfg.enabled || !cfg.content) return;
      const content = cfg.content.toUpperCase();
      const b = beatStateOf('texte');
      if (content !== b.lastContent) {
        b.lastContent = content;
        b.revealAt = now;
      }

      const cells = LAYOUT_CELLS[cfg.layout] || LAYOUT_CELLS.un;
      const single = cells.length === 1;
      const stepIdx = typeof cfg.scaleStep === 'number' ? Math.max(0, Math.min(2, Math.round(cfg.scaleStep))) : 0;
      const ratioXY = typeof cfg.ratioXY === 'number' && isFinite(cfg.ratioXY) ? Math.max(0.4, Math.min(2.2, cfg.ratioXY)) : 1.0;
      const weightDef = (GVJ.TEXT_WEIGHTS || []).find((w) => w.id === cfg.weight) || { css: 700 };
      const fontWeight = weightDef.css;

      const reveal = Math.min(1, (now - b.revealAt) / 300);
      const eased = reveal * reveal * (3 - 2 * reveal);
      const fill = resolveTextColor(cfg.color);

      // Measure real inked glyph bounding box at a 100px reference size (eliminates descender dead space)
      const REF_SIZE = 100;
      const letterGapFactor = single ? (stepIdx === 2 ? 0.03 : 0.06) : 0.09;
      ctx.save();
      ctx.font = fontWeight + ' ' + REF_SIZE + 'px ' + GVJ.FONT_STACK;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      if ('letterSpacing' in ctx) ctx.letterSpacing = REF_SIZE * letterGapFactor + 'px';
      const refM = ctx.measureText(content);
      ctx.restore();

      const refAsc =
        typeof refM.actualBoundingBoxAscent === 'number' && refM.actualBoundingBoxAscent > 0
          ? refM.actualBoundingBoxAscent
          : 72;
      const refDesc =
        typeof refM.actualBoundingBoxDescent === 'number' && refM.actualBoundingBoxDescent >= 0
          ? refM.actualBoundingBoxDescent
          : 0;
      const refGlyphH = Math.max(1, refAsc + refDesc);
      const hasHorizBox =
        typeof refM.actualBoundingBoxLeft === 'number' &&
        typeof refM.actualBoundingBoxRight === 'number' &&
        refM.actualBoundingBoxLeft + refM.actualBoundingBoxRight > 0;
      const refGlyphW = hasHorizBox
        ? refM.actualBoundingBoxLeft + refM.actualBoundingBoxRight
        : Math.max(1, refM.width);
      const refCenterShiftX = hasHorizBox ? (refM.actualBoundingBoxLeft - refM.actualBoundingBoxRight) / 2 : 0;

      // Target visual glyph height at ratioXY = 1.0: SMALL (~38%), MEDIUM (~68%), LARGE (102% edge-to-edge)
      const singleHeightFrac = stepIdx === 2 ? 1.02 : stepIdx === 1 ? 0.68 : 0.38;
      const gridStepFrac = stepIdx === 2 ? 1.02 : stepIdx === 1 ? 0.72 : 0.45;

      for (let i = 0; i < cells.length; i += 1) {
        const cell = cells[i];
        const targetH = single ? height * singleHeightFrac : height * cell[2] * 0.68 * gridStepFrac;
        const size = (targetH / (TEXT_SCALE_Y * (refGlyphH / REF_SIZE)));
        const scaleUnit = size / REF_SIZE;

        const asc = refAsc * scaleUnit;
        const desc = refDesc * scaleUnit;
        const glyphH = refGlyphH * scaleUnit;
        const glyphW = refGlyphW * scaleUnit;
        const drawX = refCenterShiftX * scaleUnit;
        const drawY = (asc - desc) / 2;

        // Edge-to-edge width fit on LARGE (100% canvas width, no safety padding); X/Y RATIO applied freely after
        const maxW = single ? (stepIdx === 2 ? width * 1.0 : width * 0.95) : width * Math.min(0.48, cell[2] * 0.8);
        const baseFitX = glyphW > maxW && glyphW > 0 ? maxW / glyphW : 1;
        const finalScaleX = baseFitX / Math.sqrt(ratioXY);
        const finalScaleY = TEXT_SCALE_Y * ratioXY;

        tempGeom.w = Math.max(1, glyphW * finalScaleX);
        tempGeom.h = Math.max(1, glyphH * finalScaleY);
        tempGeom.x = cell[0] * width - tempGeom.w / 2;
        tempGeom.y = cell[1] * height - tempGeom.h / 2;

        paintTransformed(
          ctx,
          'texte',
          cfg,
          state,
          tempGeom,
          width,
          height,
          now,
          energyFactor,
          (c, g) => {
            c.save();
            c.translate(g.x + g.w / 2, g.y + g.h / 2);
            c.scale(finalScaleX, finalScaleY);
            c.font = fontWeight + ' ' + size + 'px ' + GVJ.FONT_STACK;
            if ('letterSpacing' in c) c.letterSpacing = size * letterGapFactor + 'px';
            c.textAlign = 'center';
            c.textBaseline = 'alphabetic';

            if (reveal < 1) {
              const clipW = glyphW * 1.1;
              const clipH = glyphH * 1.2;
              c.beginPath();
              c.rect(-clipW / 2, -clipH / 2, clipW * eased, clipH);
              c.clip();
            }
            c.fillStyle = fill;
            c.fillText(content, drawX, drawY);
            c.restore();
          },
          i,
          cells.length,
          overrideBlend,
        );
      }
    }

    /** Calque TEXTURES (`assets/overlay/`, toujours `cover * 1.18`, défaut 20 % `screen`). */
    function drawTextures(ctx, state, width, height, now, energyFactor, overrideBlend) {
      const cfg = state.layers.textures;
      if (!cfg || !cfg.enabled || !cfg.asset) return;
      const img = assets.image(cfg.asset);
      if (!img) return;
      const b = beatStateOf('textures');
      const texture = screenTexture(img, cfg.asset, width, height);
      const mScale = motionScaleOf(state);

      let scale = 1.18;
      let dx = 0;
      let dy = 0;
      let flipX = 1;
      let flipY = 1;

      if (cfg.anim === 'derive') {
        dx = Math.sin(now * 0.00055 + b.phase) * width * 0.05 * Math.min(1.2, mScale);
        dy = Math.cos(now * 0.00042 + b.phase) * height * 0.045 * Math.min(1.2, mScale);
      } else if (cfg.anim === 'pulse') {
        const env = Math.max(0, 1 - (now - b.pulseAt) / 280);
        scale = 1.18 + 0.09 * energyFactor * mScale * env * env;
      } else if (cfg.anim === 'beat-flip') {
        flipX = b.flipStep === 1 || b.flipStep === 2 ? -1 : 1;
        flipY = b.flipStep === 2 || b.flipStep === 3 ? -1 : 1;
      } else if (cfg.anim === 'glitch') {
        // Glitch ultra-bref : 95 ms max sur le beat, puis 0
        const age = now - b.glitchAt;
        if (age >= 0 && age < GLITCH_MS) {
          const env = 1 - age / GLITCH_MS;
          dx = Math.sin(now * 0.1 + b.phase) * 24 * env * energyFactor;
          scale = 1.22;
        }
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, typeof cfg.opacity === 'number' ? cfg.opacity : 0.2));
      ctx.globalCompositeOperation = overrideBlend || cfg.blend || 'screen';
      ctx.translate(width / 2 + dx, height / 2 + dy);
      ctx.scale(scale * flipX, scale * flipY);
      ctx.drawImage(texture, -width / 2, -height / 2, width, height);
      ctx.restore();
    }

    /** Returns true when FILTERS -> MOSAIC is targeting this specific layer. */
    function isMosaicTarget(state, layerId) {
      const fl = state && state.layers ? state.layers.filtres : null;
      if (!fl || !fl.enabled) return false;
      if (fl.active !== 'mosaic' && fl.active !== 'mosaic1') return false;
      const target = fl.mosaicTarget || 'fond';
      return target === layerId;
    }

    /** Renders a single isolated layer through an offscreen pixelation buffer (no other layer affected). */
    function drawLayerWithMosaic(ctx, width, height, blend, drawLayerFn) {
      ensureFx(width, height);
      const lc = fx.layerCtx;
      lc.setTransform(1, 0, 0, 1, 0, 0);
      lc.globalAlpha = 1;
      lc.globalCompositeOperation = 'source-over';
      lc.filter = 'none';
      lc.clearRect(0, 0, fx.layerBuf.width, fx.layerBuf.height);

      drawLayerFn(lc);

      ctx.save();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = blend || 'source-over';
      drawMosaic(ctx, fx.layerBuf, 1, width, height);
      ctx.restore();
    }

    /** Draws the BG layer, pixelating ONLY BG if FILTERS -> MOSAIC targets 'fond'. */
    function drawBackground(ctx, state, width, height, drawBgFn) {
      if (typeof drawBgFn !== 'function') return;
      if (isMosaicTarget(state, 'fond')) {
        drawLayerWithMosaic(ctx, width, height, 'source-over', drawBgFn);
      } else {
        drawBgFn(ctx);
      }
    }

    /** Pixelisation nette sans anticrénelage : MOSAÏQUE 1 (~10px), 2 (~22px), 3 (~44px sur 1080p). */
    function drawMosaic(ctx, sourceCanvas, level, width, height) {
      const basePx = level === 3 ? 44 : level === 2 ? 22 : 10;
      const blockPx = Math.max(3, Math.round(basePx * (height / 1080)));
      const mw = Math.max(16, Math.round(width / blockPx));
      const mh = Math.max(9, Math.round(height / blockPx));
      if (fx.mosaic.width !== mw || fx.mosaic.height !== mh) {
        fx.mosaic.width = mw;
        fx.mosaic.height = mh;
      }
      const mc = fx.mosaicCtx;
      mc.setTransform(1, 0, 0, 1, 0, 0);
      mc.imageSmoothingEnabled = false;
      if ('webkitImageSmoothingEnabled' in mc) mc.webkitImageSmoothingEnabled = false;
      mc.clearRect(0, 0, mw, mh);
      mc.drawImage(sourceCanvas, 0, 0, mw, mh);

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if ('webkitImageSmoothingEnabled' in ctx) ctx.webkitImageSmoothingEnabled = false;
      ctx.drawImage(fx.mosaic, 0, 0, mw, mh, 0, 0, width, height);
      ctx.restore();
    }

    /** Calque FILTRES (Mosaïque 1/2/3 + tous les filtres du pool). */
    function drawFiltres(ctx, sourceCanvas, state, width, height, now, energyFactor) {
      const cfg = state.layers.filtres;
      if (!cfg || !cfg.enabled || !cfg.active) return;
      ensureFx(width, height);
      const b = beatStateOf('filtres');
      const filterId = cfg.active;

      let alpha = 1;
      if (cfg.beat === 'strobe' && now < b.strobeUntil) alpha *= 0.15;
      if (cfg.beat === 'pulse') {
        const env = Math.max(0, 1 - (now - b.pulseAt) / 280);
        alpha *= Math.min(1, 0.72 + 0.28 * env * energyFactor);
      }

      // 1. MOSAIC is now applied strictly per-layer on `filtres.mosaicTarget` (never full-screen post-process)
      if (filterId === 'mosaic' || filterId === 'mosaic1') {
        return;
      }

      // 2. Texture filters (`tex-1`, `tex-2`)
      if (filterId === 'tex-1' || filterId === 'tex-2') {
        const img = assets.image(filterId);
        if (!img) return;
        const tex = screenTexture(img, filterId, width, height);
        ctx.save();
        ctx.globalAlpha = 0.28 * alpha;
        ctx.globalCompositeOperation = cfg.blend === 'source-over' ? 'screen' : cfg.blend;
        ctx.drawImage(tex, 0, 0, width, height);
        ctx.restore();
        return;
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = cfg.blend || 'source-over';

      if (filterId === 'scanlines') {
        if (!fx.scanlines) {
          const tile = document.createElement('canvas');
          tile.width = 1;
          tile.height = 3;
          tile.getContext('2d').fillStyle = 'rgba(0,0,0,0.55)';
          tile.getContext('2d').fillRect(0, 0, 1, 1);
          fx.scanlines = ctx.createPattern(tile, 'repeat');
        }
        ctx.globalAlpha = 0.35 * alpha;
        ctx.fillStyle = fx.scanlines;
        ctx.fillRect(0, 0, width, height);
      } else if (filterId === 'bloom') {
        // Pure neutral white highlights bloom (zero pink tint, zero edge bleed, 100% file:// safe)
        grabFrame(sourceCanvas);
        const bw = fx.bloom.width - BLOOM_PAD * 2;
        const bh = fx.bloom.height - BLOOM_PAD * 2;
        const lc = fx.bloomCtx;
        lc.setTransform(1, 0, 0, 1, 0, 0);
        lc.globalCompositeOperation = 'source-over';
        lc.filter = 'none';
        lc.fillStyle = '#000000';
        lc.fillRect(0, 0, fx.bloom.width, fx.bloom.height);
        lc.filter = 'grayscale(1) brightness(140%) contrast(380%)';
        lc.drawImage(fx.canvas, BLOOM_PAD, BLOOM_PAD, bw, bh);
        lc.filter = 'none';

        const bc = fx.blurCtx;
        bc.setTransform(1, 0, 0, 1, 0, 0);
        bc.globalCompositeOperation = 'source-over';
        bc.filter = 'none';
        bc.fillStyle = '#000000';
        bc.fillRect(0, 0, fx.blur.width, fx.blur.height);
        bc.filter = 'blur(8px)';
        bc.drawImage(fx.bloom, 0, 0);
        bc.filter = 'none';

        ctx.globalAlpha = 0.55 * alpha;
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(fx.blur, BLOOM_PAD, BLOOM_PAD, bw, bh, 0, 0, width, height);
      } else if (filterId === 'grain') {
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
        ctx.globalAlpha = 0.35 * alpha;
        ctx.globalCompositeOperation = 'overlay';
        ctx.translate(-Math.random() * 128, -Math.random() * 128);
        ctx.fillStyle = fx.noisePattern;
        ctx.fillRect(0, 0, width + 128, height + 128);
      } else if (filterId === 'lignes') {
        if (!fx.vlines) {
          const tile = document.createElement('canvas');
          tile.width = 5;
          tile.height = 1;
          tile.getContext('2d').fillStyle = 'rgba(0,0,0,0.42)';
          tile.getContext('2d').fillRect(0, 0, 1, 1);
          fx.vlines = ctx.createPattern(tile, 'repeat');
        }
        ctx.globalAlpha = 0.35 * alpha;
        ctx.fillStyle = fx.vlines;
        ctx.fillRect(0, 0, width, height);
      } else if (filterId === 'bandes') {
        const spacing = 46;
        const offset = (now * 0.06) % spacing;
        ctx.globalAlpha = 0.35 * alpha;
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        for (let y = -spacing; y < height + spacing; y += spacing) {
          ctx.fillRect(0, y + offset, width, spacing * 0.42);
        }
      } else if (filterId === 'noir') {
        ctx.globalCompositeOperation = 'saturation';
        ctx.globalAlpha = 0.9 * alpha;
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();
    }

    /**
     * Dessine les 5 calques mobiles selon l'ordre exact `state.layerOrder` (du bas vers le haut).
     */
    function drawOrderedLayers(ctx, sourceCanvas, state, width, height, now, energyFactor) {
      const order = state.layerOrder || GVJ.MOVABLE_LAYERS;
      for (let i = order.length - 1; i >= 0; i -= 1) {
        const id = order[i];
        if (id === 'cyber') {
          if (isMosaicTarget(state, 'cyber')) {
            const blend = (state.layers.cyber && state.layers.cyber.blend) || 'source-over';
            drawLayerWithMosaic(ctx, width, height, blend, (lc) =>
              drawCyber(lc, state, width, height, now, energyFactor, 'source-over'),
            );
          } else {
            drawCyber(ctx, state, width, height, now, energyFactor);
          }
        } else if (id === 'symboles') {
          if (isMosaicTarget(state, 'symboles')) {
            const blend = (state.layers.symboles && state.layers.symboles.blend) || 'source-over';
            drawLayerWithMosaic(ctx, width, height, blend, (lc) =>
              drawSymboles(lc, state, width, height, now, energyFactor, 'source-over'),
            );
          } else {
            drawSymboles(ctx, state, width, height, now, energyFactor);
          }
        } else if (id === 'texte') {
          const textMosaic = Boolean(state.layers.texte && state.layers.texte.mosaic);
          if (textMosaic || isMosaicTarget(state, 'texte')) {
            const blend = (state.layers.texte && state.layers.texte.blend) || 'source-over';
            drawLayerWithMosaic(ctx, width, height, blend, (lc) =>
              drawTexte(lc, state, width, height, now, energyFactor, 'source-over'),
            );
          } else {
            drawTexte(ctx, state, width, height, now, energyFactor);
          }
        } else if (id === 'textures') {
          if (isMosaicTarget(state, 'textures')) {
            const blend = (state.layers.textures && state.layers.textures.blend) || 'screen';
            drawLayerWithMosaic(ctx, width, height, blend, (lc) =>
              drawTextures(lc, state, width, height, now, energyFactor, 'source-over'),
            );
          } else {
            drawTextures(ctx, state, width, height, now, energyFactor);
          }
        } else if (id === 'filtres') {
          drawFiltres(ctx, sourceCanvas, state, width, height, now, energyFactor);
        }
      }
    }

    /** Applique les 9 FX Pads (flashs Rose / Blanc / Noir en OVERLAY Photoshop + StrobeBudget). */
    function drawFxPads(ctx, sourceCanvas, state, width, height, now, audioFrame) {
      const hold = state.hold || {};
      const isActive = (key) => Boolean(hold[key] || autoFxKey === key);
      const bass = audioFrame ? audioFrame.bass || 0 : 0.35;

      // 7. MIROIR
      if (isActive('miroir')) {
        ensureFx(width, height);
        grabFrame(sourceCanvas);
        const halfW = width / 2;
        const halfH = height / 2;
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        if (bass > 0.62) {
          ctx.drawImage(fx.canvas, 0, 0, fx.canvas.width / 2, fx.canvas.height / 2, 0, 0, halfW, halfH);
          ctx.save();
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(fx.canvas, 0, 0, fx.canvas.width / 2, fx.canvas.height / 2, 0, 0, halfW, halfH);
          ctx.restore();
          ctx.save();
          ctx.translate(0, height);
          ctx.scale(1, -1);
          ctx.drawImage(fx.canvas, 0, 0, fx.canvas.width / 2, fx.canvas.height / 2, 0, 0, halfW, halfH);
          ctx.restore();
          ctx.save();
          ctx.translate(width, height);
          ctx.scale(-1, -1);
          ctx.drawImage(fx.canvas, 0, 0, fx.canvas.width / 2, fx.canvas.height / 2, 0, 0, halfW, halfH);
          ctx.restore();
        } else {
          ctx.drawImage(fx.canvas, 0, 0, fx.canvas.width / 2, fx.canvas.height, 0, 0, halfW, height);
          ctx.save();
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(fx.canvas, 0, 0, fx.canvas.width / 2, fx.canvas.height, 0, 0, halfW, height);
          ctx.restore();
        }
        ctx.restore();
      }

      // 5. GLITCH CUT (clean 8-slice horizontal shear, zero chromatic aberration)
      if (isActive('glitchCut')) {
        ensureFx(width, height);
        grabFrame(sourceCanvas);
        const slices = 8;
        const srcH = fx.canvas.height / slices;
        const dstH = height / slices;
        const step = Math.floor(now / 45);
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        for (let i = 0; i < slices; i += 1) {
          const seed = Math.sin(step * 12.9898 + i * 78.233) * 43758.5453;
          const frac = seed - Math.floor(seed);
          const shift = (frac - 0.5) * width * 0.14;
          ctx.drawImage(fx.canvas, 0, i * srcH, fx.canvas.width, srcH, shift, i * dstH, width, dstH + 1);
        }
        ctx.restore();
      }

      // 8. DUOTONE
      if (isActive('duotone')) {
        ensureFx(width, height);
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

      // 1. FLASH ROSE (OVERLAY Photoshop)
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

      // 4. FLASH BLANC (OVERLAY Photoshop)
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

      // 9. FLASH NOIR (OVERLAY Photoshop)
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

      // 3. STROBE & bursts auto flash / flashWhite / blackCut (OVERLAY + StrobeBudget)
      if (flashGuard) flashGuard.draw(ctx, width, height);
    }

    return {
      ensureFx: ensureFx,
      clearCaches: clearCaches,
      updateReactions: updateReactions,
      getZoomSlamTransform: getZoomSlamTransform,
      isMosaicTarget: isMosaicTarget,
      drawBackground: drawBackground,
      drawOrderedLayers: drawOrderedLayers,
      drawFxPads: drawFxPads,
      getActiveAutoFx: () => autoFxKey,
      getPulseAt: (key) => (beatMap.has(key) ? beatMap.get(key).pulseAt : -1e9),
    };
  }

  GVJ.Render = {
    LAYOUT_CELLS: LAYOUT_CELLS,
    TEXT_SCALE_Y: TEXT_SCALE_Y,
    GLITCH_MS: GLITCH_MS,
    createRenderer: createRenderer,
  };
})(window.GVJ = window.GVJ || {});
