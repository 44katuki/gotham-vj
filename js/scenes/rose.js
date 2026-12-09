/**
 * GOTHAM VJ — fond 3 : ROSE.
 *
 * Aplat 100 % uni et sec (#FF1AAC), aucun dégradé ni halo radial.
 */
(function (GVJ) {
  'use strict';

  GVJ.Scenes.define('rose', 'ROSE', function () {
    let width = 0;
    let height = 0;

    return {
      init() {},
      resize(w, h) {
        width = w;
        height = h;
      },
      update() {},
      draw(ctx) {
        if (!width || !height) return;
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = GVJ.PALETTE.pink;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      },
      destroy() {},
    };
  });
})(window.GVJ = window.GVJ || {});
