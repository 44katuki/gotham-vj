/**
 * GOTHAM VJ — moteur de détection BPM renforcé (12 s, multi-bandes, PLL, Tap Tempo, ÷2 / ×2).
 *
 * Fonctionne identiquement en 60 Hz, 120 Hz ou 144 Hz (toutes les fenêtres sont
 * horodatées en millisecondes) :
 *   1. Flux spectral positif multi-bandes :
 *        - Kick / sub-graves (30–140 Hz, poids fort 0,58)
 *        - Caisse claire / bas-médiums (140–600 Hz, poids 0,26)
 *        - Attaque / hi-hats (2000–10000 Hz, poids 0,16)
 *   2. Fenêtre d'analyse étendue aux 12 dernières secondes (`ONSET_HISTORY_MS = 12000`,
 *      `MAX_ONSETS = 96`) avec pondération exponentielle récente, histogramme 85–175 BPM,
 *      repliement d'octave automatique et score de confiance 0–1.
 *   3. Horloge de phase verrouillée (PLL / Beat Clock) : `beatPhase` (0 → 1) + `clockBeat`.
 *   4. Tap Tempo manuel (`M`) + correction rapide `÷2` / `×2`.
 */
(function (GVJ) {
  'use strict';

  const MIN_BPM = 85;
  const MAX_BPM = 175;
  const BPM_BINS = MAX_BPM - MIN_BPM + 1;
  const FLUX_WINDOW_MS = 1100;
  const ONSET_HISTORY_MS = 12000;
  const MAX_ONSETS = 96;
  const TAP_RESET_MS = 3000;
  const MAX_TAPS = 8;
  const ESTIMATION_INTERVAL_MS = 260;

  const KICK_RANGE = [30, 140];
  const SNARE_RANGE = [140, 600];
  const HAT_RANGE = [2000, 10000];

  class BpmEngine {
    constructor() {
      /** @type {Float32Array|null} */
      this.prevFreq = null;
      this.fluxTimes = new Float64Array(160);
      this.fluxValues = new Float32Array(160);
      this.fluxHead = 0;
      this.fluxCount = 0;

      this.onsetTimes = [];
      this.onsetStrengths = [];
      this.lastOnsetAt = -1e9;
      this.lastEstimateAt = -1e9;

      this.hist = new Float32Array(BPM_BINS);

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
      this.onsetTimes.length = 0;
      this.onsetStrengths.length = 0;
      this.lastOnsetAt = -1e9;
      this.lastEstimateAt = -1e9;
      this.confidence = 0;
    }

    setAutoMode() {
      this.mode = 'auto';
      this.bpm = this.autoBpm || this.bpm;
      this.out.bpmMode = 'auto';
      this.out.bpm = Math.round(this.bpm);
    }

    /** Multiplie le tempo courant par un facteur (0.5 pour ÷2, 2 pour ×2). */
    scaleBpm(factor) {
      const base = this.mode === 'tap' ? this.manualBpm : this.bpm;
      const next = Math.min(220, Math.max(60, Math.round(base * factor * 10) / 10));
      this.manualBpm = next;
      this.autoBpm = next;
      this.bpm = next;
      // Verrouille légèrement en mode tap si hors plage auto (ex. 70 BPM ou 190 BPM)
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

    /** Tap Tempo manuel (4 à 8 appuis, reset après 3 s), recalage immédiat de phase. */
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
        let sum = 0;
        let count = 0;
        for (let i = 1; i < this.taps.length; i += 1) {
          const dt = this.taps[i] - this.taps[i - 1];
          if (dt >= 250 && dt <= 1500) {
            sum += dt;
            count += 1;
          }
        }
        if (count > 0) {
          const avgMs = sum / count;
          const bpm = Math.min(220, Math.max(60, 60000 / avgMs));
          this.manualBpm = Math.round(bpm * 10) / 10;
          this.bpm = this.manualBpm;
          this.confidence = Math.min(1, count / 4);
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

    /** Estime le BPM dans [85, 175] sur 12 s d'onsets avec pondération exponentielle récente. */
    _estimateBpm(nowMs) {
      const times = this.onsetTimes;
      const strengths = this.onsetStrengths;
      const n = times.length;
      if (n < 4) {
        this.confidence = Math.max(0, this.confidence * 0.94);
        return;
      }

      const hist = this.hist;
      hist.fill(0);
      const minInterval = 60000 / MAX_BPM;
      const maxInterval = 60000 / MIN_BPM;

      for (let i = n - 1; i >= 1; i -= 1) {
        const ti = times[i];
        const ageWeight = Math.exp(-(nowMs - ti) / 7200);
        const wi = (0.5 + strengths[i]) * ageWeight;
        const maxLag = Math.min(i, 12);
        for (let lag = 1; lag <= maxLag; lag += 1) {
          let dt = ti - times[i - lag];
          if (dt < 140 || dt > 3800) continue;

          while (dt < minInterval) dt *= 2;
          while (dt > maxInterval) dt *= 0.5;
          if (dt < minInterval || dt > maxInterval) continue;

          const candBpm = 60000 / dt;
          const weight = (wi * (0.5 + strengths[i - lag])) / (1 + 0.1 * (lag - 1));
          const center = candBpm - MIN_BPM;
          const lo = Math.max(0, Math.floor(center - 2));
          const hi = Math.min(BPM_BINS - 1, Math.ceil(center + 2));
          for (let b = lo; b <= hi; b += 1) {
            const d = b - center;
            hist[b] += weight * Math.exp(-0.5 * d * d * 1.15);
          }
        }
      }

      let bestBin = 0;
      let bestVal = 0;
      let total = 0;
      for (let b = 0; b < BPM_BINS; b += 1) {
        const raw = hist[b];
        total += raw;
        const candidate = MIN_BPM + b;
        const dist = Math.abs(candidate - this.autoBpm);
        const continuity = this.confidence > 0.35 ? 1 + 0.16 * Math.exp(-(dist * dist) / 220) : 1;
        const score = raw * continuity;
        if (score > bestVal) {
          bestVal = score;
          bestBin = b;
        }
      }

      if (total <= 0.001) return;

      let refined = MIN_BPM + bestBin;
      if (bestBin > 0 && bestBin < BPM_BINS - 1) {
        const y0 = hist[bestBin - 1];
        const y1 = hist[bestBin];
        const y2 = hist[bestBin + 1];
        const denom = 2 * (y0 - 2 * y1 + y2);
        if (Math.abs(denom) > 1e-6) {
          const delta = Math.max(-0.5, Math.min(0.5, (y0 - y2) / denom));
          refined += delta;
        }
      }

      const mean = total / BPM_BINS;
      const prominence = hist[bestBin] / Math.max(1e-4, mean);
      const countFactor = Math.min(1, n / 16);
      const conf = Math.min(1, Math.max(0, ((prominence - 1.35) / 3.8) * countFactor));
      this.confidence = this.confidence * 0.72 + conf * 0.28;

      const alpha = this.confidence > 0.55 ? 0.22 : 0.12;
      this.autoBpm = this.autoBpm + (refined - this.autoBpm) * alpha;
      if (this.mode === 'auto') {
        this.bpm = this.autoBpm;
      }
    }

    update(freqData, sampleRate, fftSize, nowMs, hasSignal) {
      const dtMs = this.lastTickAt > 0 ? Math.min(120, Math.max(0, nowMs - this.lastTickAt)) : 16.67;
      this.lastTickAt = nowMs;

      let onset = false;
      let beatE = 0;
      let kickFlux = 0;
      let snareFlux = 0;

      if (hasSignal && freqData && sampleRate > 0 && fftSize > 0) {
        if (!this.prevFreq || this.prevFreq.length !== freqData.length) {
          this.prevFreq = new Float32Array(freqData.length);
        }

        kickFlux = this._bandFlux(freqData, sampleRate, fftSize, KICK_RANGE);
        snareFlux = this._bandFlux(freqData, sampleRate, fftSize, SNARE_RANGE);
        const hatFlux = this._bandFlux(freqData, sampleRate, fftSize, HAT_RANGE);
        const flux = kickFlux * 0.58 + snareFlux * 0.26 + hatFlux * 0.16;

        for (let i = 0; i < freqData.length; i += 1) {
          this.prevFreq[i] = freqData[i] / 255;
        }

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

        if (valid >= 8) {
          const mean = sum / valid;
          const variance = Math.max(0, sumSq / valid - mean * mean);
          const std = Math.sqrt(variance);
          const threshold = Math.max(0.018, mean + 1.42 * std);
          const beatMs = 60000 / Math.max(60, this.bpm);
          const refractory = Math.min(280, Math.max(190, beatMs * 0.44));

          beatE = Math.min(1, Math.max(0, (flux - mean) / (std * 2.6 + 0.03)));

          if (flux > threshold && nowMs - this.lastOnsetAt >= refractory) {
            onset = true;
            this.lastOnsetAt = nowMs;
            this.onsetTimes.push(nowMs);
            this.onsetStrengths.push(Math.max(0.2, beatE));
            while (
              this.onsetTimes.length > MAX_ONSETS ||
              (this.onsetTimes.length && nowMs - this.onsetTimes[0] > ONSET_HISTORY_MS)
            ) {
              this.onsetTimes.shift();
              this.onsetStrengths.shift();
            }
          }
        }

        if (nowMs - this.lastEstimateAt >= ESTIMATION_INTERVAL_MS) {
          this.lastEstimateAt = nowMs;
          this._estimateBpm(nowMs);
        }
      }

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
        if (onset && this.mode === 'auto') {
          let err = this.beatPhase;
          if (err > 0.5) err -= 1;
          if (Math.abs(err) < 0.32) {
            this.beatPhase = (this.beatPhase - err * 0.22 + 1) % 1;
          }
        }
      }

      this.out.beat = onset || (this.mode === 'tap' && clockBeat);
      this.out.clockBeat = clockBeat;
      this.out.beatE = onset ? Math.max(0.25, beatE) : clockBeat ? 0.45 : beatE;
      this.out.kickFlux = kickFlux;
      this.out.snareFlux = snareFlux;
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
