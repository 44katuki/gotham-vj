/**
 * GOTHAM VJ — PC AUDIO system loopback module (100% offline, Chromium/Edge hardened).
 *
 * Key Chromium/Edge safeguards:
 *  - Creates & resumes AudioContext inside the user gesture before awaiting getDisplayMedia.
 *  - NEVER stops the video track while capturing audio (stopping the video track kills system
 *    audio immediately in Chromium); all tracks are stopped together only inside `stop()`.
 *  - Connects ONLY the audio track to `AnalyserNode(fftSize = 1024)` (never `destination`).
 *  - On `file://` restriction, guides the operator clearly to `START-GOTHAM.BAT`.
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

  function isFileProtocol() {
    return typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
  }

  class SystemModule extends GVJ.Audio.AudioModule {
    /** @param {{bpmEngine?: any, onEnded?: () => void}} [options] */
    constructor(options) {
      super();
      this.bpmEngine = (options && options.bpmEngine) || new GVJ.Audio.BpmEngine();
      this.onEnded = (options && options.onEnded) || null;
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

    get playing() {
      return this.active && Boolean(this.stream);
    }

    _requestDisplayStream() {
      const preferred = {
        video: { displaySurface: 'monitor' },
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        systemAudio: 'include',
        selfBrowserSurface: 'exclude',
      };
      return navigator.mediaDevices.getDisplayMedia(preferred).catch((err) => {
        if (err && (err.name === 'TypeError' || err.name === 'OverconstrainedError')) {
          return navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        }
        throw err;
      });
    }

    start() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        this.errorLabel = isFileProtocol() ? 'USE START-GOTHAM.BAT FOR PC AUDIO' : 'PC AUDIO UNAVAILABLE';
        this.sourceLabel = this.errorLabel;
        return Promise.reject(new Error(this.errorLabel));
      }

      this.stop();
      this.errorLabel = '';

      // Create & resume AudioContext synchronously inside user gesture
      try {
        if (!this.context) this.context = createAudioContext48k();
        if (this.context && this.context.state === 'suspended') {
          this.context.resume().catch(() => {});
        }
      } catch (err) {}

      return this._requestDisplayStream()
        .then((stream) => {
          const audioTracks = stream.getAudioTracks();
          const liveAudioTracks = audioTracks.filter((t) => !t.readyState || t.readyState === 'live');
          if (!liveAudioTracks.length) {
            for (const track of stream.getTracks()) track.stop();
            this.errorLabel = isFileProtocol()
              ? 'USE START-GOTHAM.BAT FOR PC AUDIO'
              : 'CHECK "SHARE SYSTEM AUDIO"';
            this.sourceLabel = this.errorLabel;
            throw new Error(this.errorLabel);
          }

          // Keep the full stream (including video track!) alive until stop()
          this.stream = stream;
          if (!this.context) this.context = createAudioContext48k();
          if (this.context.state === 'suspended') {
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

          // Route ONLY audio tracks into AnalyserNode (never to context.destination)
          const audioOnly = new MediaStream(liveAudioTracks);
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

          const trackLabel =
            liveAudioTracks[0] && liveAudioTracks[0].label
              ? liveAudioTracks[0].label.toUpperCase()
              : 'PC AUDIO';
          const rateK = Math.round((this.context.sampleRate || TARGET_SAMPLE_RATE) / 1000);
          this.sourceLabel = trackLabel + ' · ' + rateK + ' KHZ';
          this.active = true;
          this.agc.reset();
          this.drumDetector.reset();
          this.kickDetector.reset();
          this.bpmEngine.reset();
        })
        .catch((error) => {
          this.active = false;
          if (!this.errorLabel) {
            if (isFileProtocol() && error && error.name !== 'NotAllowedError') {
              this.errorLabel = 'USE START-GOTHAM.BAT FOR PC AUDIO';
            } else {
              this.errorLabel =
                error && error.name === 'NotAllowedError'
                  ? 'PC AUDIO CANCELED'
                  : 'CHECK "SHARE SYSTEM AUDIO"';
            }
            this.sourceLabel = this.errorLabel;
          }
          throw error;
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
        this.sourceLabel = 'STOPPED';
      }
    }
  }

  GVJ.Audio.SystemModule = SystemModule;
})(window.GVJ = window.GVJ || {});
