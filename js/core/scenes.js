/**
 * GOTHAM VJ — registre des fonds V2.0 (`grunge`, `camera`, `video:subway`, `video:slime`),
 * transitions toujours en CUT (0 ms), FlashGuard en OVERLAY + StrobeBudget.
 */
(function (GVJ) {
  'use strict';

  const ORDER = ['grunge', 'camera', 'video:subway', 'video:slime'];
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

  /** Convertit un ID unifié de fond (`grunge:rose`, `camera`, `video:subway`) en ID de scène. */
  function sceneIdForFond(fondId) {
    if (!fondId || fondId.indexOf('grunge:') === 0) return 'grunge';
    return defs[fondId] ? fondId : 'grunge';
  }

  function create(id, ctx, canvas, assets, quality) {
    const key = sceneIdForFond(id);
    const def = defs[key] || defs.grunge;
    const scene = def.factory();
    scene.id = def.id;
    scene.name = def.name;
    scene.init(ctx, canvas, assets, quality);
    return scene;
  }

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

  /** Gestionnaire de fond en CUT sec (0 ms) — zéro crossfade flou. */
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
    }

    resize(width, height) {
      this.width = width;
      this.height = height;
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

    setScene(fondOrSceneId) {
      const target = sceneIdForFond(fondOrSceneId);
      if (target === this.currentId && this.current) return;
      if (this.current && typeof this.current.destroy === 'function') this.current.destroy();
      this.current = create(target, this.ctx, this.canvas, this.assets, this.quality);
      this.currentId = this.current.id;
      this.current.resize(this.width, this.height);
    }

    update(dt, audio, state, t) {
      if (this.current) this.current.update(dt, audio, state, t);
    }

    draw(ctx, state) {
      if (this.current) this.current.draw(ctx, state);
    }

    destroy() {
      if (this.current && typeof this.current.destroy === 'function') this.current.destroy();
      this.current = null;
      this.currentId = '';
    }
  }

  // --- Sécurité photosensibilité (4 flashs/s max, 120 ms noir) -------------

  const FLASH_MS = 55;
  const MIN_INTERVAL_MS = 250;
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
    sceneIdForFond: sceneIdForFond,
    create: create,
    autonomous: autonomous,
    audioFor: audioFor,
    manager: SceneManager,
    FlashGuard: FlashGuard,
    StrobeBudget: StrobeBudget,
    FLASH_MS: FLASH_MS,
  };
})(window.GVJ = window.GVJ || {});
