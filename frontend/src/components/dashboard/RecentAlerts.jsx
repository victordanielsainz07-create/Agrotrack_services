import { Link } from 'react-router-dom';
import { ALERT_LABELS, fmtDateTime, fmtNumber, timeAgo } from '../../services/format';
import { CardSkeleton, EmptyState, ErrorState } from '../common/Feedback';
import StatusBadge from '../common/StatusBadge';

const unit = (type) => (type?.startsWith('TEMP') ? '°C' : '%');

// Listado de incidencias abiertas (lecturas fuera del umbral del envío)
export default function RecentAlerts({ alerts, loading, error, onRetry }) {
  if (loading) return <CardSkeleton lines={4} />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  const open = (alerts || []).filter((a) => a.status === 'ABIERTA');
  if (open.length === 0) return <EmptyState title="Sin incidencias abiertas">Todos los envíos están dentro de sus rangos de tolerancia.</EmptyState>;

  return (
    <ul className="divide-y divide-slate-100">
      {open.slice(0, 6).map((a) => (
        <li key={`${a.shipment_id}-${a.alert_ts}`} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700" aria-hidden="true">▲</span>
            <div>
              <p className="text-sm font-semibold text-slate-800">
                {ALERT_LABELS[a.alert_type] || a.alert_type} ·{' '}
                <Link to={`/envios/${encodeURIComponent(a.shipment_id)}`} className="text-agro-700 hover:underline">{a.shipment_id}</Link>
              </p>
              <p className="text-xs text-slate-500">
                Valor {fmtNumber(a.observed_value)} {unit(a.alert_type)} · límite {fmtNumber(a.threshold, 0)} {unit(a.alert_type)} · {a.consecutive_readings} lecturas seguidas · {a.device_id}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 pl-11 sm:pl-0">
            <span className="text-xs text-slate-500" title={fmtDateTime(a.timestamp)}>{timeAgo(a.timestamp)}</span>
            <StatusBadge status="ABIERTA" label="Abierta" />
          </div>
        </li>
      ))}
    </ul>
  );
}
