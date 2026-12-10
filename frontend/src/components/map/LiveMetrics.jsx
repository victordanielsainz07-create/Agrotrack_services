import { fmtDateTime, fmtNumber, limitsOf, timeAgo } from '../../services/format';

function Metric({ label, value, unit, hint, warn }) {
  return (
    <div className={`rounded-xl border p-3 ${warn ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-white'}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${warn ? 'text-red-700' : 'text-slate-800'}`}>{value}<span className="ml-1 text-sm font-medium text-slate-500">{unit}</span></p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

// Panel de métricas en tiempo real (última lectura del sensor)
export default function LiveMetrics({ latest, lastFix, shipment }) {
  const lim = limitsOf(shipment);
  const t = latest ? Number(latest.temperature_c) : null;
  const h = latest ? Number(latest.humidity_pct) : null;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Metric label="Temperatura" value={fmtNumber(t)} unit="°C" hint={`rango ${lim.temp_min_c} a ${lim.temp_max_c} °C`} warn={t != null && (t > lim.temp_max_c || t < lim.temp_min_c)} />
      <Metric label="Humedad" value={fmtNumber(h)} unit="%" hint={`rango ${lim.hum_min_pct} a ${lim.hum_max_pct} %`} warn={h != null && (h > lim.hum_max_pct || h < lim.hum_min_pct)} />
      <Metric label="Velocidad" value={fmtNumber(lastFix?.speed_kmh)} unit="km/h" hint={latest?.gps_valid === false ? 'última lectura sin GPS' : 'GPS válido'} />
      <Metric label="Última lectura" value={latest ? timeAgo(latest.timestamp) : '—'} unit="" hint={latest ? fmtDateTime(latest.timestamp) : 'sin mediciones'} />
    </div>
  );
}
