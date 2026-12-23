/**
 * GOTHAM VJ — fond GRUNGE V2.0 : base noire monochrome en cache + palette 8 couleurs en `overlay`.
 */
(function (GVJ) {
  'use strict';

  const IMG_PATH = 'assets/fonds/grunge-inverse.png';
  let sharedImg = null;
  let sharedMono = null;
  let imgReady = false;

  function ensureImage() {
    if (sharedImg) return;
    sharedImg = new Image();
    sharedImg.onload = () => {
      imgReady = true;
      try {
        const w = sharedImg.naturalWidth || 1920;
        const h = sharedImg.naturalHeight || 1080;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const g = c.getContext('2d');
        g.filter = 'grayscale(1) contrast(115%)';
        g.drawImage(sharedImg, 0, 0, w, h);
        g.filter = 'none';
        sharedMono = c;
      } catch (err) {
        sharedMono = null;
      }
    };
    sharedImg.src = IMG_PATH;
  }

  GVJ.Scenes.define('grunge', 'GRUNGE', function () {
    let width = 0;
    let height = 0;
    let beatKick = 0;
    let t = 0;

    return {
      init() {
        ensureImage();
        beatKick = 0;
        t = 0;
      },
      resize(w, h) {
        width = w;
        height = h;
      },
      update(dt, audio, state, time) {
        t = time;
        const a = GVJ.Scenes.audioFor(audio, time);
        const pulseCorr = !(state && state.general && state.general.pulseCorrection === false);
        if (pulseCorr) {
          if (audio && !audio.synthetic && audio.kick) beatKick = 1;
        } else if (a.beat) {
          beatKick = 1;
        }
        beatKick *= Math.exp(-dt * 7);
      },
      draw(ctx, state) {
        if (!width || !height) return;
        const amp = state && state.general ? (state.general.amplitude || 100) / 100 : 1;
        const energyFactor = state && typeof state.energy === 'number' ? 0.35 + (state.energy / 100) * 0.95 : 1;
        const react = Math.min(1.5, amp * energyFactor);

        ctx.save();
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);

        const source = sharedMono || (imgReady && sharedImg);
        if (source) {
          const sw = source.width || source.naturalWidth || 1920;
          const sh = source.height || source.naturalHeight || 1080;
          const cover = Math.max(width / sw, height / sh);
          const zoom = 1.08 + 0.045 * Math.sin(t * 0.22) + beatKick * 0.045 * react;
          const dw = sw * cover * zoom;
          const dh = sh * cover * zoom;
          const dx = Math.sin(t * 0.17) * width * 0.025 * react;
          const dy = Math.cos(t * 0.13) * height * 0.02 * react;
          ctx.drawImage(source, (width - dw) / 2 + dx, (height - dh) / 2 + dy, dw, dh);
        }

        // Extraire l'ID couleur depuis `state.layers.fond.active` (`grunge:rose` -> `rose`)
        const activeFond = state && state.layers && state.layers.fond ? state.layers.fond.active : 'grunge:rose';
        const colorId = activeFond && activeFond.indexOf('grunge:') === 0 ? activeFond.slice(7) : 'rose';
        const col = GVJ.grungeColorById(colorId);
        if (col && col.tint) {
          ctx.globalCompositeOperation = 'overlay';
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = col.tint;
          ctx.fillRect(0, 0, width, height);
        }
        ctx.restore();
      },
      destroy() {},
    };
  });
})(window.GVJ = window.GVJ || {});
