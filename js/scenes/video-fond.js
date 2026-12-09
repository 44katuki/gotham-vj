/**
 * GOTHAM VJ — moteur de fonds vidéos haute performance (V2.0 : SUBWAY & SLIME).
 *
 * - Préchargement immédiat dès le chargement de `index.html` et `live.html`
 *   (`<video preload="auto" muted playsinline>`, `loop = false`).
 * - Rendu plein cadre en mode `cover` (sans déformation).
 * - Lecture à l'activation (`video.play()`), mise en pause propre (`video.pause()`)
 *   dès qu'on quitte ce fond (sans décharger le média).
 * - Fin de vidéo (`video.ended`) :
 *     * NE boucle PAS automatiquement (`loop = false`).
 *     * Reste figé sur la dernière image (`readyState >= 2`).
 *     * Notifie `GVJ.VideoFond.onEnded` pour que l'autopilote coupe sur un autre
 *       fond dès le tout prochain beat (ou redémarre à 0 si seul fond coché).
 */
(function (GVJ) {
  'use strict';

  /** @type {Map<string, {el: HTMLVideoElement, id: string, label: string, file: string, endedSent: boolean}>} */
  const registry = new Map();
  let endedListeners = [];

  function notifyEnded(fondId) {
    for (let i = 0; i < endedListeners.length; i += 1) {
      try {
        endedListeners[i](fondId);
      } catch (err) {
        /* silencieux */
      }
    }
  }

  function ensurePreloaded(spec) {
    if (registry.has(spec.id)) return registry.get(spec.id);
    const el = document.createElement('video');
    el.muted = true;
    el.playsInline = true;
    el.loop = false;
    el.preload = 'auto';
    el.src = spec.file;
    try {
      el.load();
    } catch (err) {
      /* fichier peut être absent avant dépôt par l'utilisateur */
    }
    const entry = { el: el, id: spec.id, label: spec.label, file: spec.file, endedSent: false };
    el.addEventListener('ended', () => {
      if (!entry.endedSent) {
        entry.endedSent = true;
        notifyEnded(spec.id);
      }
    });
    registry.set(spec.id, entry);
    return entry;
  }

  function preloadAll() {
    const list = GVJ.VIDEO_FONDS || [];
    for (let i = 0; i < list.length; i += 1) {
      ensurePreloaded(list[i]);
    }
  }

  function resetVideo(fondId) {
    const entry = registry.get(fondId);
    if (!entry) return;
    entry.endedSent = false;
    try {
      entry.el.currentTime = 0;
    } catch (err) {
      /* pas encore prêt */
    }
  }

  function registerVideoScene(spec) {
    GVJ.Scenes.define(spec.id, spec.label, function () {
      let width = 0;
      let height = 0;
      let entry = null;
      let lastResetSeq = -1;

      return {
        init() {
          entry = ensurePreloaded(spec);
          lastResetSeq = -1;
          if (!GVJ.STATIC_THUMB) {
            if (entry.el.ended) {
              entry.endedSent = false;
              try {
                entry.el.currentTime = 0;
              } catch (err) {}
            }
            entry.el.play().catch(() => {});
          }
        },
        resize(w, h) {
          width = w;
          height = h;
        },
        update(dt, audio, state) {
          if (GVJ.STATIC_THUMB || !entry) return;
          const seq =
            state && state.layers && state.layers.fond && typeof state.layers.fond.videoResetSeq === 'number'
              ? state.layers.fond.videoResetSeq
              : 0;
          if (lastResetSeq !== -1 && seq !== lastResetSeq) {
            entry.endedSent = false;
            try {
              entry.el.currentTime = 0;
            } catch (err) {}
            entry.el.play().catch(() => {});
          }
          lastResetSeq = seq;

          if (!entry.el.ended && entry.el.paused && entry.el.readyState >= 2) {
            entry.el.play().catch(() => {});
          }
          if (entry.el.ended && !entry.endedSent) {
            entry.endedSent = true;
            notifyEnded(spec.id);
          }
        },
        draw(ctx) {
          if (!width || !height) return;
          ctx.save();
          ctx.fillStyle = GVJ.PALETTE.black;
          ctx.fillRect(0, 0, width, height);
          const v = entry && entry.el;
          if (v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            const ratio = Math.max(width / v.videoWidth, height / v.videoHeight);
            const dw = v.videoWidth * ratio;
            const dh = v.videoHeight * ratio;
            ctx.drawImage(v, (width - dw) / 2, (height - dh) / 2, dw, dh);
          }
          ctx.restore();
        },
        destroy() {
          if (entry && entry.el && !GVJ.STATIC_THUMB) {
            try {
              entry.el.pause();
            } catch (err) {}
            if (entry.el.ended) {
              entry.endedSent = false;
              try {
                entry.el.currentTime = 0;
              } catch (err) {}
            }
          }
        },
        get isEnded() {
          return Boolean(entry && entry.el && entry.el.ended);
        },
      };
    });
  }

  // Enregistrer et précharger immédiatement dès le démarrage
  const specs = GVJ.VIDEO_FONDS || [];
  for (let i = 0; i < specs.length; i += 1) {
    registerVideoScene(specs[i]);
  }
  preloadAll();

  GVJ.VideoFond = {
    preloadAll: preloadAll,
    resetVideo: resetVideo,
    getEntry: (id) => registry.get(id) || null,
    onEnded(fn) {
      if (typeof fn === 'function') endedListeners.push(fn);
    },
  };
})(window.GVJ = window.GVJ || {});
