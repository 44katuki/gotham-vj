/**
 * GOTHAM VJ — V2.0 Column 1 (6 fixed layers, drag & drop reordering,
 * A-Y open-tab badges + 1-6 toggle/BG-switch badges, subtle visual backgrounds)
 * and flat Illustrator-style SVG icon library.
 */
(function (GVJ) {
  'use strict';

  const C = GVJ.Ctrl;
  const $ = C.$;

  const LAYOUT_SVGS = {
    un: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.45"/><rect x="6" y="6" width="6" height="6"/></svg>',
    coins: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="1" y="1" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.45"/><rect x="3" y="3" width="4" height="4"/><rect x="11" y="3" width="4" height="4"/><rect x="3" y="11" width="4" height="4"/><rect x="11" y="11" width="4" height="4"/></svg>',
    six: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="2" y="4" width="3.5" height="3.5"/><rect x="7.25" y="4" width="3.5" height="3.5"/><rect x="12.5" y="4" width="3.5" height="3.5"/><rect x="2" y="10.5" width="3.5" height="3.5"/><rect x="7.25" y="10.5" width="3.5" height="3.5"/><rect x="12.5" y="10.5" width="3.5" height="3.5"/></svg>',
    neuf: '<svg viewBox="0 0 18 18" fill="currentColor"><rect x="2" y="2" width="3.5" height="3.5"/><rect x="7.25" y="2" width="3.5" height="3.5"/><rect x="12.5" y="2" width="3.5" height="3.5"/><rect x="2" y="7.25" width="3.5" height="3.5"/><rect x="7.25" y="7.25" width="3.5" height="3.5"/><rect x="12.5" y="7.25" width="3.5" height="3.5"/><rect x="2" y="12.5" width="3.5" height="3.5"/><rect x="7.25" y="12.5" width="3.5" height="3.5"/><rect x="12.5" y="12.5" width="3.5" height="3.5"/></svg>',
  };

  const ANIM_SVGS = {
    fixe: '<svg viewBox="0 0 14 14" fill="currentColor"><rect x="4" y="4" width="6" height="6"/></svg>',
    pulse: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="4.5" y="4.5" width="5" height="5" fill="currentColor"/><rect x="1.5" y="1.5" width="11" height="11"/></svg>',
    flash: '<svg viewBox="0 0 14 14" fill="currentColor"><polygon points="8,1 2,8 7,8 6,13 12,6 7,6"/></svg>',
    derive: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="1,9 4,4 9,10 13,5"/></svg>',
    zoom: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4"><polyline points="1,5 1,1 5,1"/><polyline points="9,1 13,1 13,5"/><polyline points="13,9 13,13 9,13"/><polyline points="5,13 1,13 1,9"/></svg>',
    glitch: '<svg viewBox="0 0 14 14" fill="currentColor"><rect x="1" y="2" width="9" height="2.2"/><rect x="4" y="6" width="9" height="2.2"/><rect x="1" y="10" width="8" height="2.2"/></svg>',
    tourne: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11 7A4 4 0 1 1 8.5 3.3"/><polyline points="8,1 11,3.5 8.5,5.5" fill="currentColor" stroke="none"/></svg>',
    'beat-flip': '<svg viewBox="0 0 14 14" fill="currentColor"><polygon points="1,2 6,7 1,12"/><rect x="6.5" y="1" width="1" height="12" opacity="0.5"/><polygon points="13,2 8,7 13,12" opacity="0.55"/></svg>',
  };

  const TRASH_SVG =
    '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4"><line x1="2" y1="3.5" x2="12" y2="3.5"/><path d="M5 3.5V2h4v1.5"/><path d="M3.5 3.5l.6 8.5h5.8l.6-8.5"/><line x1="6" y1="6" x2="6" y2="10"/><line x1="8" y1="6" x2="8" y2="10"/></svg>';

  const FLOPPY_SVG =
    '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2 2h8l2 2v8H2V2z"/><rect x="4.5" y="2" width="4" height="3.2"/><rect x="4" y="8" width="6" height="4"/></svg>';

  const PLUS_SVG =
    '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="7" y1="2" x2="7" y2="12"/><line x1="2" y1="7" x2="12" y2="7"/></svg>';

  function makeIconBtn(svg, label, title, isMini) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-btn' + (isMini ? ' mini' : '');
    if (title) btn.title = title;
    btn.innerHTML = svg + (label ? '<span>' + label + '</span>' : '');
    return btn;
  }

  function layerStatusText(id) {
    const L = C.state.layers;
    if (id === 'filtres') {
      const f = L.filtres;
      if (!f.enabled) return 'OFF';
      const item = GVJ.FILTER_ITEMS.find((x) => x.id === f.active);
      return (item ? item.label : 'NONE') + ' · ' + C.effectiveBeats(f.auto.everyBeats) + 'B';
    }
    if (id === 'textures') {
      const t = L.textures;
      if (!t.enabled) return 'OFF';
      if (!t.asset) return 'EMPTY';
      return Math.round(t.opacity * 100) + '% · ' + GVJ.ANIM_LABELS[t.anim] + ' · ' + C.effectiveBeats(t.auto.everyBeats) + 'B';
    }
    if (id === 'texte') {
      const x = L.texte;
      if (!x.enabled) return 'OFF';
      return (x.content || 'EMPTY') + ' · ' + GVJ.LAYOUT_LABELS[x.layout];
    }
    if (id === 'symboles') {
      const s = L.symboles;
      if (!s.enabled) return 'OFF';
      if (!s.asset) return 'EMPTY';
      const name = C.assets.name(s.asset).replace(/\.(png|jpg|jpeg|webp)$/i, '').replace(/^GTHM_/, '');
      return name + ' · ' + GVJ.LAYOUT_LABELS[s.layout] + ' · ' + C.effectiveBeats(s.auto.everyBeats) + 'B';
    }
    if (id === 'cyber') {
      const cy = L.cyber;
      if (!cy.enabled) return 'OFF';
      if (!cy.asset) return 'EMPTY';
      const name = C.assets.name(cy.asset).replace(/\.(png|jpg|jpeg|webp)$/i, '');
      return name + ' · ' + C.effectiveBeats(cy.auto.everyBeats) + 'B';
    }
    if (id === 'fond') {
      const fo = L.fond;
      if (!fo.active) return 'BLACK';
      const items = typeof GVJ.fondItemsOf === 'function' ? GVJ.fondItemsOf(C.state) : GVJ.FOND_ITEMS;
      const item = items.find((x) => x.id === fo.active);
      return (item ? item.label : fo.active) + ' · ' + C.effectiveBeats(fo.auto.everyBeats) + 'B';
    }
    return '';
  }

  const FILTERS_GLITCH_SVG =
    '<svg viewBox="0 0 240 120" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
    '<rect x="0" y="6" width="165" height="5" fill="#9A9A9A" opacity="0.55"/>' +
    '<rect x="180" y="6" width="60" height="5" fill="#FFFFFF" opacity="0.7"/>' +
    '<rect x="28" y="16" width="190" height="8" fill="#BBBBBB" opacity="0.45"/>' +
    '<rect x="0" y="29" width="110" height="3" fill="#FFFFFF" opacity="0.8"/>' +
    '<rect x="130" y="29" width="95" height="3" fill="#888888" opacity="0.6"/>' +
    '<rect x="44" y="38" width="196" height="10" fill="#AAAAAA" opacity="0.4"/>' +
    '<rect x="10" y="42" width="76" height="4" fill="#FFFFFF" opacity="0.65"/>' +
    '<rect x="0" y="54" width="215" height="6" fill="#CCCCCC" opacity="0.5"/>' +
    '<rect x="155" y="57" width="85" height="3" fill="#FFFFFF" opacity="0.85"/>' +
    '<rect x="18" y="66" width="140" height="9" fill="#888888" opacity="0.55"/>' +
    '<rect x="172" y="68" width="68" height="5" fill="#DDDDDD" opacity="0.65"/>' +
    '<rect x="0" y="81" width="128" height="4" fill="#FFFFFF" opacity="0.75"/>' +
    '<rect x="142" y="81" width="88" height="4" fill="#999999" opacity="0.55"/>' +
    '<rect x="52" y="91" width="188" height="8" fill="#BBBBBB" opacity="0.48"/>' +
    '<rect x="0" y="104" width="170" height="5" fill="#EEEEEE" opacity="0.6"/>' +
    '<rect x="184" y="104" width="56" height="5" fill="#888888" opacity="0.5"/>' +
    '<rect x="14" y="113" width="210" height="3" fill="#FFFFFF" opacity="0.5"/>' +
    '</svg>';

  function buildCardBg(id) {
    const wrap = document.createElement('div');
    wrap.className = 'layer-card-bg bg-' + id;
    wrap.setAttribute('aria-hidden', 'true');

    if (id === 'filtres') {
      wrap.innerHTML = FILTERS_GLITCH_SVG;
      return wrap;
    }

    if (id === 'texte') {
      const span = document.createElement('span');
      span.className = 'layer-card-bg-text';
      span.textContent = (C.state.layers.texte.content || 'GOTHAM').toUpperCase();
      wrap.appendChild(span);
      return wrap;
    }

    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;

    if (id === 'textures') {
      const overlays = C.assets.list('overlay');
      img.src = overlays.length ? encodeURI(overlays[0].file) : 'assets/overlay/annie-spratt-UR2DMIFuc5c-unsplash.jpg';
    } else if (id === 'symboles') {
      img.src = 'assets/symboles/7.png';
    } else if (id === 'cyber') {
      img.src = 'assets/cyber/CYBER_9.png';
    } else if (id === 'fond') {
      img.src = 'assets/fonds/grunge-inverse.png';
    }
    wrap.appendChild(img);
    return wrap;
  }

  let dragSourceId = null;
  let renderedOrderKey = '';
  let railWired = false;
  let lastOverlayThumbSrc = '';

  function wireRailDelegation(rail) {
    if (railWired) return;
    railWired = true;

    // Instant tab switch on primary mousedown (immune to Autopilot ticks & draggable micro-moves)
    rail.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return;
      if (event.target.closest('.rail-toggle')) return;
      const card = event.target.closest('.rail-tab');
      if (!card || !card.dataset.layerId) return;
      C.setOpenLayer(card.dataset.layerId);
    });

    // Dedicated click delegation for ON/OFF toggle buttons
    rail.addEventListener('click', (event) => {
      const toggle = event.target.closest('.rail-toggle');
      if (!toggle) return;
      event.stopPropagation();
      const card = toggle.closest('.rail-tab');
      if (card && card.dataset.layerId && card.dataset.layerId !== 'fond') {
        C.toggleLayerEnabled(card.dataset.layerId);
      }
    });

    // Delegated HTML5 drag & drop reordering for the 5 movable layers
    rail.addEventListener('dragstart', (event) => {
      const card = event.target.closest('.rail-tab');
      if (!card || !card.dataset.layerId || card.dataset.layerId === 'fond') return;
      dragSourceId = card.dataset.layerId;
      card.classList.add('dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', dragSourceId);
      }
    });

    rail.addEventListener('dragend', () => {
      dragSourceId = null;
      for (const el of rail.querySelectorAll('.rail-tab.dragging, .rail-tab.drag-over')) {
        el.classList.remove('dragging', 'drag-over');
      }
    });

    rail.addEventListener('dragover', (event) => {
      const card = event.target.closest('.rail-tab');
      if (!card || !card.dataset.layerId || card.dataset.layerId === 'fond') return;
      if (!dragSourceId || dragSourceId === card.dataset.layerId) return;
      event.preventDefault();
      for (const el of rail.querySelectorAll('.rail-tab.drag-over')) {
        if (el !== card) el.classList.remove('drag-over');
      }
      card.classList.add('drag-over');
    });

    rail.addEventListener('dragleave', (event) => {
      const card = event.target.closest('.rail-tab');
      if (card && !card.contains(event.relatedTarget)) {
        card.classList.remove('drag-over');
      }
    });

    rail.addEventListener('drop', (event) => {
      const card = event.target.closest('.rail-tab');
      if (!card || !card.dataset.layerId || card.dataset.layerId === 'fond') return;
      event.preventDefault();
      card.classList.remove('drag-over');
      const from = dragSourceId || (event.dataTransfer && event.dataTransfer.getData('text/plain'));
      const targetId = card.dataset.layerId;
      if (from && from !== targetId) {
        C.moveLayer(from, targetId);
      }
    });
  }

  function updateCardInPlace(card, id) {
    const isFond = id === 'fond';
    const cfg = C.state.layers[id];
    const isEnabled = isFond ? true : Boolean(cfg && cfg.enabled);
    const isOpen = C.openLayer === id;

    card.classList.toggle('open', isOpen);
    card.classList.toggle('off', !isEnabled);

    if (!isFond) {
      const toggle = card.querySelector('.rail-toggle');
      if (toggle) {
        const lbl = isEnabled ? 'ON' : 'OFF';
        if (toggle.textContent !== lbl) toggle.textContent = lbl;
        toggle.classList.toggle('active', isEnabled);
      }
    }

    const sub = card.querySelector('.rail-sub');
    if (sub) {
      const nextSub = layerStatusText(id);
      if (sub.textContent !== nextSub) sub.textContent = nextSub;
    }

    if (id === 'texte') {
      const bgTxt = card.querySelector('.layer-card-bg-text');
      const wanted = (C.state.layers.texte.content || 'GOTHAM').toUpperCase();
      if (bgTxt && bgTxt.textContent !== wanted) bgTxt.textContent = wanted;
    } else if (id === 'textures') {
      const overlays = C.assets.list('overlay');
      const src = overlays.length ? encodeURI(overlays[0].file) : 'assets/overlay/annie-spratt-UR2DMIFuc5c-unsplash.jpg';
      if (src !== lastOverlayThumbSrc) {
        lastOverlayThumbSrc = src;
        const img = card.querySelector('.layer-card-bg img');
        if (img) img.src = src;
      }
    }
  }

  function renderLeftRail() {
    const rail = $('left-rail');
    if (!rail) return;
    wireRailDelegation(rail);

    const order = C.state.layerOrder.concat(['fond']);
    const orderKey = order.join(',');

    // Preserve DOM nodes unless layerOrder actually changed (zero click cancellation during ticks!)
    if (orderKey === renderedOrderKey && rail.children.length === order.length) {
      for (let i = 0; i < order.length; i += 1) {
        updateCardInPlace(rail.children[i], order[i]);
      }
      return;
    }

    renderedOrderKey = orderKey;
    rail.textContent = '';

    order.forEach((id) => {
      const isFond = id === 'fond';
      const cfg = C.state.layers[id];
      const isEnabled = isFond ? true : Boolean(cfg && cfg.enabled);
      const isOpen = C.openLayer === id;

      const card = document.createElement('div');
      card.className = 'rail-tab';
      card.dataset.layerId = id;
      card.classList.toggle('open', isOpen);
      card.classList.toggle('off', !isEnabled);
      card.classList.toggle('locked-bottom', isFond);

      if (!isFond) {
        card.draggable = true;
      }

      card.appendChild(buildCardBg(id));
      const scrim = document.createElement('div');
      scrim.className = 'layer-card-scrim';
      scrim.setAttribute('aria-hidden', 'true');
      card.appendChild(scrim);

      const top = document.createElement('div');
      top.className = 'rail-top';

      // Open-tab shortcut badge (A-Y)
      const tabKey = document.createElement('span');
      tabKey.className = 'rail-key' + (isFond ? ' locked' : '');
      tabKey.textContent = (GVJ.LAYER_KEYS && GVJ.LAYER_KEYS[id]) || '';
      tabKey.title = 'OPEN TAB';
      top.appendChild(tabKey);

      // Toggle / BG-switch shortcut badge (1-6)
      const actKey = document.createElement('span');
      actKey.className = 'rail-key rail-key-digit';
      actKey.textContent = (GVJ.LAYER_DIGITS && GVJ.LAYER_DIGITS[id]) || '';
      actKey.title = isFond ? 'SWITCH BG' : 'TOGGLE ON/OFF';
      top.appendChild(actKey);

      const name = document.createElement('span');
      name.className = 'rail-name';
      name.textContent = GVJ.LAYER_LABELS[id];
      top.appendChild(name);

      if (!isFond) {
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'rail-toggle';
        toggle.textContent = isEnabled ? 'ON' : 'OFF';
        toggle.classList.toggle('active', isEnabled);
        top.appendChild(toggle);
      }

      const sub = document.createElement('div');
      sub.className = 'rail-sub';
      sub.textContent = layerStatusText(id);

      card.appendChild(top);
      card.appendChild(sub);
      rail.appendChild(card);
    });
  }

  C.Icons = {
    LAYOUT_SVGS: LAYOUT_SVGS,
    ANIM_SVGS: ANIM_SVGS,
    TRASH_SVG: TRASH_SVG,
    FLOPPY_SVG: FLOPPY_SVG,
    PLUS_SVG: PLUS_SVG,
    makeIconBtn: makeIconBtn,
  };
  C.renderLeftRail = renderLeftRail;
})(window.GVJ = window.GVJ || {});
