/**
 * GOTHAM VJ — scène 4 : grunge.
 *
 * La matière vient de la charte : de l'encre rose déchirée sur noir, des
 * rayures diagonales fines, un grain de photocopie. `TEXTURE_1.png` (encre
 * rose transparente) sert de masque aux métaballes : les formes gardent leurs
 * mouvements LFO, mais leurs bords sont arrachés au lieu d'être des halos
 * doux.
 *
 * Fond `TEXTURE_3.png` (papier clair) à très faible opacité pour le grain de
 * photocopie, opacité pulsée par les graves. Copie floutée (encre qui bave)
 * + calque noir en `multiply`. Shear oscillant ±0,05. Dispersion sur beat :
 * tranches verticales décalées de 2-30 px, étirées, 150 ms.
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
    let textureImage = null;
    let paper = null;
    let sprites = null;
    let spritesCtx = null;
    let ink = null;
    let inkCtx = null;
    let blur = null;
    let blurCtx = null;
    let snapshot = null;
    let snapshotCtx = null;
    let pinkSprite = null;
    let whiteSprite = null;
    const scratch = [];
    const STYLES = [];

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

    for (let i = 0; i <= 20; i += 1) {
      STYLES.push('rgba(20,20,20,' + (i / 20).toFixed(3) + ')');
    }

    function makeSprite(color) {
      const size = 160;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const gradient = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
      gradient.addColorStop(0, color);
      gradient.addColorStop(0.4, color);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      ctx.fill();
      return canvas;
    }

    /** Réduit une texture 8000×4500 une fois pour toutes à la taille écran. */
    function coverTexture(image) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      const ctx = canvas.getContext('2d');
      const ratio = Math.max(canvas.width / image.width, canvas.height / image.height);
      const dw = image.width * ratio;
      const dh = image.height * ratio;
      ctx.drawImage(image, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      return canvas;
    }

    function proceduralInk() {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      const ctx = canvas.getContext('2d');
      // Rayons exprimés en fraction du plus petit côté : la tache d'encre doit
      // avoir le même aspect sur la live que sur une vignette de 192×108.
      const unit = Math.min(canvas.width, canvas.height);
      ctx.fillStyle = GVJ.PALETTE.pink;
      for (let i = 0; i < 260; i += 1) {
        const r = unit * (0.008 + Math.random() * 0.1);
        ctx.beginPath();
        ctx.arc(Math.random() * canvas.width, Math.random() * canvas.height, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,26,172,0.8)';
      ctx.lineWidth = Math.max(1, unit * 0.006);
      for (let i = 0; i < 40; i += 1) {
        ctx.beginPath();
        ctx.moveTo(Math.random() * width, Math.random() * height);
        ctx.lineTo(Math.random() * width, Math.random() * height);
        ctx.stroke();
      }
      return canvas;
    }

    function rebuild() {
      ink = document.createElement('canvas');
      ink.width = Math.max(1, Math.round(width));
      ink.height = Math.max(1, Math.round(height));
      inkCtx = ink.getContext('2d');

      blur = document.createElement('canvas');
      blur.width = Math.max(1, Math.round(width / 2));
      blur.height = Math.max(1, Math.round(height / 2));
      blurCtx = blur.getContext('2d');

      sprites = document.createElement('canvas');
      sprites.width = ink.width;
      sprites.height = ink.height;
      spritesCtx = sprites.getContext('2d');

      snapshot = document.createElement('canvas');
      snapshot.width = Math.max(1, Math.round(width * dpr));
      snapshot.height = Math.max(1, Math.round(height * dpr));
      snapshotCtx = snapshot.getContext('2d');

      // Matière de la charte, recadrée à la taille de l'écran.
      texture = textureImage ? coverTexture(textureImage) : proceduralInk();

      // Rayures diagonales de la charte (fines, éparses).
      scratch.length = 0;
      for (let i = 0; i < 7; i += 1) {
        scratch.push({
          x: Math.random() * width * 1.4 - width * 0.2,
          y: Math.random() * height * 1.2 - height * 0.1,
          len: width * (0.15 + Math.random() * 0.45),
          angle: -0.55 + Math.random() * 0.25,
          alpha: 0.1 + Math.random() * 0.3,
          pink: Math.random() < 0.6,
        });
      }
    }

    function drawInk(ctx, t) {
      inkCtx.setTransform(1, 0, 0, 1, 0, 0);
      inkCtx.globalCompositeOperation = 'source-over';
      inkCtx.globalAlpha = 1;
      inkCtx.clearRect(0, 0, ink.width, ink.height);

      // 1. La matière de la charte : encre rose déchirée, plein cadre.
      //    Elle respire lentement (échelle + dérive) pour ne jamais être figée.
      if (texture) {
        const zoom = 1.04 + 0.03 * Math.sin(t * 0.17) + bassValue * 0.05 * reactValue;
        const dx = Math.sin(t * 0.11) * width * 0.03;
        const dy = Math.cos(t * 0.09) * height * 0.02;
        const dw = ink.width * zoom;
        const dh = ink.height * zoom;
        inkCtx.globalAlpha = 0.55 + 0.45 * Math.min(1, levelValue * 1.4 + 0.25);
        inkCtx.drawImage(texture, dx - (dw - ink.width) / 2, dy - (dh - ink.height) / 2, dw, dh);
        inkCtx.globalAlpha = 1;
      }

      // 2. Métaballes : la tache d'encre vivante par-dessus, en accent.
      spritesCtx.setTransform(1, 0, 0, 1, 0, 0);
      spritesCtx.globalCompositeOperation = 'source-over';
      spritesCtx.clearRect(0, 0, sprites.width, sprites.height);
      spritesCtx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < blobCount; i += 1) {
        const phase = phases[i];
        const speed = speeds[i];
        const x = centerX + Math.sin(t * speed + phase) * width * 0.22;
        const y = centerY + Math.cos(t * speed * 0.83 + phase * 1.7) * height * 0.18;
        const radius = radii[i] * 0.62 * (0.72 + 0.28 * Math.sin(t * 0.9 + phase)) * (1 + bassValue * 0.55);
        spritesCtx.globalAlpha = 0.3;
        spritesCtx.drawImage(pinkSprite, x - radius, y - radius, radius * 2, radius * 2);
      }
      inkCtx.globalCompositeOperation = 'lighter';
      inkCtx.globalAlpha = 0.45;
      inkCtx.drawImage(sprites, 0, 0);
      inkCtx.globalCompositeOperation = 'source-over';
      inkCtx.globalAlpha = 1;

      ctx.save();
      ctx.drawImage(ink, 0, 0, width, height);
      // 3. Encre qui bave : copie floutée en demi-résolution.
      blurCtx.setTransform(1, 0, 0, 1, 0, 0);
      blurCtx.clearRect(0, 0, blur.width, blur.height);
      blurCtx.filter = 'blur(' + BLUR_PX + 'px)';
      blurCtx.drawImage(ink, 0, 0, blur.width, blur.height);
      blurCtx.filter = 'none';
      ctx.globalAlpha = 0.38;
      ctx.drawImage(blur, -6, 5, width, height);
      ctx.restore();

      // 4. Calque noir en multiply : l'encre s'assombrit par plaques.
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = STYLES[Math.round(5 + levelValue * 5)];
      ctx.fillRect(0, 0, width, height);
      ctx.restore();

      // 5. Rayures de la charte, par-dessus.
      ctx.save();
      ctx.lineWidth = 1;
      for (let i = 0; i < scratch.length; i += 1) {
        const line = scratch[i];
        ctx.strokeStyle = line.pink
          ? 'rgba(255,26,172,' + line.alpha.toFixed(2) + ')'
          : 'rgba(255,255,255,' + (line.alpha * 0.7).toFixed(2) + ')';
        ctx.beginPath();
        ctx.moveTo(line.x, line.y);
        ctx.lineTo(line.x + Math.cos(line.angle) * line.len, line.y + Math.sin(line.angle) * line.len);
        ctx.stroke();
      }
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

        textureImage = (assets && assets.image('tex-1')) || null;
        const paperImage = assets && assets.image('tex-3');
        paper = paperImage || null;

        pinkSprite = makeSprite(GVJ.PALETTE.pink);
        whiteSprite = makeSprite('rgba(255,255,255,0.9)');

        for (let i = 0; i < phases.length; i += 1) {
          phases[i] = Math.random() * Math.PI * 2;
          speeds[i] = 0.12 + Math.random() * 0.16;
          radii[i] = Math.min(width, height) * (0.16 + Math.random() * 0.12);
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

        // Papier clair de photocopie, très discret.
        if (paper) {
          ctx.globalAlpha = 0.04 + 0.05 * bassValue * reactValue;
          ctx.drawImage(paper, 0, 0, width, height);
          ctx.globalAlpha = 1;
        }

        drawInk(ctx, t);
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
            ctx.drawImage(snapshot, sx, 0, sw, snapshot.height, i * sliceW + sliceOffsets[i], 0, sliceW, height);
            ctx.restore();
          }
          ctx.restore();
        }
      },

      destroy() {
        texture = null;
        textureImage = null;
        paper = null;
        sprites = null;
        spritesCtx = null;
        ink = null;
        inkCtx = null;
        blur = null;
        blurCtx = null;
        snapshot = null;
        snapshotCtx = null;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
