/**
 * GOTHAM VJ — scène 3 : ASCII.
 *
 * Grille de caractères. Source : le crâne (masque de luminance précalculé par
 * le script de récupération) ou, si un texte est actif, le texte rendu en
 * direct (seul cas où les pixels sont lisibles : aucun asset impliqué).
 * Rampe ` .:-=+*#%@`, blanc avec 15 % de caractères roses. Densité pilotée par
 * le niveau ; sur beat, 2-5 lignes se décalent puis reviennent élastiquement.
 *
 * Paliers : 160×90 / 120×68 / 90×50 cellules.
 */
(function (GVJ) {
  'use strict';

  const GRIDS = [
    [160, 90],
    [120, 68],
    [90, 50],
  ];
  const RAMP = ' .:-=+*#%@';
  const MASK_SIZE = 64;
  const BANDS = 5;
  const PINK_RATIO = 0.15;
  const GLITCH_MS = 200;

  /** Crâne de secours : tracé vectoriel quand aucun masque n'est disponible. */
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
    ctx.ellipse(size * 0.5, size * 0.42, size * 0.28, size * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(size * 0.3, size * 0.58);
    ctx.lineTo(size * 0.7, size * 0.58);
    ctx.lineTo(size * 0.62, size * 0.8);
    ctx.lineTo(size * 0.38, size * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.ellipse(size * 0.39, size * 0.44, size * 0.08, size * 0.09, 0, 0, Math.PI * 2);
    ctx.ellipse(size * 0.61, size * 0.44, size * 0.08, size * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.52);
    ctx.lineTo(size * 0.46, size * 0.62);
    ctx.lineTo(size * 0.54, size * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    const data = ctx.getImageData(0, 0, size, size).data;
    const mask = new Uint8Array(size * size);
    for (let i = 0; i < mask.length; i += 1) mask[i] = data[i * 4];
    return mask;
  }

  GVJ.Scenes.define('ascii', 'ASCII', function () {
    let cols = GRIDS[0][0];
    let rows = GRIDS[0][1];
    let width = 0;
    let height = 0;
    let cellW = 8;
    let cellH = 8;
    let dpr = 1;

    let mask = null;
    let maskAsset = '';
    let assetsRef = null;
    let grid = null;
    let glyphsWhite = [];
    let glyphsPink = [];
    let pinkMask = null;
    let frameCanvas = null;
    let frameCtx = null;
    let textCanvas = null;
    let textCtx = null;
    let bandRow = 0;
    let bandRows = 18;

    const rowOffset = new Float32Array(90);
    let glitchUntil = 0;
    let levelValue = 0;
    let reactValue = 0.7;
    let nowValue = 0;
    const textContent = { value: '' };

    function buildAtlas() {
      const w = Math.max(4, Math.round(cellW * dpr));
      const h = Math.max(4, Math.round(cellH * dpr));
      const size = Math.max(6, Math.round(h * 1.02));
      glyphsWhite = [];
      glyphsPink = [];
      for (let i = 1; i < RAMP.length; i += 1) {
        glyphsWhite.push(makeGlyph(RAMP[i], size, w, h, '#FFFFFF'));
        glyphsPink.push(makeGlyph(RAMP[i], size, w, h, GVJ.PALETTE.pink));
      }
    }

    function makeGlyph(char, size, w, h, color) {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      // Graisse forte : les glyphes restent lisibles même petits.
      ctx.fillStyle = color;
      ctx.font = '700 ' + size + 'px "Courier New", Courier, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(char, w / 2, h / 2 + size * 0.06);
      return canvas;
    }

    function rebuild() {
      grid = new Float32Array(cols * rows);
      pinkMask = new Uint8Array(cols * rows);
      for (let i = 0; i < pinkMask.length; i += 1) pinkMask[i] = Math.random() < PINK_RATIO ? 1 : 0;
      cellW = width / cols;
      cellH = height / rows;
      buildAtlas();

      frameCanvas = document.createElement('canvas');
      frameCanvas.width = Math.max(1, Math.round(width * dpr));
      frameCanvas.height = Math.max(1, Math.round(height * dpr));
      frameCtx = frameCanvas.getContext('2d');

      textCanvas = document.createElement('canvas');
      textCanvas.width = cols;
      textCanvas.height = rows;
      textCtx = textCanvas.getContext('2d', { willReadFrequently: true });
      textContent.value = '';
      bandRow = 0;
      bandRows = Math.max(4, Math.ceil(rows / BANDS));
    }

    function sampleMask(x, y) {
      if (!mask) return 0;
      const mx = Math.min(MASK_SIZE - 1, Math.max(0, Math.round(x * (MASK_SIZE - 1))));
      const my = Math.min(MASK_SIZE - 1, Math.max(0, Math.round(y * (MASK_SIZE - 1))));
      return mask[my * MASK_SIZE + mx] / 255;
    }

    /** Texte → grille de luminance, via un canvas minuscule (jamais tainté). */
    function sampleText(content) {
      if (!textCtx) return;
      textCtx.clearRect(0, 0, cols, rows);
      textCtx.fillStyle = '#fff';
      let size = Math.round(rows * 0.62);
      textCtx.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
      textCtx.textAlign = 'center';
      textCtx.textBaseline = 'middle';
      let metrics = textCtx.measureText(content);
      const maxWidth = cols * 0.92;
      if (metrics.width > maxWidth && metrics.width > 0) {
        size = Math.max(6, Math.floor((size * maxWidth) / metrics.width));
        textCtx.font = '700 ' + size + 'px ' + GVJ.FONT_STACK;
        metrics = textCtx.measureText(content);
      }
      // Étirement vertical de la charte : scale(1, 2,1) autour du centre.
      textCtx.save();
      textCtx.translate(cols / 2, rows / 2);
      textCtx.scale(1, 2.1);
      textCtx.fillText(content, 0, 0);
      textCtx.restore();
      const data = textCtx.getImageData(0, 0, cols, rows).data;
      for (let i = 0; i < grid.length; i += 1) grid[i] = data[i * 4] / 255;
    }

    function sampleImage() {
      // Le masque est carré, la grille est large : on conserve le rapport de
      // forme (sinon le crâne est écrasé sur toute la largeur).
      const side = Math.min(cols, rows) * 0.96;
      const originX = (cols - side) / 2;
      const originY = (rows - side) / 2;
      for (let y = 0; y < rows; y += 1) {
        const ny = (y - originY) / side;
        const insideY = ny >= 0 && ny <= 1;
        for (let x = 0; x < cols; x += 1) {
          const nx = (x - originX) / side;
          grid[y * cols + x] = insideY && nx >= 0 && nx <= 1 ? sampleMask(nx, ny) : 0;
        }
      }
    }

    /**
     * Compose la grille par bandes : une bande par frame. Le coût maximal
     * d'une frame reste faible, y compris sur un portable sans GPU.
     * Une image complète se rafraîchit en `BANDS` frames (~80 ms à 60 fps).
     */
    function composeStep() {
      if (!frameCtx) return;
      if (bandRow === 0) {
        // Début de cycle : on rééchantillonne la source et on efface.
        if (textContent.value) sampleText(textContent.value);
        else sampleImage();
        frameCtx.setTransform(1, 0, 0, 1, 0, 0);
        frameCtx.fillStyle = '#000000';
        frameCtx.fillRect(0, 0, frameCanvas.width, frameCanvas.height);
        frameCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      const end = Math.min(rows, bandRow + bandRows);
      const boost = 0.9 + levelValue * 0.9 + reactValue * 0.2;
      for (let y = bandRow; y < end; y += 1) {
        for (let x = 0; x < cols; x += 1) {
          const index = y * cols + x;
          const lum = grid[index];
          if (lum < 0.09) continue;
          let step = Math.floor(lum * (RAMP.length - 1) * boost);
          if (step < 1) continue;
          if (step > RAMP.length - 1) step = RAMP.length - 1;
          const sprite = pinkMask[index] === 1 ? glyphsPink[step - 1] : glyphsWhite[step - 1];
          if (!sprite) continue;
          frameCtx.drawImage(sprite, x * cellW, y * cellH, cellW, cellH);
        }
      }
      bandRow = end >= rows ? 0 : end;
    }

    return {
      id: 'ascii',
      name: 'ASCII',

      init(ctx, canvas, assets, quality) {
        const tier = Math.min(quality, GRIDS.length - 1);
        cols = GRIDS[tier][0];
        rows = GRIDS[tier][1];
        dpr = GVJ.dpr || 1;
        width = canvas.width;
        height = canvas.height;

        assetsRef = assets || null;
        // Source par défaut : le crâne. Un autre logo peut prendre le relais
        // dès qu'il a un masque (voir update).
        mask = (assets && assets.mask('logo-no-text')) || fallbackMask();
        maskAsset = 'logo-no-text';
        rowOffset.fill(0);
        glitchUntil = 0;
        rebuild();
      },

      resize(w, h) {
        if (w <= 0 || h <= 0) return;
        width = w;
        height = h;
        dpr = GVJ.dpr || 1;
        rebuild();
      },

      update(dt, audio, state, t) {
        const frame = GVJ.Scenes.audioFor(audio, t);
        levelValue = frame.level;
        reactValue = (state.reactivity || 0) / 100;
        nowValue = t * 1000;

        // Le logo actif, s'il a un masque, devient la source de la grille.
        const wanted = state.logo && state.logo.asset ? state.logo.asset : '';
        if (wanted && wanted !== maskAsset && assetsRef) {
          const next = assetsRef.mask(wanted);
          if (next) {
            mask = next;
            maskAsset = wanted;
          }
        }

        const content = (state.text.content || '').trim();
        if (content !== textContent.value) {
          textContent.value = content;
          bandRow = 0;
        }

        if (frame.beat) {
          glitchUntil = nowValue + GLITCH_MS;
          const count = 2 + Math.floor(Math.random() * 4);
          for (let i = 0; i < count; i += 1) {
            const row = Math.floor(Math.random() * rows);
            rowOffset[row] = (Math.random() < 0.5 ? -1 : 1) * (2 + Math.floor(Math.random() * 4)) * cellW;
          }
        }

        const decay = Math.exp(-dt * 9);
        for (let y = 0; y < rows; y += 1) {
          rowOffset[y] *= decay;
          if (Math.abs(rowOffset[y]) < 0.2) rowOffset[y] = 0;
        }

        composeStep();
      },

      draw(ctx, state) {
        if (!frameCanvas) return;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        const glitching = nowValue < glitchUntil;
        if (!glitching) {
          ctx.drawImage(frameCanvas, 0, 0, width, height);
          return;
        }
        // Glitch : lignes décalées horizontalement, blit ligne par ligne.
        const sliceH = height / rows;
        for (let y = 0; y < rows; y += 1) {
          const offset = rowOffset[y];
          const sy = Math.round(y * sliceH * dpr);
          const sh = Math.max(1, Math.round(sliceH * dpr));
          ctx.drawImage(
            frameCanvas,
            0,
            sy,
            frameCanvas.width,
            sh,
            offset,
            y * sliceH,
            width,
            sliceH + 0.6,
          );
        }
      },

      destroy() {
        frameCanvas = null;
        frameCtx = null;
        textCanvas = null;
        textCtx = null;
        glyphsWhite = [];
        glyphsPink = [];
        mask = null;
        assetsRef = null;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
