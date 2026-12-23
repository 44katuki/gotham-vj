/**
 * GOTHAM VJ — module audio CARTE SON USB / TABLE DE MIXAGE (V2.0).
 *
 * Spécifications strictes :
 *  - AudioContext PCM 48 kHz (`sampleRate: 48000`).
 *  - Capture stéréo brute (`channelCount: { ideal: 2 }`, `sampleRate: { ideal: 48000 }`,
 *    `echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`).
 *  - NE JAMAIS connecter à `context.destination` (zéro larsen).
 *  - `AnalyserNode(fftSize = 1024)` (~21 ms de latence à 48 kHz) →
 *    GRAVES (< 250 Hz), MÉDIUMS (250 Hz–4 kHz), AIGUS (> 4 kHz) + RMS global Float32.
 *  - Résolution périphérique par `deviceLabel` (privilégie les entrées USB / Line In).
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

  function isExternalAudioLabel(label) {
    if (!label) return false;
    return /\b(usb|line|interface|mixer|djm|focusrite|scarlett|behringer|steinberg|motu|audient|roland|pioneer|traktor|native|soundcard|audio\s*box|asio|virtual|cable|stereo\s*mix)\b/i.test(
      label,
    );
  }

  function isBuiltinMicLabel(label) {
    if (!label) return false;
    if (isExternalAudioLabel(label)) return false;
    return /\b(microphone|mic|internal|integrated|array|realtek|built-?in|intel|amd|high\s*definition)\b/i.test(
      label,
    );
  }

  class MicModule extends GVJ.Audio.AudioModule {
    /** @param {{bpmEngine?: any, preferBuiltinMic?: boolean}} [options] */
    constructor(options) {
      super();
      this.bpmEngine = (options && options.bpmEngine) || new GVJ.Audio.BpmEngine();
      this.preferBuiltinMic = Boolean(options && options.preferBuiltinMic);
      this.agc = new GVJ.Audio.DynamicAGC();
      this.drumDetector = new GVJ.Audio.DrumDetector();
      this.kickDetector = new GVJ.Audio.KickDetector();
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
      this.deviceLabel = '';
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
        kick: false,
        kickStrength: 0,
        lastKickAt: -1e9,
        bpm: 125,
        beatPhase: 0,
        bpmMode: 'auto',
        bpmConfidence: 0,
        t: 0,
      };
      this.sourceLabel = 'STOPPED';
      this.lastComputedAt = 0;
    }

    /** @returns {boolean} */
    get playing() {
      return this.active && Boolean(this.stream);
    }

    /**
     * Démarre la capture PCM stéréo 48 kHz sur la carte son USB / table de mixage.
     * @param {string|null} [deviceId]
     * @param {string} [deviceLabel]
     * @returns {Promise<void>}
     */
    start(deviceId, deviceLabel) {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.errorLabel = 'AUDIO API UNAVAILABLE';
        this.sourceLabel = this.errorLabel;
        return Promise.reject(new Error(this.errorLabel));
      }

      this.stop();
      this.deviceId = deviceId || null;
      this.deviceLabel = deviceLabel || '';
      this.errorLabel = '';

      const resolveId =
        typeof navigator.mediaDevices.enumerateDevices === 'function'
          ? navigator.mediaDevices
              .enumerateDevices()
              .then((list) => {
                const inputs = list.filter((d) => d.kind === 'audioinput');
                if (this.deviceLabel) {
                  const byLabel = inputs.find((d) => d.label && d.label === this.deviceLabel);
                  if (byLabel && byLabel.deviceId) return byLabel.deviceId;
                }
                if (this.deviceId) {
                  const byId = inputs.find((d) => d.deviceId === this.deviceId);
                  if (byId && byId.deviceId) return byId.deviceId;
                }
                if (this.preferBuiltinMic) {
                  const builtin = inputs.find((d) => isBuiltinMicLabel(d.label));
                  if (builtin && builtin.deviceId) return builtin.deviceId;
                  const def = inputs.find((d) => d.deviceId === 'default' && !isExternalAudioLabel(d.label));
                  if (def && def.deviceId) return def.deviceId;
                  const nonExt = inputs.find((d) => !isExternalAudioLabel(d.label));
                  if (nonExt && nonExt.deviceId) return nonExt.deviceId;
                  return this.deviceId || null;
                }
                const usb = inputs.find((d) => isExternalAudioLabel(d.label));
                if (usb && usb.deviceId) return usb.deviceId;
                return this.deviceId || null;
              })
              .catch(() => this.deviceId || null)
          : Promise.resolve(this.deviceId || null);

      return resolveId.then((selectedId) => {
        const audioConstraints = {
          channelCount: { ideal: 2 },
          sampleRate: { ideal: TARGET_SAMPLE_RATE },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        };
        if (selectedId) {
          audioConstraints.deviceId = { ideal: selectedId };
        }

        return navigator.mediaDevices
          .getUserMedia({ audio: audioConstraints, video: false })
          .then((stream) => {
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

            // Anti-larsen absolu : connecter UNIQUEMENT à l'analyseur, JAMAIS à context.destination.
            this.sourceNode = this.context.createMediaStreamSource(stream);
            this.sourceNode.connect(this.analyser);

            const track = stream.getAudioTracks()[0];
            this.deviceLabel = (track && track.label) || this.deviceLabel;
            const rateK = Math.round((this.context.sampleRate || TARGET_SAMPLE_RATE) / 1000);
            const fallbackName = this.preferBuiltinMic ? 'PC MIC' : 'SOUND CARD';
            this.sourceLabel = ((track && track.label) || fallbackName).toUpperCase() + ' · ' + rateK + ' KHZ';
            this.active = true;
            this.agc.reset();
            this.drumDetector.reset();
            this.kickDetector.reset();
            this.bpmEngine.reset();
          })
          .catch((error) => {
            this.active = false;
            this.errorLabel =
              error && error.name === 'NotAllowedError'
                ? 'AUDIO DENIED'
                : 'NO AUDIO INPUT';
            this.sourceLabel = this.errorLabel;
            throw error;
          });
      });
    }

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

      if (!this.analyser || !this.active) {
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
      this.sourceLabel = 'STOPPED';
    }
  }

  GVJ.Audio.isExternalAudioLabel = isExternalAudioLabel;
  GVJ.Audio.isBuiltinMicLabel = isBuiltinMicLabel;
  GVJ.Audio.MicModule = MicModule;
})(window.GVJ = window.GVJ || {});
