/**
 * GOTHAM VJ — scène 5 : strobe.
 *
 * Fond noir, formes géométriques (contour de crâne, rectangles, cercles)
 * glissant lentement. Le flash sur beat est dessiné par la live via
 * `FlashGuard` : plafond de 4 flashs/s et 120 ms de noir minimum, jamais
 * dépassé, quelle que soit la réactivité.
 */
(function (GVJ) {
  'use strict';

  const COUNTS = [10, 7, 5];

  function skullPath(ctx, cx, cy, size) {
    ctx.beginPath();
    ctx.ellipse(cx, cy - size * 0.1, size * 0.4, size * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - size * 0.24, cy + size * 0.16);
    ctx.lineTo(cx + size * 0.24, cy + size * 0.16);
    ctx.lineTo(cx + size * 0.16, cy + size * 0.44);
    ctx.lineTo(cx - size * 0.16, cy + size * 0.44);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx - size * 0.16, cy - size * 0.06, size * 0.09, size * 0.11, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx + size * 0.16, cy - size * 0.06, size * 0.09, size * 0.11, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy + size * 0.04);
    ctx.lineTo(cx - size * 0.05, cy + size * 0.14);
    ctx.lineTo(cx + size * 0.05, cy + size * 0.14);
    ctx.closePath();
    ctx.stroke();
  }

  GVJ.Scenes.define('strobe', 'STROBE', function () {
    let width = 0;
    let height = 0;
    let count = COUNTS[0];
    let shapes = [];
    let levelValue = 0;
    let highValue = 0;
    let beatPulse = 0;

    function makeShapes() {
      shapes = [];
      for (let i = 0; i < count; i += 1) {
        shapes.push({
          kind: i === 0 ? 'skull' : i % 3 === 1 ? 'rect' : i % 3 === 2 ? 'circle' : 'bar',
          x: Math.random(),
          y: Math.random(),
          size: 0.12 + Math.random() * 0.22,
          rot: Math.random() * Math.PI,
          vx: (Math.random() - 0.5) * 0.03,
          vy: (Math.random() - 0.5) * 0.022,
          vr: (Math.random() - 0.5) * 0.12,
          pink: Math.random() < 0.4,
          alpha: 0.3 + Math.random() * 0.5,
        });
      }
    }

    return {
      id: 'strobe',
      name: 'STROBE',

      init(ctx, canvas, assets, quality) {
        count = COUNTS[Math.min(quality, COUNTS.length - 1)];
        width = canvas.width;
        height = canvas.height;
        makeShapes();
      },

      resize(w, h) {
        if (w <= 0 || h <= 0) return;
        width = w;
        height = h;
      },

      update(dt, audio, state, t) {
        const frame = GVJ.Scenes.audioFor(audio, t);
        levelValue = frame.level;
        highValue = frame.high;
        if (frame.beat) beatPulse = 1;
        beatPulse *= Math.exp(-dt * 6);
        const react = 0.4 + (state.reactivity || 0) / 100;

        for (let i = 0; i < shapes.length; i += 1) {
          const shape = shapes[i];
          shape.x += shape.vx * dt * react;
          shape.y += shape.vy * dt * react;
          shape.rot += shape.vr * dt;
          if (shape.x < -0.2) shape.x = 1.2;
          else if (shape.x > 1.2) shape.x = -0.2;
          if (shape.y < -0.2) shape.y = 1.2;
          else if (shape.y > 1.2) shape.y = -0.2;
        }
      },

      draw(ctx, state) {
        if (!width || !height) return;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        ctx.save();
        ctx.lineWidth = 1.5;
        for (let i = 0; i < shapes.length; i += 1) {
          const shape = shapes[i];
          const size = Math.min(width, height) * shape.size * (1 + beatPulse * 0.06);
          ctx.save();
          ctx.translate(shape.x * width, shape.y * height);
          ctx.rotate(shape.rot);
          ctx.globalAlpha = Math.min(1, shape.alpha + levelValue * 0.25 + highValue * 0.2);
          ctx.strokeStyle = shape.pink ? GVJ.PALETTE.pink : GVJ.PALETTE.white;

          if (shape.kind === 'skull') {
            skullPath(ctx, 0, 0, size);
          } else if (shape.kind === 'rect') {
            ctx.strokeRect(-size, -size * 0.7, size * 2, size * 1.4);
          } else if (shape.kind === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, size * 0.8, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.moveTo(-size * 1.6, 0);
            ctx.lineTo(size * 1.6, 0);
            ctx.stroke();
          }
          ctx.restore();
        }
        ctx.restore();
      },

      destroy() {
        shapes = [];
      },
    };
  });
})(window.GVJ = window.GVJ || {});
