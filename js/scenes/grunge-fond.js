/**
 * GOTHAM VJ — fond 1 : GRUNGE (base noire monochrome + palette de 8 couleurs en OVERLAY).
 *
 * L'image `assets/fonds/grunge-inverse.png` est convertie UNE SEULE FOIS en base
 * noire/grise monochrome (`grayscale(1) contrast(115%)`) sur canvas offscreen
 * pour supprimer tout résidu rose figé. La couleur choisie (`state.scene.color`)
 * est ensuite appliquée par-dessus en `globalCompositeOperation = 'overlay'`
 * (opacité `state.scene.colorOpacity`, défaut 0,85).
 */
(function (GVJ) {
  'use strict';

  const FILE = 'assets/fonds/grunge-inverse.png';

  /** Cache partagé de la base monochrome (calculé une seule fois par page). */
  let monoCanvas = null;
  let loading = false;
  let loadFailed = false;

  function buildMonochrome(img) {
    const maxDim = 1920;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    const ctx = c.getContext('2d');
    ctx.fillStyle = GVJ.PALETTE.black;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.filter = 'grayscale(1) contrast(115%)';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    ctx.filter = 'none';
    return c;
  }

  function ensureMonoLoaded() {
    if (monoCanvas || loading || loadFailed) return;
    loading = true;
    const img = new Image();
    img.onload = () => {
      monoCanvas = buildMonochrome(img);
      loading = false;
    };
    img.onerror = () => {
      loadFailed = true;
      loading = false;
    };
    img.src = FILE;
  }

  GVJ.Scenes.define('grunge', 'GRUNGE', function () {
    let width = 0;
    let height = 0;
    let t = 0;
    let bass = 0;
    let level = 0;
    let react = 0.75;
    let beatAt = -1e9;
    let fallback = null;
    let fallbackKey = '';

    function buildFallback() {
      const key = width + 'x' + height;
      if (fallback && fallbackKey === key) return fallback;
      fallback = document.createElement('canvas');
      fallback.width = Math.max(1, Math.round(width));
      fallback.height = Math.max(1, Math.round(height));
      const ctx = fallback.getContext('2d');
      ctx.fillStyle = GVJ.PALETTE.black;
      ctx.fillRect(0, 0, fallback.width, fallback.height);
      const unit = Math.min(fallback.width, fallback.height);
      ctx.fillStyle = 'rgba(220,220,220,0.12)';
      for (let i = 0; i < 240; i += 1) {
        const r = unit * (0.01 + Math.random() * 0.09);
        ctx.beginPath();
        ctx.arc(Math.random() * fallback.width, Math.random() * fallback.height, r, 0, Math.PI * 2);
        ctx.fill();
      }
      fallbackKey = key;
      return fallback;
    }

    return {
      init() {
        ensureMonoLoaded();
      },
      resize(w, h) {
        width = w;
        height = h;
        fallback = null;
        fallbackKey = '';
      },
      update(dt, audio, state, time) {
        ensureMonoLoaded();
        t = time;
        react = (state && typeof state.reactivity === 'number' ? state.reactivity : 75) / 100;
        const frame = audio || { bass: 0.15, level: 0.2, beat: false };
        const energy = typeof frame.energy === 'number' ? Math.min(2, Math.max(0.7, frame.energy)) : 1;
        bass += (frame.bass * react * energy - bass) * Math.min(1, dt * 7);
        level += (frame.level * react - level) * Math.min(1, dt * 3);
        if (frame.beat && react > 0.02) beatAt = time * 1000;
      },
      draw(ctx, state) {
        if (!width || !height) return;
        const source = monoCanvas || buildFallback();
        const zoom = 1.06 + 0.03 * Math.sin(t * 0.11) + bass * 0.045;
        const ratio = Math.max(width / source.width, height / source.height) * zoom;
        const dw = source.width * ratio;
        const dh = source.height * ratio;
        const driftX = Math.sin(t * 0.07) * width * 0.014;
        const driftY = Math.cos(t * 0.05) * height * 0.012;

        ctx.save();
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 0.86 + Math.min(0.14, level * 0.14);
        ctx.drawImage(source, (width - dw) / 2 + driftX, (height - dh) / 2 + driftY, dw, dh);
        ctx.globalAlpha = 1;

        // Dispersion d'encre sur le beat
        const since = t * 1000 - beatAt;
        if (since >= 0 && since < 130 && react > 0.02) {
          const fade = (1 - since / 130) * react;
          const slices = 5;
          const sliceW = width / slices;
          ctx.globalAlpha = 0.55 * fade;
          for (let i = 0; i < slices; i += 1) {
            const offset = (i % 2 === 0 ? 1 : -1) * (6 + i * 4) * fade;
            ctx.drawImage(
              source,
              Math.max(0, (i * sliceW * source.width) / width),
              0,
              (sliceW * source.width) / width,
              source.height,
              i * sliceW + offset,
              height * 0.06,
              sliceW,
              height * 0.88,
            );
          }
          ctx.globalAlpha = 1;
        }

        // Palette de 8 couleurs en calque OVERLAY par-dessus le grunge noir monochrome
        const colorId = state && state.scene ? state.scene.color : 'rose';
        const colorDef = GVJ.grungeColorById(colorId);
        const colorOpacity =
          state && state.scene && typeof state.scene.colorOpacity === 'number'
            ? state.scene.colorOpacity
            : 0.85;
        if (colorDef && colorDef.tint && colorOpacity > 0.01) {
          ctx.globalCompositeOperation = 'overlay';
          ctx.globalAlpha = Math.min(1, Math.max(0, colorOpacity));
          ctx.fillStyle = colorDef.tint;
          ctx.fillRect(0, 0, width, height);
        }
        ctx.restore();
      },
      destroy() {
        fallback = null;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
