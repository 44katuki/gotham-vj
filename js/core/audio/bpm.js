/**
 * GOTHAM VJ — Pro BPM & Beat Tracking Engine (100% vanilla JS, real-time, zero deps).
 *
 * Pipeline:
 *   1. Multi-band Half-Wave Rectified Spectral Flux:
 *        - Sub / Kick band:        40–160 Hz (weight 0.68)
 *        - Percussion / Snare:    160–400 Hz (weight 0.32)
 *      with adaptive sliding-window threshold (1.2s) for volume-invariant onset detection.
 *   2. Autocorrelation + Harmonic Comb-Filter Bank (90–180 BPM) on a 50 Hz onset curve
 *      (8s ring buffer), with club tempo prior (anti ÷2/×2 octave lock) + 7-sample median smoothing.
 *   3. Phase-Locked Loop (PLL) + Flywheel inertia:
 *        - `clockBeat`: single authoritative phase-locked beat pulse (zero double-triggers).
 *        - Smooth phase lock onto kicks; maintains tempo cleanly through drumless breakdowns.
 */
(function (GVJ) {
  'use strict';

  const MIN_BPM = 90;
  const MAX_BPM = 180;
  const BPM_BINS = MAX_BPM - MIN_BPM + 1;

  const KICK_RANGE = [40, 160];
  const PERC_RANGE = [160, 400];

  // Uniform 50 Hz onset strength envelope (20 ms per sample, 400 samples = 8 s)
  const ENV_STEP_MS = 20;
  const ENV_LEN = 400;
  const FLUX_WINDOW_MS = 1200;
  const ESTIMATION_INTERVAL_MS = 320;
  const MEDIAN_LEN = 7;
  const TAP_RESET_MS = 3000;
  const MAX_TAPS = 8;

  class BpmEngine {
    constructor() {
      /** @type {Float32Array|null} */
      this.prevFreq = null;

      // Sliding adaptive threshold buffer for real-time onset detection
      this.fluxTimes = new Float64Array(160);
      this.fluxValues = new Float32Array(160);
      this.fluxHead = 0;
      this.fluxCount = 0;

      // Uniform 50 Hz onset strength ring buffer for autocorrelation / comb bank
      this.env = new Float32Array(ENV_LEN);
      this.envHead = 0;
      this.envCount = 0;
      this.envAccum = 0;
      this.envPeak = 0;

      // Comb-filter score array & median history
      this.scores = new Float32Array(BPM_BINS);
      this.bpmHistory = [];

      this.lastOnsetAt = -1e9;
      this.lastEstimateAt = -1e9;
      this.lastKickAt = -1e9;

      this.bpm = 125;
      this.autoBpm = 125;
      this.manualBpm = 125;
      /** @type {'auto'|'tap'} */
      this.mode = 'auto';
      this.confidence = 0;
      this.beatPhase = 0;
      this.lastTickAt = 0;
      this.pendingTapBeat = false;
      this.taps = [];

      this.out = {
        beat: false,
        clockBeat: false,
        beatE: 0,
        kickFlux: 0,
        snareFlux: 0,
        bpm: this.bpm,
        beatPhase: 0,
        bpmMode: this.mode,
        confidence: 0,
      };
    }

    reset() {
      if (this.prevFreq) this.prevFreq.fill(0);
      this.fluxHead = 0;
      this.fluxCount = 0;
      this.env.fill(0);
      this.envHead = 0;
      this.envCount = 0;
      this.envAccum = 0;
      this.envPeak = 0;
      this.bpmHistory.length = 0;
      this.lastOnsetAt = -1e9;
      this.lastEstimateAt = -1e9;
      this.lastKickAt = -1e9;
      this.confidence = 0;
    }

    setAutoMode() {
      this.mode = 'auto';
      this.bpm = this.autoBpm || this.bpm;
      this.out.bpmMode = 'auto';
      this.out.bpm = Math.round(this.bpm);
    }

    scaleBpm(factor) {
      const base = this.mode === 'tap' ? this.manualBpm : this.bpm;
      const next = Math.min(220, Math.max(60, Math.round(base * factor * 10) / 10));
      this.manualBpm = next;
      this.autoBpm = next;
      this.bpm = next;
      this.bpmHistory.length = 0;
      this.bpmHistory.push(next);
      if (next < MIN_BPM || next > MAX_BPM) {
        this.mode = 'tap';
      }
      this.out.bpm = Math.round(this.bpm);
      this.out.bpmMode = this.mode;
      return Math.round(this.bpm);
    }

    configure(mode, manualBpm) {
      if (typeof manualBpm === 'number' && isFinite(manualBpm)) {
        this.manualBpm = Math.min(220, Math.max(60, Math.round(manualBpm)));
      }
      this.mode = mode === 'tap' ? 'tap' : 'auto';
      if (this.mode === 'tap') {
        this.bpm = this.manualBpm;
      }
      this.out.bpmMode = this.mode;
      this.out.bpm = Math.round(this.bpm);
    }

    tap(nowMs) {
      const t = typeof nowMs === 'number' ? nowMs : performance.now();
      if (this.taps.length && t - this.taps[this.taps.length - 1] > TAP_RESET_MS) {
        this.taps.length = 0;
      }
      this.taps.push(t);
      if (this.taps.length > MAX_TAPS) this.taps.shift();

      this.mode = 'tap';
      this.beatPhase = 0;
      this.lastTickAt = t;
      this.pendingTapBeat = true;

      if (this.taps.length >= 2) {
        const intervals = [];
        for (let i = 1; i < this.taps.length; i += 1) {
          const dt = this.taps[i] - this.taps[i - 1];
          if (dt >= 240 && dt <= 1500) intervals.push(dt);
        }
        if (intervals.length > 0) {
          intervals.sort((a, b) => a - b);
          const med = intervals[Math.floor(intervals.length / 2)];
          const bpm = Math.min(220, Math.max(60, 60000 / med));
          this.manualBpm = Math.round(bpm * 10) / 10;
          this.bpm = this.manualBpm;
          this.confidence = Math.min(1, intervals.length / 4);
        }
      }
      this.out.bpmMode = 'tap';
      this.out.bpm = Math.round(this.bpm);
      return Math.round(this.bpm);
    }

    _bandFlux(freqData, sampleRate, fftSize, range) {
      const binHz = sampleRate / fftSize;
      const start = Math.max(1, Math.floor(range[0] / binHz));
      const end = Math.min(freqData.length - 1, Math.ceil(range[1] / binHz));
      if (end < start) return 0;
      let sum = 0;
      let count = 0;
      const prev = this.prevFreq;
      for (let i = start; i <= end; i += 1) {
        const curr = freqData[i] / 255;
        const diff = curr - prev[i];
        if (diff > 0) sum += diff;
        count += 1;
      }
      return count ? sum / count : 0;
    }

    _pushEnvSample(val) {
      this.env[this.envHead] = val;
      this.envHead = (this.envHead + 1) % ENV_LEN;
      if (this.envCount < ENV_LEN) this.envCount += 1;
    }

    /** Normalized lag autocorrelation on the 50 Hz onset envelope (newest-first). */
    _autocorr(lagFloat, len) {
      const lag0 = Math.floor(lagFloat);
      const frac = lagFloat - lag0;
      const lag1 = lag0 + 1;
      if (lag1 >= len - 4) return 0;

      let acc0 = 0;
      let acc1 = 0;
      const count = len - lag1;
      const head = this.envHead;
      const buf = this.env;

      for (let k = 0; k < count; k += 1) {
        // Recency weighting favors recent 4 seconds cleanly
        const w = 1 - (k / count) * 0.45;
        const idxA = (head - 1 - k + ENV_LEN * 2) % ENV_LEN;
        const idxB0 = (head - 1 - k - lag0 + ENV_LEN * 2) % ENV_LEN;
        const idxB1 = (head - 1 - k - lag1 + ENV_LEN * 2) % ENV_LEN;
        const a = buf[idxA];
        if (a <= 0.0001) continue;
        acc0 += w * a * buf[idxB0];
        acc1 += w * a * buf[idxB1];
      }
      return (acc0 * (1 - frac) + acc1 * frac) / Math.max(1, count);
    }

    /** Comb-filter bank + autocorrelation tempo estimation (90–180 BPM) + median smoothing. */
    _estimateBpm() {
      const len = this.envCount;
      if (len < 110) {
        this.confidence = Math.max(0, this.confidence * 0.94);
        return;
      }

      // Compute envelope energy to detect silence / drumless breakdowns (flywheel hold)
      let energy = 0;
      for (let k = 0; k < len; k += 1) {
        const idx = (this.envHead - 1 - k + ENV_LEN * 2) % ENV_LEN;
        const v = this.env[idx];
        energy += v * v;
      }
      const meanSq = energy / len;
      if (meanSq < 1e-4) {
        // Breakdown / no rhythmic transients: flywheel holds locked tempo
        this.confidence = Math.max(0, this.confidence * 0.96);
        return;
      }

      const scores = this.scores;
      let bestBin = 0;
      let bestVal = 0;
      let sumScores = 0;

      for (let b = 0; b < BPM_BINS; b += 1) {
        const bpm = MIN_BPM + b;
        const lag = (60 / bpm) * (1000 / ENV_STEP_MS); // samples per beat at 50 Hz
        // Harmonic comb score: fundamental + 2-beat + 3-beat + 4-beat reinforcement
        let r =
          this._autocorr(lag, len) * 1.0 +
          this._autocorr(lag * 2, len) * 0.6 +
          this._autocorr(lag * 3, len) * 0.28 +
          this._autocorr(lag * 4, len) * 0.2;

        // Gentle club tempo prior centered around 128 BPM (prevents ÷2 / ×2 octave jumps)
        const dClub = (bpm - 128) / 28;
        const prior = 0.84 + 0.16 * Math.exp(-0.5 * dClub * dClub);

        // Continuity bonus near already locked tempo
        const dPrev = bpm - this.autoBpm;
        const cont = this.confidence > 0.35 ? 1 + 0.14 * Math.exp(-(dPrev * dPrev) / 140) : 1;

        const sc = (r / meanSq) * prior * cont;
        scores[b] = sc;
        sumScores += sc;
        if (sc > bestVal) {
          bestVal = sc;
          bestBin = b;
        }
      }

      if (bestVal <= 0.01 || sumScores <= 0.001) return;

      // Parabolic interpolation around peak bin for fractional BPM precision
      let refined = MIN_BPM + bestBin;
      if (bestBin > 0 && bestBin < BPM_BINS - 1) {
        const y0 = scores[bestBin - 1];
        const y1 = scores[bestBin];
        const y2 = scores[bestBin + 1];
        const denom = 2 * (y0 - 2 * y1 + y2);
        if (Math.abs(denom) > 1e-6) {
          const delta = Math.max(-0.5, Math.min(0.5, (y0 - y2) / denom));
          refined += delta;
        }
      }

      const avg = sumScores / BPM_BINS;
      const prominence = bestVal / Math.max(1e-4, avg);
      const fillFactor = Math.min(1, len / 250);
      const rawConf = Math.min(1, Math.max(0, ((prominence - 1.25) / 2.2) * fillFactor));
      this.confidence = this.confidence * 0.72 + rawConf * 0.28;

      // Robust rolling median filter over last 7 estimates
      if (rawConf > 0.18) {
        this.bpmHistory.push(refined);
        if (this.bpmHistory.length > MEDIAN_LEN) this.bpmHistory.shift();
        const sorted = this.bpmHistory.slice().sort((a, b) => a - b);
        const medianBpm = sorted[Math.floor(sorted.length / 2)];
        const alpha = this.confidence > 0.55 ? 0.24 : 0.14;
        this.autoBpm = this.autoBpm + (medianBpm - this.autoBpm) * alpha;
        if (this.mode === 'auto') {
          this.bpm = this.autoBpm;
        }
      }
    }

    update(freqData, sampleRate, fftSize, nowMs, hasSignal) {
      const dtMs = this.lastTickAt > 0 ? Math.min(120, Math.max(0, nowMs - this.lastTickAt)) : 16.67;
      this.lastTickAt = nowMs;

      let onset = false;
      let beatE = 0;
      let kickFlux = 0;
      let percFlux = 0;

      if (hasSignal && freqData && sampleRate > 0 && fftSize > 0) {
        if (!this.prevFreq || this.prevFreq.length !== freqData.length) {
          this.prevFreq = new Float32Array(freqData.length);
        }

        kickFlux = this._bandFlux(freqData, sampleRate, fftSize, KICK_RANGE);
        percFlux = this._bandFlux(freqData, sampleRate, fftSize, PERC_RANGE);
        const flux = kickFlux * 0.68 + percFlux * 0.32;

        for (let i = 0; i < freqData.length; i += 1) {
          this.prevFreq[i] = freqData[i] / 255;
        }

        // Sliding adaptive threshold over FLUX_WINDOW_MS
        this.fluxTimes[this.fluxHead] = nowMs;
        this.fluxValues[this.fluxHead] = flux;
        this.fluxHead = (this.fluxHead + 1) % this.fluxValues.length;
        if (this.fluxCount < this.fluxValues.length) this.fluxCount += 1;

        let sum = 0;
        let sumSq = 0;
        let valid = 0;
        for (let i = 0; i < this.fluxCount; i += 1) {
          if (nowMs - this.fluxTimes[i] <= FLUX_WINDOW_MS) {
            const v = this.fluxValues[i];
            sum += v;
            sumSq += v * v;
            valid += 1;
          }
        }

        let normOnset = 0;
        if (valid >= 6) {
          const mean = sum / valid;
          const variance = Math.max(0, sumSq / valid - mean * mean);
          const std = Math.sqrt(variance);
          const threshold = Math.max(0.016, mean + 1.35 * std);
          const beatMs = 60000 / Math.max(60, this.bpm);
          const refractory = Math.min(270, Math.max(185, beatMs * 0.45));

          normOnset = Math.max(0, flux - (mean + 0.35 * std));
          beatE = Math.min(1, Math.max(0, (flux - mean) / (std * 2.5 + 0.025)));

          if (flux > threshold && nowMs - this.lastOnsetAt >= refractory) {
            onset = true;
            this.lastOnsetAt = nowMs;
            if (kickFlux > 0.02) this.lastKickAt = nowMs;
          }
        }

        // Feed uniform 50 Hz onset strength envelope
        this.envPeak = Math.max(this.envPeak, normOnset);
        this.envAccum += dtMs;
        while (this.envAccum >= ENV_STEP_MS) {
          this.envAccum -= ENV_STEP_MS;
          this._pushEnvSample(this.envPeak);
          this.envPeak *= 0.35;
        }

        if (nowMs - this.lastEstimateAt >= ESTIMATION_INTERVAL_MS) {
          this.lastEstimateAt = nowMs;
          this._estimateBpm();
        }
      }

      // Phase-Locked Loop (PLL) + Flywheel inertia
      const activeBpm = this.mode === 'tap' ? this.manualBpm : this.bpm;
      const beatIntervalMs = 60000 / Math.max(60, activeBpm);
      let clockBeat = false;

      if (this.pendingTapBeat) {
        this.pendingTapBeat = false;
        clockBeat = true;
      } else if (hasSignal || this.mode === 'tap') {
        this.beatPhase += dtMs / beatIntervalMs;
        if (this.beatPhase >= 1) {
          this.beatPhase -= Math.floor(this.beatPhase);
          clockBeat = true;
        }
        // Smooth PLL phase nudge onto real kicks (prevents phase drift without double-firing)
        if (onset && this.mode === 'auto' && kickFlux > 0.015) {
          let err = this.beatPhase;
          if (err > 0.5) err -= 1; // signed error in (-0.5, +0.5]
          if (Math.abs(err) < 0.35) {
            const gain = Math.min(0.26, 0.14 + beatE * 0.12);
            const nextPhase = this.beatPhase - err * gain;
            this.beatPhase = ((nextPhase % 1) + 1) % 1;
          }
        }
      }

      this.out.beat = onset || (this.mode === 'tap' && clockBeat);
      this.out.clockBeat = clockBeat;
      this.out.beatE = onset ? Math.max(0.28, beatE) : clockBeat ? 0.45 : beatE;
      this.out.kickFlux = kickFlux;
      this.out.snareFlux = percFlux;
      this.out.bpm = Math.round(activeBpm);
      this.out.beatPhase = this.beatPhase;
      this.out.bpmMode = this.mode;
      this.out.confidence = Math.round(this.confidence * 100) / 100;
      return this.out;
    }
  }

  GVJ.Audio = GVJ.Audio || {};
  GVJ.Audio.BpmEngine = BpmEngine;
})(window.GVJ = window.GVJ || {});
