/**
 * GOTHAM VJ — analyse spectrale, lissage et Gain Auto à dynamique préservée (AGC).
 *
 * Bandes : graves 20-250 Hz, médiums 250-2000 Hz, aigus 2000-16000 Hz.
 * L'AGC normalise lentement le volume moyen (fenêtre ~5 s, gain borné 0,4×..6×)
 * SANS compresser ni écraser les pics ni les drops : le ratio `energy`
 * (énergie instantanée / moyenne longue) monte nettement quand le DJ pousse
 * les basses ou envoie un drop.
 */
(function (GVJ) {
  'use strict';

  /** @type {Record<string, [number, number]>} plages de fréquences exactes en Hz (V2.0) */
  const BANDS = {
    bass: [20, 250],
    mid: [250, 4000],
    high: [4000, 20000],
  };

  /** Gains d'affichage : les aigus > 4 kHz sont naturellement plus faibles. */
  const GAINS = { bass: 1.25, mid: 1.95, high: 3.1 };

  const ATTACK_MS = 40;
  const RELEASE_MS = 320;

  // AGC lent à dynamique préservée
  const AGC_TARGET = 0.34;
  const AGC_MIN_GAIN = 0.4;
  const AGC_MAX_GAIN = 6.0;
  const AGC_TAU_S = 5.0; // fenêtre lente 4-6 s : ne compresse pas les transitoires
  const AGC_NOISE_FLOOR = 0.015;

  /**
   * Moyenne d'une plage de fréquences dans un spectre `getByteFrequencyData`.
   * @param {Uint8Array} freqData
   * @param {number} sampleRate
   * @param {number} fftSize
   * @param {[number, number]} range
   * @returns {number} 0-1
   */
  function averageBand(freqData, sampleRate, fftSize, range) {
    const binHz = sampleRate / fftSize;
    const start = Math.max(1, Math.floor(range[0] / binHz));
    const end = Math.min(freqData.length - 1, Math.ceil(range[1] / binHz));
    if (end < start) return 0;
    let sum = 0;
    let count = 0;
    for (let i = start; i <= end; i += 1) {
      sum += freqData[i];
      count += 1;
    }
    return count ? sum / count / 255 : 0;
  }

  /**
   * Énergie RMS du signal temporel sur 1024 samples, normalisée 0-1.
   * Accepte `Float32Array` (`getFloatTimeDomainData`) ou `Uint8Array` (repli).
   * @param {Float32Array|Uint8Array} timeData
   * @returns {number}
   */
  function rms(timeData) {
    let sum = 0;
    if (timeData instanceof Float32Array) {
      for (let i = 0; i < timeData.length; i += 1) {
        const v = timeData[i];
        sum += v * v;
      }
    } else {
      for (let i = 0; i < timeData.length; i += 1) {
        const v = (timeData[i] - 128) / 128;
        sum += v * v;
      }
    }
    return Math.min(1, Math.sqrt(sum / Math.max(1, timeData.length)) * 2.2);
  }

  /** Lissage asymétrique : montée rapide, descente contrôlée. */
  class Smoother {
    /** @param {number} [attackMs] @param {number} [releaseMs] */
    constructor(attackMs, releaseMs) {
      this.attack = attackMs || ATTACK_MS;
      this.release = releaseMs || RELEASE_MS;
      this.value = 0;
    }

    reset(value) {
      this.value = typeof value === 'number' ? value : 0;
      return this.value;
    }

    /**
     * @param {number} target
     * @param {number} dt secondes
     * @returns {number}
     */
    push(target, dt) {
      const tau = target > this.value ? this.attack : this.release;
      const k = 1 - Math.exp((-dt * 1000) / Math.max(1, tau));
      this.value += (target - this.value) * k;
      return this.value;
    }
  }

  /**
   * Gain Auto à dynamique préservée + calculateur d'énergie relative (`energy`).
   *
   * La moyenne lente suit le niveau sur ~5 s. Le gain s'adapte lentement pour
   * compenser un micro faible ou une table trop forte, tandis que les pics,
   * kicks et drops passent intégralement et font grimper `energy`.
   */
  class DynamicAGC {
    constructor() {
      this.slowRms = AGC_TARGET;
      this.slowEnergy = 0.25;
      this.gain = 1;
      this.energy = 1;
    }

    reset() {
      this.slowRms = AGC_TARGET;
      this.slowEnergy = 0.25;
      this.gain = 1;
      this.energy = 1;
    }

    /**
     * Applique l'AGC si `enabled` est vrai, et calcule `out.energy` dans tous les cas.
     * @param {{bass:number, mid:number, high:number, level:number, energy?:number}} levels
     * @param {number} dt secondes
     * @param {boolean} enabled
     * @returns {{gain:number, energy:number}}
     */
    process(levels, dt, enabled) {
      const rawLevel = levels.level || 0;
      const rawBass = levels.bass || 0;
      const rawEnergy = rawLevel * 0.52 + rawBass * 0.48;

      // Fenêtre lente ~5 s : n'écrase pas les transitoires ni les drops.
      const kSlow = 1 - Math.exp(-dt / AGC_TAU_S);
      if (rawLevel > AGC_NOISE_FLOOR) {
        this.slowRms += (rawLevel - this.slowRms) * kSlow;
      }
      if (rawEnergy > AGC_NOISE_FLOOR) {
        this.slowEnergy += (rawEnergy - this.slowEnergy) * kSlow;
      }

      if (enabled) {
        const desiredGain = Math.min(
          AGC_MAX_GAIN,
          Math.max(AGC_MIN_GAIN, AGC_TARGET / Math.max(0.03, this.slowRms)),
        );
        // Transition très douce du gain pour préserver la dynamique de la piste.
        const kGain = 1 - Math.exp(-dt / 3.5);
        this.gain += (desiredGain - this.gain) * kGain;
      } else {
        this.gain = 1;
      }

      const g = this.gain;
      if (enabled) {
        levels.level = Math.min(1, levels.level * g);
        levels.bass = Math.min(1, levels.bass * g);
        levels.mid = Math.min(1, levels.mid * g);
        levels.high = Math.min(1, levels.high * g);
      }

      // Ratio instantané / moyenne longue (~1.0 en croisière, 1.5-2.5 sur un drop).
      const ratio = rawEnergy > AGC_NOISE_FLOOR
        ? rawEnergy / Math.max(0.05, this.slowEnergy)
        : 0;
      const clamped = Math.min(2.6, Math.max(0, ratio));
      const kE = 1 - Math.exp(-dt / (clamped > this.energy ? 0.08 : 0.45));
      this.energy += (clamped - this.energy) * kE;
      levels.energy = this.energy;

      return { gain: this.gain, energy: this.energy };
    }
  }

  /**
   * Détecteur temps réel CHILL / GROOVE / KICKS (v1.0.0).
   *
   * Combine :
   *   1. Densité d'onsets kick (30–140 Hz) et caisse claire (140–600 Hz) sur les 3 dernières secondes ;
   *   2. Facteur de crête des graves (pointes sèches de kick vs nappe mélodique plate) ;
   *   3. Énergie relative (`energy`).
   *
   * Montée rapide (~0,4 s) sur drop / arrivée des drums, descente douce (~2,5 s)
   * quand les drums disparaissent pour laisser place à une mélodie calme.
   */
  class DrumDetector {
    constructor() {
      this.hitTimes = [];
      this.hitWeights = [];
      this.lastKickAt = -1e9;
      this.lastSnareAt = -1e9;
      this.bassFastPeak = 0;
      this.bassSlowAvg = 0.05;
      this.drumScore = 0;
      this.vibe = 'chill';
    }

    reset() {
      this.hitTimes.length = 0;
      this.hitWeights.length = 0;
      this.lastKickAt = -1e9;
      this.lastSnareAt = -1e9;
      this.bassFastPeak = 0;
      this.bassSlowAvg = 0.05;
      this.drumScore = 0;
      this.vibe = 'chill';
    }

    /**
     * @param {{bass:number, energy:number, kickFlux?:number, snareFlux?:number, beat?:boolean, beatE?:number}} info
     * @param {number} dt secondes
     * @param {number} nowMs
     * @param {boolean} hasSignal
     * @returns {{drumScore:number, vibe:'chill'|'groove'|'peak'}}
     */
    update(info, dt, nowMs, hasSignal) {
      const safeDt = Math.min(0.1, Math.max(0.001, dt || 1 / 60));

      if (!hasSignal) {
        this.hitTimes.length = 0;
        this.hitWeights.length = 0;
        const kOff = 1 - Math.exp(-safeDt / 1.5);
        this.drumScore += (0 - this.drumScore) * kOff;
        this.vibe = this.drumScore >= 0.68 ? 'peak' : this.drumScore >= 0.3 ? 'groove' : 'chill';
        return { drumScore: this.drumScore, vibe: this.vibe };
      }

      const bass = info.bass || 0;
      const energy = typeof info.energy === 'number' ? info.energy : 1;
      const kickFlux = info.kickFlux || 0;
      const snareFlux = info.snareFlux || 0;

      // 1. Enregistrer les impacts kick & caisse claire sur fenêtre glissante de 3 s
      if ((kickFlux > 0.032 || (info.beat && bass > 0.35)) && nowMs - this.lastKickAt >= 180) {
        this.lastKickAt = nowMs;
        this.hitTimes.push(nowMs);
        this.hitWeights.push(Math.min(1.6, 0.8 + kickFlux * 5 + (info.beatE || 0) * 0.5));
      }
      if (snareFlux > 0.034 && nowMs - this.lastSnareAt >= 180) {
        this.lastSnareAt = nowMs;
        this.hitTimes.push(nowMs);
        this.hitWeights.push(Math.min(1.2, 0.55 + snareFlux * 4));
      }
      while (this.hitTimes.length && nowMs - this.hitTimes[0] > 3000) {
        this.hitTimes.shift();
        this.hitWeights.shift();
      }

      let weightedHits = 0;
      for (let i = 0; i < this.hitWeights.length; i += 1) weightedHits += this.hitWeights[i];
      // 0 hits = 0, ~6-8 hits/3s (120-140 BPM 4-on-the-floor + snares) ≈ 0.8-1.0
      const densityScore = Math.min(1, weightedHits / 7.5);

      // 2. Facteur de crête des graves (kicks secs vs nappe plate)
      const kPeak = 1 - Math.exp(-safeDt / (bass > this.bassFastPeak ? 0.03 : 0.35));
      this.bassFastPeak += (bass - this.bassFastPeak) * kPeak;
      const kAvg = 1 - Math.exp(-safeDt / 1.4);
      this.bassSlowAvg += (bass - this.bassSlowAvg) * kAvg;
      const crestRaw = (this.bassFastPeak - this.bassSlowAvg) / Math.max(0.08, this.bassSlowAvg + 0.08);
      const crestScore = Math.min(1, Math.max(0, crestRaw * 1.15));

      // 3. Contribution de l'énergie relative + présence des basses
      const energyScore = Math.min(1, Math.max(0, (energy - 0.55) / 1.15));
      const bassPresence = Math.min(1, bass * 1.35);

      const rawTarget = Math.min(
        1,
        Math.max(0, densityScore * 0.48 + crestScore * 0.24 + energyScore * 0.16 + bassPresence * 0.12),
      );

      // Montée rapide (~0,4 s) sur drop / kicks, descente douce (~2,5 s) sur passage calme
      const tau = rawTarget > this.drumScore ? 0.4 : 2.5;
      const k = 1 - Math.exp(-safeDt / tau);
      this.drumScore += (rawTarget - this.drumScore) * k;

      // Hystérésis légère pour éviter le clignotement aux frontières 0.30 / 0.68
      if (this.vibe === 'peak') {
        if (this.drumScore < 0.62) this.vibe = this.drumScore < 0.28 ? 'chill' : 'groove';
      } else if (this.vibe === 'chill') {
        if (this.drumScore >= 0.33) this.vibe = this.drumScore >= 0.68 ? 'peak' : 'groove';
      } else {
        if (this.drumScore >= 0.68) this.vibe = 'peak';
        else if (this.drumScore < 0.3) this.vibe = 'chill';
      }

      return { drumScore: this.drumScore, vibe: this.vibe };
    }
  }

  /**
   * Lit un `AnalyserNode` (FFT 1024, 48 kHz) et renvoie les 3 bandes exactes
   * (< 250 Hz, 250 Hz–4 kHz, > 4 kHz) + le RMS global (Float32 avec repli Uint8).
   * @param {AnalyserNode} analyser
   * @param {Uint8Array} freqData
   * @param {Uint8Array} timeData
   * @param {{bass:number,mid:number,high:number,level:number}} out objet réutilisé
   * @param {Float32Array} [floatTimeData]
   */
  function read(analyser, freqData, timeData, out, floatTimeData) {
    analyser.getByteFrequencyData(freqData);
    let rmsInput = timeData;
    if (floatTimeData && typeof analyser.getFloatTimeDomainData === 'function') {
      analyser.getFloatTimeDomainData(floatTimeData);
      rmsInput = floatTimeData;
    } else {
      analyser.getByteTimeDomainData(timeData);
    }
    const rate = analyser.context.sampleRate;
    const fft = analyser.fftSize;
    out.bass = Math.min(1, averageBand(freqData, rate, fft, BANDS.bass) * GAINS.bass);
    out.mid = Math.min(1, averageBand(freqData, rate, fft, BANDS.mid) * GAINS.mid);
    out.high = Math.min(1, averageBand(freqData, rate, fft, BANDS.high) * GAINS.high);
    out.level = rms(rmsInput);
    return out;
  }

  /**
   * High-precision DSP Kick Detector (100% vanilla JS, calibrated for MP3 / PC Audio / Sound Card).
   *
   * - Perceptually shaped normalized amplitudes `(byte/255)^1.5` (works reliably from quiet PC Audio
   *   at ~25% volume up to mastered club tracks, optionally aided by AGC gain).
   * - Dual-timescale Half-Wave Rectified Spectral Flux on sub/punch (40–150 Hz, weight 0.72) +
   *   low-mid attack (150–250 Hz, weight 0.28): combines instantaneous upward edge (`curr - prev`)
   *   and short-term baseline onset (`curr - baseAmp`) so `smoothingTimeConstant = 0.68` never blurs
   *   away real kicks, while sustained sub bass drones & pads settle to ~0 onset.
   * - Low-band dominance against mid/high energy & mid/high transient flux rejects vocals, claps,
   *   snares, and hi-hats while keeping dense club drops (kick + loud synths) reliably detected.
   * - Sliding 1.0 s adaptive threshold (`mean + 1.25 * stdDev`) + noise floor + 160 ms refractory.
   */
  class KickDetector {
    constructor() {
      /** @type {Float32Array|null} */
      this.prevAmp = null;
      /** @type {Float32Array|null} */
      this.baseAmp = null;
      this.times = new Float64Array(96);
      this.onsets = new Float32Array(96);
      this.head = 0;
      this.count = 0;
      this.lastTickAt = 0;
      this.lastKickAt = -1e9;
      this.out = {
        kick: false,
        kickStrength: 0,
        lastKickAt: -1e9,
        subFlux: 0,
        dominance: 0,
      };
    }

    reset() {
      if (this.prevAmp) this.prevAmp.fill(0);
      if (this.baseAmp) this.baseAmp.fill(0);
      this.head = 0;
      this.count = 0;
      this.lastTickAt = 0;
      this.lastKickAt = -1e9;
      this.out.kick = false;
      this.out.kickStrength = 0;
      this.out.lastKickAt = -1e9;
      this.out.subFlux = 0;
      this.out.dominance = 0;
    }

    /**
     * @param {Uint8Array|null} freqData
     * @param {number} sampleRate
     * @param {number} fftSize
     * @param {number} nowMs
     * @param {boolean} hasSignal
     * @param {number} [agcGain]
     */
    update(freqData, sampleRate, fftSize, nowMs, hasSignal, agcGain) {
      this.out.kick = false;
      this.out.kickStrength = 0;

      const dt = this.lastTickAt > 0 ? Math.min(0.1, Math.max(0.005, (nowMs - this.lastTickAt) / 1000)) : 1 / 60;
      this.lastTickAt = nowMs;

      if (!hasSignal || !freqData || sampleRate <= 0 || fftSize <= 0) {
        this.out.subFlux = 0;
        this.out.dominance = 0;
        this.out.lastKickAt = this.lastKickAt;
        return this.out;
      }

      const len = freqData.length;
      if (!this.prevAmp || this.prevAmp.length !== len) {
        this.prevAmp = new Float32Array(len);
        this.baseAmp = new Float32Array(len);
      }

      // Gentle AGC aid (clamped so silence/noise is never boosted into false positives)
      const gScale =
        typeof agcGain === 'number' && isFinite(agcGain)
          ? Math.min(1.85, Math.max(0.75, Math.sqrt(agcGain)))
          : 1.0;

      const binHz = sampleRate / fftSize;
      const subStart = Math.max(1, Math.floor(40 / binHz));
      const subEnd = Math.min(len - 1, Math.max(subStart, Math.ceil(150 / binHz)));
      const atkStart = Math.max(subEnd, Math.floor(150 / binHz));
      const atkEnd = Math.min(len - 1, Math.max(atkStart, Math.ceil(250 / binHz)));
      const midStart = Math.max(atkEnd + 1, Math.floor(400 / binHz));
      const midEnd = Math.min(len - 1, Math.ceil(6000 / binHz));

      const kBaseUp = 1 - Math.exp(-dt / 0.16);
      const kBaseDown = 1 - Math.exp(-dt / 0.085);

      let subInstSum = 0;
      let subExcessSum = 0;
      let subEnergySum = 0;
      let subCount = 0;

      let atkInstSum = 0;
      let atkExcessSum = 0;
      let atkEnergySum = 0;
      let atkCount = 0;

      let midEnergySum = 0;
      let midFluxSum = 0;
      let midCount = 0;

      const prev = this.prevAmp;
      const base = this.baseAmp;
      const maxBin = Math.min(len - 1, Math.max(atkEnd, midEnd));

      for (let i = 1; i <= maxBin; i += 1) {
        const norm = freqData[i] / 255;
        // Perceptually shaped 0..1 amplitude: linear enough for quiet PC Audio, punchy for kicks
        const amp = Math.min(1.25, norm * Math.sqrt(norm) * gScale);
        const diff = amp - prev[i];
        const excess = amp > base[i] && amp >= prev[i] * 0.96 ? amp - base[i] : 0;

        prev[i] = amp;
        base[i] += (amp - base[i]) * (amp > base[i] ? kBaseUp : kBaseDown);

        if (i >= subStart && i <= subEnd) {
          if (diff > 0) subInstSum += diff;
          subExcessSum += excess;
          subEnergySum += amp;
          subCount += 1;
        }
        if (i >= atkStart && i <= atkEnd) {
          if (diff > 0) atkInstSum += diff;
          atkExcessSum += excess;
          atkEnergySum += amp;
          atkCount += 1;
        }
        if (i >= midStart && i <= midEnd) {
          if (diff > 0) midFluxSum += diff;
          midEnergySum += amp;
          midCount += 1;
        }
      }

      const subInst = subCount ? subInstSum / subCount : 0;
      const subExcess = subCount ? subExcessSum / subCount : 0;
      const subEnergy = subCount ? subEnergySum / subCount : 0;

      const atkInst = atkCount ? atkInstSum / atkCount : 0;
      const atkExcess = atkCount ? atkExcessSum / atkCount : 0;
      const atkEnergy = atkCount ? atkEnergySum / atkCount : 0;

      const midHighEnergy = midCount ? midEnergySum / midCount : 0;
      const midHighFlux = midCount ? midFluxSum / midCount : 0;

      // Dual-timescale kick onset: crisp attack edge + resistance to smoothingTimeConstant=0.68
      const subOnset = subInst * 0.55 + subExcess * 0.45;
      const atkOnset = atkInst * 0.55 + atkExcess * 0.45;
      const kickOnset = subOnset * 0.72 + atkOnset * 0.28;
      const lowEnergy = subEnergy * 0.72 + atkEnergy * 0.28;

      const energyDominance = lowEnergy / Math.max(1e-5, lowEnergy + midHighEnergy * 0.95);
      const fluxDominance = subOnset / Math.max(1e-5, subOnset + midHighFlux * 0.9);

      // Compute 1.0 s sliding statistics BEFORE pushing current frame
      const WINDOW_MS = 1000;
      let sum = 0;
      let sumSq = 0;
      let valid = 0;
      for (let i = 0; i < this.count; i += 1) {
        if (nowMs - this.times[i] <= WINDOW_MS) {
          const v = this.onsets[i];
          sum += v;
          sumSq += v * v;
          valid += 1;
        }
      }

      const mean = valid > 0 ? sum / valid : 0;
      const variance = valid > 0 ? Math.max(0, sumSq / valid - mean * mean) : 0;
      const stdDev = Math.sqrt(variance);

      const ABS_ONSET_FLOOR = 0.022;
      const ABS_LOW_ENERGY_FLOOR = 0.14;
      const REFRACTORY_MS = 160;

      const threshold = Math.max(ABS_ONSET_FLOOR, mean + 1.25 * stdDev);
      const isRising = subInst > 0.004 || atkInst > 0.005;
      // Passes both pure kicks AND kicks inside dense synth/vocal drops, while rejecting snare/clap/vocal breaks
      const isKickCharacter =
        energyDominance >= 0.34 || (fluxDominance >= 0.52 && subEnergy >= 0.22);

      if (
        kickOnset > threshold &&
        lowEnergy >= ABS_LOW_ENERGY_FLOOR &&
        isRising &&
        isKickCharacter &&
        nowMs - this.lastKickAt >= REFRACTORY_MS
      ) {
        this.lastKickAt = nowMs;
        this.out.kick = true;
        this.out.kickStrength = Math.min(
          1,
          Math.max(0.3, (kickOnset - mean) / Math.max(0.05, stdDev * 2.4 + 0.06)),
        );
      }

      this.times[this.head] = nowMs;
      this.onsets[this.head] = kickOnset;
      this.head = (this.head + 1) % this.onsets.length;
      if (this.count < this.onsets.length) this.count += 1;

      this.out.subFlux = subOnset;
      this.out.dominance = energyDominance;
      this.out.lastKickAt = this.lastKickAt;
      return this.out;
    }
  }

  GVJ.Audio = GVJ.Audio || {};
  GVJ.Audio.BANDS = BANDS;
  GVJ.Audio.Smoother = Smoother;
  GVJ.Audio.DynamicAGC = DynamicAGC;
  GVJ.Audio.DrumDetector = DrumDetector;
  GVJ.Audio.KickDetector = KickDetector;
  GVJ.Audio.averageBand = averageBand;
  GVJ.Audio.rms = rms;
  GVJ.Audio.read = read;
})(window.GVJ = window.GVJ || {});
