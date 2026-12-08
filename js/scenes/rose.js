/**
 * GOTHAM VJ — fond 3 : ROSE.
 *
 * Aplat rose officiel, traversé par une respiration lente : un halo blanc très
 * diffus et un dégradé noir aux bords, pour que l'écran ne soit jamais une
 * surface morte. Le grain global reste dessiné par-dessus.
 */
(function (GVJ) {
  'use strict';

  GVJ.Scenes.define('rose', 'ROSE', function () {
    let width = 0;
    let height = 0;
    let bass = 0;
    let level = 0;
    let t = 0;
    let halo = null;
    let haloKey = '';

    /** Halo radial précalculé : le créer par frame coûtait des allocations. */
    function buildHalo() {
      const key = width + 'x' + height;
      if (halo && haloKey === key) return halo;
      halo = document.createElement('canvas');
      halo.width = Math.max(1, Math.round(width));
      halo.height = Math.max(1, Math.round(height));
      const ctx = halo.getContext('2d');
      const gradient = ctx.createRadialGradient(
        halo.width * 0.5,
        halo.height * 0.45,
        0,
        halo.width * 0.5,
        halo.height * 0.45,
        Math.max(halo.width, halo.height) * 0.7,
      );
      gradient.addColorStop(0, 'rgba(255,255,255,0.35)');
      gradient.addColorStop(0.45, 'rgba(255,255,255,0.08)');
      gradient.addColorStop(1, 'rgba(20,20,20,0.55)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, halo.width, halo.height);
      haloKey = key;
      return halo;
    }

    return {
      init() {},
      resize(w, h) {
        width = w;
        height = h;
        halo = null;
        haloKey = '';
      },
      update(dt, audio, state, time) {
        t = time;
        const react = ((state && state.reactivity) || 70) / 100;
        const frame = audio || { bass: 0.15, level: 0.2 };
        bass += (frame.bass * react - bass) * Math.min(1, dt * 6);
        level += (frame.level * react - level) * Math.min(1, dt * 3);
      },
      draw(ctx) {
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = GVJ.PALETTE.pink;
        ctx.fillRect(0, 0, width, height);
        if (!width || !height) {
          ctx.restore();
          return;
        }
        const breath = 0.75 + 0.25 * Math.sin(t * 0.6) + bass * 0.5;
        ctx.globalAlpha = Math.min(1, 0.35 + breath * 0.4 + level * 0.2);
        ctx.drawImage(buildHalo(), 0, 0, width, height);
        ctx.restore();
      },
      destroy() {
        halo = null;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
