/**
 * GOTHAM VJ — fond CAMÉRA V2.0 (zéro rectangle rose, anti-conflit Windows, label matching).
 *
 * - Résout le `deviceId` local via `enumerateDevices()` + `deviceLabel`.
 * - Utilise `{ deviceId: { ideal } }` + repli unique `{ video: true }`, zéro boucle infinie.
 * - Quand `GVJ.CAM_PAUSED_FOR_LIVE` est vrai (prévisualisation contrôleur alors que `live.html`
 *   est connectée et `dualCamPreview` est OFF), libère le flux dans l'aperçu pour éviter tout
 *   verrouillage exclusif `NotReadableError` sous Windows.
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
    let pausedForLive = false;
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
        pausedForLive = false;
        errorName = '';
        errorLabel = '';
        lastRetryToken = -1;
      },
      resize(w, h) {
        width = w;
        height = h;
      },
      update(dt, audio, state) {
        if (GVJ.STATIC_THUMB) return;

        // Anti-conflit Windows : si la live tourne et double-flux est OFF, libérer la webcam dans l'aperçu
        if (GVJ.CAM_PAUSED_FOR_LIVE) {
          if (!pausedForLive) {
            pausedForLive = true;
            requestGen += 1;
            requested = false;
            failed = false;
            stop();
          }
          return;
        }
        if (pausedForLive) {
          pausedForLive = false;
        }

        const cam =
          state && state.layers && state.layers.fond && state.layers.fond.camera
            ? state.layers.fond.camera
            : state && state.camera
              ? state.camera
              : {};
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
        if (pausedForLive) {
          ctx.fillStyle = '#9A9A9A';
          ctx.font = '700 10px "Gotham", "Helvetica Neue", Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('CAMÉRA ACTIVE SUR LIVE', width / 2, height / 2);
          ctx.restore();
          return;
        }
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
        pausedForLive = false;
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
