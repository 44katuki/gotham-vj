/**
 * GOTHAM VJ — interface commune des entrées audio.
 *
 * V1 : seul `FileAudioModule` (MP3) est livré (`file-module.js`).
 * V2 prévue : micro / entrée ligne via `getUserMedia`, à écrire dans un
 * `mic-module.js` qui étend la même classe, sans toucher au reste du code.
 *
 * @example
 * const audio = GVJ.Audio.create('file');
 * await audio.load(file);           // V1 seulement
 * const frame = audio.getFrame();   // { level, bass, mid, high, beat, beatE, t }
 */
(function (GVJ) {
  'use strict';

  /**
   * Une frame audio, publiée à ~60 Hz par le contrôleur.
   * @typedef {Object} AudioFrame
   * @property {number} level  énergie RMS globale, 0-1
   * @property {number} bass   graves 20-250 Hz, 0-1
   * @property {number} mid    médiums 250-2000 Hz, 0-1
   * @property {number} high   aigus 2000-16000 Hz, 0-1
   * @property {boolean} beat  un beat est tombé sur cette frame
   * @property {number} beatE  intensité du beat, 0-1
   * @property {number} t      horodatage `performance.now()` (latence)
   */

  /**
   * Contrat à respecter par toute entrée audio.
   * @typedef {Object} AudioModule
   * @property {() => Promise<void>} start
   * @property {() => AudioFrame|null} getFrame
   * @property {() => void} stop
   * @property {string} sourceLabel
   */

  class AudioModule {
    constructor() {
      /** Libellé affiché dans le contrôleur. @type {string} */
      this.sourceLabel = 'aucune source';
    }

    /** Prépare la source (contexte audio, permissions). @returns {Promise<void>} */
    start() {
      return Promise.reject(new Error('AudioModule.start() non implémenté'));
    }

    /** @returns {AudioFrame|null} frame courante, ou null si rien ne joue */
    getFrame() {
      return null;
    }

    stop() {
      /* à surcharger */
    }
  }

  /**
   * Fabrique d'entrées audio. Seul `'file'` existe en V1.
   * @param {'file'} kind
   * @returns {AudioModule}
   */
  function create(kind) {
    if (kind === 'file' && GVJ.Audio.FileModule) {
      return new GVJ.Audio.FileModule();
    }
    throw new Error('Entrée audio indisponible en V1 : ' + kind);
  }

  GVJ.Audio = GVJ.Audio || {};
  GVJ.Audio.AudioModule = AudioModule;
  GVJ.Audio.create = create;
})(window.GVJ = window.GVJ || {});
