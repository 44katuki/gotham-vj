/**
 * GOTHAM VJ — manifeste des assets et chargement local.
 *
 * Le manifeste est généré par `tools/fetch-assets.ps1` sous forme de
 * `assets/manifest.json` (référence) et `assets/manifest.js` (le même contenu
 * chargé par balise `<script>`, seul moyen de lire un fichier local en `file://`).
 *
 * Aucune requête réseau au lancement : tout est relatif et local.
 * Un asset absent ne bloque jamais l'application : il est listé et remplacé
 * par un repli dessiné en code.
 */
(function (GVJ) {
  'use strict';

  const FONT_FAMILY = 'Gotham';
  const FONT_WEIGHTS = {
    'Gotham-Light': 300,
    'Gotham-Book': 400,
    'Gotham-Medium': 500,
    'Gotham-Bold': 700,
    'Gotham-Black': 900,
    'Gotham-Ultra': 950,
  };
  const LOAD_TIMEOUT_MS = 8000;

  class Assets {
    constructor() {
      /** @type {Array<{id:string,type:string,name:string,file:string,alpha?:boolean,dark?:boolean}>} */
      this.entries = [];
      /** @type {Map<string, HTMLImageElement>} */
      this.images = new Map();
      /** @type {Map<string, Uint8Array|null>} cache interne des masques 64×64 décodés */
      this.maskCache = new Map();
      /** @type {Array<{id:string,type:string,name:string,file:string}>} */
      this.missing = [];
      this.hasManifest = false;
      this.hasGotham = false;
      this.ready = false;
    }

    /** Lit `window.GOTHAM_ASSETS` (généré), sans rien télécharger. */
    read() {
      const manifest = window.GOTHAM_ASSETS;
      if (!manifest || !Array.isArray(manifest.assets)) {
        this.hasManifest = false;
        this.entries = [];
        return;
      }
      this.hasManifest = true;
      this.entries = manifest.assets.filter(
        (entry) => entry && typeof entry.id === 'string' && typeof entry.file === 'string',
      );
    }

    /** @param {string} type symbole|cyber|graff|cyber-graff|overlay|texture|video|police */
    list(type) {
      if (type === 'cyber-graff') {
        return this.entries.filter((entry) => entry.type === 'cyber' || entry.type === 'graff');
      }
      return this.entries.filter((entry) => entry.type === type);
    }

    /** @param {string} id @returns {HTMLImageElement|null} */
    image(id) {
      if (!id) return null;
      const img = this.images.get(id);
      return img && img.naturalWidth > 0 ? img : null;
    }

    /** Indique si un masque 64×64 existe sans décoder le base64. */
    hasMask(id) {
      const store = window.GOTHAM_MASKS;
      return Boolean(store && id && typeof store[id] === 'string' && store[id].length > 0);
    }

    /**
     * Masque de luminance 64×64 précalculé par le script de récupération,
     * mis en cache pour éviter de décoder le base64 à 60 Hz.
     * @param {string} id
     * @returns {Uint8Array|null}
     */
    mask(id) {
      if (!id) return null;
      if (this.maskCache.has(id)) return this.maskCache.get(id);
      const store = window.GOTHAM_MASKS;
      if (!store || typeof store[id] !== 'string') {
        this.maskCache.set(id, null);
        return null;
      }
      try {
        const binary = window.atob(store[id]);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        const valid = bytes.length === 64 * 64 ? bytes : null;
        this.maskCache.set(id, valid);
        return valid;
      } catch (error) {
        this.maskCache.set(id, null);
        return null;
      }
    }

    /**
     * Transparence et teinte de l'encre, calculées par le script de
     * récupération (impossible à lire dans le navigateur en file://).
     * @param {string} id
     * @returns {{alpha:boolean, dark:boolean}}
     */
    info(id) {
      const entry = this.entries.find((item) => item.id === id);
      if (!entry) return { alpha: true, dark: false };
      return { alpha: entry.alpha !== false, dark: entry.dark === true };
    }

    /** @param {string} id */
    name(id) {
      const entry = this.entries.find((item) => item.id === id);
      return entry ? entry.name : id;
    }

    /**
     * Réinjecte dynamiquement `assets/manifest.js?t=...` et `assets/masks.js?t=...`
     * puis recharge les images.
     * @param {() => void} [onProgress]
     * @returns {Promise<Assets>}
     */
    reload(onProgress) {
      const stamp = Date.now();
      const inject = (id, src) =>
        new Promise((resolve) => {
          const old = window.document.getElementById(id);
          if (old) old.remove();
          const script = window.document.createElement('script');
          script.id = id;
          script.src = src + '?t=' + stamp;
          script.onload = () => resolve();
          script.onerror = () => resolve();
          window.document.body.appendChild(script);
        });

      return Promise.all([
        inject('gvj-manifest-reload', 'assets/manifest.js'),
        inject('gvj-masks-reload', 'assets/masks.js'),
      ]).then(() => {
        this.maskCache.clear();
        this.images.clear();
        return this.load(onProgress, stamp);
      });
    }

    /**
     * Charge polices puis images. Résout toujours, même si tout manque.
     * @param {() => void} [onProgress]
     * @param {number} [cacheBust]
     * @returns {Promise<Assets>}
     */
    load(onProgress, cacheBust) {
      this.missing = [];
      this.read();
      this._injectFonts();

      const jobs = [];
      for (const entry of this.entries) {
        if (entry.type === 'police' || entry.type === 'video') continue;
        jobs.push(this._loadImage(entry, cacheBust));
      }

      const timeout = new Promise((resolve) => {
        window.setTimeout(resolve, LOAD_TIMEOUT_MS);
      });

      return Promise.race([Promise.all(jobs), timeout])
        .then(() => this._awaitFonts())
        .then(() => {
          this.ready = true;
          if (typeof onProgress === 'function') onProgress(this);
          return this;
        });
    }

    _awaitFonts() {
      if (!window.document.fonts) return Promise.resolve();
      const checks = ['500 40px ' + FONT_FAMILY, '700 40px ' + FONT_FAMILY, '900 40px ' + FONT_FAMILY];
      const loads = checks.map((font) =>
        window.document.fonts.load(font).catch(() => null),
      );
      return Promise.all(loads).then(() => {
        this.hasGotham = window.document.fonts.check('500 40px ' + FONT_FAMILY);
      });
    }

    _injectFonts() {
      const fonts = this.list('police');
      if (!fonts.length) return;
      const rules = fonts.map((entry) => {
        const base = String(entry.name).replace(/\.otf$/i, '');
        const weight = FONT_WEIGHTS[base] || 500;
        return (
          "@font-face{font-family:'" +
          FONT_FAMILY +
          "';src:url('" +
          encodeURI(entry.file) +
          "') format('opentype');font-weight:" +
          weight +
          ';font-style:normal;font-display:swap}'
        );
      });
      let style = window.document.getElementById('gvj-fonts');
      if (!style) {
        style = window.document.createElement('style');
        style.id = 'gvj-fonts';
        window.document.head.appendChild(style);
      }
      style.textContent = rules.join('\n');
    }

    /** @param {{id:string,file:string}} entry @param {number} [cacheBust] @returns {Promise<void>} */
    _loadImage(entry, cacheBust) {
      return new Promise((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          this.images.set(entry.id, img);
          resolve();
        };
        img.onerror = () => {
          this.missing.push(entry);
          resolve();
        };
        img.src = encodeURI(entry.file) + (cacheBust ? '?t=' + cacheBust : '');
      });
    }

    /** Phrase du bandeau du contrôleur. */
    missingLabel() {
      if (!this.hasManifest) {
        return 'Manifeste absent — lancer tools/fetch-assets.ps1 (clic droit → Exécuter avec PowerShell)';
      }
      if (!this.missing.length) return '';
      const count = this.missing.length;
      return (
        count +
        (count > 1 ? ' assets manquants' : ' asset manquant') +
        ' — lancer tools/fetch-assets.ps1'
      );
    }
  }

  GVJ.Assets = Assets;
  GVJ.FONT_STACK = '"Gotham", "Helvetica Neue", "Arial Narrow", Arial, sans-serif';
})(window.GVJ = window.GVJ || {});
