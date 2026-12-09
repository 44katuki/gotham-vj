/**
 * GOTHAM VJ — V2.0 : colonne gauche (6 calques fixes du haut vers le bas,
 * drag & drop HTML5 natif + flèches ↑/↓, ON/OFF direct, touches A Z E R T)
 * et bibliothèque d'icônes SVG plates façon Illustrator.
 */
(function (GVJ) {
  'use strict';

  const C = GVJ.Ctrl;
  const $ = C.$;
  const AZERTY_KEYS = ['A', 'Z', 'E', 'R', 'T'];

  // --- Bibliothèque d'icônes SVG plates façon Illustrator ------------------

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
    defile: '<svg viewBox="0 0 14 14" fill="currentColor"><rect x="1" y="5" width="3" height="4" opacity="0.35"/><rect x="5.5" y="5" width="3" height="4" opacity="0.65"/><rect x="10" y="4" width="3" height="6"/></svg>',
    tourne: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11 7A4 4 0 1 1 8.5 3.3"/><polyline points="8,1 11,3.5 8.5,5.5" fill="currentColor" stroke="none"/></svg>',
    'beat-flip': '<svg viewBox="0 0 14 14" fill="currentColor"><polygon points="1,2 6,7 1,12"/><rect x="6.5" y="1" width="1" height="12" opacity="0.5"/><polygon points="13,2 8,7 13,12" opacity="0.55"/></svg>',
  };

  const TRASH_SVG =
    '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4"><line x1="2" y1="3.5" x2="12" y2="3.5"/><path d="M5 3.5V2h4v1.5"/><path d="M3.5 3.5l.6 8.5h5.8l.6-8.5"/><line x1="6" y1="6" x2="6" y2="10"/><line x1="8" y1="6" x2="8" y2="10"/></svg>';

  const PLUS_SVG =
    '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="7" y1="2" x2="7" y2="12"/><line x1="2" y1="7" x2="12" y2="7"/></svg>';

  const CLOSE_SVG =
    '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="2.5" y1="2.5" x2="11.5" y2="11.5"/><line x1="11.5" y1="2.5" x2="2.5" y2="11.5"/></svg>';

  function makeIconBtn(svg, label, title, isMini) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'icon-btn' + (isMini ? ' mini' : '');
    if (title) btn.title = title;
    btn.innerHTML = svg + (label ? '<span>' + label + '</span>' : '');
    return btn;
  }

  // --- Micro-statut de chaque calque dans la colonne gauche ----------------

  function layerStatusText(id) {
    const L = C.state.layers;
    if (id === 'filtres') {
      const f = L.filtres;
      if (!f.enabled) return 'COUPÉ';
      const item = GVJ.FILTER_ITEMS.find((x) => x.id === f.active);
      return (item ? item.label : 'AUCUN') + ' · ' + C.effectiveBeats(f.auto.everyBeats) + 'B';
    }
    if (id === 'textures') {
      const t = L.textures;
      if (!t.enabled) return 'COUPÉ';
      return Math.round(t.opacity * 100) + ' % · ' + GVJ.ANIM_LABELS[t.anim] + ' · ' + C.effectiveBeats(t.auto.everyBeats) + 'B';
    }
    if (id === 'texte') {
      const x = L.texte;
      if (!x.enabled) return x.content ? 'MASQUÉ' : 'VIDE';
      return (x.content || 'VIDE') + ' · G' + GVJ.LAYOUT_LABELS[x.layout];
    }
    if (id === 'symboles') {
      const s = L.symboles;
      if (!s.enabled) return 'COUPÉ';
      const name = C.assets.name(s.asset).replace(/\.(png|jpg|jpeg|webp)$/i, '').replace(/^GTHM_/, '');
      return name + ' · G' + GVJ.LAYOUT_LABELS[s.layout] + ' · ' + C.effectiveBeats(s.auto.everyBeats) + 'B';
    }
    if (id === 'cyber') {
      const cy = L.cyber;
      if (!cy.enabled) return 'COUPÉ';
      const name = C.assets.name(cy.asset).replace(/\.(png|jpg|jpeg|webp)$/i, '');
      return name + ' · ' + C.effectiveBeats(cy.auto.everyBeats) + 'B';
    }
    if (id === 'fond') {
      const fo = L.fond;
      const item = GVJ.FOND_ITEMS.find((x) => x.id === fo.active);
      return (item ? item.label : fo.active) + ' · ' + C.effectiveBeats(fo.auto.everyBeats) + 'B';
    }
    return '';
  }

  // --- Rendu des 6 calques fixes dans la colonne gauche (drag & drop natif) --

  let dragSourceId = null;

  function renderLeftRail() {
    const rail = $('left-rail');
    if (!rail) return;
    rail.textContent = '';

    const order = C.state.layerOrder.concat(['fond']);

    order.forEach((id, visualIdx) => {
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
        card.addEventListener('dragstart', (event) => {
          dragSourceId = id;
          card.classList.add('dragging');
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', id);
          }
        });
        card.addEventListener('dragend', () => {
          dragSourceId = null;
          card.classList.remove('dragging');
          for (const el of rail.querySelectorAll('.rail-tab.drag-over')) {
            el.classList.remove('drag-over');
          }
        });
        card.addEventListener('dragover', (event) => {
          if (!dragSourceId || dragSourceId === id) return;
          event.preventDefault();
          card.classList.add('drag-over');
        });
        card.addEventListener('dragleave', () => {
          card.classList.remove('drag-over');
        });
        card.addEventListener('drop', (event) => {
          event.preventDefault();
          card.classList.remove('drag-over');
          const from = dragSourceId || (event.dataTransfer && event.dataTransfer.getData('text/plain'));
          if (from && from !== id) {
            C.moveLayer(from, id);
          }
        });
      }

      card.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        C.setOpenLayer(id);
      });

      // Ligne haute : touche AZERTY + NOM + flèches ↑/↓ + ON/OFF
      const top = document.createElement('div');
      top.className = 'rail-top';

      if (!isFond) {
        const keyBadge = document.createElement('span');
        keyBadge.className = 'rail-key';
        keyBadge.textContent = AZERTY_KEYS[visualIdx] || '';
        top.appendChild(keyBadge);
      } else {
        const lockBadge = document.createElement('span');
        lockBadge.className = 'rail-key locked';
        lockBadge.textContent = 'BASE';
        top.appendChild(lockBadge);
      }

      const name = document.createElement('span');
      name.className = 'rail-name';
      name.textContent = GVJ.LAYER_LABELS[id];
      top.appendChild(name);

      if (!isFond) {
        const arrows = document.createElement('span');
        arrows.className = 'rail-arrows';

        const up = document.createElement('button');
        up.type = 'button';
        up.className = 'mini-arrow';
        up.textContent = '↑';
        up.title = 'MONTER CE CALQUE';
        up.disabled = visualIdx === 0;
        up.addEventListener('click', (e) => {
          e.stopPropagation();
          C.nudgeLayer(id, -1);
        });

        const down = document.createElement('button');
        down.type = 'button';
        down.className = 'mini-arrow';
        down.textContent = '↓';
        down.title = 'DESCENDRE CE CALQUE';
        down.disabled = visualIdx === C.state.layerOrder.length - 1;
        down.addEventListener('click', (e) => {
          e.stopPropagation();
          C.nudgeLayer(id, 1);
        });

        arrows.appendChild(up);
        arrows.appendChild(down);
        top.appendChild(arrows);

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'rail-toggle';
        toggle.textContent = isEnabled ? 'ON' : 'OFF';
        toggle.classList.toggle('active', isEnabled);
        toggle.addEventListener('click', (e) => {
          e.stopPropagation();
          C.toggleLayerEnabled(id);
        });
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
    PLUS_SVG: PLUS_SVG,
    CLOSE_SVG: CLOSE_SVG,
    makeIconBtn: makeIconBtn,
  };
  C.renderLeftRail = renderLeftRail;
})(window.GVJ = window.GVJ || {});
