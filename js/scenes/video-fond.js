/**
 * GOTHAM VJ — moteur de fonds vidéos haute performance (V3.0 : SUBWAY & SLIME).
 *
 * - Éléments `<video>` attachés dans un conteneur DOM invisible in-viewport (`#gvj-video-pool`)
 *   pour que Chromium/Brave ne gèle jamais le décodage vidéo sur la fenêtre `live.html`.
 * - Préchargement métadonnées léger au démarrage (`preload="metadata"`), puis `preload="auto"`
 *   dès l'activation pour éviter la saturation HTTP entre `index.html` et `live.html`.
 * - Rendu plein cadre en mode `cover` (sans déformation).
 * - Lecture protégée contre les appels `play()` concurrents + watchdog anti-gel.
 * - Fin de vidéo (`video.ended`) :
 *     * NE boucle PAS automatiquement (`loop = false`).
 *     * Reste figé sur la dernière image (`readyState >= 2`).
 *     * Notifie `GVJ.VideoFond.onEnded` pour que l'autopilote coupe sur un autre
 *       fond dès le tout prochain beat (ou redémarre à 0 si seul fond coché).
 */
(function (GVJ) {
  'use strict';

  /** @type {Map<string, any>} */
  const registry = new Map();
  let endedListeners = [];
  let hostEl = null;

  function ensureHost() {
    if (hostEl && hostEl.isConnected) return hostEl;
    if (!document.body) return null;
    let existing = document.getElementById('gvj-video-pool');
    if (!existing) {
      existing = document.createElement('div');
      existing.id = 'gvj-video-pool';
      existing.setAttribute('aria-hidden', 'true');
      existing.style.cssText =
        'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.001;pointer-events:none;z-index:-1;overflow:hidden;';
      document.body.appendChild(existing);
    }
    hostEl = existing;
    return hostEl;
  }

  function attachVideo(el) {
    if (el.isConnected) return;
    const host = ensureHost();
    if (host) {
      host.appendChild(el);
    } else {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          const h = ensureHost();
          if (h && !el.isConnected) h.appendChild(el);
        },
        { once: true },
      );
    }
  }

  function notifyEnded(fondId) {
    for (let i = 0; i < endedListeners.length; i += 1) {
      try {
        endedListeners[i](fondId);
      } catch (err) {
        /* silencieux */
      }
    }
  }

  function requestPlay(entry, force) {
    if (!entry || !entry.active || GVJ.STATIC_THUMB) return;
    const el = entry.el;
    if (!el || el.ended) return;

    attachVideo(el);
    el.muted = true;
    el.defaultMuted = true;
    if (el.preload !== 'auto') el.preload = 'auto';

    if (el.error || el.networkState === 0) {
      try {
        el.load();
      } catch (err) {}
    }

    const now = performance.now();
    if (!force && (entry.playPending || now - entry.lastPlayTryAt < 250)) return;
    entry.lastPlayTryAt = now;

    let p;
    try {
      p = el.play();
    } catch (err) {
      entry.playPending = false;
      return;
    }
    if (p && typeof p.then === 'function') {
      const gen = (entry.playGen += 1);
      entry.playPending = true;
      p.then(
        () => {
          if (entry.playGen === gen) entry.playPending = false;
        },
        () => {
          if (entry.playGen === gen) entry.playPending = false;
        },
      );
    }
  }

  function ensurePreloaded(spec) {
    if (registry.has(spec.id)) return registry.get(spec.id);
    const el = document.createElement('video');
    el.muted = true;
    el.defaultMuted = true;
    el.playsInline = true;
    el.loop = false;
    el.preload = 'metadata';
    el.setAttribute('muted', '');
    el.setAttribute('playsinline', '');
    el.style.cssText = 'position:absolute;left:0;top:0;width:2px;height:2px;pointer-events:none;';
    attachVideo(el);
    el.src = spec.file;
    try {
      el.load();
    } catch (err) {
      /* fichier peut être absent avant dépôt par l'utilisateur */
    }

    const entry = {
      el: el,
      id: spec.id,
      label: spec.label,
      file: spec.file,
      endedSent: false,
      active: false,
      playPending: false,
      playGen: 0,
      lastPlayTryAt: 0,
      lastProgressTime: -1,
      lastProgressAt: 0,
    };

    const kickIfActive = () => {
      if (entry.active && !el.ended && el.paused) {
        requestPlay(entry, false);
      }
    };
    el.addEventListener('loadeddata', kickIfActive);
    el.addEventListener('canplay', kickIfActive);
    el.addEventListener('playing', () => {
      entry.lastProgressTime = el.currentTime;
      entry.lastProgressAt = performance.now();
    });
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
    entry.lastProgressTime = 0;
    entry.lastProgressAt = performance.now();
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
            entry.active = true;
            entry.playPending = false;
            entry.playGen += 1;
            entry.lastPlayTryAt = 0;
            entry.lastProgressTime = entry.el.currentTime;
            entry.lastProgressAt = performance.now();
            if (entry.el.ended) {
              entry.endedSent = false;
              try {
                entry.el.currentTime = 0;
              } catch (err) {}
            }
            requestPlay(entry, true);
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
            entry.lastProgressTime = 0;
            entry.lastProgressAt = performance.now();
            try {
              entry.el.currentTime = 0;
            } catch (err) {}
            requestPlay(entry, true);
          }
          lastResetSeq = seq;

          const v = entry.el;
          if (!v.ended && v.paused && v.readyState >= 2) {
            requestPlay(entry, false);
          } else if (!v.ended && !v.paused && v.readyState >= 2) {
            const now = performance.now();
            if (Math.abs(v.currentTime - entry.lastProgressTime) > 0.005) {
              entry.lastProgressTime = v.currentTime;
              entry.lastProgressAt = now;
            } else if (entry.lastProgressAt > 0 && now - entry.lastProgressAt > 1800) {
              // Watchdog anti-gel : relance propre si le décodeur reste figé sur une frame
              entry.lastProgressAt = now;
              try {
                const t = v.currentTime;
                v.pause();
                if (Number.isFinite(t) && t >= 0) v.currentTime = t;
              } catch (err) {}
              requestPlay(entry, true);
            }
          }
          if (v.ended && !entry.endedSent) {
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
            entry.active = false;
            entry.playPending = false;
            entry.playGen += 1;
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

  // Enregistrer et précharger les métadonnées dès le démarrage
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
