/**
 * GOTHAM VJ — fond 2 : ASCII.
 *
 * Grille de caractères monospace. Source : le texte actif s'il y en a un, sinon
 * le crâne (masque de luminance précalculé par le script d'assets, les pixels
 * d'une image `file://` n'étant pas lisibles). Le crâne est cadré au centre et
 * la grille garde toujours un plancher de caractères : l'écran n'est jamais
 * noir en attente d'un beat, il respire au rythme du niveau.
 *
 * Rampe ` .:-=+*#%@`, blanc avec 15 % de caractères roses. Sur beat, 2 à 5
 * lignes se décalent horizontalement puis reviennent.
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
  const PINK_RATIO = 0.15;
  const GLITCH_MS = 180;
  const FLOOR = 0.09;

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
    let cols = GRIDS[0][0];
    let rows = GRIDS[0][1];
    let quality = 0;
    let cellW = 10;
    let cellH = 10;
    let glyphs = [];
    let pinkFlags = null;
    let mask = null;
    let maskAsset = '';
    let assetsRef = null;
    let textCanvas = null;
    let textCtx = null;
    let textKey = '';
    let textContent = '';
    let textCols = 96;
    let textRows = 54;
    let textLum = null;
    let glitchUntil = 0;
    let level = 0;
    let bass = 0;
    let react = 0.7;
    let now = 0;
    const glitchRows = [0, 0, 0, 0, 0];

    function setGrid(index) {
      quality = Math.min(2, Math.max(0, index));
      cols = GRIDS[quality][0];
      rows = GRIDS[quality][1];
      textCols = Math.min(160, cols);
      textRows = Math.round((textCols * 9) / 16);
      buildAtlas();
      buildTextCanvas();
    }

    function buildAtlas() {
      cellW = Math.max(4, Math.ceil(width / cols));
      cellH = Math.max(4, Math.ceil(height / rows));
      const size = Math.max(6, Math.round(cellH * 1.18));
      glyphs = [];
      for (let i = 1; i < RAMP.length; i += 1) {
        glyphs.push(makeGlyph(RAMP[i], size));
      }
      // 15 % de caractères roses, réparti de façon stable par cellule.
      pinkFlags = new Uint8Array(cols * rows);
      for (let i = 0; i < pinkFlags.length; i += 1) {
        pinkFlags[i] = hash(i) % 1000 < PINK_RATIO * 1000 ? 1 : 0;
      }
    }

    function hash(value) {
      let x = value * 2654435761;
      x ^= x >>> 13;
      x = (x * 1274126177) >>> 0;
      return x % 1000;
    }

    function makeGlyph(char, size) {
      const canvas = document.createElement('canvas');
      canvas.width = cellW;
      canvas.height = cellH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 ' + size + 'px "Courier New", Courier, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(char, cellW / 2, cellH / 2 + size * 0.04);
      return canvas;
    }

    function buildTextCanvas() {
      textCanvas = document.createElement('canvas');
      textCanvas.width = textCols;
      textCanvas.height = textRows;
      textCtx = textCanvas.getContext('2d');
      textKey = '';
    }

    /** Rend le texte actif en blanc sur noir, puis le lit (aucun asset). */
    function renderTextSource(content) {
      if (textKey === content) return;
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
      // Les pixels sont lus une seule fois : 14 400 getImageData par frame
      // auraient tué le rendu.
      const data = textCtx.getImageData(0, 0, textCanvas.width, textCanvas.height).data;
      textLum = new Uint8Array(textCanvas.width * textCanvas.height);
      for (let i = 0; i < textLum.length; i += 1) textLum[i] = data[i * 4];
    }

    /** @returns {number} luminance 0-1 d'une cellule */
    function sampleMask(u, v) {
      if (!mask) return 0;
      // Le crâne occupe 62 % de la hauteur, centré : il reste lisible.
      const inner = 0.62;
      const local = (v - (1 - inner) / 2) / inner;
      if (local < 0 || local > 1) return 0;
      const mx = Math.min(MASK_SIZE - 1, Math.max(0, Math.round(u * (MASK_SIZE - 1))));
      const my = Math.min(MASK_SIZE - 1, Math.max(0, Math.round(local * (MASK_SIZE - 1))));
      return mask[my * MASK_SIZE + mx] / 255;
    }

    function sampleText(u, v) {
      if (!textLum) return 0;
      const x = Math.min(textCanvas.width - 1, Math.max(0, Math.round(u * (textCanvas.width - 1))));
      const y = Math.min(textCanvas.height - 1, Math.max(0, Math.round(v * (textCanvas.height - 1))));
      return textLum[y * textCanvas.width + x] / 255;
    }

    return {
      init(ctx, canvas, assets, qualityIndex) {
        assetsRef = assets;
        setGrid(qualityIndex);
      },
      resize(w, h) {
        width = w;
        height = h;
        buildAtlas();
        buildTextCanvas();
        textKey = '';
      },
      update(dt, audio, state, time) {
        now = time;
        const frame = audio || { level: 0.25, bass: 0.15, beat: false };
        level += (frame.level - level) * Math.min(1, dt * 6);
        bass += (frame.bass - bass) * Math.min(1, dt * 8);
        react = ((state && state.reactivity) || 70) / 100;
        if (frame.beat) {
          glitchUntil = time * 1000 + GLITCH_MS;
          for (let i = 0; i < glitchRows.length; i += 1) {
            glitchRows[i] = Math.random() < 0.7 ? 2 + Math.floor(Math.random() * 4) : 0;
          }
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
        }
        // Masque : celui du logo sélectionné, sinon le crâne par défaut.
        const logoLayer = layers.find((layer) => layer.visible && layer.kind === 'logo' && layer.asset);
        const target = logoLayer && assetsRef && assetsRef.mask(logoLayer.asset) ? logoLayer.asset : 'logo-no-text';
        if (target !== maskAsset) {
          const next = assetsRef ? assetsRef.mask(target) : null;
          if (next) {
            mask = next;
            maskAsset = target;
          }
        }
        if (!mask) {
          mask = assetsRef && assetsRef.mask('logo-no-text');
          if (!mask) mask = fallbackMask();
          maskAsset = 'logo-no-text';
        }
      },
      draw(ctx) {
        if (!width || !height || !glyphs.length) return;
        ctx.save();
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);
        const glow = Math.min(1, 0.45 + level * 0.55 + bass * 0.25);
        const glitching = now * 1000 < glitchUntil;
        const useText = textContent.length > 0;

        for (let row = 0; row < rows; row += 1) {
          const v = row / (rows - 1 || 1);
          const offset = glitching ? glitchRows[row % glitchRows.length] : 0;
          for (let col = 0; col < cols; col += 1) {
            const u = col / (cols - 1 || 1);
            const source = useText ? sampleText(u, v) : sampleMask(u, v);
            // Plancher : même hors du crâne, la grille reste habitée.
            const value = FLOOR + source * 0.86 + (hash(col * 131 + row * 977) % 42) / 420;
            const index = Math.round(value * glow * (RAMP.length - 1));
            if (index <= 0) continue;
            const glyph = glyphs[Math.min(glyphs.length - 1, index - 1)];
            const x = col * cellW + offset;
            const y = row * cellH;
            if (pinkFlags && pinkFlags[col + row * cols]) {
              ctx.globalAlpha = 0.85;
              ctx.drawImage(pinkGlyph(glyph), x, y);
              ctx.globalAlpha = 1;
            } else {
              ctx.drawImage(glyph, x, y);
            }
          }
        }
        ctx.restore();
      },
      destroy() {
        glyphs = [];
        mask = null;
        textCanvas = null;
        textCtx = null;
      },
    };

    /** Version rose d'un glyphe, mise en cache à côté du glyphe blanc. */
    function pinkGlyph(glyph) {
      if (glyph.pink) return glyph.pink;
      const canvas = document.createElement('canvas');
      canvas.width = glyph.width;
      canvas.height = glyph.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(glyph, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = GVJ.PALETTE.pink;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      glyph.pink = canvas;
      return canvas;
    }
  });
})(window.GVJ = window.GVJ || {});
