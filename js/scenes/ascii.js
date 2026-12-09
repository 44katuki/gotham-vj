/**
 * GOTHAM VJ — fond 2 : ASCII.
 *
 * Grille de caractères monospace. Source : le texte actif s'il y en a un, sinon
 * le crâne (masque de luminance 64×64 précalculé, ratio 1:1 centré).
 *
 * Taille réglable via `state.asciiSize` ('gros' | 'moyen' | 'fin'), adaptée au
 * palier FPS. Rendu mis en cache dans un buffer offscreen rafraîchi à ~30 Hz
 * max pour maintenir 60 FPS fluides sur un portable Windows.
 */
(function (GVJ) {
  'use strict';

  /** Grilles [cols, rows] par taille (gros / moyen / fin) et par palier qualité (0 / 1 / 2). */
  const SIZE_GRIDS = {
    gros: [
      [64, 36],
      [54, 30],
      [44, 25],
    ],
    moyen: [
      [110, 62],
      [88, 50],
      [72, 40],
    ],
    fin: [
      [150, 84],
      [116, 65],
      [90, 50],
    ],
  };

  const RAMP = ' .:-=+*#%@';
  const MASK_SIZE = 64;
  const PINK_RATIO = 0.15;
  const GLITCH_MS = 180;
  const FLOOR = 0.09;
  const REDRAW_INTERVAL_MS = 33; // ~30 Hz max pour le recalcul ASCII

  /** Crâne de secours, tracé vectoriel quand aucun masque n'est disponible. */
  function fallbackMask() {
    const size = MASK_SIZE;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(size * 0.5, size * 0.4, size * 0.29, size * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(size * 0.28, size * 0.56);
    ctx.lineTo(size * 0.72, size * 0.56);
    ctx.lineTo(size * 0.63, size * 0.84);
    ctx.lineTo(size * 0.37, size * 0.84);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.ellipse(size * 0.38, size * 0.42, size * 0.09, size * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(size * 0.62, size * 0.42, size * 0.09, size * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.52);
    ctx.lineTo(size * 0.45, size * 0.63);
    ctx.lineTo(size * 0.55, size * 0.63);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    const data = ctx.getImageData(0, 0, size, size).data;
    const mask = new Uint8Array(size * size);
    for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * 4];
    return mask;
  }

  GVJ.Scenes.define('ascii', 'ASCII', function () {
    let width = 0;
    let height = 0;
    let cols = 110;
    let rows = 62;
    let quality = 0;
    let asciiSize = 'moyen';
    let cellW = 10;
    let cellH = 10;
    let glyphs = [];
    let pinkGlyphs = [];
    let pinkFlags = null;
    let cellNoise = null;
    let mask = null;
    let maskAsset = '';
    let assetsRef = null;
    let textCanvas = null;
    let textCtx = null;
    let textKey = '';
    let textContent = '';
    let textCols = 110;
    let textRows = 62;
    let textLum = null;
    let glitchUntil = 0;
    let level = 0;
    let bass = 0;
    let react = 0.7;
    let now = 0;
    const glitchRows = [0, 0, 0, 0, 0];

    // Buffer offscreen rafraîchi à ~30 Hz max
    let offCanvas = null;
    let offCtx = null;
    let lastRenderMs = -1e9;
    let bufferDirty = true;

    function hash(value) {
      let x = value * 2654435761;
      x ^= x >>> 13;
      x = (x * 1274126177) >>> 0;
      return x % 1000;
    }

    function applyGrid(sizeKey, qualityIndex) {
      asciiSize = SIZE_GRIDS[sizeKey] ? sizeKey : 'moyen';
      quality = Math.min(2, Math.max(0, qualityIndex));
      const pair = SIZE_GRIDS[asciiSize][quality];
      cols = pair[0];
      rows = pair[1];
      textCols = Math.min(150, cols);
      textRows = Math.max(12, Math.round((textCols * 9) / 16));
      buildAtlas();
      buildTextCanvas();
      bufferDirty = true;
    }

    function buildOffscreen() {
      if (!width || !height) return;
      if (!offCanvas) {
        offCanvas = document.createElement('canvas');
        offCtx = offCanvas.getContext('2d', { alpha: false });
      }
      const w = Math.max(1, Math.round(width));
      const h = Math.max(1, Math.round(height));
      if (offCanvas.width !== w || offCanvas.height !== h) {
        offCanvas.width = w;
        offCanvas.height = h;
      }
      bufferDirty = true;
    }

    function makeGlyph(char, size, color) {
      const canvas = document.createElement('canvas');
      canvas.width = cellW;
      canvas.height = cellH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = color;
      ctx.font = '700 ' + size + 'px "Courier New", Courier, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(char, cellW / 2, cellH / 2 + size * 0.04);
      return canvas;
    }

    function buildAtlas() {
      if (!width || !height) return;
      cellW = Math.max(4, Math.ceil(width / cols));
      cellH = Math.max(4, Math.ceil(height / rows));
      const size = Math.max(6, Math.round(cellH * 1.18));
      glyphs = [];
      pinkGlyphs = [];
      for (let i = 1; i < RAMP.length; i += 1) {
        glyphs.push(makeGlyph(RAMP[i], size, GVJ.PALETTE.white));
        pinkGlyphs.push(makeGlyph(RAMP[i], size, GVJ.PALETTE.pink));
      }
      const total = cols * rows;
      pinkFlags = new Uint8Array(total);
      cellNoise = new Float32Array(total);
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
          const idx = col + row * cols;
          pinkFlags[idx] = hash(idx) < PINK_RATIO * 1000 ? 1 : 0;
          cellNoise[idx] = (hash(col * 131 + row * 977) % 42) / 420;
        }
      }
    }

    function buildTextCanvas() {
      textCanvas = document.createElement('canvas');
      textCanvas.width = textCols;
      textCanvas.height = textRows;
      textCtx = textCanvas.getContext('2d');
      textKey = '';
      if (textContent) renderTextSource(textContent);
    }

    function renderTextSource(content) {
      if (!textCtx || textKey === content) return;
      textKey = content;
      textCtx.setTransform(1, 0, 0, 1, 0, 0);
      textCtx.fillStyle = '#000000';
      textCtx.fillRect(0, 0, textCanvas.width, textCanvas.height);
      textCtx.fillStyle = '#FFFFFF';
      textCtx.textAlign = 'center';
      textCtx.textBaseline = 'middle';
      let size = Math.round(textCanvas.height * 0.6);
      const font = (px) => '500 ' + px + 'px ' + GVJ.FONT_STACK;
      textCtx.font = font(size);
      const measured = textCtx.measureText(content).width;
      if (measured > textCanvas.width * 0.92 && measured > 0) {
        size = Math.max(6, Math.round(size * ((textCanvas.width * 0.92) / measured)));
        textCtx.font = font(size);
      }
      textCtx.fillText(content, textCanvas.width / 2, textCanvas.height / 2);
      const data = textCtx.getImageData(0, 0, textCanvas.width, textCanvas.height).data;
      textLum = new Uint8Array(textCanvas.width * textCanvas.height);
      for (let i = 0; i < textLum.length; i += 1) textLum[i] = data[i * 4];
      bufferDirty = true;
    }

    /**
     * Préserve le ratio carré 1:1 du crâne, centré horizontalement selon width/height.
     */
    function sampleMask(u, v) {
      if (!mask || !width || !height) return 0;
      const innerH = 0.68;
      const localY = (v - (1 - innerH) / 2) / innerH;
      if (localY < 0 || localY > 1) return 0;
      const aspect = width / height;
      const innerW = innerH / aspect;
      const localX = (u - (1 - innerW) / 2) / innerW;
      if (localX < 0 || localX > 1) return 0;
      const mx = Math.min(MASK_SIZE - 1, Math.max(0, Math.round(localX * (MASK_SIZE - 1))));
      const my = Math.min(MASK_SIZE - 1, Math.max(0, Math.round(localY * (MASK_SIZE - 1))));
      return mask[my * MASK_SIZE + mx] / 255;
    }

    function sampleText(u, v) {
      if (!textLum) return 0;
      const x = Math.min(textCanvas.width - 1, Math.max(0, Math.round(u * (textCanvas.width - 1))));
      const y = Math.min(textCanvas.height - 1, Math.max(0, Math.round(v * (textCanvas.height - 1))));
      return textLum[y * textCanvas.width + x] / 255;
    }

    function paintBuffer() {
      if (!offCtx || !glyphs.length) return;
      const c = offCtx;
      c.globalAlpha = 1;
      c.fillStyle = GVJ.PALETTE.black;
      c.fillRect(0, 0, offCanvas.width, offCanvas.height);

      // react module réellement l'intensité et l'amplitude du glitch.
      const reactGain = 0.25 + 0.95 * react;
      const intensity = Math.min(1, 0.44 + (level * 0.52 + bass * 0.3) * reactGain);
      const glitching = now * 1000 < glitchUntil && react > 0.02;
      const useText = textContent.length > 0;
      const rampMax = RAMP.length - 1;
      const denomRow = rows - 1 || 1;
      const denomCol = cols - 1 || 1;

      for (let row = 0; row < rows; row += 1) {
        const v = row / denomRow;
        const offset = glitching ? Math.round(glitchRows[row % glitchRows.length] * (0.4 + react)) : 0;
        const y = row * cellH;
        const rowBase = row * cols;
        for (let col = 0; col < cols; col += 1) {
          const u = col / denomCol;
          const source = useText ? sampleText(u, v) : sampleMask(u, v);
          const idxCell = rowBase + col;
          const value = FLOOR + source * 0.86 + cellNoise[idxCell];
          const index = Math.round(value * intensity * rampMax);
          if (index <= 0) continue;
          const gIdx = Math.min(glyphs.length - 1, index - 1);
          const x = col * cellW + offset;
          if (pinkFlags[idxCell]) {
            c.drawImage(pinkGlyphs[gIdx], x, y);
          } else {
            c.drawImage(glyphs[gIdx], x, y);
          }
        }
      }
      bufferDirty = false;
      lastRenderMs = now * 1000;
    }

    return {
      init(ctx, canvas, assets, qualityIndex) {
        assetsRef = assets;
        quality = Math.min(2, Math.max(0, qualityIndex));
        applyGrid(asciiSize, quality);
      },
      resize(w, h) {
        width = w;
        height = h;
        buildOffscreen();
        buildAtlas();
        buildTextCanvas();
        textKey = '';
        if (textContent) renderTextSource(textContent);
        bufferDirty = true;
      },
      update(dt, audio, state, time) {
        now = time;
        const wantedSize = (state && state.asciiSize) || 'moyen';
        if (wantedSize !== asciiSize && SIZE_GRIDS[wantedSize]) {
          applyGrid(wantedSize, quality);
        }

        const frame = audio || { level: 0.25, bass: 0.15, beat: false };
        level += (frame.level - level) * Math.min(1, dt * 6);
        bass += (frame.bass - bass) * Math.min(1, dt * 8);
        react = (state && typeof state.reactivity === 'number' ? state.reactivity : 70) / 100;

        if (frame.beat && react > 0.02) {
          glitchUntil = time * 1000 + GLITCH_MS;
          for (let i = 0; i < glitchRows.length; i += 1) {
            glitchRows[i] = Math.random() < 0.7 ? (Math.random() < 0.5 ? -1 : 1) * (2 + Math.floor(Math.random() * 5)) : 0;
          }
          bufferDirty = true;
        }

        // Texte actif : première couche texte visible non vide.
        let content = '';
        const layers = (state && state.layers) || [];
        for (const layer of layers) {
          if (layer.visible && layer.kind === 'texte' && layer.content) {
            content = layer.content;
            break;
          }
        }
        if (content !== textContent) {
          textContent = content;
          if (content) renderTextSource(content);
          else bufferDirty = true;
        }

        // Masque : utilise hasMask + mask mis en cache (zéro atob à 60 Hz).
        const assetLayer = layers.find(
          (layer) => layer.visible && (layer.kind === 'symbole' || layer.kind === 'cyber' || layer.kind === 'graff') && layer.asset,
        );
        const target =
          assetLayer && assetsRef && assetsRef.hasMask(assetLayer.asset)
            ? assetLayer.asset
            : 'sym-no-text';
        if (target !== maskAsset) {
          const next = assetsRef ? assetsRef.mask(target) : null;
          if (next) {
            mask = next;
            maskAsset = target;
            bufferDirty = true;
          }
        }
        if (!mask) {
          mask = assetsRef && (assetsRef.mask('sym-no-text') || assetsRef.mask('sym-01'));
          if (!mask) mask = fallbackMask();
          maskAsset = 'sym-no-text';
          bufferDirty = true;
        }
      },
      draw(ctx) {
        if (!width || !height || !glyphs.length) return;
        if (!offCanvas) buildOffscreen();
        const nowMs = now * 1000;
        if (bufferDirty || nowMs - lastRenderMs >= REDRAW_INTERVAL_MS || nowMs < lastRenderMs) {
          paintBuffer();
        }
        ctx.drawImage(offCanvas, 0, 0, width, height);
      },
      destroy() {
        glyphs = [];
        pinkGlyphs = [];
        mask = null;
        textCanvas = null;
        textCtx = null;
        offCanvas = null;
        offCtx = null;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
