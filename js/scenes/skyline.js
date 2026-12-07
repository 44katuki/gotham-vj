/**
 * GOTHAM VJ — scène 2 : skyline brutaliste.
 *
 * Deux couches de buildings générées procéduralement (rectangles grainés,
 * fenêtres), parallaxe lente en sens opposés. Les beats déclenchent des
 * balayages roses horizontaux, les aigus allument des grappes de fenêtres,
 * le niveau global épaissit la brume.
 *
 * Paliers : densité de fenêtres allumables 100 % / 60 % / 30 %.
 */
(function (GVJ) {
  'use strict';

  const DENSITY = [1, 0.6, 0.3];
  const SWEEP_COUNT = 3;
  const FOG_STEPS = 20;

  /** Générateur pseudo-aléatoire déterministe (mulberry32). */
  function makeRandom(seed) {
    let a = seed >>> 0;
    return function random() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  GVJ.Scenes.define('skyline', 'SKYLINE', function () {
    let width = 0;
    let height = 0;
    let quality = 0;

    /** @type {{canvas:HTMLCanvasElement, offset:number, speed:number, alpha:number}[]} */
    const layers = [];
    /** @type {Array<{x:number,y:number,w:number,h:number,thr:number,pink:boolean}>} */
    let farWindows = [];
    let nearWindows = [];
    let highValue = 0;
    let levelValue = 0;
    /** @type {Array<{active:boolean,x:number,y:number,h:number,alpha:number,speed:number}>} */
    const sweeps = [];
    let sweepSprite = null;
    const fogStyles = [];

    for (let i = 0; i <= FOG_STEPS; i += 1) {
      fogStyles.push('rgba(20,20,20,' + (i / FOG_STEPS).toFixed(3) + ')');
    }

    function buildSweepSprite() {
      const sprite = document.createElement('canvas');
      sprite.width = 512;
      sprite.height = 64;
      const ctx = sprite.getContext('2d');
      const gradient = ctx.createLinearGradient(0, 0, 512, 0);
      gradient.addColorStop(0, 'rgba(255,26,172,0)');
      gradient.addColorStop(0.35, 'rgba(255,26,172,0.55)');
      gradient.addColorStop(0.5, 'rgba(255,255,255,0.9)');
      gradient.addColorStop(0.65, 'rgba(255,26,172,0.55)');
      gradient.addColorStop(1, 'rgba(255,26,172,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 512, 64);
      return sprite;
    }

    /**
     * Dessine une couche dans son canvas et renvoie ses fenêtres allumables.
     * @param {number} seed
     * @param {number} near 0 = lointaine, 1 = proche
     */
    function buildLayer(seed, near) {
      const random = makeRandom(seed);
      const strip = document.createElement('canvas');
      const stripWidth = Math.max(width, 1400) + 240;
      strip.width = stripWidth;
      strip.height = Math.max(1, Math.round(height));
      const ctx = strip.getContext('2d');

      ctx.fillStyle = near ? '#111111' : '#0b0b0b';
      ctx.fillRect(0, 0, stripWidth, height);

      const windows = [];
      const horizon = height * (near ? 0.86 : 0.78);
      let x = -40;

      while (x < stripWidth) {
        const w = 34 + random() * 96;
        const maxH = height * (near ? 0.62 : 0.46);
        const h = maxH * (0.35 + random() * 0.65);
        const y = horizon - h;

        // Façade : noir plus ou moins dense, arête supérieure légèrement grise.
        const shade = near ? 12 + random() * 7 : 7 + random() * 5;
        ctx.fillStyle = 'rgb(' + ((shade | 0) + 6) + ',' + ((shade | 0) + 6) + ',' + (shade | 0) + ')';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = 'rgba(120,120,120,0.12)';
        ctx.fillRect(x, y, w, 2);

        // Grain : petites marques claires sur la façade.
        const specks = Math.floor((w * h) / 2600);
        for (let s = 0; s < specks; s += 1) {
          ctx.fillStyle = 'rgba(255,255,255,' + (0.02 + random() * 0.05).toFixed(3) + ')';
          ctx.fillRect(x + random() * w, y + random() * h, 1 + random() * 2, 1);
        }

        // Fenêtres : toutes dessinées sombres, une partie seulement allumable.
        const cols = Math.max(1, Math.floor((w - 10) / 13));
        const rows = Math.max(1, Math.floor((h - 12) / 17));
        const groupThreshold = 0.52 + random() * 0.42;
        for (let cx2 = 0; cx2 < cols; cx2 += 1) {
          for (let ry = 0; ry < rows; ry += 1) {
            const wx = x + 6 + cx2 * 13;
            const wy = y + 8 + ry * 17;
            ctx.fillStyle = '#070707';
            ctx.fillRect(wx, wy, 5, 8);
            if (random() < 0.55) {
              windows.push({
                x: wx,
                y: wy,
                w: 5,
                h: 8,
                thr: Math.min(1, groupThreshold + random() * 0.18),
                pink: random() < 0.65,
              });
            }
          }
        }

        x += w + 4 + random() * 16;
      }

      return {
        canvas: strip,
        stripWidth: stripWidth,
        offset: 0,
        speed: near ? 15 : -8,
        alpha: near ? 1 : 0.78,
        windows: windows,
      };
    }

    function rebuild() {
      layers.length = 0;
      const far = buildLayer(1337, false);
      const near = buildLayer(4242, true);
      layers.push(far, near);

      const keep = DENSITY[Math.min(quality, DENSITY.length - 1)];
      farWindows = far.windows.filter(() => Math.random() < keep);
      nearWindows = near.windows.filter(() => Math.random() < keep);

      far.offset = 0;
      near.offset = 0;
    }

    function drawStrip(ctx, layer) {
      const strip = layer.canvas;
      if (!strip.width) return;
      let x = -(((layer.offset % strip.width) + strip.width) % strip.width);
      ctx.globalAlpha = layer.alpha;
      while (x < width) {
        ctx.drawImage(strip, Math.round(x), 0);
        x += strip.width;
      }
      ctx.globalAlpha = 1;
    }

    function drawWindows(ctx, list, offset, alpha, stripWidth) {
      if (!list.length || !stripWidth) return;
      ctx.save();
      for (let i = 0; i < list.length; i += 1) {
        const win = list[i];
        if (alpha <= win.thr) continue;
        const x = win.x - (((offset % stripWidth) + stripWidth) % stripWidth);
        if (x < -8 || x > width + 8) continue;
        const glow = (alpha - win.thr) / (1 - win.thr + 0.001);
        ctx.globalAlpha = 0.18 + glow * 0.75;
        ctx.fillStyle = win.pink ? GVJ.PALETTE.pink : 'rgba(255,255,255,0.92)';
        ctx.fillRect(x, win.y, win.w, win.h);
      }
      ctx.restore();
    }

    return {
      id: 'skyline',
      name: 'SKYLINE',

      init(ctx, canvas, assets, tier) {
        quality = tier;
        width = canvas.width;
        height = canvas.height;
        sweepSprite = buildSweepSprite();
        sweeps.length = 0;
        for (let i = 0; i < SWEEP_COUNT; i += 1) {
          sweeps.push({ active: false, x: 0, y: 0, h: 40, alpha: 0, speed: 0 });
        }
        rebuild();
      },

      resize(w, h) {
        if (w <= 0 || h <= 0) return;
        width = w;
        height = h;
        rebuild();
      },

      update(dt, audio, state, t) {
        const frame = GVJ.Scenes.audioFor(audio, t);
        const react = (state.reactivity || 0) / 100;
        const drive = 1 + frame.bass * react * 1.6;
        highValue = frame.high;
        levelValue = frame.level;

        for (let i = 0; i < layers.length; i += 1) {
          const layer = layers[i];
          layer.offset += layer.speed * drive * dt;
        }

        // Balayage : un sur beat, plus un lent en mode autonome.
        const wantsSweep =
          (frame.beat && frame.beatE * react > 0.12) || (frame.synthetic && Math.random() < dt * 0.08);
        if (wantsSweep) {
          for (let i = 0; i < sweeps.length; i += 1) {
            if (sweeps[i].active) continue;
            const sweep = sweeps[i];
            sweep.active = true;
            sweep.x = -0.3 * width;
            sweep.y = height * (0.2 + Math.random() * 0.55);
            sweep.h = height * (0.08 + Math.random() * 0.14);
            sweep.alpha = 0.35 + 0.5 * react;
            sweep.speed = width * (1.1 + Math.random() * 0.7);
            break;
          }
        }
        for (let i = 0; i < sweeps.length; i += 1) {
          const sweep = sweeps[i];
          if (!sweep.active) continue;
          sweep.x += sweep.speed * dt;
          sweep.alpha -= dt * 0.55;
          if (sweep.x > width * 1.2 || sweep.alpha <= 0) {
            sweep.active = false;
            sweep.alpha = 0;
          }
        }
      },

      draw(ctx, state) {
        if (!width || !height) return;
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);

        const react = (state.reactivity || 0) / 100;
        const level = levelValue;
        // Charte : nuit presque éteinte, quelques grappes seulement.
        const intensity = Math.min(1, 0.2 + highValue * 0.7 + level * 0.15 + react * 0.05);

        if (layers[0]) {
          drawStrip(ctx, layers[0]);
          drawWindows(ctx, farWindows, layers[0].offset, intensity, layers[0].stripWidth);
        }
        if (layers[1]) {
          drawStrip(ctx, layers[1]);
          drawWindows(ctx, nearWindows, layers[1].offset, Math.min(1, intensity * 1.05), layers[1].stripWidth);
        }

        // Balayages roses.
        if (sweepSprite) {
          for (let i = 0; i < sweeps.length; i += 1) {
            const sweep = sweeps[i];
            if (!sweep.active || sweep.alpha <= 0) continue;
            ctx.save();
            ctx.globalAlpha = Math.min(0.85, sweep.alpha);
            ctx.globalCompositeOperation = 'lighter';
            ctx.drawImage(sweepSprite, sweep.x, sweep.y, width * 0.55, sweep.h);
            ctx.restore();
          }
        }

        // Brume : le niveau global épaissit les rectangles noirs translucides.
        const fog = Math.min(1, level * 0.75 + 0.04);
        const index = Math.min(FOG_STEPS, Math.max(0, Math.round(fog * FOG_STEPS)));
        ctx.fillStyle = fogStyles[index];
        ctx.fillRect(0, height * 0.55, width, height * 0.45);
        ctx.fillStyle = fogStyles[Math.max(0, index - 6)];
        ctx.fillRect(0, height * 0.8, width, height * 0.2);
      },

      destroy() {
        layers.length = 0;
        farWindows = [];
        nearWindows = [];
        sweepSprite = null;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
