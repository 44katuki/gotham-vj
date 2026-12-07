/**
 * GOTHAM VJ — analyse spectrale, lissage et détection de beat.
 *
 * Bandes : graves 20-250 Hz, médiums 250-2000 Hz, aigus 2000-16000 Hz.
 * Le lissage attaque 50 ms / relâchement 400 ms est appliqué deux fois :
 * côté contrôleur (publication) et côté live (réception), pour que les
 * chiffres affichés dans le contrôleur soient déjà stables.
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

  const ATTACK_MS = 50;
  const RELEASE_MS = 400;
  const BEAT_WINDOW = 43; // ~0,7 s à 60 fps
  const BEAT_RATIO = 1.4;
  const BEAT_FLOOR = 0.12;
  const BEAT_REFRACTORY_MS = 250;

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

  /** Lissage asymétrique : montée rapide, descente lente. */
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
   * Détection de beat : énergie des graves comparée à sa moyenne sur 43 frames,
   * seuil 1,4× et plancher minimal, réfractaire 250 ms.
   */
  class BeatDetector {
    constructor() {
      this.history = new Float32Array(BEAT_WINDOW);
      this.index = 0;
      this.count = 0;
      this.sum = 0;
      this.lastBeatAt = -1e9;
      this.out = { beat: false, beatE: 0 };
    }

    reset() {
      this.history.fill(0);
      this.index = 0;
      this.count = 0;
      this.sum = 0;
      this.lastBeatAt = -1e9;
    }

    /**
     * @param {number} bass 0-1
     * @param {number} nowMs horodatage `performance.now()`
     * @returns {{beat:boolean, beatE:number}} objet réutilisé, ne pas conserver
     */
    push(bass, nowMs) {
      const average = this.count ? this.sum / this.count : 0;
      let beatE = 0;
      if (average > 0.002) {
        beatE = Math.min(1, Math.max(0, (bass - average) / (average * 1.6 + 0.02)));
      }
      let beat = false;
      if (
        this.count >= BEAT_WINDOW &&
        bass > average * BEAT_RATIO &&
        bass > BEAT_FLOOR &&
        nowMs - this.lastBeatAt > BEAT_REFRACTORY_MS
      ) {
        beat = true;
        this.lastBeatAt = nowMs;
      }
      this.sum -= this.history[this.index];
      this.history[this.index] = bass;
      this.sum += bass;
      this.index = (this.index + 1) % BEAT_WINDOW;
      if (this.count < BEAT_WINDOW) this.count += 1;
      this.out.beat = beat;
      this.out.beatE = beatE;
      return this.out;
    }
  }

  /**
   * Lit un `AnalyserNode` et renvoie les trois bandes + le niveau.
   * @param {AnalyserNode} analyser
   * @param {Uint8Array} freqData
   * @param {Uint8Array} timeData
   * @param {{bass:number,mid:number,high:number,level:number}} out objet réutilisé
   * @returns {{bass:number,mid:number,high:number,level:number}}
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
  GVJ.Audio.BeatDetector = BeatDetector;
  GVJ.Audio.averageBand = averageBand;
  GVJ.Audio.rms = rms;
  GVJ.Audio.read = read;
})(window.GVJ = window.GVJ || {});
