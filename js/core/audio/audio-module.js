/**
 * GOTHAM VJ — interface commune des entrées audio (v0.4.0 : fichier + micro/ligne).
 *
 * Toutes les entrées audio (`FileModule`, `MicModule`) étendent `AudioModule`
 * et publient le même format `AudioFrame` :
 * `{ level, bass, mid, high, energy, beat, clockBeat, beatE, bpm, beatPhase, bpmMode, bpmConfidence, t }`.
 */
(function (GVJ) {
  'use strict';

  /**
   * @typedef {Object} AudioFrame
   * @property {number} level          énergie RMS globale, 0-1
   * @property {number} bass           graves 20-250 Hz, 0-1
   * @property {number} mid            médiums 250-2000 Hz, 0-1
   * @property {number} high           aigus 2000-16000 Hz, 0-1
   * @property {number} energy         ratio énergie instantanée / moyenne longue (~1.0 nominal, >1.5 drop)
   * @property {boolean} beat          onset / beat détecté sur cette frame
   * @property {boolean} clockBeat     tick propre de l'horloge PLL verrouillée
   * @property {number} beatE          intensité du beat, 0-1
   * @property {number} bpm            tempo estimé ou verrouillé Tap (BPM)
   * @property {number} beatPhase      phase continue 0 → 1 dans le temps
   * @property {'auto'|'tap'} bpmMode  mode de détection tempo
   * @property {number} bpmConfidence  score de confiance 0-1
   * @property {number} t              horodatage `performance.now()`
   */

  class AudioModule {
    constructor() {
      /** Libellé affiché dans le contrôleur. @type {string} */
      this.sourceLabel = 'aucune source';
      /** @type {boolean} */
      this.agcEnabled = false;
    }

    /** Prépare la source (contexte audio, permissions). @returns {Promise<void>} */
    start() {
      return Promise.reject(new Error('AudioModule.start() non implémenté'));
    }

    /** @returns {AudioFrame|null} frame courante */
    getFrame() {
      return null;
    }

    /** @param {boolean} enabled */
    setAgc(enabled) {
      this.agcEnabled = Boolean(enabled);
    }

    stop() {
      /* à surcharger */
    }
  }

  /**
   * Fabrique d'entrées audio : `'file'` ou `'mic'`.
   * @param {'file'|'mic'} kind
   * @param {any} [options]
   * @returns {AudioModule}
   */
  function create(kind, options) {
    if (kind === 'file' && GVJ.Audio.FileModule) {
      return new GVJ.Audio.FileModule(options);
    }
    if (kind === 'mic' && GVJ.Audio.MicModule) {
      return new GVJ.Audio.MicModule(options);
    }
    throw new Error('Entrée audio indisponible : ' + kind);
  }

  GVJ.Audio = GVJ.Audio || {};
  GVJ.Audio.AudioModule = AudioModule;
  GVJ.Audio.create = create;
})(window.GVJ = window.GVJ || {});
