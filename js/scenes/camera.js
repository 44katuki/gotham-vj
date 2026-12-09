/**
 * GOTHAM VJ — fond 2 : CAMÉRA (v1.0.0).
 *
 * Correctifs complets :
 *  - Zéro rectangle rose ni voile rose : fond `#141414` uni propre tant que
 *    la vidéo n'est pas prête, vidéo brute en `cover` dès qu'elle tourne.
 *  - Utilise `GVJ.STATIC_THUMB` (uniquement les vignettes statiques d'onglet)
 *    et NON `GVJ.THUMBNAIL`, afin que la prévisualisation live affiche bien
 *    la caméra en direct.
 *  - Résout le vrai `deviceId` local via `enumerateDevices()` + `deviceLabel`
 *    (indispensable entre `index.html` et `live.html` en `file://`).
 *  - Utilise `deviceId: { ideal }` + un seul repli `{ video: true, audio: false }`
 *    sur `OverconstrainedError` / `NotReadableError`, puis `failed = true`
 *    (jamais de boucle infinie `getUserMedia`).
 */
(function (GVJ) {
  'use strict';

  GVJ.Scenes.define('camera', 'CAMÉRA', function () {
    let width = 0;
    let height = 0;
    let video = null;
    let stream = null;
    let requested = false;
    let failed = false;
    let errorName = '';
    let errorLabel = '';
    let deviceId = '';
    let deviceLabel = '';
    let lastRetryToken = -1;
    let requestGen = 0;

    function stop() {
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
      }
      stream = null;
      if (video) {
        video.srcObject = null;
        video.remove();
        video = null;
      }
    }

    function attachStream(next, gen) {
      if (!requested || gen !== requestGen) {
        for (const track of next.getTracks()) track.stop();
        return;
      }
      stream = next;
      video = document.createElement('video');
      video.playsInline = true;
      video.muted = true;
      video.autoplay = true;
      video.srcObject = next;
      video.play().catch(() => {});
      errorLabel = '';
      errorName = '';
      failed = false;
    }

    function failWith(error) {
      errorName = (error && error.name) || 'Error';
      errorLabel = errorName === 'NotAllowedError' ? 'ACCÈS REFUSÉ' : 'PAS DE CAMÉRA';
      // NE JAMAIS remettre requested = false ici (anti-boucle).
      failed = true;
    }

    function requestWithFallback(localId, gen) {
      const videoConstraint = localId
        ? { deviceId: { ideal: localId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { width: { ideal: 1280 }, height: { ideal: 720 } };

      return navigator.mediaDevices
        .getUserMedia({ video: videoConstraint, audio: false })
        .then((next) => attachStream(next, gen))
        .catch((error) => {
          if (!requested || gen !== requestGen) return;
          const name = (error && error.name) || '';
          if (name === 'OverconstrainedError' || name === 'NotReadableError') {
            return navigator.mediaDevices
              .getUserMedia({ video: true, audio: false })
              .then((next) => attachStream(next, gen))
              .catch((fallbackErr) => {
                if (gen === requestGen) failWith(fallbackErr);
              });
          }
          failWith(error);
        });
    }

    function start(wantedId, wantedLabel) {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        errorName = 'NotSupportedError';
        errorLabel = 'CAMÉRA INDISPONIBLE';
        requested = true;
        failed = true;
        return;
      }
      stop();
      requested = true;
      failed = false;
      errorName = '';
      errorLabel = '';
      requestGen += 1;
      const gen = requestGen;

      const resolveDevice =
        typeof navigator.mediaDevices.enumerateDevices === 'function'
          ? navigator.mediaDevices
              .enumerateDevices()
              .then((list) => {
                const cams = list.filter((d) => d.kind === 'videoinput');
                if (wantedLabel) {
                  const byLabel = cams.find((d) => d.label && d.label === wantedLabel);
                  if (byLabel && byLabel.deviceId) return byLabel.deviceId;
                }
                if (wantedId) {
                  const byId = cams.find((d) => d.deviceId === wantedId);
                  if (byId && byId.deviceId) return byId.deviceId;
                }
                return '';
              })
              .catch(() => '')
          : Promise.resolve('');

      resolveDevice.then((localId) => {
        if (!requested || gen !== requestGen) return;
        requestWithFallback(localId, gen);
      });
    }

    return {
      init() {
        requested = false;
        failed = false;
        errorName = '';
        errorLabel = '';
        lastRetryToken = -1;
      },
      resize(w, h) {
        width = w;
        height = h;
      },
      update(dt, audio, state) {
        // Ignorer uniquement les vignettes statiques d'onglet (jamais la prévisualisation live).
        if (GVJ.STATIC_THUMB) return;
        const cam = state && state.camera ? state.camera : {};
        const wantedId = cam.deviceId || '';
        const wantedLabel = cam.deviceLabel || '';
        const retryToken = typeof cam.retryToken === 'number' ? cam.retryToken : 0;

        const deviceChanged = requested && (wantedId !== deviceId || wantedLabel !== deviceLabel);
        const explicitRetry = lastRetryToken !== -1 && retryToken !== lastRetryToken;

        if (!requested || deviceChanged || explicitRetry) {
          deviceId = wantedId;
          deviceLabel = wantedLabel;
          lastRetryToken = retryToken;
          start(wantedId, wantedLabel);
        } else if (lastRetryToken === -1) {
          lastRetryToken = retryToken;
        }

        if (!failed && video && video.readyState >= 2 && video.paused) {
          video.play().catch(() => {});
        }
      },
      draw(ctx) {
        if (!width || !height) return;
        ctx.save();
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);
        if (video && video.readyState >= 2) {
          const vw = video.videoWidth || 1280;
          const vh = video.videoHeight || 720;
          const ratio = Math.max(width / vw, height / vh);
          const dw = vw * ratio;
          const dh = vh * ratio;
          ctx.drawImage(video, (width - dw) / 2, (height - dh) / 2, dw, dh);
        }
        ctx.restore();
      },
      retryNow() {
        start(deviceId, deviceLabel);
      },
      destroy() {
        requestGen += 1;
        requested = false;
        failed = false;
        stop();
      },
      get status() {
        return errorLabel;
      },
      get errorName() {
        return errorName;
      },
      get hasFailed() {
        return failed;
      },
      get isLive() {
        return Boolean(video && video.readyState >= 2);
      },
    };
  });
})(window.GVJ = window.GVJ || {});
