/**
 * GOTHAM VJ — grain global pur de la live (v1.0.0).
 *
 * Quatre tuiles de bruit 256×256 précalculées, cyclées à 12 fps, opacité 0,045.
 * Zéro vignette radiale et zéro cadre autour de l'écran.
 */
(function (GVJ) {
  'use strict';

  const TILE = 256;
  const TILES = 4;
  const FPS = 12;
  const OPACITY = 0.045;

  class Grain {
    constructor() {
      /** @type {HTMLCanvasElement[]} */
      this.tiles = [];
      /** @type {CanvasPattern[]} */
      this.patterns = [];
      this.frame = 0;
      this.acc = 0;
      this.width = 0;
      this.height = 0;
      this._built = false;
    }

    build() {
      if (this._built) return;
      this._built = true;
      for (let t = 0; t < TILES; t += 1) {
        const tile = document.createElement('canvas');
        tile.width = TILE;
        tile.height = TILE;
        const ctx = tile.getContext('2d');
        const data = ctx.createImageData(TILE, TILE);
        const pixels = data.data;
        for (let i = 0; i < pixels.length; i += 4) {
          const value = (Math.random() * 255) | 0;
          pixels[i] = value;
          pixels[i + 1] = value;
          pixels[i + 2] = value;
          pixels[i + 3] = 255;
        }
        ctx.putImageData(data, 0, 0);
        this.tiles.push(tile);
      }
    }

    resize(width, height) {
      this.width = width;
      this.height = height;
      this.build();
      const ctx = this.tiles[0].getContext('2d');
      this.patterns = this.tiles.map((tile) => ctx.createPattern(tile, 'repeat'));
    }

    /** @param {number} dt secondes */
    update(dt) {
      this.acc += dt;
      if (this.acc < 1 / FPS) return;
      this.acc = 0;
      this.frame = (this.frame + 1) % TILES;
    }

    /** @param {CanvasRenderingContext2D} ctx */
    draw(ctx) {
      if (!this.patterns.length) return;
      ctx.save();
      ctx.globalAlpha = OPACITY;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = this.patterns[this.frame];
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    destroy() {
      this.tiles.length = 0;
      this.patterns.length = 0;
      this._built = false;
    }
  }

  GVJ.Grain = Grain;
})(window.GVJ = window.GVJ || {});
