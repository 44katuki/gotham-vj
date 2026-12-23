/**
 * GOTHAM VJ — bus de synchronisation contrôleur ⇄ live.
 *
 * Primaire : `BroadcastChannel('gotham-vj')`.
 * Repli : `storage` events sur `localStorage` si BroadcastChannel est absent
 * ou muet (aucun message reçu 500 ms après la sonde de démarrage).
 *
 * Chaque instance possède un `instanceId` aléatoire pour empêcher la perte de
 * synchronisation `localStorage` après un F5 (les séquences `seen` sont
 * indexées par `from + ':' + instanceId`).
 *
 * Messages :
 *   { type:'patch',    v, patch }        action utilisateur
 *   { type:'snapshot', state }           état complet (2 s et après scène)
 *   { type:'audio',    f }               frame audio (~60 Hz, canal seulement)
 *   { type:'hello' }                     la live demande l'état au contrôleur
 *   { type:'ping' }                      heartbeat live toutes les 2 s
 *   { type:'flash' }                     flash manuel du contrôleur
 *   { type:'probe' }                     sonde de démarrage
 */
(function (GVJ) {
  'use strict';

  const CHANNEL_NAME = 'gotham-vj';
  const PROBE_MS = 500;
  const STORAGE_PREFIX = 'gotham-vj-msg-';
  const AUDIO_STORAGE_MS = 66;

  function makeInstanceId() {
    return (
      Math.random().toString(36).slice(2, 8) +
      '-' +
      Date.now().toString(36).slice(-5)
    );
  }

  class SyncBus {
    /**
     * @param {'controller'|'live'} role
     * @param {{onMessage?: (msg: any, meta?: {instanceId:string, from:string}) => void, onMode?: (mode: string) => void}} [handlers]
     */
    constructor(role, handlers) {
      this.role = role;
      this.handlers = handlers || {};
      this.instanceId = makeInstanceId();
      /** Mode de réception réellement utilisé : 'channel' ou 'storage'. */
      this.mode = 'init';
      this.channel = null;
      this.seq = 0;
      /** @type {Record<string, number>} dernier numéro de séquence vu par émetteur+instance */
      this.seen = Object.create(null);
      /** Horodatage du dernier message reçu d'un pair. */
      this.peerAt = 0;
      this.answered = false;
      this.lastAudioWrite = 0;
      this.closed = false;
      this.inboxKey = STORAGE_PREFIX + role;
      this.outboxKey = STORAGE_PREFIX + (role === 'controller' ? 'live' : 'controller');
      this._onChannelBound = this._onChannel.bind(this);
      this._onStorageBound = this._onStorage.bind(this);
      this._probeTimer = 0;
    }

    start() {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = this._onChannelBound;
        this.mode = 'channel';
      } catch (error) {
        this.channel = null;
        this.mode = 'storage';
      }

      window.addEventListener('storage', this._onStorageBound);

      // Sonde : si rien ne répond en 500 ms, le canal ne fonctionne pas ici.
      this.send({ type: 'probe', from: this.role });
      this._probeTimer = window.setTimeout(() => {
        if (!this.answered && this.mode === 'channel') this._setMode('storage');
      }, PROBE_MS);
    }

    /** @param {string} mode */
    _setMode(mode) {
      if (this.mode === mode) return;
      this.mode = mode;
      if (typeof this.handlers.onMode === 'function') this.handlers.onMode(mode);
    }

    /**
     * Diffuse un message. Les messages de contrôle passent toujours aussi par
     * localStorage, ce qui rend la live fonctionnelle même si son canal est muet.
     * Les frames audio ne prennent le repli que si nécessaire (débit limité).
     * @param {any} msg
     */
    send(msg) {
      if (this.closed) return;
      this.seq += 1;
      const envelope = {
        __gvj: 1,
        instanceId: this.instanceId,
        seq: this.seq,
        from: this.role,
        at: Date.now(),
        msg: msg,
      };
      if (this.channel) {
        try {
          this.channel.postMessage(envelope);
        } catch (error) {
          this.channel = null;
          this._setMode('storage');
        }
      }
      if (msg.type === 'audio') {
        if (this.mode !== 'channel') {
          const now = performance.now();
          const f = msg.f;
          const forceEvent = Boolean(f && (f.clockBeat || f.kick));
          if (forceEvent || now - this.lastAudioWrite >= AUDIO_STORAGE_MS) {
            this.lastAudioWrite = now;
            this._writeStorageEnvelope(envelope);
          }
        }
        return;
      }
      // Once BroadcastChannel is confirmed alive, do not duplicate control messages into localStorage
      if (this.answered && this.mode === 'channel' && this.channel) return;
      this._writeStorageEnvelope(envelope);
    }

    /** @param {any} envelope */
    _writeStorageEnvelope(envelope) {
      try {
        window.localStorage.setItem(this.outboxKey, JSON.stringify(envelope));
      } catch (error) {
        /* quota ou mode privé : le canal reste la seule voie */
      }
    }

    /** Shared deduplication across BroadcastChannel & localStorage */
    _acceptEnvelope(envelope) {
      if (!envelope || !envelope.msg) return false;
      if (envelope.from === this.role) return false;
      const senderKey = (envelope.from || '') + ':' + (envelope.instanceId || '0');
      const seq = typeof envelope.seq === 'number' ? envelope.seq : 0;
      if (seq > 0) {
        const last = this.seen[senderKey] || 0;
        if (seq <= last) return false;
        this.seen[senderKey] = seq;
      }
      return true;
    }

    /** @param {MessageEvent} event */
    _onChannel(event) {
      const data = event.data;
      if (!data) return;
      if (data.__gvj === 1 && data.msg) {
        if (data.from === this.role) return;
        this.answered = true;
        if (this.mode !== 'channel') this._setMode('channel');
        if (!this._acceptEnvelope(data)) return;
        this._deliver(data.msg, { instanceId: data.instanceId || '', from: data.from || '' });
        return;
      }
      if (data.from === this.role) return;
      this.answered = true;
      if (this.mode !== 'channel') this._setMode('channel');
      this._deliver(data, { instanceId: '', from: data.from || '' });
    }

    /** @param {StorageEvent} event */
    _onStorage(event) {
      if (event.key !== this.inboxKey || !event.newValue) return;
      let envelope;
      try {
        envelope = JSON.parse(event.newValue);
      } catch (error) {
        return;
      }
      if (!envelope || envelope.from === this.role) return;
      if (!this._acceptEnvelope(envelope)) return;
      this.answered = true;
      this._deliver(envelope.msg, {
        instanceId: envelope.instanceId || '',
        from: envelope.from || '',
      });
    }

    /** @param {any} msg @param {{instanceId:string, from:string}} meta */
    _deliver(msg, meta) {
      if (!msg || typeof msg.type !== 'string') return;
      this.peerAt = performance.now();
      if (typeof this.handlers.onMessage === 'function') this.handlers.onMessage(msg, meta);
    }

    /** Un pair a-t-il parlé récemment ? (bandeau du contrôleur) */
    hasPeer() {
      return this.peerAt > 0 && performance.now() - this.peerAt < 5500;
    }

    close() {
      this.closed = true;
      if (this._probeTimer) window.clearTimeout(this._probeTimer);
      window.removeEventListener('storage', this._onStorageBound);
      if (this.channel) {
        try {
          this.channel.close();
        } catch (error) {
          /* déjà fermé */
        }
        this.channel = null;
      }
    }
  }

  GVJ.SyncBus = SyncBus;
})(window.GVJ = window.GVJ || {});
