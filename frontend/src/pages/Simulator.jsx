import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import { useSimulator } from '../hooks/useSimulator';
import { simulator } from '../services/simulator';

const LEVEL = { ok: 'text-green-400', warn: 'text-amber-300', error: 'text-red-400', info: 'text-slate-200' };

function NodeCard({ n }) {
  const id = n.deviceId;
  const toggle = (key, label) => (
    <label className="inline-flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-agro-600 focus:ring-agro-500" checked={n[key]} onChange={(e) => simulator.setOption(id, key, e.target.checked)} />
      {label}
    </label>
  );
  return (
    <section className="card overflow-hidden border-t-4" style={{ borderTopColor: n.color }}>
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold" style={{ color: n.color }}>{n.deviceId}</h2>
            <p className="text-sm text-slate-500">{n.owner} · envío {n.shipmentId} · {n.route}</p>
          </div>
          <StatusBadge status={n.running ? 'CONECTADO' : 'DESCONECTADO'} label={n.running ? 'Transmitiendo' : 'Detenido'} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="label">Token del dispositivo (X-Device-Token)</span>
            <input type="password" className="input" value={n.token} autoComplete="off" placeholder="Pega el token del nodo" onChange={(e) => simulator.setToken(id, e.target.value.trim())} />
          </label>
          <label className="text-sm">
            <span className="label">Intervalo de envío</span>
            <select className="input" value={n.intervalSec} onChange={(e) => simulator.setOption(id, 'intervalSec', Number(e.target.value))}>
              <option value={60}>60 s (configuración de la guía)</option>
              <option value={15}>15 s (demostración)</option>
              <option value={5}>5 s (prueba rápida)</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {n.running
            ? <button type="button" className="btn-danger" onClick={() => simulator.stop(id)}>Detener nodo</button>
            : <button type="button" className="btn-primary" onClick={() => simulator.start(id)} disabled={!n.token}>Encender nodo</button>}
          <button type="button" className="btn-secondary" onClick={() => simulator.tick(id)} disabled={!n.token}>Enviar una lectura</button>
        </div>

        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {toggle('forceHighTemp', 'Forzar temperatura alta (+12 °C)')}
          {toggle('gpsLost', 'GPS sin fix')}
          {toggle('wifiDown', 'Cortar Wi-Fi (cola local)')}
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => simulator.sendInvalid(id, 'json')} disabled={!n.token}>Probar mensaje mal formado</button>
          <button type="button" className="btn-secondary" onClick={() => simulator.sendInvalid(id, 'token')}>Probar token incorrecto</button>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
          <span>Enviadas: <b>{n.sent}</b></span><span>Aceptadas: <b>{n.accepted}</b></span><span>Rechazadas: <b>{n.rejected}</b></span>
          <span>En cola: <b>{n.queue.length}</b></span><span>Completitud: <b>{n.sent ? Math.round((n.accepted / n.sent) * 100) : 0} %</b></span>
        </div>
      </div>
      <div className="h-56 overflow-y-auto bg-slate-900 p-3 font-mono text-xs leading-relaxed" aria-label="Monitor serial simulado">
        {n.log.length === 0 && <div className="text-slate-500">Monitor serial (115200 baudios) — sin actividad</div>}
        {n.log.map((l, i) => (
          <div key={i} className={LEVEL[l.level] || LEVEL.info}><span className="text-slate-500">{l.t}</span> {l.text}</div>
        ))}
      </div>
    </section>
  );
}

export default function Simulator() {
  const nodes = useSimulator();
  return (
    <>
      <PageHeader title="Simulador de nodos ESP32" subtitle="Por indicación del docente el ESP32 se simula en el front-end." />
      <div className="mb-6 rounded-xl border border-agro-100 bg-agro-50 p-4 text-sm text-agro-900">
        Cada panel reproduce la lógica del firmware: lectura SHT31 y GPS simulados, JSON de telemetría y envío HTTPS a
        <code className="mx-1 rounded bg-white px-1">POST /telemetry</code> con el encabezado <code className="rounded bg-white px-1">X-Device-Token</code>,
        con cola local y reintentos. El token solo se guarda en esta pestaña (sessionStorage).
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {nodes.map((n) => <NodeCard key={n.deviceId} n={n} />)}
      </div>
    </>
  );
}
