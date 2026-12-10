import { Link } from 'react-router-dom';
import { ErrorState, Skeleton } from '../components/common/Feedback';
import PageHeader from '../components/common/PageHeader';
import StatusBadge from '../components/common/StatusBadge';
import KpiCard from '../components/dashboard/KpiCard';
import QuickLinks from '../components/dashboard/QuickLinks';
import RecentAlerts from '../components/dashboard/RecentAlerts';
import { usePolling } from '../hooks/usePolling';
import { alertsApi, devicesApi, shipmentsApi } from '../services/api';
import { ACTIVE_STATUSES, isConnected, timeAgo } from '../services/format';

const DAY_MS = 24 * 60 * 60 * 1000;

export default function Home() {
  const shipments = usePolling(shipmentsApi.list, 30000);
  const devices = usePolling(devicesApi.list, 30000);
  const alerts = usePolling(() => alertsApi.list(), 30000);

  const active = (shipments.data || []).filter((s) => ACTIVE_STATUSES.includes(s.status));
  const connected = (devices.data || []).filter((d) => isConnected(d.last_seen));
  const totalDevices = devices.data?.length || 0;
  const alerts24h = (alerts.data || []).filter((a) => Date.now() - new Date(a.timestamp || a.created_at).getTime() < DAY_MS);
  const pct = totalDevices ? Math.round((connected.length / totalDevices) * 100) : 0;
  const lastUpdate = [shipments.updatedAt, devices.updatedAt, alerts.updatedAt].filter(Boolean).sort().pop();

  return (
    <>
      <PageHeader
        title="Panel general"
        subtitle={lastUpdate ? `Actualización automática cada 30 s · última: ${lastUpdate.toLocaleTimeString('es-MX')}` : 'Consultando la API…'}
        actions={<Link to="/envios/nuevo" className="btn-primary">+ Registrar envío</Link>}
      />

      {(shipments.error || devices.error) && (
        <div className="mb-6"><ErrorState message={shipments.error || devices.error} onRetry={() => { shipments.refresh(); devices.refresh(); }} /></div>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores">
        <KpiCard label="Envíos activos" icon="🚚" loading={shipments.loading} value={shipments.error ? '—' : active.length}
          hint={`${shipments.data?.length || 0} envíos registrados en total`} />
        <KpiCard label="Dispositivos IoT conectados" icon="📡" accent="blue" loading={devices.loading}
          value={devices.error ? '—' : `${connected.length} / ${totalDevices}`} hint="con reporte en los últimos 5 minutos" />
        <KpiCard label="Alertas en las últimas 24 h" icon="🌡️" accent={alerts.error ? 'amber' : alerts24h.length ? 'red' : 'green'} loading={alerts.loading}
          value={alerts.error ? '—' : alerts24h.length} hint="térmicas o de humedad" />
        <KpiCard label="Conectividad" icon="📶" accent={!devices.error && pct >= 80 ? 'green' : 'amber'} loading={devices.loading}
          value={devices.error ? '—' : `${pct} %`} hint="dispositivos conectados / registrados" />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold text-slate-800">Alertas recientes</h2>
            <span className="text-xs text-slate-500">Incidencias abiertas</span>
          </div>
          <RecentAlerts alerts={alerts.data} loading={alerts.loading} error={alerts.error} onRetry={alerts.refresh} />
        </section>

        <section>
          <h2 className="mb-3 font-semibold text-slate-800">Accesos rápidos</h2>
          <QuickLinks />
        </section>
      </div>

      <section className="card mt-6 overflow-hidden">
        <h2 className="border-b border-slate-200 px-5 py-4 font-semibold text-slate-800">Estado de los envíos</h2>
        {shipments.loading ? (
          <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-6 w-full" />)}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Envío</th><th className="px-5 py-3">Producto</th><th className="hidden px-5 py-3 md:table-cell">Ruta</th>
                  <th className="px-5 py-3">Dispositivo</th><th className="px-5 py-3">Estado</th><th className="hidden px-5 py-3 sm:table-cell">Conexión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(shipments.data || []).map((s) => {
                  const dev = devices.data?.find((d) => d.device_id === s.device_id);
                  return (
                    <tr key={s.shipment_id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-semibold"><Link className="text-agro-700 hover:underline" to={`/envios/${encodeURIComponent(s.shipment_id)}`}>{s.shipment_id}</Link></td>
                      <td className="px-5 py-3">{s.product}</td>
                      <td className="hidden px-5 py-3 text-slate-600 md:table-cell">{s.origin} → {s.destination}</td>
                      <td className="px-5 py-3 text-slate-600">{s.device_id}</td>
                      <td className="px-5 py-3"><StatusBadge status={s.status} /></td>
                      <td className="hidden px-5 py-3 sm:table-cell">
                        <StatusBadge status={isConnected(dev?.last_seen) ? 'CONECTADO' : 'DESCONECTADO'} label={dev?.last_seen ? timeAgo(dev.last_seen) : 'sin reporte'} />
                      </td>
                    </tr>
                  );
                })}
                {shipments.data?.length === 0 && (
                  <tr><td colSpan={6} className="px-5 py-8 text-center text-slate-500">Aún no hay envíos. <Link className="text-agro-700 underline" to="/envios/nuevo">Registra el primero</Link>.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
