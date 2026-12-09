/**
 * GOTHAM VJ — module audio système (`AUDIO PC`, V2.0).
 *
 * Capture l'audio actuellement joué sur le périphérique de sortie actif de Windows
 * (casque, enceintes, etc.) via `navigator.mediaDevices.getDisplayMedia`.
 *
 * - Branche UNIQUEMENT la piste audio sur `AnalyserNode(fftSize = 1024)`
 *   (JAMAIS sur `context.destination` : zéro écho / zéro larsen).
 * - Alimente le même pipeline exact : Graves < 250 Hz, Médiums 250 Hz–4 kHz,
 *   Aigus > 4 kHz, RMS global Float32 0..1, AGC, BPM et DrumDetector.
 * - Gère proprement l'arrêt (`track.onended`) et signale en MAJUSCULES si la
 *   case audio système n'a pas été cochée.
 */
(function (GVJ) {
  'use strict';

  const FFT_SIZE = 1024;
  const TARGET_SAMPLE_RATE = 48000;
  const SMOOTHING = 0.68;
  const MIN_DB = -90;
  const MAX_DB = -10;

  function createAudioContext48k() {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    try {
      return new AudioCtor({ sampleRate: TARGET_SAMPLE_RATE });
    } catch (err) {
      return new AudioCtor();
    }
  }

  class SystemModule extends GVJ.Audio.AudioModule {
    /** @param {{bpmEngine?: any, onEnded?: () => void}} [options] */
    constructor(options) {
      super();
      this.bpmEngine = (options && options.bpmEngine) || new GVJ.Audio.BpmEngine();
      this.onEnded = (options && options.onEnded) || null;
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
      this.active = false;
      this.errorLabel = '';

      this.freqData = null;
      this.timeData = null;
      this.floatTimeData = null;
      this.levels = { bass: 0, mid: 0, high: 0, level: 0, energy: 1 };
      this.smoothBass = new GVJ.Audio.Smoother(26, 240);
      this.smoothMid = new GVJ.Audio.Smoother(26, 240);
      this.smoothHigh = new GVJ.Audio.Smoother(26, 240);
      this.smoothLevel = new GVJ.Audio.Smoother(26, 240);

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
      this.sourceLabel = 'AUDIO PC ARRÊTÉ';
      this.lastComputedAt = 0;
    }

    /** @returns {boolean} */
    get playing() {
      return this.active && Boolean(this.stream);
    }

    start() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        this.errorLabel = 'CAPTURE AUDIO PC INDISPONIBLE';
        this.sourceLabel = this.errorLabel;
        return Promise.reject(new Error(this.errorLabel));
      }

      this.stop();
      this.errorLabel = '';

      return navigator.mediaDevices
        .getDisplayMedia({
          video: true,
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
          systemAudio: 'include',
        })
        .then((stream) => {
          const audioTracks = stream.getAudioTracks();
          if (!audioTracks.length) {
            for (const track of stream.getTracks()) track.stop();
            this.errorLabel = 'COCHER "PARTAGER L\'AUDIO DU SYSTÈME"';
            this.sourceLabel = this.errorLabel;
            throw new Error(this.errorLabel);
          }

          this.stream = stream;
          if (!this.context) {
            this.context = createAudioContext48k();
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
          this.floatTimeData = new Float32Array(this.analyser.fftSize);

          // Brancher UNIQUEMENT la piste audio sur l'analyseur, JAMAIS sur context.destination (zéro écho).
          const audioOnly = new MediaStream(audioTracks);
          this.sourceNode = this.context.createMediaStreamSource(audioOnly);
          this.sourceNode.connect(this.analyser);

          const handleEnd = () => {
            if (!this.active) return;
            this.stop();
            if (typeof this.onEnded === 'function') this.onEnded();
          };
          for (const t of stream.getTracks()) {
            t.onended = handleEnd;
          }

          const trackLabel = audioTracks[0] && audioTracks[0].label ? audioTracks[0].label.toUpperCase() : 'AUDIO PC ACTIF';
          const rateK = Math.round((this.context.sampleRate || TARGET_SAMPLE_RATE) / 1000);
          this.sourceLabel = trackLabel + ' · ' + rateK + ' KHZ';
          this.active = true;
          this.agc.reset();
          this.drumDetector.reset();
          this.bpmEngine.reset();
        })
        .catch((error) => {
          this.active = false;
          if (!this.errorLabel) {
            this.errorLabel =
              error && error.name === 'NotAllowedError'
                ? 'CAPTURE AUDIO PC ANNULÉE'
                : 'COCHER "PARTAGER L\'AUDIO DU SYSTÈME"';
            this.sourceLabel = this.errorLabel;
          }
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
        } catch (err) {}
        this.sourceNode = null;
      }
      if (this.stream) {
        for (const track of this.stream.getTracks()) {
          track.onended = null;
          track.stop();
        }
        this.stream = null;
      }
      this.analyser = null;
      if (!this.errorLabel) {
        this.sourceLabel = 'AUDIO PC ARRÊTÉ';
      }
    }
  }

  GVJ.Audio.SystemModule = SystemModule;
})(window.GVJ = window.GVJ || {});
