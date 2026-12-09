/**
 * GOTHAM VJ — fond 5 : GRUNGE.
 *
 * La dernière page du Gotham Book (photocopie encrée) passée en négatif : le
 * papier blanc devient noir, l'encre grise devient claire, les aplats roses
 * restent roses (`assets/fonds/grunge-inverse.png`).
 *
 * Mouvement : zoom très lent + dérive, pulsation de l'encre sur les graves,
 * légère dispersion sur le beat. Repli procédural si l'image manque.
 */
(function (GVJ) {
  'use strict';

  const FILE = 'assets/fonds/grunge-inverse.png';

  GVJ.Scenes.define('grunge', 'GRUNGE', function () {
    let width = 0;
    let height = 0;
    let image = null;
    let failed = false;
    let t = 0;
    let bass = 0;
    let level = 0;
    let react = 0.7;
    let beatAt = -1e9;
    let fallback = null;
    let fallbackKey = '';

    function load() {
      if (image || failed) return;
      const img = new Image();
      img.onload = () => {
        image = img;
      };
      img.onerror = () => {
        failed = true;
      };
      img.src = FILE;
    }

    /** Tache d'encre de secours : bruit sombre, jamais un écran vide. */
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
      ctx.fillStyle = 'rgba(220,220,220,0.10)';
      for (let i = 0; i < 240; i += 1) {
        const r = unit * (0.01 + Math.random() * 0.09);
        ctx.beginPath();
        ctx.arc(
          Math.random() * fallback.width,
          Math.random() * fallback.height,
          r,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      fallbackKey = key;
      return fallback;
    }

    return {
      init() {
        load();
      },
      resize(w, h) {
        width = w;
        height = h;
        fallback = null;
        fallbackKey = '';
      },
      update(dt, audio, state, time) {
        load();
        t = time;
        react = (state && typeof state.reactivity === 'number' ? state.reactivity : 70) / 100;
        const frame = audio || { bass: 0.15, level: 0.2, beat: false };
        const energy = typeof frame.energy === 'number' ? Math.min(2, Math.max(0.7, frame.energy)) : 1;
        bass += (frame.bass * react * energy - bass) * Math.min(1, dt * 7);
        level += (frame.level * react - level) * Math.min(1, dt * 3);
        if (frame.beat && react > 0.02) beatAt = time * 1000;
      },
      draw(ctx) {
        if (!width || !height) return;
        const source = image || buildFallback();
        const zoom = 1.05 + 0.03 * Math.sin(t * 0.11) + bass * 0.045;
        const ratio = Math.max(width / source.width, height / source.height) * zoom;
        const dw = source.width * ratio;
        const dh = source.height * ratio;
        const driftX = Math.sin(t * 0.07) * width * 0.012;
        const driftY = Math.cos(t * 0.05) * height * 0.01;

        ctx.save();
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 0.85 + Math.min(0.15, level * 0.15);
        ctx.drawImage(
          source,
          (width - dw) / 2 + driftX,
          (height - dh) / 2 + driftY,
          dw,
          dh,
        );
        ctx.globalAlpha = 1;

        // Encre qui bave sur le beat : cinq tranches verticales décalées.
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
        ctx.restore();
      },
      destroy() {
        image = null;
        fallback = null;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
