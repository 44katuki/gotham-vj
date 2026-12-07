/**
 * GOTHAM VJ — scène 1 : particules.
 *
 * Particules roses en blending additif, dérive par bruit doux, les graves
 * poussent radialement depuis le centre, les aigus font scintiller l'opacité.
 * Sur beat : le crâne apparaît en surimpression clairsemée, 1,0 → 1,05 → 1,0
 * sur 400 ms.
 *
 * Paliers : 300 / 180 / 90 particules, tailles 1-4 px.
 */
(function (GVJ) {
  'use strict';

  const COUNTS = [300, 180, 90];
  const MAX = 300;
  const SKULL_MS = 400;
  const MARGIN = 60;

  GVJ.Scenes.define('particles', 'PARTICULES', function () {
    const px = new Float32Array(MAX);
    const py = new Float32Array(MAX);
    const vx = new Float32Array(MAX);
    const vy = new Float32Array(MAX);
    const sizes = new Float32Array(MAX);
    const phases = new Float32Array(MAX);

    let count = COUNTS[0];
    let width = 0;
    let height = 0;
    let centerX = 0;
    let centerY = 0;
    let skull = null;
    let beatAt = -1e9;
    let highValue = 0;

    function spawn(index) {
      px[index] = Math.random() * Math.max(1, width);
      py[index] = Math.random() * Math.max(1, height);
      vx[index] = (Math.random() - 0.5) * 18;
      vy[index] = (Math.random() - 0.5) * 18;
      sizes[index] = 1 + Math.random() * 3;
      phases[index] = Math.random() * Math.PI * 2;
    }

    return {
      id: 'particles',
      name: 'PARTICULES',

      init(ctx, canvas, assets, quality) {
        count = COUNTS[Math.min(quality, COUNTS.length - 1)];
        skull = assets ? assets.image('logo-gthm-no-text') : null;
        width = canvas.width;
        height = canvas.height;
        centerX = width / 2;
        centerY = height / 2;
        beatAt = -1e9;
        for (let i = 0; i < MAX; i += 1) spawn(i);
      },

      resize(w, h) {
        if (w <= 0 || h <= 0) return;
        width = w;
        height = h;
        centerX = w / 2;
        centerY = h / 2;
        for (let i = 0; i < count; i += 1) {
          px[i] = Math.min(px[i], w);
          py[i] = Math.min(py[i], h);
        }
      },

      update(dt, audio, state, t) {
        const frame = GVJ.Scenes.audioFor(audio, t);
        const react = (state.reactivity || 0) / 100;
        const bass = frame.bass * react;
        const highs = frame.high;
        if (frame.beat) beatAt = t;

        // Sur beat : impulsion radiale brève. Le reste du temps, une dérive
        // faible évite le trou au centre (les particules sortaient toutes
        // vers les bords avec une poussée continue).
        if (frame.beat) {
          const impulse = (50 + 150 * frame.beatE) * react;
          for (let i = 0; i < count; i += 1) {
            const dx = px[i] - centerX;
            const dy = py[i] - centerY;
            const dist = Math.sqrt(dx * dx + dy * dy) + 0.001;
            vx[i] += (dx / dist) * impulse;
            vy[i] += (dy / dist) * impulse;
          }
        }

        const damp = Math.exp(-dt * 1.1);
        const push = (18 + bass * 90) * dt;
        const drift = 26 * dt;

        for (let i = 0; i < count; i += 1) {
          // Dérive type curl : deux sinus croisés donnent un champ d'angle doux.
          const angle =
            Math.sin(px[i] * 0.0045 + t * 0.21) * 1.6 + Math.cos(py[i] * 0.0038 - t * 0.17) * 1.6;
          vx[i] += Math.cos(angle) * drift;
          vy[i] += Math.sin(angle) * drift;

          // Graves : poussée radiale depuis le centre.
          const dx = px[i] - centerX;
          const dy = py[i] - centerY;
          const dist = Math.sqrt(dx * dx + dy * dy) + 0.001;
          vx[i] += (dx / dist) * push;
          vy[i] += (dy / dist) * push;
          vx[i] *= damp;
          vy[i] *= damp;

          // Vitesse plafonnée : le champ reste réparti sur tout l'écran.
          const speed = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
          if (speed > 240) {
            vx[i] *= 240 / speed;
            vy[i] *= 240 / speed;
          }
          px[i] += vx[i] * dt;
          py[i] += vy[i] * dt;

          if (px[i] < -MARGIN) px[i] = width + MARGIN;
          else if (px[i] > width + MARGIN) px[i] = -MARGIN;
          if (py[i] < -MARGIN) py[i] = height + MARGIN;
          else if (py[i] > height + MARGIN) py[i] = -MARGIN;
        }
        highValue = highs;
      },

      draw(ctx, state) {
        if (!width || !height) return;
        const high = highValue;
        const now = performance.now() * 0.001;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = GVJ.PALETTE.pink;
        for (let i = 0; i < count; i += 1) {
          const flicker = 0.5 + 0.5 * Math.sin(now * 2.6 + phases[i]);
          const alpha = 0.18 + 0.42 * flicker + high * 0.4;
          ctx.globalAlpha = alpha > 0.95 ? 0.95 : alpha;
          const s = sizes[i];
          ctx.fillRect(px[i] - s * 0.5, py[i] - s * 0.5, s, s);
        }
        ctx.restore();

        // Crâne au centre sur beat : 1,0 → 1,05 → 1,0 sur 400 ms.
        if (!skull) return;
        const elapsed = (performance.now() * 0.001 - beatAt) * 1000;
        if (elapsed < 0 || elapsed > SKULL_MS) return;
        const p = elapsed / SKULL_MS;
        const scale = 1 + 0.05 * Math.sin(Math.PI * p);
        const alpha = 0.28 * (1 - p);
        const base = height * 0.52 * scale;
        const ratio = skull.width / skull.height;
        const dw = base * ratio;
        const dh = base;
        const x = centerX - dw / 2;
        const y = centerY - dh / 2;
        ctx.save();
        ctx.globalAlpha = alpha * 0.4;
        ctx.drawImage(skull, x - 14, y, dw, dh);
        ctx.drawImage(skull, x + 14, y, dw, dh);
        ctx.globalAlpha = alpha;
        ctx.drawImage(skull, x, y, dw, dh);
        ctx.restore();
      },

      destroy() {
        skull = null;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
