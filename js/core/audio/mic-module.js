/**
 * GOTHAM VJ — module audio Micro / Entrée Ligne (`getUserMedia`).
 *
 * Chaîne : `MediaStreamAudioSourceNode` → `AnalyserNode(fftSize 2048)`.
 * NE JAMAIS connecter à `context.destination` (protection absolue anti-larsen).
 * Libère systématiquement les tracks précédents (`track.stop()`) lors d'un
 * changement de périphérique ou d'un retour en mode fichier.
 */
(function (GVJ) {
  'use strict';

  const FFT_SIZE = 2048;
  const SMOOTHING = 0.72;
  const MIN_DB = -90;
  const MAX_DB = -10;

  class MicModule extends GVJ.Audio.AudioModule {
    /** @param {{bpmEngine?: any}} [options] */
    constructor(options) {
      super();
      this.bpmEngine = (options && options.bpmEngine) || new GVJ.Audio.BpmEngine();
      this.agc = new GVJ.Audio.DynamicAGC();
      this.drumDetector = new GVJ.Audio.DrumDetector();
      this.agcEnabled = true;

      /** @type {AudioContext|null} */
      this.context = null;
      /** @type {AnalyserNode|null} */
      this.analyser = null;
      /** @type {MediaStreamAudioSourceNode|null} */
      this.sourceNode = null;
      /** @type {MediaStream|null} */
      this.stream = null;
      this.deviceId = null;
      this.active = false;
      this.errorLabel = '';

      this.freqData = null;
      this.timeData = null;
      this.levels = { bass: 0, mid: 0, high: 0, level: 0, energy: 1 };
      this.smoothBass = new GVJ.Audio.Smoother(30, 260);
      this.smoothMid = new GVJ.Audio.Smoother(30, 260);
      this.smoothHigh = new GVJ.Audio.Smoother(30, 260);
      this.smoothLevel = new GVJ.Audio.Smoother(30, 260);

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
        bpm: 125,
        beatPhase: 0,
        bpmMode: 'auto',
        bpmConfidence: 0,
        t: 0,
      };
      this.sourceLabel = 'micro arrêté';
      this.lastComputedAt = 0;
    }

    /** @returns {boolean} */
    get playing() {
      return this.active && Boolean(this.stream);
    }

    /**
     * Démarre la capture micro / entrée ligne sur le périphérique choisi.
     * @param {string|null} [deviceId]
     * @returns {Promise<void>}
     */
    start(deviceId) {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.errorLabel = 'Entrée micro indisponible dans ce navigateur';
        this.sourceLabel = this.errorLabel;
        return Promise.reject(new Error(this.errorLabel));
      }

      this.stop();
      this.deviceId = deviceId || null;
      this.errorLabel = '';

      const audioConstraints = {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      };
      if (this.deviceId) {
        audioConstraints.deviceId = { exact: this.deviceId };
      }

      return navigator.mediaDevices
        .getUserMedia({ audio: audioConstraints, video: false })
        .then((stream) => {
          this.stream = stream;
          const AudioCtor = window.AudioContext || window.webkitAudioContext;
          if (!this.context) {
            this.context = new AudioCtor();
          } else if (this.context.state === 'suspended') {
            this.context.resume().catch(() => {});
          }

          this.analyser = this.context.createAnalyser();
          this.analyser.fftSize = FFT_SIZE;
          this.analyser.smoothingTimeConstant = SMOOTHING;
          this.analyser.minDecibels = MIN_DB;
          this.analyser.maxDecibels = MAX_DB;

          this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
          this.timeData = new Uint8Array(this.analyser.fftSize);

          // Anti-larsen : connecter UNIQUEMENT à l'analyseur, JAMAIS à context.destination.
          this.sourceNode = this.context.createMediaStreamSource(stream);
          this.sourceNode.connect(this.analyser);

          const track = stream.getAudioTracks()[0];
          this.sourceLabel = (track && track.label) || 'Micro / Ligne actif';
          this.active = true;
          this.agc.reset();
          this.drumDetector.reset();
          this.bpmEngine.reset();
        })
        .catch((error) => {
          this.active = false;
          this.errorLabel =
            error && error.name === 'NotAllowedError'
              ? 'Accès micro refusé'
              : 'Aucun micro détecté';
          this.sourceLabel = this.errorLabel;
          throw error;
        });
    }

    getFrame() {
      const frame = this.frame;
      const now = performance.now();
      frame.t = now;

      if (this.lastComputedAt && now - this.lastComputedAt < 10) return frame;
      const dt = this.lastComputedAt ? Math.min(0.1, (now - this.lastComputedAt) / 1000) : 1 / 60;
      this.lastComputedAt = now;

      if (!this.analyser || !this.active) {
        frame.bass = this.smoothBass.push(0, dt);
        frame.mid = this.smoothMid.push(0, dt);
        frame.high = this.smoothHigh.push(0, dt);
        frame.level = this.smoothLevel.push(0, dt);
        frame.energy = frame.energy + (0 - frame.energy) * Math.min(1, dt * 4);
        const bpmOut = this.bpmEngine.update(null, 0, 0, now, false);
        const drumOut = this.drumDetector.update(frame, dt, now, false);
        frame.drumScore = drumOut.drumScore;
        frame.vibe = drumOut.vibe;
        frame.beat = bpmOut.beat;
        frame.clockBeat = bpmOut.clockBeat;
        frame.beatE = bpmOut.beatE;
        frame.bpm = bpmOut.bpm;
        frame.beatPhase = bpmOut.beatPhase;
        frame.bpmMode = bpmOut.bpmMode;
        frame.bpmConfidence = bpmOut.confidence;
        return frame;
      }

      GVJ.Audio.read(this.analyser, this.freqData, this.timeData, this.levels);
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
      frame.bpm = bpmOut.bpm;
      frame.beatPhase = bpmOut.beatPhase;
      frame.bpmMode = bpmOut.bpmMode;
      frame.bpmConfidence = bpmOut.confidence;
      return frame;
    }

    stop() {
      this.active = false;
      if (this.sourceNode) {
        try {
          this.sourceNode.disconnect();
        } catch (error) {
          /* déjà déconnecté */
        }
        this.sourceNode = null;
      }
      if (this.stream) {
        for (const track of this.stream.getTracks()) {
          track.stop();
        }
        this.stream = null;
      }
      this.analyser = null;
      this.sourceLabel = 'micro arrêté';
    }
  }

  GVJ.Audio.MicModule = MicModule;
})(window.GVJ = window.GVJ || {});
