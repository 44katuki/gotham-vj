/**
 * GOTHAM VJ — registre des scènes, cycle de vie et transition.
 *
 * Une scène est un module qui respecte ce contrat :
 *   { id, name, init(ctx, canvas, assets, quality), resize(w, h),
 *     update(dt, audio, state, t), draw(ctx, state), destroy() }
 *
 * `audio` vaut null quand la live n'a plus de signal (mode autonome) :
 * les scènes doivent alors continuer en mouvement lent, jamais d'image morte.
 *
 * Ajouter une scène = un fichier dans `js/scenes/` + une entrée dans `ORDER`
 * + une balise `<script>` dans `live.html` et `controller.html`.
 */
(function (GVJ) {
  'use strict';

  /** Ordre du registre, donc des raccourcis 1-5. */
  const ORDER = ['particles', 'ascii', 'rose', 'noir', 'grunge', 'camera'];

  /** @type {Record<string, {id:string, name:string, factory: Function}>} */
  const defs = Object.create(null);

  /**
   * @param {string} id
   * @param {string} name libellé affiché
   * @param {() => any} factory
   */
  function define(id, name, factory) {
    defs[id] = { id: id, name: name, factory: factory };
  }

  /** @returns {string[]} identifiants réellement chargés, dans l'ordre */
  function ids() {
    return ORDER.filter((id) => Boolean(defs[id]));
  }

  /** @param {string} id */
  function nameOf(id) {
    return defs[id] ? defs[id].name : id;
  }

  /**
   * Instancie une scène. Repli sur la première du registre si l'id est inconnu
   * (état persisté d'une version précédente, faute de frappe).
   * @param {string} id
   * @param {CanvasRenderingContext2D} ctx
   * @param {HTMLCanvasElement} canvas
   * @param {any} assets
   * @param {number} quality 0 haut, 1 moyen, 2 bas
   */
  function create(id, ctx, canvas, assets, quality) {
    const def = defs[id] || defs[ORDER[0]];
    const scene = def.factory();
    scene.id = def.id;
    scene.name = def.name;
    scene.init(ctx, canvas, assets, quality);
    return scene;
  }

  // --- Audio autonome -------------------------------------------------------
  // Une seule frame réutilisée : rien n'est alloué dans la boucle de rendu.
  const synthetic = {
    level: 0.3,
    bass: 0.3,
    mid: 0.3,
    high: 0.3,
    beat: false,
    beatE: 0,
    t: 0,
    synthetic: true,
  };

  /**
   * Frame synthétique lente (LFO) pour le mode autonome.
   * @param {number} t secondes
   * @returns {any}
   */
  function autonomous(t) {
    synthetic.level = 0.3 + 0.18 * Math.sin(t * 0.31);
    synthetic.bass = 0.32 + 0.22 * Math.sin(t * 0.27 + 1.1);
    synthetic.mid = 0.3 + 0.18 * Math.sin(t * 0.19 + 2.3);
    synthetic.high = 0.28 + 0.2 * Math.sin(t * 0.13 + 0.7);
    synthetic.beat = false;
    synthetic.beatE = 0;
    synthetic.t = t * 1000;
    return synthetic;
  }

  /**
   * Frame à passer aux scènes : celle du contrôleur, ou une frame autonome.
   * @param {any} frame
   * @param {number} t secondes
   */
  function audioFor(frame, t) {
    return frame || autonomous(t);
  }

  // --- Gestionnaire de scène ------------------------------------------------

  class SceneManager {
    /**
     * @param {HTMLCanvasElement} canvas canvas de la live (déjà dimensionné)
     * @param {any} assets
     */
    constructor(canvas, assets) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.assets = assets;
      /** @type {any} */
      this.current = null;
      this.currentId = '';
      this.quality = 0;
      this.width = 0;
      this.height = 0;
      this.buffer = document.createElement('canvas');
      this.bufferCtx = this.buffer.getContext('2d');
      this.transition = null;
    }

    /** @param {number} width @param {number} height */
    resize(width, height) {
      this.width = width;
      this.height = height;
      this.buffer.width = Math.max(1, Math.round(width));
      this.buffer.height = Math.max(1, Math.round(height));
      if (this.current) this.current.resize(width, height);
    }

    /**
     * Change de palier de qualité en silence, sans transition.
     * @param {number} quality
     */
    setQuality(quality) {
      if (quality === this.quality) return;
      this.quality = quality;
      if (this.currentId) this.rebuild();
    }

    /** Recrée la scène courante (nouveau palier, assets arrivés). */
    rebuild() {
      const id = this.currentId;
      if (!id) return;
      if (this.current && typeof this.current.destroy === 'function') this.current.destroy();
      this.current = create(id, this.ctx, this.canvas, this.assets, this.quality);
      this.currentId = this.current.id;
      this.current.resize(this.width, this.height);
    }

    /**
     * Active une scène. Capture l'image courante puis fond l'ancienne
     * par-dessus la nouvelle (600 ms par défaut, jamais de coupure).
     * @param {string} id
     * @param {any} state
     */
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

    /**
     * @param {number} dt secondes
     * @param {any} audio frame lissée ou null
     * @param {any} state
     * @param {number} t secondes
     */
    update(dt, audio, state, t) {
      if (this.current) this.current.update(dt, audio, state, t);
    }

    /**
     * Dessine la scène puis le voile de transition.
     * @param {CanvasRenderingContext2D} ctx
     * @param {any} state
     * @param {number} dt secondes
     */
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

  /**
   * Budget de flash partagé : 4 flashs/s maximum, 120 ms de noir minimum.
   * Un seul budget pour l'écran, les couches en beat `strobe` et le bouton
   * FLASH : le plafond photosensibilité est global, jamais par consommateur.
   */
  class StrobeBudget {
    constructor() {
      this.lastOnAt = -1e9;
      this.lastOffAt = -1e9;
    }

    /**
     * @param {number} nowMs
     * @returns {boolean} true si un flash peut partir maintenant
     */
    allow(nowMs) {
      if (nowMs - this.lastOnAt < MIN_INTERVAL_MS) return false;
      if (nowMs - this.lastOffAt < MIN_BLACK_MS) return false;
      this.lastOnAt = nowMs;
      this.lastOffAt = nowMs + FLASH_MS;
      return true;
    }
  }

  /** Flash plein écran (scène strobe ou bouton FLASH), sous budget partagé. */
  class FlashGuard {
    /** @param {StrobeBudget} [budget] */
    constructor(budget) {
      this.budget = budget || new StrobeBudget();
      this.on = false;
      this.startedAt = 0;
      this.color = GVJ.PALETTE.white;
    }

    /**
     * @param {number} nowMs
     * @param {string} [color]
     * @returns {boolean}
     */
    request(nowMs, color) {
      if (this.on) return false;
      if (!this.budget.allow(nowMs)) return false;
      this.on = true;
      this.startedAt = nowMs;
      this.color = color || GVJ.PALETTE.white;
      return true;
    }

    /** @param {number} nowMs */
    update(nowMs) {
      if (this.on && nowMs - this.startedAt >= FLASH_MS) this.on = false;
    }

    /** @param {CanvasRenderingContext2D} ctx @param {number} w @param {number} h */
    draw(ctx, w, h) {
      if (!this.on) return;
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = this.color;
      ctx.fillRect(0, 0, w, h);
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
