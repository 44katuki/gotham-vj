/**
 * GOTHAM VJ — fond 6 : CAMÉRA.
 *
 * Retransmet une caméra dans le cadre : webcam du portable ou caméra branchée,
 * au choix de l'opérateur. Le flux démarre seulement quand ce fond est actif
 * (jamais au chargement, jamais pour une vignette du contrôleur), et s'arrête
 * dès qu'on change de fond.
 *
 * En cas d'échec ou de refus (`catch`), `failed = true` empêche toute boucle
 * infinie `getUserMedia` : la caméra ne retente que si `wanted !== deviceId`
 * ou sur un clic explicite « Autoriser / Réessayer » (`camera.retryToken`).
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
    let errorLabel = '';
    let deviceId = '';
    let lastRetryToken = -1;
    let t = 0;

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

    function start(device) {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        errorLabel = 'caméra non disponible dans ce navigateur';
        requested = true;
        failed = true;
        return;
      }
      stop();
      requested = true;
      failed = false;
      errorLabel = '';
      const constraints = {
        audio: false,
        video: device
          ? { deviceId: { exact: device }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { width: { ideal: 1280 }, height: { ideal: 720 } },
      };
      navigator.mediaDevices
        .getUserMedia(constraints)
        .then((next) => {
          // Si la scène a été détruite entre-temps, libérer les pistes.
          if (!requested) {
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
          failed = false;
        })
        .catch((error) => {
          errorLabel = error && error.name === 'NotAllowedError' ? 'accès refusé' : 'pas de caméra';
          // NE PAS remettre requested = false : évite la boucle infinie.
          failed = true;
        });
    }

    return {
      init() {
        requested = false;
        failed = false;
        lastRetryToken = -1;
      },
      resize(w, h) {
        width = w;
        height = h;
      },
      update(dt, audio, state, time) {
        t = time;
        if (GVJ.THUMBNAIL) return;
        const cam = state && state.camera ? state.camera : {};
        const wanted = cam.deviceId || '';
        const retryToken = typeof cam.retryToken === 'number' ? cam.retryToken : 0;

        const deviceChanged = requested && wanted !== deviceId;
        const explicitRetry = lastRetryToken !== -1 && retryToken !== lastRetryToken;

        if (!requested || deviceChanged || explicitRetry) {
          deviceId = wanted;
          lastRetryToken = retryToken;
          start(wanted);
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
          ctx.globalCompositeOperation = 'soft-light';
          ctx.fillStyle = 'rgba(255,26,172,0.35)';
          ctx.fillRect(0, 0, width, height);
        } else {
          const pulse = 0.14 + 0.06 * Math.sin(t * 1.6);
          ctx.strokeStyle = 'rgba(255,26,172,' + pulse.toFixed(3) + ')';
          ctx.lineWidth = 2;
          ctx.strokeRect(width * 0.06, height * 0.08, width * 0.88, height * 0.84);
        }
        ctx.restore();
      },
      destroy() {
        requested = false;
        failed = false;
        stop();
      },
      get status() {
        return errorLabel;
      },
      get hasFailed() {
        return failed;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
