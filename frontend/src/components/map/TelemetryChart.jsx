import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtDateTime, fmtTime } from '../../services/format';

// Gráficas de líneas de temperatura y humedad contra el tiempo, con los límites del envío
export default function TelemetryChart({ telemetry, limits, height = 300 }) {
  const data = (telemetry || []).map((r) => ({
    t: r.timestamp,
    temperatura: Number(r.temperature_c),
    humedad: Number(r.humidity_pct),
  }));
  if (data.length === 0) {
    return <div className="flex items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-500" style={{ height }}>Sin mediciones todavía.</div>;
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
        <XAxis dataKey="t" tickFormatter={fmtTime} minTickGap={32} tick={{ fontSize: 12, fill: '#64748b' }} />
        <YAxis yAxisId="temp" tick={{ fontSize: 12, fill: '#dc2626' }} domain={['dataMin - 3', 'dataMax + 3']} tickFormatter={(v) => Math.round(v)} unit="°" />
        <YAxis yAxisId="hum" orientation="right" tick={{ fontSize: 12, fill: '#2563eb' }} domain={[0, 100]} unit="%" />
        <Tooltip labelFormatter={fmtDateTime} formatter={(v, name) => [name === 'temperatura' ? `${v} °C` : `${v} %`, name === 'temperatura' ? 'Temperatura' : 'Humedad']} />
        <Legend formatter={(v) => (v === 'temperatura' ? 'Temperatura (°C)' : 'Humedad relativa (%)')} />
        {limits && <ReferenceLine yAxisId="temp" y={limits.temp_max_c} stroke="#dc2626" strokeDasharray="5 4" label={{ value: `máx ${limits.temp_max_c} °C`, position: 'insideTopLeft', fontSize: 11, fill: '#dc2626' }} />}
        {limits && <ReferenceLine yAxisId="temp" y={limits.temp_min_c} stroke="#0891b2" strokeDasharray="5 4" label={{ value: `mín ${limits.temp_min_c} °C`, position: 'insideBottomLeft', fontSize: 11, fill: '#0891b2' }} />}
        <Line yAxisId="temp" type="monotone" dataKey="temperatura" stroke="#dc2626" strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line yAxisId="hum" type="monotone" dataKey="humedad" stroke="#2563eb" strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
