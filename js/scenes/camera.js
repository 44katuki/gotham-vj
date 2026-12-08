/**
 * GOTHAM VJ — fond 6 : CAMÉRA.
 *
 * Retransmet une caméra dans le cadre : webcam du portable ou caméra branchée,
 * au choix de l'opérateur. Le flux démarre seulement quand ce fond est actif
 * (jamais au chargement, jamais pour une vignette du contrôleur), et s'arrête
 * dès qu'on change de fond : la webcam ne reste pas allumée toute la soirée.
 *
 * Chrome et Edge autorisent `getUserMedia` en `file://` ; une fenêtre demande
 * l'autorisation au premier lancement. Refus ou absence de caméra : le fond
 * reste noir, l'application ne casse pas.
 */
(function (GVJ) {
  'use strict';

  GVJ.Scenes.define('camera', 'CAMÉRA', function () {
    let width = 0;
    let height = 0;
    let video = null;
    let stream = null;
    let requested = false;
    let errorLabel = '';
    let deviceId = '';
    let t = 0;

    function stop() {
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
      }
      stream = null;
      requested = false;
      if (video) {
        video.srcObject = null;
        video.remove();
        video = null;
      }
    }

    function start(device) {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
        errorLabel = 'caméra non disponible dans ce navigateur';
        return;
      }
      stop();
      requested = true;
      const constraints = {
        audio: false,
        video: device
          ? { deviceId: { exact: device }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { width: { ideal: 1280 }, height: { ideal: 720 } },
      };
      navigator.mediaDevices
        .getUserMedia(constraints)
        .then((next) => {
          stream = next;
          video = document.createElement('video');
          video.playsInline = true;
          video.muted = true;
          video.autoplay = true;
          video.srcObject = next;
          video.play().catch(() => {});
          errorLabel = '';
        })
        .catch((error) => {
          errorLabel = error && error.name === 'NotAllowedError' ? 'accès refusé' : 'pas de caméra';
          requested = false;
        });
    }

    return {
      init() {},
      resize(w, h) {
        width = w;
        height = h;
      },
      update(dt, audio, state, time) {
        t = time;
        const wanted = (state && state.camera && state.camera.deviceId) || '';
        if (GVJ.THUMBNAIL) return;
        if (!requested || wanted !== deviceId) {
          deviceId = wanted;
          start(wanted);
        }
        if (video && video.readyState >= 2 && video.paused) video.play().catch(() => {});
      },
      draw(ctx) {
        if (!width || !height) return;
        ctx.save();
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);
        if (video && video.readyState >= 2) {
          // Cadrage « cover » : on remplit le cadre sans déformer l'image.
          const vw = video.videoWidth || 1280;
          const vh = video.videoHeight || 720;
          const ratio = Math.max(width / vw, height / vh);
          const dw = vw * ratio;
          const dh = vh * ratio;
          ctx.drawImage(video, (width - dw) / 2, (height - dh) / 2, dw, dh);
          // Correction couleur GOTHAM : contraste dur, dominante rose légère.
          ctx.globalCompositeOperation = 'soft-light';
          ctx.fillStyle = 'rgba(255,26,172,0.35)';
          ctx.fillRect(0, 0, width, height);
        } else {
          // Aucun flux : un cadre discret plutôt qu'un écran muet.
          const pulse = 0.08 + 0.03 * Math.sin(t * 1.6);
          ctx.strokeStyle = 'rgba(255,26,172,' + pulse.toFixed(3) + ')';
          ctx.lineWidth = 2;
          ctx.strokeRect(width * 0.06, height * 0.08, width * 0.88, height * 0.84);
        }
        ctx.restore();
      },
      destroy() {
        stop();
      },
      /** Diagnostic pour le contrôleur (raison d'un échec caméra). */
      get status() {
        return errorLabel;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
