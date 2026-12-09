/**
 * GOTHAM VJ — fond 4 : NOIR.
 *
 * Aplat 100 % uni et sec (#141414), aucun dégradé ni halo.
 */
(function (GVJ) {
  'use strict';

  GVJ.Scenes.define('noir', 'NOIR', function () {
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
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      },
      destroy() {},
    };
  });
})(window.GVJ = window.GVJ || {});
