/**
 * GOTHAM VJ — scène 4 : grunge.
 *
 * `TEXTURE_1.png` en fond, opacité pulsée par les graves. Tache d'encre
 * centrale (métaballes rose/blanc en LFO) dupliquée floutée puis calque noir
 * en `multiply` : l'encre bave. Shear oscillant ±0,05. Sur beat, dispersion en
 * tranches verticales décalées de 2-30 px, étirées verticalement, 150 ms.
 *
 * Paliers : métaballes 7 / 5 / 3, dispersion 12 / 8 / 4 tranches.
 */
(function (GVJ) {
  'use strict';

  const BLOBS = [7, 5, 3];
  const SLICES = [12, 8, 4];
  const DISPERSE_MS = 150;
  const BLUR_PX = 8;

  GVJ.Scenes.define('grunge', 'GRUNGE', function () {
    let width = 0;
    let height = 0;
    let centerX = 0;
    let centerY = 0;
    let dpr = 1;
    let blobCount = BLOBS[0];
    let sliceCount = SLICES[0];

    let texture = null;
    let ink = null;
    let inkCtx = null;
    let inkBlur = null;
    let inkBlurCtx = null;
    let snapshot = null;
    let snapshotCtx = null;
    let pinkSprite = null;
    let whiteSprite = null;

    const phases = new Float32Array(7);
    const speeds = new Float32Array(7);
    const radii = new Float32Array(7);
    const sliceOffsets = new Float32Array(12);
    const sliceScales = new Float32Array(12);

    let disperseUntil = 0;
    let bassValue = 0;
    let levelValue = 0;
    let nowValue = 0;
    let reactValue = 0.7;

    function makeSprite(color) {
      const size = 160;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const gradient = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
      gradient.addColorStop(0, color);
      gradient.addColorStop(0.45, color);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      ctx.fill();
      return canvas;
    }

    /** Texture de secours si TEXTURE_1.png manque : bruit sombre + griffures. */
    function proceduralTexture() {
      const size = 512;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(size, size);
      const data = image.data;
      for (let i = 0; i < data.length; i += 4) {
        const v = 10 + Math.random() * 26;
        data[i] = v;
        data[i + 1] = v * 0.9;
        data[i + 2] = v * 0.95;
        data[i + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      for (let i = 0; i < 90; i += 1) {
        ctx.beginPath();
        const x = Math.random() * size;
        const y = Math.random() * size;
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.random() * 60 - 30, y + Math.random() * 160);
        ctx.stroke();
      }
      return canvas;
    }

    function rebuild() {
      ink = document.createElement('canvas');
      ink.width = Math.max(1, Math.round(width));
      ink.height = Math.max(1, Math.round(height));
      inkCtx = ink.getContext('2d');

      // Flou calculé en demi-résolution : même rendu, quatre fois moins cher.
      inkBlur = document.createElement('canvas');
      inkBlur.width = Math.max(1, Math.round(width / 2));
      inkBlur.height = Math.max(1, Math.round(height / 2));
      inkBlurCtx = inkBlur.getContext('2d');

      snapshot = document.createElement('canvas');
      snapshot.width = Math.max(1, Math.round(width * dpr));
      snapshot.height = Math.max(1, Math.round(height * dpr));
      snapshotCtx = snapshot.getContext('2d');
    }

    function drawInk(ctx, t) {
      inkCtx.setTransform(1, 0, 0, 1, 0, 0);
      inkCtx.clearRect(0, 0, ink.width, ink.height);
      inkCtx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < blobCount; i += 1) {
        const phase = phases[i];
        const speed = speeds[i];
        const x = centerX + Math.sin(t * speed + phase) * width * 0.22;
        const y = centerY + Math.cos(t * speed * 0.83 + phase * 1.7) * height * 0.18;
        const radius = radii[i] * (0.72 + 0.28 * Math.sin(t * 0.9 + phase)) * (1 + bassValue * 0.55);
        const sprite = i % 4 === 3 ? whiteSprite : pinkSprite;
        inkCtx.globalAlpha = 0.55;
        inkCtx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
      }
      inkCtx.globalAlpha = 1;
      inkCtx.globalCompositeOperation = 'source-over';

      ctx.save();
      ctx.drawImage(ink, 0, 0, width, height);
      // Encre qui bave : copie floutée calculée à mi-résolution.
      inkBlurCtx.setTransform(1, 0, 0, 1, 0, 0);
      inkBlurCtx.clearRect(0, 0, inkBlur.width, inkBlur.height);
      inkBlurCtx.filter = 'blur(' + BLUR_PX + 'px)';
      inkBlurCtx.drawImage(ink, 0, 0, inkBlur.width, inkBlur.height);
      inkBlurCtx.filter = 'none';
      ctx.globalAlpha = 0.55;
      ctx.drawImage(inkBlur, -6, 5, width, height);
      ctx.restore();

      // Calque noir en multiply : l'encre bave et s'assombrit.
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = 'rgba(20,20,20,0.55)';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    return {
      id: 'grunge',
      name: 'GRUNGE',

      init(ctx, canvas, assets, quality) {
        const tier = Math.min(quality, BLOBS.length - 1);
        blobCount = BLOBS[tier];
        sliceCount = SLICES[tier];
        dpr = GVJ.dpr || 1;
        width = canvas.width;
        height = canvas.height;
        centerX = width / 2;
        centerY = height / 2;

        texture = (assets && assets.image('tex-1')) || proceduralTexture();
        pinkSprite = makeSprite(GVJ.PALETTE.pink);
        whiteSprite = makeSprite('rgba(255,255,255,0.9)');

        for (let i = 0; i < phases.length; i += 1) {
          phases[i] = Math.random() * Math.PI * 2;
          speeds[i] = 0.12 + Math.random() * 0.16;
          radii[i] = Math.min(width, height) * (0.14 + Math.random() * 0.1);
        }
        rebuild();
      },

      resize(w, h) {
        if (w <= 0 || h <= 0) return;
        width = w;
        height = h;
        centerX = w / 2;
        centerY = h / 2;
        dpr = GVJ.dpr || 1;
        rebuild();
      },

      update(dt, audio, state, t) {
        const frame = GVJ.Scenes.audioFor(audio, t);
        bassValue = frame.bass;
        levelValue = frame.level;
        reactValue = (state.reactivity || 0) / 100;
        nowValue = t * 1000;

        if (frame.beat) {
          disperseUntil = nowValue + DISPERSE_MS;
          for (let i = 0; i < sliceCount; i += 1) {
            sliceOffsets[i] = (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 28);
            sliceScales[i] = 1 + (3 + Math.random()) * Math.min(1, Math.abs(sliceOffsets[i]) / 30);
          }
        }
      },

      draw(ctx, state) {
        if (!width || !height) return;
        const t = nowValue * 0.001;
        const shear = 0.05 * Math.sin(t * 0.6);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        ctx.clip();
        ctx.translate(centerX, centerY);
        ctx.transform(1, 0, shear, 1, 0, 0);
        ctx.translate(-centerX, -centerY);

        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(-width, -height, width * 3, height * 3);

        if (texture) {
          ctx.globalAlpha = 0.2 + 0.55 * bassValue * (0.4 + reactValue * 0.6);
          ctx.drawImage(texture, 0, 0, width, height);
          ctx.globalAlpha = 1;
        }

        drawInk(ctx, t);

        // Voile sombre : garde la DA brute même quand l'encre domine.
        ctx.fillStyle = 'rgba(20,20,20,' + (0.18 + levelValue * 0.2).toFixed(3) + ')';
        ctx.fillRect(0, 0, width, height);
        ctx.restore();

        // Dispersion grunge sur beat.
        if (nowValue < disperseUntil && snapshotCtx) {
          snapshotCtx.setTransform(1, 0, 0, 1, 0, 0);
          snapshotCtx.clearRect(0, 0, snapshot.width, snapshot.height);
          snapshotCtx.drawImage(ctx.canvas, 0, 0);
          ctx.save();
          ctx.fillStyle = GVJ.PALETTE.black;
          ctx.fillRect(0, 0, width, height);
          const sliceW = width / sliceCount;
          for (let i = 0; i < sliceCount; i += 1) {
            const sx = Math.round(i * sliceW * dpr);
            const sw = Math.max(1, Math.round(sliceW * dpr));
            const scale = sliceScales[i];
            ctx.save();
            ctx.translate(i * sliceW + sliceW / 2, centerY);
            ctx.scale(1, scale);
            ctx.translate(-(i * sliceW + sliceW / 2), -centerY);
            ctx.drawImage(
              snapshot,
              sx,
              0,
              sw,
              snapshot.height,
              i * sliceW + sliceOffsets[i],
              0,
              sliceW,
              height,
            );
            ctx.restore();
          }
          ctx.restore();
        }
      },

      destroy() {
        texture = null;
        ink = null;
        inkCtx = null;
        inkBlur = null;
        inkBlurCtx = null;
        snapshot = null;
        snapshotCtx = null;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
