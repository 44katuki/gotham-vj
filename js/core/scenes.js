/**
 * GOTHAM VJ — registre des 2 fonds (`grunge`, `camera`), transitions et garde anti-flash.
 *
 * `FlashGuard` supporte le mode de fusion `overlay` (calque Photoshop) et les
 * durées configurables tout en respectant le plafond `StrobeBudget`
 * (max 4 flashs/s, 120 ms de noir minimum entre flashs lumineux).
 */
(function (GVJ) {
  'use strict';

  /** Ordre du registre : 1 = GRUNGE, 2 = CAMÉRA. */
  const ORDER = ['grunge', 'camera'];

  /** @type {Record<string, {id:string, name:string, factory: Function}>} */
  const defs = Object.create(null);

  function define(id, name, factory) {
    defs[id] = { id: id, name: name, factory: factory };
  }

  function ids() {
    return ORDER.filter((id) => Boolean(defs[id]));
  }

  function nameOf(id) {
    return defs[id] ? defs[id].name : id;
  }

  function create(id, ctx, canvas, assets, quality) {
    const def = defs[id] || defs[ORDER[0]];
    const scene = def.factory();
    scene.id = def.id;
    scene.name = def.name;
    scene.init(ctx, canvas, assets, quality);
    return scene;
  }

  // --- Audio autonome -------------------------------------------------------
  const synthetic = {
    level: 0.3,
    bass: 0.3,
    mid: 0.3,
    high: 0.3,
    energy: 1,
    beat: false,
    beatE: 0,
    t: 0,
    synthetic: true,
  };

  function autonomous(t) {
    synthetic.level = 0.3 + 0.18 * Math.sin(t * 0.31);
    synthetic.bass = 0.32 + 0.22 * Math.sin(t * 0.27 + 1.1);
    synthetic.mid = 0.3 + 0.18 * Math.sin(t * 0.19 + 2.3);
    synthetic.high = 0.28 + 0.2 * Math.sin(t * 0.13 + 0.7);
    synthetic.energy = 1;
    synthetic.beat = false;
    synthetic.beatE = 0;
    synthetic.t = t * 1000;
    return synthetic;
  }

  function audioFor(frame, t) {
    return frame || autonomous(t);
  }

  // --- Gestionnaire de scène ------------------------------------------------

  class SceneManager {
    constructor(canvas, assets) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.assets = assets;
      this.current = null;
      this.currentId = '';
      this.quality = 0;
      this.width = 0;
      this.height = 0;
      this.buffer = document.createElement('canvas');
      this.bufferCtx = this.buffer.getContext('2d');
      this.transition = null;
    }

    resize(width, height) {
      this.width = width;
      this.height = height;
      this.buffer.width = Math.max(1, Math.round(width));
      this.buffer.height = Math.max(1, Math.round(height));
      if (this.current) this.current.resize(width, height);
    }

    setQuality(quality) {
      if (quality === this.quality) return;
      this.quality = quality;
      if (this.currentId) this.rebuild();
    }

    rebuild() {
      const id = this.currentId;
      if (!id) return;
      if (this.current && typeof this.current.destroy === 'function') this.current.destroy();
      this.current = create(id, this.ctx, this.canvas, this.assets, this.quality);
      this.currentId = this.current.id;
      this.current.resize(this.width, this.height);
    }

    setScene(id, state) {
      const target = defs[id] ? id : ORDER[0];
      if (target === this.currentId) return;

      const instant = Boolean(state && state.scene && state.scene.instant);
      const duration = instant ? 0 : state && state.scene ? state.scene.transitionMs : 250;
      if (this.current && this.width > 0 && this.height > 0 && duration > 0) {
        this.buffer.width = Math.round(this.width);
        this.buffer.height = Math.round(this.height);
        this.bufferCtx.clearRect(0, 0, this.width, this.height);
        this.bufferCtx.drawImage(this.canvas, 0, 0, this.width, this.height);
        this.transition = { elapsed: 0, duration: duration };
      } else {
        this.transition = null;
      }

      if (this.current && typeof this.current.destroy === 'function') this.current.destroy();
      this.current = create(target, this.ctx, this.canvas, this.assets, this.quality);
      this.currentId = this.current.id;
      this.current.resize(this.width, this.height);
    }

    update(dt, audio, state, t) {
      if (this.current) this.current.update(dt, audio, state, t);
    }

    draw(ctx, state, dt) {
      if (this.current) this.current.draw(ctx, state);
      if (!this.transition) return;
      this.transition.elapsed += dt * 1000;
      const progress = Math.min(1, this.transition.elapsed / this.transition.duration);
      ctx.save();
      ctx.globalAlpha = 1 - progress;
      ctx.drawImage(this.buffer, 0, 0, this.width, this.height);
      ctx.restore();
      if (progress >= 1) this.transition = null;
    }

    destroy() {
      if (this.current && typeof this.current.destroy === 'function') this.current.destroy();
      this.current = null;
      this.currentId = '';
      this.transition = null;
    }
  }

  // --- Sécurité photosensibilité -------------------------------------------

  const FLASH_MS = 55;
  const MIN_INTERVAL_MS = 250; // 4 flashs/s maximum
  const MIN_BLACK_MS = 120;

  class StrobeBudget {
    constructor() {
      this.lastOnAt = -1e9;
      this.lastOffAt = -1e9;
    }

    allow(nowMs, durationMs) {
      const dur = typeof durationMs === 'number' && durationMs > 0 ? durationMs : FLASH_MS;
      if (nowMs - this.lastOnAt < MIN_INTERVAL_MS) return false;
      if (nowMs - this.lastOffAt < MIN_BLACK_MS) return false;
      this.lastOnAt = nowMs;
      this.lastOffAt = nowMs + dur;
      return true;
    }
  }

  /**
   * Flash plein écran sous budget partagé, avec mode de fusion (`overlay` par défaut)
   * et double passe optionnelle façon calque Photoshop.
   */
  class FlashGuard {
    constructor(budget) {
      this.budget = budget || new StrobeBudget();
      this.on = false;
      this.startedAt = 0;
      this.durationMs = FLASH_MS;
      this.color = GVJ.PALETTE.white;
      this.mode = 'overlay';
      this.alpha = 0.95;
      this.secondAlpha = 0.55;
    }

    /**
     * @param {number} nowMs
     * @param {string} [color]
     * @param {{mode?:string, durationMs?:number, alpha?:number, secondAlpha?:number}} [options]
     */
    request(nowMs, color, options) {
      if (this.on) return false;
      const opts = options || {};
      const dur = Math.min(400, Math.max(40, opts.durationMs || FLASH_MS));
      if (!this.budget.allow(nowMs, dur)) return false;
      this.on = true;
      this.startedAt = nowMs;
      this.durationMs = dur;
      this.color = color || GVJ.PALETTE.white;
      this.mode = opts.mode || 'overlay';
      this.alpha = typeof opts.alpha === 'number' ? opts.alpha : 0.95;
      this.secondAlpha = typeof opts.secondAlpha === 'number' ? opts.secondAlpha : 0.55;
      return true;
    }

    update(nowMs) {
      if (this.on && nowMs - this.startedAt >= this.durationMs) this.on = false;
    }

    draw(ctx, w, h) {
      if (!this.on) return;
      ctx.save();
      ctx.globalCompositeOperation = this.mode;
      ctx.fillStyle = this.color;
      ctx.globalAlpha = this.alpha;
      ctx.fillRect(0, 0, w, h);
      if (this.secondAlpha > 0) {
        ctx.globalAlpha = this.secondAlpha;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
    }
  }

  GVJ.Scenes = {
    ORDER: ORDER,
    define: define,
    ids: ids,
    nameOf: nameOf,
    create: create,
    autonomous: autonomous,
    audioFor: audioFor,
    manager: SceneManager,
    FlashGuard: FlashGuard,
    StrobeBudget: StrobeBudget,
    FLASH_MS: FLASH_MS,
  };
})(window.GVJ = window.GVJ || {});
