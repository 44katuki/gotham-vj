/**
 * GOTHAM VJ — module audio fichier local (MP3, WAV, M4A, OGG).
 *
 * `<audio>` → `createMediaElementSource` → `AnalyserNode(fftSize 2048)` → destination.
 * Intègre l'AGC à dynamique préservée et le moteur BPM indépendant du framerate.
 * Quand le fichier est en pause, les niveaux décroissent doucement vers 0.
 */
(function (GVJ) {
  'use strict';

  const FFT_SIZE = 1024;
  const SMOOTHING = 0.68;
  const MIN_DB = -90;
  const MAX_DB = -10;

  class FileModule extends GVJ.Audio.AudioModule {
    /**
     * @param {{host?: HTMLElement, bpmEngine?: any}|HTMLElement} [options]
     */
    constructor(options) {
      super();
      const isEl = options && options.nodeType === 1;
      this.host = (isEl ? options : options && options.host) || document.body;
      this.bpmEngine = (!isEl && options && options.bpmEngine) || new GVJ.Audio.BpmEngine();
      this.agc = new GVJ.Audio.DynamicAGC();
      this.drumDetector = new GVJ.Audio.DrumDetector();
      this.kickDetector = new GVJ.Audio.KickDetector();
      this.agcEnabled = false;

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
      this.floatTimeData = null;
      this.levels = { bass: 0, mid: 0, high: 0, level: 0, energy: 1 };
      this.smoothBass = new GVJ.Audio.Smoother(35, 280);
      this.smoothMid = new GVJ.Audio.Smoother(35, 280);
      this.smoothHigh = new GVJ.Audio.Smoother(35, 280);
      this.smoothLevel = new GVJ.Audio.Smoother(35, 280);

      this.frame = {
        level: 0,
        bass: 0,
        mid: 0,
        high: 0,
        energy: 1,
        drumScore: 0,
        vibe: 'chill',
        beat: false,
        clockBeat: false,
        beatE: 0,
        kick: false,
        kickStrength: 0,
        lastKickAt: -1e9,
        bpm: 125,
        beatPhase: 0,
        bpmMode: 'auto',
        bpmConfidence: 0,
        t: 0,
      };
      this.sourceLabel = 'NO FILE';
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
      this.floatTimeData = new Float32Array(this.analyser.fftSize);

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
     */
    load(file) {
      return this.start().then(() => {
        if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
        this.objectUrl = URL.createObjectURL(file);
        this.audio.src = this.objectUrl;
        this.sourceLabel = file.name;
        this.agc.reset();
        this.drumDetector.reset();
        this.kickDetector.reset();
        this.bpmEngine.reset();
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
     * Frame audio courante : décroît doucement vers 0 quand le fichier est en pause.
     */
    getFrame() {
      const frame = this.frame;
      const now = performance.now();
      frame.t = now;

      if (this.lastComputedAt && now - this.lastComputedAt < 10) {
        frame.beat = false;
        frame.clockBeat = false;
        frame.kick = false;
        frame.kickStrength = 0;
        return frame;
      }
      const dt = this.lastComputedAt ? Math.min(0.1, (now - this.lastComputedAt) / 1000) : 1 / 60;
      this.lastComputedAt = now;

      if (!this.analyser || !this.playing) {
        // Décroissance douce vers 0 quand en pause.
        frame.bass = this.smoothBass.push(0, dt);
        frame.mid = this.smoothMid.push(0, dt);
        frame.high = this.smoothHigh.push(0, dt);
        frame.level = this.smoothLevel.push(0, dt);
        frame.energy = frame.energy + (0 - frame.energy) * Math.min(1, dt * 4);
        const bpmOut = this.bpmEngine.update(null, 0, 0, now, false);
        const kickOut = this.kickDetector.update(null, 0, 0, now, false);
        const drumOut = this.drumDetector.update(frame, dt, now, false);
        frame.drumScore = drumOut.drumScore;
        frame.vibe = drumOut.vibe;
        frame.beat = bpmOut.beat;
        frame.clockBeat = bpmOut.clockBeat;
        frame.beatE = bpmOut.beatE;
        frame.kick = kickOut.kick;
        frame.kickStrength = kickOut.kickStrength;
        frame.lastKickAt = kickOut.lastKickAt;
        frame.bpm = bpmOut.bpm;
        frame.beatPhase = bpmOut.beatPhase;
        frame.bpmMode = bpmOut.bpmMode;
        frame.bpmConfidence = bpmOut.confidence;
        return frame;
      }

      GVJ.Audio.read(this.analyser, this.freqData, this.timeData, this.levels, this.floatTimeData);
      this.agc.process(this.levels, dt, this.agcEnabled);

      frame.bass = this.smoothBass.push(this.levels.bass, dt);
      frame.mid = this.smoothMid.push(this.levels.mid, dt);
      frame.high = this.smoothHigh.push(this.levels.high, dt);
      frame.level = this.smoothLevel.push(this.levels.level, dt);
      frame.energy = this.levels.energy;

      const bpmOut = this.bpmEngine.update(
        this.freqData,
        this.analyser.context.sampleRate,
        this.analyser.fftSize,
        now,
        true,
      );
      const kickOut = this.kickDetector.update(
        this.freqData,
        this.analyser.context.sampleRate,
        this.analyser.fftSize,
        now,
        true,
        this.agcEnabled ? this.agc.gain : 1,
      );
      const drumOut = this.drumDetector.update(
        {
          bass: frame.bass,
          energy: frame.energy,
          kickFlux: bpmOut.kickFlux,
          snareFlux: bpmOut.snareFlux,
          beat: bpmOut.beat,
          beatE: bpmOut.beatE,
        },
        dt,
        now,
        true,
      );
      frame.drumScore = drumOut.drumScore;
      frame.vibe = drumOut.vibe;
      frame.beat = bpmOut.beat;
      frame.clockBeat = bpmOut.clockBeat;
      frame.beatE = bpmOut.beatE;
      frame.kick = kickOut.kick;
      frame.kickStrength = kickOut.kickStrength;
      frame.lastKickAt = kickOut.lastKickAt;
      frame.bpm = bpmOut.bpm;
      frame.beatPhase = bpmOut.beatPhase;
      frame.bpmMode = bpmOut.bpmMode;
      frame.bpmConfidence = bpmOut.confidence;
      if (bpmOut.beat) this.beatCount += 1;
      return frame;
    }

    stop() {
      if (this.audio) this.audio.pause();
      if (this.context && this.context.state === 'running') this.context.suspend().catch(() => {});
    }
  }

  GVJ.Audio.FileModule = FileModule;
})(window.GVJ = window.GVJ || {});
