/**
 * GOTHAM VJ — module audio V1 : fichier local (MP3, WAV, M4A, OGG).
 *
 * `<audio>` → `createMediaElementSource` → `AnalyserNode(fftSize 2048,
 * smoothing 0,8)` → destination. Tout vit dans le contrôleur ; la live ne
 * reçoit que des frames déjà calculées.
 *
 * Le contexte audio est créé au premier geste de l'utilisateur (politique
 * d'autoplay des navigateurs).
 */
(function (GVJ) {
  'use strict';

  const FFT_SIZE = 2048;
  const SMOOTHING = 0.8;
  const MIN_DB = -90;
  const MAX_DB = -10;

  class FileModule extends GVJ.Audio.AudioModule {
    /** @param {HTMLElement} [host] conteneur du `<audio>` (caché) */
    constructor(host) {
      super();
      this.host = host || document.body;
      /** @type {HTMLAudioElement|null} */
      this.audio = null;
      /** @type {AudioContext|null} */
      this.context = null;
      /** @type {AnalyserNode|null} */
      this.analyser = null;
      this.sourceNode = null;
      this.objectUrl = '';
      this.freqData = null;
      this.timeData = null;
      this.levels = { bass: 0, mid: 0, high: 0, level: 0 };
      this.smoothBass = new GVJ.Audio.Smoother();
      this.smoothMid = new GVJ.Audio.Smoother();
      this.smoothHigh = new GVJ.Audio.Smoother();
      this.smoothLevel = new GVJ.Audio.Smoother();
      this.beatDetector = new GVJ.Audio.BeatDetector();
      this.frame = { level: 0, bass: 0, mid: 0, high: 0, beat: false, beatE: 0, t: 0 };
      this.sourceLabel = 'aucun fichier';
      this.lastComputedAt = 0;
      this.beatCount = 0;
    }

    /** @returns {boolean} */
    get playing() {
      return Boolean(this.audio) && !this.audio.paused && !this.audio.ended;
    }

    /** Prépare le contexte et la chaîne audio (idempotent). */
    start() {
      if (this.audio) return Promise.resolve();
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      this.context = new AudioCtor();
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = FFT_SIZE;
      this.analyser.smoothingTimeConstant = SMOOTHING;
      this.analyser.minDecibels = MIN_DB;
      this.analyser.maxDecibels = MAX_DB;

      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Uint8Array(this.analyser.fftSize);

      this.audio = document.createElement('audio');
      this.audio.loop = true;
      this.audio.preload = 'auto';
      this.audio.style.display = 'none';
      this.host.appendChild(this.audio);

      this.sourceNode = this.context.createMediaElementSource(this.audio);
      this.sourceNode.connect(this.analyser);
      this.analyser.connect(this.context.destination);

      this.audio.addEventListener('ended', () => {
        if (typeof this.onEnded === 'function') this.onEnded();
      });
      return Promise.resolve();
    }

    /**
     * Charge un fichier local et lance la lecture.
     * @param {File} file
     * @returns {Promise<void>}
     */
    load(file) {
      return this.start().then(() => {
        if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = URL.createObjectURL(file);
        this.audio.src = this.objectUrl;
        this.sourceLabel = file.name;
        this.beatDetector.reset();
        if (this.context.state === 'suspended') this.context.resume();
        return this.audio.play().catch(() => {
          /* refus d'autoplay : le bouton lecture relancera */
        });
      });
    }

    play() {
      if (!this.audio || !this.audio.src) return Promise.resolve();
      if (this.context && this.context.state === 'suspended') this.context.resume();
      return this.audio.play().catch(() => {});
    }

    pause() {
      if (this.audio) this.audio.pause();
    }

    toggle() {
      if (this.playing) {
        this.pause();
        return Promise.resolve();
      }
      return this.play();
    }

    /** @param {boolean} value */
    setLoop(value) {
      if (this.audio) this.audio.loop = Boolean(value);
    }

    /**
     * Frame audio courante, lissée (50 ms / 400 ms) et horodatée.
     * @returns {import('./audio-module.js').AudioFrame}
     */
    getFrame() {
      const frame = this.frame;
      const now = performance.now();
      frame.t = now;
      if (!this.analyser || !this.playing) {
        frame.beat = false;
        frame.beatE = 0;
        return frame;
      }
      // Une seule analyse par frame : un appelant supplémentaire (UI, test)
      // relit la valeur courante au lieu de fausser le lissage.
      if (this.lastComputedAt && now - this.lastComputedAt < 12) return frame;
      const dt = this.lastComputedAt ? Math.min(0.1, (now - this.lastComputedAt) / 1000) : 1 / 60;
      this.lastComputedAt = now;
      GVJ.Audio.read(this.analyser, this.freqData, this.timeData, this.levels);
      frame.bass = this.smoothBass.push(this.levels.bass, dt);
      frame.mid = this.smoothMid.push(this.levels.mid, dt);
      frame.high = this.smoothHigh.push(this.levels.high, dt);
      frame.level = this.smoothLevel.push(this.levels.level, dt);
      const beat = this.beatDetector.push(this.levels.bass, frame.t);
      frame.beat = beat.beat;
      frame.beatE = beat.beatE;
      if (beat.beat) this.beatCount += 1;
      return frame;
    }

    stop() {
      if (this.audio) this.audio.pause();
      if (this.objectUrl) {
        URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = '';
      }
      if (this.context && this.context.state === 'running') this.context.suspend();
    }
  }

  GVJ.Audio.FileModule = FileModule;
})(window.GVJ = window.GVJ || {});
