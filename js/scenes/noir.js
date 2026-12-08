/**
 * GOTHAM VJ — fond 4 : NOIR.
 *
 * Aplat noir officiel (#141414). Aucune forme : le fond sert de repos visuel
 * entre deux morceaux, les couches de l'opérateur et le grain font le reste.
 * Il réagit à peine — un souffle de gris très bas sur les graves — pour ne
 * jamais paraître figé.
 */
(function (GVJ) {
  'use strict';

  GVJ.Scenes.define('noir', 'NOIR', function () {
    let width = 0;
    let height = 0;
    let bass = 0;
    let t = 0;

    return {
      init() {},
      resize(w, h) {
        width = w;
        height = h;
      },
      update(dt, audio, state, time) {
        t = time;
        const react = ((state && state.reactivity) || 70) / 100;
        const frame = audio || { bass: 0.12 };
        bass += (frame.bass * react - bass) * Math.min(1, dt * 5);
      },
      draw(ctx) {
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);
        if (width && height) {
          // Voile à peine visible : évite la dalle totalement inerte.
          const glow = 0.02 + bass * 0.05 + 0.01 * Math.sin(t * 0.4);
          ctx.fillStyle = 'rgba(255,26,172,' + glow.toFixed(3) + ')';
          ctx.fillRect(0, height * 0.62, width, height * 0.38);
        }
        ctx.restore();
      },
      destroy() {},
    };
  });
})(window.GVJ = window.GVJ || {});
