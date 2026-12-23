/**
 * GOTHAM VJ — persistent CAMERA background V2.0 (GVJ.CameraPool singleton).
 *
 * - Single persistent MediaStream + DOM-attached hidden <video> per window
 *   (survives BG switches, Autopilot cuts, and SceneManager rebuilds with ZERO re-prompt).
 * - Strict `inFlight` concurrency lock: never fires overlapping `getUserMedia()` calls.
 * - Never restarts an already-active stream on passive state/UI updates.
 * - Fallback to `{ video: true, audio: false }` ONLY on `OverconstrainedError`
 *   (never retries `NotReadableError` / `NotAllowedError` in a loop).
 * - Releases cleanly ONLY on explicit user camera disable, device change, live handoff,
 *   or `beforeunload`.
 */
(function (GVJ) {
  'use strict';

  function mapCameraError(name) {
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 'CAM DENIED';
    if (name === 'NotReadableError' || name === 'AbortError') return 'CAM BUSY';
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'NO CAMERA';
    if (name === 'NotSupportedError') return 'NO CAMERA API';
    return 'CAM ERROR';
  }

  const pool = (function createCameraPool() {
    let stream = null;
    let video = null;
    let inFlight = false;
    let startedOnce = false;
    let failed = false;
    let errorName = '';
    let status = 'IDLE';
    let requestGen = 0;
    let lastRetryToken = -1;
    const listeners = [];

    function notify(eventType) {
      for (let i = 0; i < listeners.length; i += 1) {
        try {
          listeners[i](eventType, pool);
        } catch (err) {}
      }
    }

    function hasActiveStream() {
      if (!stream || !stream.active) return false;
      const tracks = typeof stream.getVideoTracks === 'function' ? stream.getVideoTracks() : [];
      for (let i = 0; i < tracks.length; i += 1) {
        if (tracks[i].readyState === 'live') return true;
      }
      return false;
    }

    function ensureVideoElement() {
      if (!video) {
        video = document.createElement('video');
        video.playsInline = true;
        video.muted = true;
        video.autoplay = true;
        video.setAttribute('playsinline', '');
        video.setAttribute('muted', '');
        video.setAttribute('aria-hidden', 'true');
        video.style.position = 'fixed';
        video.style.left = '-10px';
        video.style.top = '-10px';
        video.style.width = '1px';
        video.style.height = '1px';
        video.style.opacity = '0';
        video.style.pointerEvents = 'none';
        video.style.zIndex = '-1';
      }
      if (!video.isConnected) {
        const host = document.body || document.documentElement;
        if (host) host.appendChild(video);
      }
      return video;
    }

    function stopMediaOnly() {
      if (stream) {
        const tracks = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
        for (let i = 0; i < tracks.length; i += 1) {
          try {
            tracks[i].stop();
          } catch (err) {}
        }
      }
      stream = null;
      if (video) {
        try {
          video.pause();
        } catch (err) {}
        video.srcObject = null;
        try {
          video.remove();
        } catch (err) {}
        video = null;
      }
    }

    function ensurePlaying() {
      if (!video || failed || !hasActiveStream()) return;
      if (!video.isConnected) {
        const host = document.body || document.documentElement;
        if (host) host.appendChild(video);
      }
      if (video.paused && video.readyState >= 1) {
        const p = video.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    }

    function attachStream(nextStream, gen) {
      if (gen !== requestGen || GVJ.CAM_PAUSED_FOR_LIVE) {
        const tracks = typeof nextStream.getTracks === 'function' ? nextStream.getTracks() : [];
        for (let i = 0; i < tracks.length; i += 1) {
          try {
            tracks[i].stop();
          } catch (err) {}
        }
        if (gen === requestGen) inFlight = false;
        return;
      }

      if (stream && stream !== nextStream) {
        const oldTracks = typeof stream.getTracks === 'function' ? stream.getTracks() : [];
        for (let i = 0; i < oldTracks.length; i += 1) {
          try {
            oldTracks[i].stop();
          } catch (err) {}
        }
      }

      stream = nextStream;
      const vTracks = typeof nextStream.getVideoTracks === 'function' ? nextStream.getVideoTracks() : [];
      if (vTracks[0] && typeof vTracks[0].addEventListener === 'function') {
        vTracks[0].addEventListener('ended', () => {
          if (stream !== nextStream) return;
          stopMediaOnly();
          failed = true;
          errorName = 'EndedError';
          status = 'NO CAMERA';
          inFlight = false;
          notify('ended');
        });
      }

      const el = ensureVideoElement();
      el.srcObject = nextStream;

      const startPlayback = () => {
        if (gen !== requestGen || stream !== nextStream || !video) return;
        const p = video.play();
        if (p && typeof p.catch === 'function') {
          p.catch((playErr) => {
            console.warn('[gotham-vj] camera play():', (playErr && playErr.name) || 'Error', (playErr && playErr.message) || '');
          });
        }
      };

      if (el.readyState >= 1) {
        startPlayback();
      } else {
        el.addEventListener('loadedmetadata', startPlayback, { once: true });
        startPlayback();
      }

      failed = false;
      errorName = '';
      status = 'LIVE';
      inFlight = false;
      startedOnce = true;
      notify('live');
    }

    function failWith(error) {
      const name = (error && error.name) || 'Error';
      const msg = (error && error.message) || '';
      console.warn('[gotham-vj] camera:', name, msg);
      failed = true;
      errorName = name;
      status = mapCameraError(name);
      inFlight = false;
      startedOnce = true;
      notify('error');
    }

    function doGetUserMedia(localId, gen) {
      if (gen !== requestGen || GVJ.CAM_PAUSED_FOR_LIVE) {
        if (gen === requestGen) inFlight = false;
        return;
      }
      const constraints = {
        video: localId ? { deviceId: { ideal: localId } } : true,
        audio: false,
      };
      navigator.mediaDevices
        .getUserMedia(constraints)
        .then((nextStream) => attachStream(nextStream, gen))
        .catch((error) => {
          if (gen !== requestGen) return;
          const name = (error && error.name) || '';
          if (name === 'OverconstrainedError' && localId) {
            console.warn('[gotham-vj] camera: OverconstrainedError, fallback to default camera');
            return navigator.mediaDevices
              .getUserMedia({ video: true, audio: false })
              .then((nextStream) => attachStream(nextStream, gen))
              .catch((fallbackErr) => {
                if (gen === requestGen) failWith(fallbackErr);
              });
          }
          failWith(error);
        });
    }

    function request(wantedId, wantedLabel, opts) {
      const forceRestart = Boolean(opts && opts.forceRestart);

      if (GVJ.CAM_PAUSED_FOR_LIVE) {
        if (hasActiveStream() || inFlight || status !== 'CAM ON LIVE') release('live');
        return;
      }

      // Strict concurrency lock: never fire two getUserMedia() calls simultaneously
      if (inFlight) return;

      // Never restart an already-active camera stream passively
      if (!forceRestart && hasActiveStream()) {
        ensurePlaying();
        return;
      }

      // Never auto-loop after an error (wait for explicit user action)
      if (!forceRestart && startedOnce && failed) return;

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        failWith({ name: 'NotSupportedError', message: 'navigator.mediaDevices.getUserMedia unavailable' });
        return;
      }

      if (forceRestart) {
        stopMediaOnly();
      }

      inFlight = true;
      failed = false;
      errorName = '';
      status = 'STARTING';
      startedOnce = true;
      requestGen += 1;
      const gen = requestGen;
      notify('starting');

      const hasTarget = Boolean(wantedId || wantedLabel);
      if (!hasTarget || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
        doGetUserMedia(wantedId || '', gen);
        return;
      }

      navigator.mediaDevices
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
        .then((localId) => {
          doGetUserMedia(localId, gen);
        });
    }

    function release(reason) {
      requestGen += 1;
      inFlight = false;
      startedOnce = false;
      failed = false;
      errorName = '';
      status = reason === 'live' ? 'CAM ON LIVE' : 'IDLE';
      stopMediaOnly();
      notify('release');
    }

    function clearLivePause() {
      if (status === 'CAM ON LIVE') {
        status = 'IDLE';
        startedOnce = false;
        failed = false;
        errorName = '';
        notify('resume');
      }
    }

    function consumeRetryToken(token) {
      if (lastRetryToken === -1) {
        lastRetryToken = token;
        return false;
      }
      if (token !== lastRetryToken) {
        lastRetryToken = token;
        return true;
      }
      return false;
    }

    function syncRetryToken(token) {
      lastRetryToken = token;
    }

    function onChange(fn) {
      if (typeof fn !== 'function') return function () {};
      listeners.push(fn);
      return function unsubscribe() {
        const idx = listeners.indexOf(fn);
        if (idx !== -1) listeners.splice(idx, 1);
      };
    }

    window.addEventListener('beforeunload', () => {
      release('unload');
    });

    return {
      request: request,
      release: release,
      clearLivePause: clearLivePause,
      hasActiveStream: hasActiveStream,
      ensurePlaying: ensurePlaying,
      consumeRetryToken: consumeRetryToken,
      syncRetryToken: syncRetryToken,
      onChange: onChange,
      get video() {
        return video;
      },
      get stream() {
        return stream;
      },
      get inFlight() {
        return inFlight;
      },
      get failed() {
        return failed;
      },
      get errorName() {
        return errorName;
      },
      get status() {
        return status;
      },
      get isLive() {
        return Boolean(hasActiveStream() && video && video.readyState >= 2);
      },
    };
  })();

  GVJ.CameraPool = pool;

  GVJ.Scenes.define('camera', 'CAMERA', function () {
    let width = 0;
    let height = 0;
    let lastWantedId = '';
    let lastWantedLabel = '';

    return {
      init() {},
      resize(w, h) {
        width = w;
        height = h;
      },
      update(dt, audio, state) {
        if (GVJ.STATIC_THUMB) return;

        // Windows anti-conflict: release preview stream immediately when live.html owns the webcam
        if (GVJ.CAM_PAUSED_FOR_LIVE) {
          if (pool.hasActiveStream() || pool.inFlight || pool.status !== 'CAM ON LIVE') {
            pool.release('live');
          }
          return;
        }
        if (pool.status === 'CAM ON LIVE') {
          pool.clearLivePause();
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

        lastWantedId = wantedId;
        lastWantedLabel = wantedLabel;

        // Only explicit user action (device switch in <select> or ALLOW/RETRY click) bumps retryToken
        const explicitAction = pool.consumeRetryToken(retryToken);

        if (explicitAction) {
          pool.request(wantedId, wantedLabel, { forceRestart: true });
        } else if (!pool.hasActiveStream() && !pool.inFlight && !pool.failed) {
          pool.request(wantedId, wantedLabel, { forceRestart: false });
        } else {
          pool.ensurePlaying();
        }
      },
      draw(ctx) {
        if (!width || !height) return;
        ctx.save();
        ctx.fillStyle = GVJ.PALETTE.black;
        ctx.fillRect(0, 0, width, height);

        if (GVJ.CAM_PAUSED_FOR_LIVE || pool.status === 'CAM ON LIVE') {
          ctx.fillStyle = '#9A9A9A';
          ctx.font = '700 10px "Gotham", "Helvetica Neue", Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('CAM ON LIVE', width / 2, height / 2);
          ctx.restore();
          return;
        }

        const v = pool.video;
        if (v && v.readyState >= 2 && v.videoWidth > 0) {
          const vw = v.videoWidth || 1280;
          const vh = v.videoHeight || 720;
          const ratio = Math.max(width / vw, height / vh);
          const dw = vw * ratio;
          const dh = vh * ratio;
          ctx.drawImage(v, (width - dw) / 2, (height - dh) / 2, dw, dh);
        } else if (GVJ.IS_CONTROLLER_PREVIEW && pool.failed && pool.status) {
          ctx.fillStyle = '#9A9A9A';
          ctx.font = '700 10px "Gotham", "Helvetica Neue", Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(pool.status, width / 2, height / 2);
        }
        ctx.restore();
      },
      retryNow() {
        pool.request(lastWantedId, lastWantedLabel, { forceRestart: true });
      },
      destroy() {
        // Intentionally keep GVJ.CameraPool alive across BG switches & rebuilds (zero re-prompt)
      },
      get status() {
        return pool.status;
      },
      get errorName() {
        return pool.errorName;
      },
      get hasFailed() {
        return pool.failed;
      },
      get isLive() {
        return pool.isLive;
      },
    };
  });
})(window.GVJ = window.GVJ || {});
