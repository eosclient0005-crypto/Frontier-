// HostExchangeService — bidirectional Frontier OS <-> 3D Cockpit Workbench / C++ Instrumentation sync.
// Uses same-origin BroadcastChannel('frontier-hmi-sync') + window.parent.postMessage, plus optional
// explicit ?exchange=/api/exchange relative proxy endpoint without blocking the UI thread.
import { OS } from '../os/system.js';

const CHANNEL_NAME = 'frontier-hmi-sync';

function hexToRgb01(hex) {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return [0.12, 0.72, 0.96];
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

export class HostExchangeService {
  constructor() {
    this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
    this.hostTelemetryActive = false;
    this.hostTelemetryTimer = 0;
    this._syncQueued = false;
    this._suppressIncoming = false;

    const exchangeParam = new URLSearchParams(location.search).get('exchangePath');
    this.exchangePath = exchangeParam && exchangeParam.startsWith('/') ? exchangeParam : null;

    const onMessage = (msg) => this._handleIncoming(msg);
    if (this.channel) {
      this.channel.addEventListener('message', (ev) => onMessage(ev.data));
    }
    window.addEventListener('message', (ev) => {
      if (ev.source === window) return;
      onMessage(ev.data);
    });

    OS.bus.on('cockpit:changed', () => this.scheduleSync(false));
    OS.bus.on('cockpit:bootReplay', () => this.scheduleSync(true));
    OS.bus.on('energy:changed', () => this.scheduleSync(false));
    OS.bus.on('lighting:changed', () => this.scheduleSync(false));
    OS.bus.on('saver:changed', () => this.scheduleSync(false));

    setTimeout(() => this.publishSync(false), 350);
  }

  snapshotPayload(bootReplay = false) {
    const C = OS.services.clusters;
    const E = OS.services.energy;
    const L = OS.services.lighting;
    const saverOn = !!OS.screensaver?.active?.();
    const saverScene = Math.max(0, Math.min(7, ((OS.screensaver?.currentScene ?? 1) | 0) - 1));
    const pods = E?.get?.('pods') || ['level', 'range'];
    const rng = E?.range ? E.range() : { total: 412 };

    return {
      type: 'frontier-os-sync',
      source: 'frontier-os',
      ts: performance.now(),
      theme: C ? C.theme : 0,
      profile: C ? C.profile() : 1,
      bootAnim: C ? !!C.get('bootAnim') : true,
      follow: C ? !!C.get('follow') : true,
      brightness: C ? Math.max(0.2, Math.min(1.0, (C.get('brightness') ?? 100) / 100)) : 1.0,
      powertrain: E ? E.type : 'electric',
      fuel: E ? E.get('fuel') : 0.64,
      battery: E ? E.get('battery') : 0.82,
      rangeKm: Math.round(rng.total || 0),
      podsOn: E ? !!E.get('podsOn') : true,
      podLeft: pods[0] || 'level',
      podRight: pods[1] || 'range',
      portLocked: E ? !!E.get('portLocked') : true,
      lightingOn: L ? !!L.isOn('ambient') : false,
      lightingRgb: L ? hexToRgb01(L.ambientColor()) : [0.12, 0.72, 0.96],
      screensaverScene: saverScene,
      screensaverActive: saverOn,
      bootReplay: !!bootReplay,
    };
  }

  scheduleSync(bootReplay = false) {
    if (this._suppressIncoming) return;
    if (bootReplay) {
      this.publishSync(true);
      return;
    }
    if (this._syncQueued) return;
    this._syncQueued = true;
    queueMicrotask(() => {
      this._syncQueued = false;
      this.publishSync(false);
    });
  }

  publishSync(bootReplay = false) {
    const packet = this.snapshotPayload(bootReplay);
    try {
      this.channel?.postMessage(packet);
    } catch (_) {}
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(packet, '*');
      }
    } catch (_) {}
    if (this.exchangePath) {
      fetch(`${this.exchangePath}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(packet),
      }).catch(() => {});
    }
  }

  _handleIncoming(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'frontier-host-hello') {
      this.publishSync(false);
      return;
    }
    if (msg.type === 'frontier-host-telemetry') {
      const V = OS.services.vehicle;
      if (!V || !V.telemetry) return;
      this.hostTelemetryActive = true;
      clearTimeout(this.hostTelemetryTimer);
      this.hostTelemetryTimer = setTimeout(() => { this.hostTelemetryActive = false; }, 2000);
      const t = V.telemetry;
      if (typeof msg.speedKph === 'number') t.speed = msg.speedKph;
      if (typeof msg.rpm === 'number') t.rpm = msg.rpm;
      if (typeof msg.gear === 'number') t.gear = msg.gear;
      if (typeof msg.throttle === 'number') t.throttle = msg.throttle;
      if (typeof msg.brake === 'number') t.brake = msg.brake;
      if (typeof msg.gLat === 'number') t.gLat = msg.gLat;
      if (typeof msg.gLong === 'number') t.gLong = msg.gLong;
      if (typeof msg.headingDeg === 'number') t.heading = (msg.headingDeg * Math.PI) / 180;
      if (typeof msg.fuel === 'number' && OS.services.energy) {
        OS.services.energy.s.fuel = Math.max(0, Math.min(1, msg.fuel));
      }
      OS.bus.emit('vehicle:telemetry', t);
      return;
    }
    if (msg.type === 'frontier-host-command') {
      this._suppressIncoming = true;
      try {
        const C = OS.services.clusters;
        if (C && typeof msg.clusterTheme === 'number' && C.owns(msg.clusterTheme)) {
          C.select(msg.clusterTheme);
        }
        if (C && typeof msg.driveProfile === 'number') {
          C.set('follow', false);
          C.set('profile', msg.driveProfile);
        }
        if (msg.bootReplay) {
          OS.bus.emit('cockpit:bootReplayLocal');
        }
      } finally {
        this._suppressIncoming = false;
      }
    }
  }
}
