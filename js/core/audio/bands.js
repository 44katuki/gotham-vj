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

  /** @type {Record<string, [number, number]>} plages de fréquences en Hz */
  const BANDS = {
    bass: [20, 250],
    mid: [250, 2000],
    high: [2000, 16000],
  };

  /** Gains d'affichage : les aigus sont naturellement plus faibles. */
  const GAINS = { bass: 1.25, mid: 1.9, high: 2.8 };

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
   * Énergie RMS du signal temporel, 0-1.
   * @param {Uint8Array} timeData
   * @returns {number}
   */
  function rms(timeData) {
    let sum = 0;
    for (let i = 0; i < timeData.length; i += 1) {
      const v = (timeData[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / timeData.length) * 2.2);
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
   * Lit un `AnalyserNode` et renvoie les trois bandes + le niveau.
   * @param {AnalyserNode} analyser
   * @param {Uint8Array} freqData
   * @param {Uint8Array} timeData
   * @param {{bass:number,mid:number,high:number,level:number}} out objet réutilisé
   */
  function read(analyser, freqData, timeData, out) {
    analyser.getByteFrequencyData(freqData);
    analyser.getByteTimeDomainData(timeData);
    const rate = analyser.context.sampleRate;
    const fft = analyser.fftSize;
    out.bass = Math.min(1, averageBand(freqData, rate, fft, BANDS.bass) * GAINS.bass);
    out.mid = Math.min(1, averageBand(freqData, rate, fft, BANDS.mid) * GAINS.mid);
    out.high = Math.min(1, averageBand(freqData, rate, fft, BANDS.high) * GAINS.high);
    out.level = rms(timeData);
    return out;
  }

  GVJ.Audio = GVJ.Audio || {};
  GVJ.Audio.BANDS = BANDS;
  GVJ.Audio.Smoother = Smoother;
  GVJ.Audio.DynamicAGC = DynamicAGC;
  GVJ.Audio.averageBand = averageBand;
  GVJ.Audio.rms = rms;
  GVJ.Audio.read = read;
})(window.GVJ = window.GVJ || {});
