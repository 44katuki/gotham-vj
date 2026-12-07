/**
 * GOTHAM VJ — boucle de rendu et paliers de qualité.
 *
 * FPS moyen glissant sur 3 s. Sous 45 fps : palier inférieur immédiat.
 * Au-dessus de 57 fps pendant 10 s : palier supérieur. Changement silencieux.
 *
 * Paliers : 0 = haut, 1 = moyen, 2 = bas. Chaque scène décide de sa densité.
 */
(function (GVJ) {
  'use strict';

  const WINDOW_MS = 3000;
  const DOWN_FPS = 45;
  const UP_FPS = 57;
  const UP_HOLD_MS = 10000;
  const MAX_LEVEL = 2;

  class Loop {
    /**
     * @param {{onFrame:(dt:number, nowMs:number)=>void, onQuality?:(quality:number)=>void}} options
     */
    constructor(options) {
      this.onFrame = options.onFrame;
      this.onQuality = options.onQuality || null;
      this.running = false;
      this.quality = 0;
      this.fps = 60;
      this.lastTime = 0;
      this.frames = 0;
      this.windowMs = 0;
      this.goodMs = 0;
      this._raf = 0;
      this._tick = this.tick.bind(this);
    }

    start() {
      if (this.running) return;
      this.running = true;
      this.lastTime = performance.now();
      this.frames = 0;
      this.windowMs = 0;
      this.goodMs = 0;
      this._raf = window.requestAnimationFrame(this._tick);
    }

    stop() {
      this.running = false;
      if (this._raf) window.cancelAnimationFrame(this._raf);
      this._raf = 0;
    }

    /** @param {number} now */
    tick(now) {
      if (!this.running) return;
      this._raf = window.requestAnimationFrame(this._tick);

      const elapsed = this.lastTime ? (now - this.lastTime) / 1000 : 1 / 60;
      this.lastTime = now;
      const hidden = document.hidden;
      // Retour d'onglet ou machine en veille : le trou n'est ni rendu ni compté.
      const dt = elapsed > 0.25 ? 1 / 60 : elapsed;
      const measured = elapsed <= 0.25 && !hidden;

      if (typeof this.onFrame === 'function') this.onFrame(dt, now);

      if (!measured) return;
      this.frames += 1;
      this.windowMs += elapsed * 1000;
      if (this.windowMs < WINDOW_MS) return;

      const average = (this.frames * 1000) / this.windowMs;
      this.fps = average;
      this.frames = 0;
      this.windowMs = 0;

      if (average < DOWN_FPS && this.quality < MAX_LEVEL) {
        this.quality += 1;
        this.goodMs = 0;
        if (typeof this.onQuality === 'function') this.onQuality(this.quality);
        return;
      }

      if (average > UP_FPS) {
        this.goodMs += WINDOW_MS;
        if (this.goodMs >= UP_HOLD_MS && this.quality > 0) {
          this.quality -= 1;
          this.goodMs = 0;
          if (typeof this.onQuality === 'function') this.onQuality(this.quality);
        }
        return;
      }

      this.goodMs = 0;
    }
  }

  GVJ.Loop = Loop;
})(window.GVJ = window.GVJ || {});
