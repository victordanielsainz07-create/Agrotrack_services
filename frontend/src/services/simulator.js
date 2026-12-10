// Simulador de nodos ESP32: reproduce la lógica del firmware (lectura de sensores, GPS,
// JSON de telemetría, envío HTTPS con X-Device-Token, cola local y reintentos).
import { describeError, telemetryApi } from './api';
import { NODES } from './nodes';

const STEPS_PER_SEGMENT = 6;
const QUEUE_MAX = 20;
const TOKEN_KEY = (id) => `agrotrack-token-${id}`;

const isoSeconds = (d = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, n) => Number(v.toFixed(n));

function createNodeState(node) {
  return {
    ...node,
    token: sessionStorage.getItem(TOKEN_KEY(node.deviceId)) || '',
    running: false,
    intervalSec: 60,
    seq: 0,
    temp: node.tempBase,
    hum: node.humBase,
    forceHighTemp: false,
    gpsLost: false,
    wifiDown: false,
    queue: [],
    sent: 0,
    accepted: 0,
    rejected: 0,
    lastResult: null,
    log: [],
  };
}

class SimulatorStore {
  constructor() {
    this.nodes = Object.fromEntries(NODES.map((n) => [n.deviceId, createNodeState(n)]));
    this.timers = {};
    this.listeners = new Set();
    this.snapshot = this.buildSnapshot();
  }

  buildSnapshot() {
    return NODES.map((n) => ({ ...this.nodes[n.deviceId] }));
  }

  subscribe = (fn) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  emit() {
    this.snapshot = this.buildSnapshot();
    this.listeners.forEach((fn) => fn());
  }

  update(id, patch) {
    this.nodes[id] = { ...this.nodes[id], ...patch };
    this.emit();
  }

  log(id, text, level = 'info') {
    const line = { t: new Date().toLocaleTimeString('es-MX'), text, level };
    const log = [line, ...this.nodes[id].log].slice(0, 80);
    this.update(id, { log });
  }

  setToken(id, token) {
    sessionStorage.setItem(TOKEN_KEY(id), token);
    this.update(id, { token });
  }

  setOption(id, key, value) {
    this.update(id, { [key]: value });
    if (key === 'intervalSec' && this.nodes[id].running) {
      this.stop(id, true);
      this.start(id);
    }
    if (key === 'wifiDown') this.log(id, value ? '[WiFi] Desconectado (simulado)' : '[WiFi] Conectado de nuevo', value ? 'warn' : 'ok');
  }

  readSensors(id) {
    const n = this.nodes[id];
    const seq = n.seq + 1;
    let temp = clamp(n.temp + (Math.random() - 0.5) * 1.2, n.tempBase - 6, n.tempBase + 6);
    const hum = clamp(n.hum + (Math.random() - 0.5) * 3, 45, 92);
    const reportedTemp = n.forceHighTemp ? temp + 12 : temp;
    const segments = n.points.length - 1;
    const pos = (seq % (segments * STEPS_PER_SEGMENT)) / STEPS_PER_SEGMENT;
    const i = Math.floor(pos);
    const f = pos - i;
    const [lat1, lon1] = n.points[i];
    const [lat2, lon2] = n.points[i + 1];
    const timestamp = isoSeconds();
    const reading = {
      device_id: n.deviceId,
      shipment_id: n.shipmentId,
      message_id: `${n.deviceId}-${timestamp}-${seq}`,
      timestamp,
      temperature_c: round(reportedTemp, 2),
      humidity_pct: round(hum, 1),
      gps_valid: !n.gpsLost,
    };
    if (!n.gpsLost) {
      reading.latitude = round(lat1 + (lat2 - lat1) * f, 6);
      reading.longitude = round(lon1 + (lon2 - lon1) * f, 6);
      reading.speed_kmh = round(45 + Math.random() * 35, 1);
    }
    this.update(id, { seq, temp, hum });
    return reading;
  }

  async send(id, reading, tokenOverride) {
    const n = this.nodes[id];
    this.update(id, { sent: n.sent + 1 });
    try {
      const { status, data } = await telemetryApi.post(reading, tokenOverride ?? n.token);
      const dup = data?.duplicate ? ' (duplicado, no se guarda de nuevo)' : '';
      const alerts = data?.alerts_created?.length ? `  ALERTA: ${data.alerts_created.join(', ')}` : '';
      this.update(id, { accepted: this.nodes[id].accepted + 1, lastResult: { status, at: reading.timestamp } });
      this.log(id, `[HTTP] POST ${reading.message_id} -> ${status}${dup}${alerts}`, alerts ? 'warn' : 'ok');
      return true;
    } catch (err) {
      const status = err.response?.status || 0;
      if (status >= 400 && status < 500) {
        this.update(id, { rejected: this.nodes[id].rejected + 1, lastResult: { status, at: reading.timestamp } });
        const body = err.response?.data;
        const detail = body?.errors ? ` ${body.errors.join('; ')}` : '';
        this.log(id, `[HTTP] ${status} ${body?.message || err.message}${detail} (no se reintenta)`, 'error');
        return true;
      }
      this.log(id, `[HTTP] ${describeError(err)}; queda en cola`, 'error');
      return false;
    }
  }

  async tick(id) {
    const n = this.nodes[id];
    if (!n.token) {
      this.log(id, 'Falta el token del dispositivo', 'error');
      this.stop(id);
      return;
    }
    const r = this.readSensors(id);
    this.log(
      id,
      `[Medición] ${r.timestamp} T=${r.temperature_c} °C HR=${r.humidity_pct} % GPS=${r.gps_valid ? `OK ${r.latitude}, ${r.longitude} v=${r.speed_kmh} km/h` : 'SIN FIX'}`,
    );
    let queue = [...this.nodes[id].queue, r];
    if (queue.length > QUEUE_MAX) {
      queue = queue.slice(-QUEUE_MAX);
      this.log(id, '[Cola] Llena: se descarta la medición más antigua', 'warn');
    }
    this.update(id, { queue });
    if (this.nodes[id].wifiDown) {
      this.log(id, `[WiFi] Sin conexión; ${queue.length} medición(es) en cola`, 'warn');
      return;
    }
    while (this.nodes[id].queue.length) {
      const [first, ...rest] = this.nodes[id].queue;
      const ok = await this.send(id, first);
      if (!ok) break;
      this.update(id, { queue: rest });
    }
  }

  start(id) {
    if (this.timers[id]) return;
    const n = this.nodes[id];
    this.update(id, { running: true });
    this.log(id, `=== Nodo ${n.deviceId} iniciado · envío ${n.shipmentId} · cada ${n.intervalSec} s ===`, 'ok');
    this.tick(id);
    this.timers[id] = setInterval(() => this.tick(id), n.intervalSec * 1000);
  }

  stop(id, silent = false) {
    clearInterval(this.timers[id]);
    delete this.timers[id];
    this.update(id, { running: false });
    if (!silent) this.log(id, '=== Nodo detenido ===');
  }

  // Pruebas T06: mensaje mal formado o token incorrecto (deben ser rechazados)
  async sendInvalid(id, kind) {
    const n = this.nodes[id];
    if (kind === 'token') {
      this.log(id, '[Prueba] Enviando lectura con token incorrecto', 'warn');
      await this.send(id, this.readSensors(id), 'token-incorrecto');
    } else {
      this.log(id, '[Prueba] Enviando mensaje mal formado', 'warn');
      await this.send(id, { device_id: n.deviceId, shipment_id: n.shipmentId, temperature_c: 'caliente' });
    }
  }
}

export const simulator = new SimulatorStore();
