/**
 * GOTHAM VJ — contrôleur.
 *
 * Seule source de vérité de l'état : chaque action est appliquée localement,
 * persistée, puis diffusée à la live (patch + snapshot périodique).
 * Aucun rendu de scène : uniquement des vignettes statiques.
 *
 * Raccourcis : 1-5 scènes, Espace lecture/pause, B blackout, F freeze,
 * T champ texte, 0 aucun logo/symbole.
 */
(function (GVJ) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SNAPSHOT_MS = 2000;
  const METER_MS = 50;

  let state = GVJ.loadPersisted() || GVJ.defaultState();
  const assets = new GVJ.Assets();
  const audio = new GVJ.Audio.FileModule($('audio-host'));
  const bus = new GVJ.SyncBus('controller', {
    onMessage: handleMessage,
    onMode: () => updateStatus(),
  });

  /** @type {Array<{id:string, node:HTMLElement}>} */
  let sceneCards = [];
  /** @type {Record<string, HTMLElement>} */
  const layerControls = Object.create(null);
  let lastMeter = 0;
  let lastSnapshot = 0;
  let audioSyncLock = false;
  let textInput = null;

  // --- État ---------------------------------------------------------------

  /**
   * Applique une action : état local, persistance, diffusion.
   * @param {any} patch
   * @param {{snapshot?: boolean}} [options]
   */
  function commit(patch, options) {
    state.v += 1;
    GVJ.applyPatch(state, patch);
    GVJ.saveState(state);
    bus.send({ type: 'patch', v: state.v, patch: patch });
    if (options && options.snapshot) sendSnapshot();
    syncUI();
  }

  function sendSnapshot() {
    bus.send({ type: 'snapshot', state: state });
    lastSnapshot = performance.now();
  }

  /** @param {any} msg */
  function handleMessage(msg) {
    if (msg.type === 'hello' || msg.type === 'probe') {
      sendSnapshot();
      return;
    }
    if (msg.type === 'snapshot') {
      // Une live ne pousse jamais d'état : on ignore pour rester maître.
      return;
    }
  }

  // --- Construction de l'interface ----------------------------------------

  function buildScenes() {
    const list = $('scene-list');
    list.textContent = '';
    sceneCards = [];
    const ids = GVJ.Scenes.ids();
    ids.forEach((id, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'scene-card';
      card.dataset.scene = id;

      const thumb = document.createElement('canvas');
      thumb.width = 192;
      thumb.height = 108;
      thumb.className = 'scene-thumb';

      const meta = document.createElement('span');
      meta.className = 'scene-meta';
      const name = document.createElement('strong');
      name.textContent = GVJ.Scenes.nameOf(id);
      const key = document.createElement('em');
      key.textContent = String(index + 1);
      meta.appendChild(name);
      meta.appendChild(key);

      card.appendChild(thumb);
      card.appendChild(meta);
      card.addEventListener('click', () => selectScene(id));
      list.appendChild(card);
      sceneCards.push({ id: id, node: card });
      renderThumb(thumb, id);
    });
  }

  /**
   * Mini-rendu statique d'une scène (aucune boucle, aucun impact sur la live).
   * @param {HTMLCanvasElement} canvas
   * @param {string} id
   */
  function renderThumb(canvas, id) {
    try {
      const ctx = canvas.getContext('2d');
      const scene = GVJ.Scenes.create(id, ctx, canvas, assets, 2);
      scene.resize(192, 108);
      scene.update(0.016, null, state, 1.2);
      scene.update(0.2, null, state, 2.1);
      scene.draw(ctx, state);
      scene.destroy();
    } catch (error) {
      console.warn('[gotham-vj] vignette ' + id + ' :', error);
    }
  }

  function labelOf(entry) {
    if (entry.type === 'symbole') return entry.id.replace('sym-', '');
    return entry.name
      .replace(/^GTHM_/, '')
      .replace(/^LOGO /, '')
      .replace(/\.png$/i, '')
      .replace(/_/g, ' ');
  }

  /**
   * @param {string} layer logo|symbol
   * @param {HTMLElement} container
   */
  function buildAssetGrid(layer, container) {
    container.textContent = '';
    const type = layer === 'logo' ? 'logo' : 'symbole';
    const entries = assets.list(type);
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Aucun asset — lancer tools/fetch-assets.ps1';
      container.appendChild(empty);
      return;
    }
    for (const entry of entries) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.asset = entry.id;
      chip.title = entry.name;
      const info = assets.info(entry.id);
      // Un logo noir sur fond transparent serait invisible sur la puce sombre.
      if (info.alpha && info.dark) chip.classList.add('dark');
      const img = assets.image(entry.id);
      if (img) {
        const thumb = document.createElement('img');
        thumb.src = encodeURI(entry.file);
        thumb.alt = entry.name;
        chip.appendChild(thumb);
      } else {
        const missing = document.createElement('span');
        missing.className = 'chip-missing';
        missing.textContent = labelOf(entry);
        chip.appendChild(missing);
      }
      const caption = document.createElement('span');
      caption.className = 'chip-label';
      caption.textContent = labelOf(entry);
      chip.appendChild(caption);
      chip.addEventListener('click', () => toggleLayer(layer, entry.id));
      container.appendChild(chip);
    }
  }

  /**
   * @param {string} layer logo|symbol
   * @param {HTMLElement} container
   */
  function buildLayerControls(layer, container) {
    container.textContent = '';

    const posRow = document.createElement('div');
    posRow.className = 'ctl-row';
    const posLabel = document.createElement('span');
    posLabel.className = 'ctl-label';
    posLabel.textContent = 'POSITION';
    posRow.appendChild(posLabel);
    for (const pos of GVJ.POSITIONS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pos-btn';
      button.dataset.pos = pos;
      button.title = pos;
      button.textContent = pos === 'center' ? '●' : pos === 'tl' ? '↖' : pos === 'tr' ? '↗' : pos === 'bl' ? '↙' : '↘';
      button.addEventListener('click', () => {
        const patch = {};
        patch[layer] = { pos: pos };
        commit(patch);
      });
      posRow.appendChild(button);
    }
    container.appendChild(posRow);

    container.appendChild(
      makeSlider(layer + '-scale', 'ÉCHELLE', state[layer].scale, 0.05, 1.2, 0.01, (value) => {
        const patch = {};
        patch[layer] = { scale: value };
        commit(patch);
      }),
    );
    container.appendChild(
      makeSlider(layer + '-opacity', 'OPACITÉ', state[layer].opacity, 0, 1, 0.01, (value) => {
        const patch = {};
        patch[layer] = { opacity: value };
        commit(patch);
      }),
    );
    layerControls[layer] = container;
  }

  function makeSlider(id, label, value, min, max, step, onInput) {
    const wrap = document.createElement('label');
    wrap.className = 'slider';
    const head = document.createElement('span');
    head.className = 'slider-head';
    const name = document.createElement('span');
    name.textContent = label;
    const output = document.createElement('output');
    output.id = id + '-out';
    output.textContent = formatValue(value, step);
    head.appendChild(name);
    head.appendChild(output);

    const input = document.createElement('input');
    input.type = 'range';
    input.id = id;
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.addEventListener('input', () => {
      const next = Number(input.value);
      output.textContent = formatValue(next, step);
      onInput(next);
    });

    wrap.appendChild(head);
    wrap.appendChild(input);
    return wrap;
  }

  function formatValue(value, step) {
    return step < 0.1 ? value.toFixed(2) : String(Math.round(value));
  }

  function buildPresets() {
    const container = $('text-presets');
    container.textContent = '';
    for (const preset of GVJ.TEXT_PRESETS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'preset';
      button.dataset.preset = preset;
      button.textContent = preset;
      button.addEventListener('click', () => {
        commit({ text: { content: preset, preset: preset } });
      });
      container.appendChild(button);
    }
  }

  // --- Actions -------------------------------------------------------------

  /** @param {string} id */
  function selectScene(id) {
    if (state.scene.id === id) return;
    commit({ scene: { id: id, prev: state.scene.id } }, { snapshot: true });
  }

  /**
   * @param {string} layer
   * @param {string} assetId
   */
  function toggleLayer(layer, assetId) {
    const patch = {};
    if (state[layer].asset === assetId) patch[layer] = { asset: null };
    else patch[layer] = { asset: assetId };
    commit(patch);
  }

  function clearLayers() {
    commit({ logo: { asset: null }, symbol: { asset: null } });
  }

  function togglePlay() {
    if (!audio.audio || !audio.audio.src) {
      $('file-input').click();
      return;
    }
    if (audio.playing) {
      audio.pause();
      commit({ audio: { playing: false } });
    } else {
      audio.play().then(() => commit({ audio: { playing: true } }));
    }
  }

  function toggleBlackout() {
    commit({ master: { blackout: !state.master.blackout } });
  }

  function toggleFreeze() {
    commit({ master: { freeze: !state.master.freeze } });
  }

  function manualFlash() {
    bus.send({ type: 'flash' });
  }

  // --- Rendu de l'interface ------------------------------------------------

  function syncUI() {
    for (const card of sceneCards) {
      card.node.classList.toggle('active', card.id === state.scene.id);
    }
    for (const layer of ['logo', 'symbol']) {
      const container = document.getElementById(layer + '-grid');
      if (container) {
        for (const chip of container.querySelectorAll('.chip')) {
          chip.classList.toggle('active', chip.getAttribute('data-asset') === state[layer].asset);
        }
      }
      const controls = layerControls[layer];
      if (controls) {
        for (const button of controls.querySelectorAll('.pos-btn')) {
          button.classList.toggle('active', button.getAttribute('data-pos') === state[layer].pos);
        }
        const scale = document.getElementById(layer + '-scale');
        const scaleOut = document.getElementById(layer + '-scale-out');
        const opacity = document.getElementById(layer + '-opacity');
        const opacityOut = document.getElementById(layer + '-opacity-out');
        if (scale && document.activeElement !== scale) {
          scale.value = String(state[layer].scale);
          if (scaleOut) scaleOut.textContent = formatValue(state[layer].scale, 0.01);
        }
        if (opacity && document.activeElement !== opacity) {
          opacity.value = String(state[layer].opacity);
          if (opacityOut) opacityOut.textContent = formatValue(state[layer].opacity, 0.01);
        }
      }
    }

    if (textInput && document.activeElement !== textInput) textInput.value = state.text.content;
    for (const preset of document.querySelectorAll('.preset')) {
      preset.classList.toggle('active', preset.getAttribute('data-preset') === state.text.preset);
    }

    const blackout = $('blackout');
    blackout.classList.toggle('active', state.master.blackout);
    blackout.setAttribute('aria-pressed', String(state.master.blackout));
    const freeze = $('freeze');
    freeze.classList.toggle('active', state.master.freeze);
    freeze.setAttribute('aria-pressed', String(state.master.freeze));

    const play = $('play');
    play.textContent = state.audio.playing ? 'PAUSE' : 'PLAY';
    play.classList.toggle('active', state.audio.playing);

    const loop = $('loop');
    loop.classList.toggle('active', state.audio.loop);
    loop.setAttribute('aria-pressed', String(state.audio.loop));

    const reactivity = $('reactivity');
    if (document.activeElement !== reactivity) reactivity.value = String(state.reactivity);
    $('reactivity-out').textContent = String(state.reactivity);

    $('audio-name').textContent = audio.sourceLabel;
  }

  function updateStatus() {
    const channel = bus.mode === 'channel';
    const peer = bus.hasPeer();
    $('sync-status').textContent = channel ? 'sync : canal direct' : 'sync : repli localStorage';
    $('sync-status').classList.toggle('warn', !channel);
    $('peer-status').textContent = peer ? 'live connectée' : 'live absente';
    $('peer-status').classList.toggle('warn', !peer);
  }

  function updateBanner() {
    const message = assets.missingLabel();
    const banner = $('banner');
    banner.textContent = message;
    banner.classList.toggle('visible', Boolean(message));
  }

  function updateMeters(frame) {
    const level = Math.min(1, frame.level || 0);
    $('level-bar').style.transform = 'scaleX(' + level.toFixed(3) + ')';
    $('gauge-bass').style.transform = 'scaleY(' + Math.min(1, frame.bass || 0).toFixed(3) + ')';
    $('gauge-mid').style.transform = 'scaleY(' + Math.min(1, frame.mid || 0).toFixed(3) + ')';
    $('gauge-high').style.transform = 'scaleY(' + Math.min(1, frame.high || 0).toFixed(3) + ')';
  }

  // --- Câblage -------------------------------------------------------------

  function wire() {
    $('file-input').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      audio.setLoop(state.audio.loop);
      audio.onEnded = () => {
        commit({ audio: { playing: false } });
        syncUI();
      };
      audio.load(file).then(() => {
        commit({ audio: { playing: audio.playing } });
        syncUI();
      });
      event.target.value = '';
    });

    $('load-audio').addEventListener('click', () => $('file-input').click());
    $('play').addEventListener('click', togglePlay);
    $('loop').addEventListener('click', () => {
      const next = !state.audio.loop;
      audio.setLoop(next);
      commit({ audio: { loop: next } });
    });
    $('blackout').addEventListener('click', toggleBlackout);
    $('freeze').addEventListener('click', toggleFreeze);
    $('flash').addEventListener('click', manualFlash);

    $('reactivity').addEventListener('input', (event) => {
      const value = Number(event.target.value);
      $('reactivity-out').textContent = String(value);
      commit({ reactivity: value });
    });

    $('text-input').addEventListener('input', (event) => {
      commit({ text: { content: event.target.value, preset: null } });
    });

    document.addEventListener('keydown', (event) => {
      const target = event.target;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if (event.key === 'Escape') target.blur();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key >= '1' && event.key <= '5') {
        const index = Number(event.key) - 1;
        const ids = GVJ.Scenes.ids();
        if (ids[index]) {
          selectScene(ids[index]);
          event.preventDefault();
        }
        return;
      }
      if (event.key === '0') {
        clearLayers();
        return;
      }
      const key = event.key.toLowerCase();
      if (key === ' ') {
        togglePlay();
        event.preventDefault();
      } else if (key === 'b') {
        toggleBlackout();
      } else if (key === 'f') {
        toggleFreeze();
      } else if (key === 't') {
        textInput.focus();
        textInput.select();
        event.preventDefault();
      }
    });
  }

  // --- Boucle audio --------------------------------------------------------

  function pump(now) {
    window.requestAnimationFrame(pump);

    if (now - lastSnapshot > SNAPSHOT_MS) sendSnapshot();

    if (!audio.playing) {
      if (state.audio.playing && !audioSyncLock) {
        audioSyncLock = true;
        commit({ audio: { playing: false } });
        audioSyncLock = false;
      }
      return;
    }
    const frame = audio.getFrame();
    bus.send({ type: 'audio', f: frame });
    if (now - lastMeter >= METER_MS) {
      lastMeter = now;
      updateMeters(frame);
    }
  }

  // --- Démarrage -----------------------------------------------------------

  textInput = $('text-input');
  assets.read();
  buildPresets();
  buildAssetGrid('logo', $('logo-grid'));
  buildAssetGrid('symbol', $('symbol-grid'));
  buildLayerControls('logo', $('logo-controls'));
  buildLayerControls('symbol', $('symbol-controls'));
  buildScenes();
  bus.start();
  wire();
  syncUI();
  updateBanner();

  // Un snapshot tout de suite : la live ouverte avant le contrôleur se recale.
  sendSnapshot();

  assets.load().then(() => {
    // Les vignettes et les puces ont besoin des images : second passage.
    buildAssetGrid('logo', $('logo-grid'));
    buildAssetGrid('symbol', $('symbol-grid'));
    for (const card of sceneCards) {
      const canvas = card.node.querySelector('.scene-thumb');
      if (canvas) renderThumb(canvas, card.id);
    }
    updateBanner();
    syncUI();
  });

  // Point d'entrée de diagnostic (console, tests).
  window.GVJ_CONTROLLER = {
    get state() {
      return state;
    },
    bus: bus,
    audio: audio,
    assets: assets,
    commit: commit,
    selectScene: selectScene,
  };

  window.requestAnimationFrame(pump);
  window.setInterval(updateStatus, 500);
  window.addEventListener('beforeunload', () => GVJ.saveState(state));
})(window.GVJ = window.GVJ || {});
