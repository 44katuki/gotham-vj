/**
 * GOTHAM VJ — état de l'application (schéma v1), patchs et persistance.
 *
 * Le contrôleur est la seule source de vérité : toute action produit un patch
 * appliqué localement, puis diffusé sur le bus (`js/core/sync.js`).
 * La live applique ces patchs à son tour.
 *
 * Ce fichier ne dépend de rien et doit être chargé en premier.
 */
(function (GVJ) {
  'use strict';

  /**
   * Palette officielle GOTHAM.
   * L'ancien rose `#F900D9` est obsolète : ne jamais le réintroduire.
   */
  const PALETTE = Object.freeze({
    pink: '#FF1AAC',
    black: '#141414',
    white: '#FFFFFF',
  });

  const STORAGE_KEY = 'gotham-vj-state';
  const TEXT_PRESETS = ['GOTHAM', 'GOTHAM SOUND SYSTEM', 'FREE', 'RESIDENCY'];
  const POSITIONS = ['center', 'tl', 'tr', 'bl', 'br'];
  const SCENE_FALLBACK = 'particles';

  /**
   * @typedef {Object} LayerState
   * @property {string|null} asset  id du manifeste, ou null
   * @property {number} scale       échelle relative à la hauteur (0,05 - 1,5)
   * @property {string} pos         center|tl|tr|bl|br
   * @property {number} opacity     0 - 1
   */

  /**
   * @typedef {Object} AppState
   * @property {number} v
   * @property {{id:string, prev:string|null, transitionMs:number}} scene
   * @property {LayerState} logo
   * @property {LayerState} symbol
   * @property {{content:string, preset:string|null, size:number, pos:string}} text
   * @property {{playing:boolean, loop:boolean}} audio
   * @property {number} reactivity
   * @property {{blackout:boolean, freeze:boolean}} master
   */

  /** @returns {AppState} état neuf, valeurs par défaut du schéma v1 */
  function defaultState() {
    return {
      v: 1,
      scene: { id: 'particles', prev: null, transitionMs: 600 },
      logo: { asset: null, scale: 0.45, pos: 'center', opacity: 1 },
      symbol: { asset: null, scale: 0.3, pos: 'br', opacity: 0.9 },
      text: { content: '', preset: null, size: 1, pos: 'bottom' },
      audio: { playing: false, loop: true },
      reactivity: 70,
      master: { blackout: false, freeze: false },
    };
  }

  /** @param {*} value */
  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  /**
   * Applique un patch en profondeur (les objets fusionnent, le reste remplace).
   * Un `null`, un tableau ou un nombre écrasent la valeur précédente.
   * @param {AppState} state
   * @param {Partial<AppState>} patch
   * @returns {AppState} le même objet, muté
   */
  function applyPatch(state, patch) {
    if (!isPlainObject(patch)) return state;
    for (const key of Object.keys(patch)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      const value = patch[key];
      if (typeof value === 'undefined') continue;
      if (isPlainObject(value) && isPlainObject(state[key])) {
        applyPatch(state[key], value);
      } else {
        state[key] = value;
      }
    }
    return state;
  }

  /** @param {*} value @param {number} fallback @param {number} min @param {number} max */
  function numberOr(value, fallback, min, max) {
    const n = typeof value === 'number' && isFinite(value) ? value : fallback;
    return Math.min(max, Math.max(min, n));
  }

  /** @param {*} value */
  function textOrNull(value) {
    return typeof value === 'string' && value !== '' ? value : null;
  }

  /**
   * Remet un état lu (localStorage, message réseau) dans les rails du schéma :
   * champs manquants comblés, valeurs hors bornes ramenées. Jamais d'exception.
   * @param {*} raw
   * @returns {AppState}
   */
  function sanitize(raw) {
    const state = defaultState();
    if (isPlainObject(raw)) applyPatch(state, raw);

    state.v = Math.max(1, Math.floor(numberOr(state.v, 1, 1, 1e9)));

    state.scene.id = textOrNull(state.scene.id) || SCENE_FALLBACK;
    state.scene.prev = textOrNull(state.scene.prev);
    state.scene.transitionMs = numberOr(state.scene.transitionMs, 600, 0, 3000);

    for (const layer of ['logo', 'symbol']) {
      const target = state[layer];
      target.asset = textOrNull(target.asset);
      target.scale = numberOr(target.scale, layer === 'logo' ? 0.45 : 0.3, 0.02, 1.5);
      target.pos = POSITIONS.indexOf(target.pos) === -1 ? (layer === 'logo' ? 'center' : 'br') : target.pos;
      target.opacity = numberOr(target.opacity, layer === 'logo' ? 1 : 0.9, 0, 1);
    }

    state.text.content = typeof state.text.content === 'string' ? state.text.content.slice(0, 120) : '';
    state.text.preset = TEXT_PRESETS.indexOf(state.text.preset) === -1 ? null : state.text.preset;
    state.text.size = numberOr(state.text.size, 1, 0.3, 3);
    state.text.pos = 'bottom';

    state.audio.playing = Boolean(state.audio.playing);
    state.audio.loop = Boolean(state.audio.loop);

    state.reactivity = Math.round(numberOr(state.reactivity, 70, 0, 100));

    state.master.blackout = Boolean(state.master.blackout);
    state.master.freeze = Boolean(state.master.freeze);

    return state;
  }

  /**
   * Dernier état persisté (la live l'affiche dès son ouverture), ou null.
   * @returns {AppState|null}
   */
  function loadPersisted() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return sanitize(JSON.parse(raw));
    } catch (error) {
      return null;
    }
  }

  /**
   * Persiste l'état complet. Silencieux en cas d'échec (mode privé, quota).
   * @param {AppState} state
   */
  function saveState(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      /* mode privé ou quota : la soirée continue, seul le redémarrage perd l'état */
    }
  }

  /** @param {number} value @param {number} min @param {number} max */
  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  /** @param {number} a @param {number} b @param {number} t */
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  GVJ.PALETTE = PALETTE;
  GVJ.STORAGE_KEY = STORAGE_KEY;
  GVJ.TEXT_PRESETS = TEXT_PRESETS;
  GVJ.POSITIONS = POSITIONS;
  GVJ.defaultState = defaultState;
  GVJ.applyPatch = applyPatch;
  GVJ.sanitize = sanitize;
  GVJ.loadPersisted = loadPersisted;
  GVJ.saveState = saveState;
  GVJ.clamp = clamp;
  GVJ.lerp = lerp;

  /** Ratio de pixels utilisé par la live (plafonné à 1,5), lu par les scènes. */
  GVJ.dpr = 1;
})(window.GVJ = window.GVJ || {});
